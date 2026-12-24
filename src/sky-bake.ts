/**
 * The sky as it lights things: a picture of it all round, and of the ground under it, blurred a level at a time for how rough what mirrors it is, of which
 * the last is all that falls on what faces that way. It lights whatever the sun does not, and is what the water and the paint mirror.
 *
 * It is our own sky and not one of the renderer's (`AIR`), so that the shade at dusk is lit blue from behind and orange from where the sun went, and the sea
 * has in it the sky that stands over it. It is drawn over the last one, in the same picture, so nothing is made for it but the words that draw it.
 */
import type { Light } from './day';
import { AIR, GREEN } from './matter/air';
import { Ours, oursWGSL } from './ours';

/** How wide a side of it is, how many levels, and how many ways a texel of a blurred one looks. */
const BAKE = { side: 64, levels: 5, looks: 48 } as const;

export const SKY_BAKED_WGSL = /* wgsl */ `
${oursWGSL(0)}${AIR}
@group(0) @binding(1) var<uniform> ground: vec4f;
struct Out { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) side: u32 };
@vertex fn vsMain(@builtin(vertex_index) v: u32, @builtin(instance_index) side: u32) -> Out {
  return Out(vec4f(vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0, 0.0, 1.0), side);
}
/** The way out through a side of the cube at a place on it, -1 to 1 each way, in the order and the way up they are kept. */
fn way(side: u32, p: vec2f) -> vec3f {
  switch side {
    case 0u: { return vec3f(1.0, -p.y, -p.x); }
    case 1u: { return vec3f(-1.0, -p.y, p.x); }
    case 2u: { return vec3f(p.x, 1.0, p.y); }
    case 3u: { return vec3f(p.x, -1.0, -p.y); }
    case 4u: { return vec3f(p.x, -p.y, 1.0); }
    default: { return vec3f(-p.x, -p.y, -1.0); }
  }
}
/** The sky with its clouds in it as a wash of them, a third of it, or all that is in the shade was as blue as paint; and the ground under the level. */
fn all(dir: vec3f) -> vec3f {
  let clouds = ours.cloudShade + 0.15 * ours.cloudLit;
  // the sea is never flat, so what is seen in the far of it is not the pale level but the sky over it
  let sky = mix(airSky(normalize(vec3f(dir.xy, max(dir.z, 0.0) + 0.07))), clouds, 0.36 * smoothstep(0.02, 0.35, dir.z));
  // and what is in the shade has light from all that the sun is on about it, which is no blue
  let grey = dot(sky, vec3f(0.2126, 0.7152, 0.0722)) * vec3f(1.03, 1.0, 0.96);
  return mix(mix(sky, grey, 0.3) / ours.level, ground.rgb, smoothstep(0.0, 0.12, -dir.z));
}
@fragment fn fsMain(in: Out) -> @location(0) vec4f {
  let level = in.side / 6u;
  let n = normalize(way(in.side % 6u, in.pos.xy / f32(${BAKE.side}u >> level) * 2.0 - 1.0));
  if (level == 0u) { return vec4f(all(n), 1.0); }
  let rough = f32(level) / ${(BAKE.levels - 1).toFixed(1)};
  let a = rough * rough;
  let x = normalize(cross(select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), abs(n.z) > 0.9), n));
  let y = cross(n, x);
  var sum = vec3f(0.0); var weight = 0.0;
  for (var i = 0; i < ${BAKE.looks}; i++) {
    // a spiral of them, as thick as a surface so rough has its facets turned that way
    let share = (f32(i) + 0.5) / ${BAKE.looks}.0; let turn = f32(i) * 2.39996323;
    let up2 = (1.0 - share) / (1.0 + (a * a - 1.0) * share); let out = sqrt(1.0 - up2);
    let h = x * (cos(turn) * out) + y * (sin(turn) * out) + n * sqrt(up2);
    let l = 2.0 * dot(n, h) * h - n; let faces = dot(n, l);
    if (faces > 0.0) { sum += all(l) * faces; weight += faces; }
  }
  // the last level is all that falls on a thing that no sun does, and has a good part of what the sunlit land about gives back, which is grey: a cliff in the shade was as blue as slate
  let lights = sum / weight;
  let pale = dot(lights, vec3f(0.2126, 0.7152, 0.0722)) * vec3f(1.03, 1.0, 0.96);
  return vec4f(airGreen(mix(lights, pale, 0.35 * smoothstep(0.5, 1.0, rough)), ${GREEN.shade}), 1.0);
}
`;

/** How much of a mirror a surface is at each turn of it and roughness, as a share of its own colour and as white: Karis's fit of it, `side` across, two bytes and two spare a texel. */
export function mirrorTable(side: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(side * side * 4);
  for (let j = 0, o = 0; j < side; j++)
    for (let i = 0; i < side; i++, o += 4) {
      const [facing, rough] = [(i + 0.5) / side, (j + 0.5) / side];
      const r = 1 - rough;
      const a = Math.min(r * r, 2 ** (-9.28 * facing)) * r + 0.0425 - 0.0275 * rough;
      out[o] = 255 * Math.min(1, Math.max(0, 1.04 - 0.572 * rough - 1.04 * a));
      out[o + 1] = 255 * Math.min(1, Math.max(0, 1.04 * a - 0.04 + 0.022 * rough));
    }
  return out;
}

export class SkyBake {
  readonly picture: GPUTexture;
  readonly table: GPUTexture;
  readonly levels = BAKE.levels;
  private readonly ours: Ours;
  private readonly ground: GPUBuffer;
  private readonly soil = new Float32Array(4);
  private readonly sides: GPURenderPassDescriptor[] = [];
  private bound!: GPUBindGroup;

  private constructor(
    private readonly device: GPUDevice,
    private readonly pipeline: GPURenderPipeline,
  ) {
    const { side, levels } = BAKE;
    this.picture = device.createTexture({
      label: 'sky baked',
      size: [side, side, 6],
      format: 'rgba16float',
      mipLevelCount: levels,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    for (let k = 0; k < levels * 6; k++) {
      const view = this.picture.createView({
        dimension: '2d',
        baseArrayLayer: k % 6,
        arrayLayerCount: 1,
        baseMipLevel: Math.floor(k / 6),
        mipLevelCount: 1,
      });
      this.sides.push({ label: 'sky baked', colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] });
    }
    const across = 32;
    this.table = device.createTexture({
      label: 'mirror table',
      size: [across, across],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    device.queue.writeTexture({ texture: this.table }, mirrorTable(across), { bytesPerRow: across * 4 }, [
      across,
      across,
    ]);
    this.ours = new Ours(device);
    this.ground = device.createBuffer({
      label: 'sky baked ground',
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.bound = device.createBindGroup({
      label: 'sky baked',
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.ours.buffer } },
        { binding: 1, resource: { buffer: this.ground } },
      ],
    });
  }

  /** Made once its shader is in, which is asked for as this is called. */
  static async make(device: GPUDevice): Promise<SkyBake> {
    const module = device.createShaderModule({ label: 'sky baked', code: SKY_BAKED_WGSL });
    const pipeline = await device.createRenderPipelineAsync({
      label: 'sky baked',
      layout: 'auto',
      vertex: { module, entryPoint: 'vsMain' },
      fragment: { module, entryPoint: 'fsMain', targets: [{ format: 'rgba16float' }] },
    });
    return new SkyBake(device, pipeline);
  }

  /** The sky as it is in `light`, drawn over the last. */
  draw(light: Readonly<Light>): void {
    const { device, sides } = this;
    this.ours.write(light, 0, 0, 1, 0);
    this.soil.set(light.ground);
    device.queue.writeBuffer(this.ground, 0, this.soil);
    const encoder = device.createCommandEncoder({ label: 'sky baked' });
    for (let k = 0; k < sides.length; k++) {
      const pass = encoder.beginRenderPass(sides[k]);
      pass.setPipeline(this.pipeline);
      pass.setBindGroup(0, this.bound);
      pass.draw(3, 1, 0, k);
      pass.end();
    }
    device.queue.submit([encoder.finish()]);
  }
}
