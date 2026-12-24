/**
 * What lies on things (`laid.ts`), drawn: the stains and the burnt ground multiplied into the finished land, the fire that is
 * still in that ground added to it, and the sea dark and white against a hull laid over the water.
 *
 * It is drawn in the renderer's own passes, against its depth and leaving none. The land's goes in after the grass, before
 * there is any water or haze, so that both lie over it; the water's goes in with the smoke, since the water is laid over the picture
 * after everything that stands is in it. Neither touches the picture's fourth channel, by which a leaf says how far it went.
 */
import type { GameRenderer } from 'artshape-render/game/renderer';
import { LAYER } from '../detail';
import { GROUND_BINDINGS, ON_THINGS } from '../matter/clouds';
import { OURS, oursWGSL } from '../ours';
import { within } from '../within';
import { FACING } from './people';
import { AFLOAT, Laid, MARK_FLOATS, PLACES, SHADOWED, marksOf } from './laid';
import { CLEAN, STAIN_LAYER } from './stains';

/** What is written for a frame: how much there is of each thing, and the boats; and how many of the first are in four. */
const FLOATS = PLACES + AFLOAT.most * AFLOAT.floats;
/** How far out from a boat's middle its water is drawn, along and across. */
const ROUND_BOAT = [4.1, 3];

/** The first of what the renderer's shaders are told of the frame, which is all that is wanted here. */
export const FRAME = [
  'viewProj: mat4x4f',
  'camPos: vec3f, exposure: f32',
  'sunDir: vec3f, maxLod: f32',
  'sunColour: vec3f, falloffHalf: f32',
  'occlusion: vec2f, ambient: f32, lightCount: f32',
] as const;

/**
 * The shaders. What is said of them is said here, since whatever is written inside a shader is downloaded with it.
 *
 * - `legs` is how dark the shadow of somebody's legs is, so far from their feet: two of them, each softer the higher what throws it, gone where the map has the rest.
 * - `fsMark`: a stain is how much of the light it lets back, which is what the land under it is multiplied by.
 * - `vsBurn`: a place is black by whichever patch has the most to say there, and alight by whichever has.
 * - `fsBurnt` is black, with the soil showing brown through it and ash blown over it in streaks, and round it a hem of what was only singed.
 * - `fsAlight` is what is still alight in that: fire down in its cracks, brighter and duller by turns as the air gets to it. From too far off to see a crack it is a red glow over
 *   all of it by night, and by day next to nothing (`embers`): the sun is brighter than any ember, and ground that was red all over at noon was paint.
 * - `outOf` is how far a place is out from where the tube of a boat meets the water, round at the bow and nearly square at the stern.
 * - `fsAfloat` is the water against a hull: dark where the tube shuts the sky off from it, darker where its shadow falls, and a broken lip of froth that comes and goes.
 */
export const LAID_WGSL = /* wgsl */ `
struct Frame { ${FRAME.join(', ')} };
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var envSpecular: texture_cube<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(12) var cardImages: texture_2d_array<f32>;
@group(0) @binding(13) var cardSampler: sampler;
${GROUND_BINDINGS}${oursWGSL(OURS.scene)}${ON_THINGS}
struct Laid { shows: array<vec4f, ${PLACES / 4}>, boats: array<vec4f, ${(AFLOAT.most * AFLOAT.floats) / 4}> };
@group(1) @binding(0) var<uniform> laid: Laid;
fn shown(k: u32) -> f32 { return laid.shows[k / 4u][k % 4u]; }
const NOWHERE = vec4f(0.0, 0.0, -2.0, 1.0);

struct Mark { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) strong: f32 };
@vertex fn vsMark(@location(0) position: vec3f, @location(1) uv: vec2f, @location(2) told: vec2f) -> Mark {
  var out: Mark;
  let there = shown(u32(told.y + 0.5));
  out.pos = select(NOWHERE, frame.viewProj * vec4f(position, 1.0), there > 0.0);
  out.uv = uv; out.strong = told.x * there;
  return out;
}
fn legs(p: vec2f) -> f32 {
  let l = frame.sunDir;
  let way = -l.xy / max(length(l.xy), 1e-3); let long = length(l.xy) / max(l.z, 0.12);
  let high = dot(p, way) / max(long, 1e-3); let off = abs(p.x * way.y - p.y * way.x);
  let apart = 0.125 * abs(dot(way, ${`vec2f(${Math.cos(FACING).toFixed(4)}, ${Math.sin(FACING).toFixed(4)})`})) * smoothstep(1.0, 0.2, high);
  let soft = 0.03 + 0.05 * high;
  let dark = smoothstep(0.075 + soft, 0.075 - soft, abs(off - apart)) * smoothstep(-0.06, 0.03, high) * smoothstep(1.05, 0.75, high);
  return dark * 0.6 * smoothstep(0.05, 0.2, l.z);
}
@fragment fn fsMark(in: Mark) -> @location(0) vec4f {
  let back = textureSampleBias(cardImages, cardSampler, in.uv, ${STAIN_LAYER - 1}, ours.finer - 0.4).rgb * ${(255 / CLEAN).toFixed(4)};
  if (in.uv.x > ${SHADOWED / 2}.0) { return vec4f(vec3f(1.0 - in.strong * legs(in.uv - ${SHADOWED}.0)), 1.0); }
  return vec4f(mix(vec3f(1.0), back, in.strong), 1.0);
}

struct Burn { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) gone: vec2f };
@vertex fn vsBurn(@location(0) position: vec3f, @location(1) whose: vec4u, @location(2) say: vec4f) -> Burn {
  var out: Burn;
  out.pos = frame.viewProj * vec4f(position, 1.0);
  out.at = position.xy;
  for (var k = 0u; k < 4u; k++) {
    let there = shown(whose[k]);
    out.gone = max(out.gone, say[k] * vec2f(min(there, 1.0), clamp(there - 1.0, 0.0, 1.0)));
  }
  return out;
}
fn heap(p: vec2f) -> vec4f { return textureSampleBias(groundTexture, groundSampler, p, ${LAYER.broad}, ours.finer - 0.4); }
@fragment fn fsBurnt(in: Burn) -> @location(0) vec4f {
  let n = heap(in.at / 23.0); let f = heap(in.at / 7.3 + 0.31);
  let gone = in.gone.x + (n.r - 0.5) * 0.7 + (f.a - 0.5) * 0.3;
  let singed = smoothstep(0.16, 0.42, gone) * smoothstep(0.0, 0.12, in.gone.x);
  let black = smoothstep(0.42, 0.58, gone);
  let wind = vec2f(in.at.x * 0.86 + in.at.y * 0.5, in.at.y * 0.86 - in.at.x * 0.5);
  let ash = smoothstep(0.56, 0.7, heap(wind / vec2f(46.0, 9.0)).b) * smoothstep(0.4, 0.62, f.a) * smoothstep(0.5, 0.75, gone);
  let soil = smoothstep(0.54, 0.66, n.g + (f.a - 0.5) * 0.25);
  var back = mix(vec3f(1.0), vec3f(1.16, 0.88, 0.76) * (0.8 + 0.4 * f.a), singed);
  let char = mix(vec3f(0.12, 0.115, 0.125) * (0.7 + 0.6 * f.a), vec3f(0.33, 0.25, 0.24), soil * 0.7);
  back = mix(back, mix(char, vec3f(0.62, 0.55, 0.72), ash * 0.55), black);
  return vec4f(back, 1.0);
}
fn embers(hot: f32, crack: f32, far: f32, dark: f32) -> f32 {
  let heat = hot * mix(crack, mix(0.02, 0.09, dark), far);
  return (heat * heat * 2.2 + heat * 0.5) * mix(0.45, 1.0, dark);
}
@fragment fn fsAlight(in: Burn) -> @location(0) vec4f {
  let n = heap(in.at / 9.0); let f = heap(in.at / 2.6 + 0.17);
  let far = smoothstep(0.012, 0.09, fwidth(in.at.x) + fwidth(in.at.y));
  let breath = heap(in.at / 31.0 + ours.time * vec2f(0.011, 0.007)).b;
  let hot = smoothstep(0.36, 0.62, in.gone.y + (n.r - 0.5) * 0.8) * smoothstep(0.38, 0.6, breath);
  let crack = smoothstep(0.03, 0.004, abs(f.a - 0.5)) + smoothstep(0.7, 0.8, f.r) * 0.35;
  return vec4f(vec3f(1.0, 0.13, 0.012) * embers(hot, crack, far, ours.dark) * frame.exposure, 0.0);
}

struct Afloat { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) world: vec3f, @location(2) @interpolate(flat) sun: vec2f };
@vertex fn vsAfloat(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> Afloat {
  var out: Afloat;
  let boat = laid.boats[k * 2u]; let leans = laid.boats[k * 2u + 1u].xy;
  let c = vec2f(select(-1.0, 1.0, (v & 1u) == 1u), select(-1.0, 1.0, v > 1u && v != 3u)) * vec2f(${ROUND_BOAT.map((v) => v.toFixed(1)).join(', ')});
  let to = vec2f(cos(boat.w), sin(boat.w));
  let off = vec2f(c.x * to.x - c.y * to.y, c.x * to.y + c.y * to.x);
  out.world = vec3f(boat.xy + off, boat.z + dot(leans, off));
  out.pos = frame.viewProj * vec4f(out.world, 1.0);
  out.at = c;
  let l = frame.sunDir.xy / max(frame.sunDir.z, 0.3);
  out.sun = vec2f(l.x * to.x + l.y * to.y, l.y * to.x - l.x * to.y);
  return out;
}
fn outOf(p: vec2f) -> f32 {
  let r = select(0.3, 1.0, p.x > 0.0);
  let q = abs(p - vec2f(-0.22, 0.0)) - vec2f(2.24, 1.14) + r;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}
@fragment fn fsAfloat(in: Afloat) -> @location(0) vec4f {
  let out = outOf(in.at);
  let n = heap(in.world.xy / 5.0 + ours.time * vec2f(0.012, -0.008)); let f = heap(in.world.xy / 2.1 - ours.time * vec2f(0.02, 0.013));
  let near = exp(-pow(max(out, 0.0) / 0.2, 1.4));
  let round_ = exp(-max(out, 0.0) / 0.62) * 0.4;
  let shade = smoothstep(0.35, -0.35, outOf(in.at + in.sun * 0.5)) * 0.34;
  let dark = 1.0 - (1.0 - near * 0.78) * (1.0 - round_) * (1.0 - shade);
  let lap = 0.13 + 0.05 * sin(ours.time * 1.7 + in.at.x * 1.1 + in.at.y * 1.7) + (n.r - 0.5) * 0.25;
  let lip = smoothstep(0.12, 0.0, abs(out - lap)) * smoothstep(0.4, 0.68, f.r * 0.55 + n.g * 0.45) * (0.55 + 0.9 * f.a);
  let trail = smoothstep(0.6, 0.72, f.g) * smoothstep(0.9, 0.2, out) * smoothstep(0.02, 0.2, out) * 0.35;
  let froth = clamp(lip * 0.62 + trail, 0.0, 0.75);
  let ends = smoothstep(${ROUND_BOAT[0].toFixed(1)}, ${(ROUND_BOAT[0] - 0.9).toFixed(1)}, abs(in.at.x)) * smoothstep(${ROUND_BOAT[1].toFixed(1)}, ${(ROUND_BOAT[1] - 0.9).toFixed(1)}, abs(in.at.y))
    * smoothstep(420.0, 160.0, length(frame.camPos - in.world));
  let light = frame.sunColour * max(frame.sunDir.z, 0.0) * 0.318 + textureSampleLevel(envSpecular, samp, vec3f(0.0, 0.0, 1.0), frame.maxLod).rgb * frame.ambient;
  let cover = (1.0 - (1.0 - dark) * (1.0 - froth)) * ends;
  return vec4f(light * 0.62 * froth * ends * frame.exposure, cover);
}
`;

/** What the renderer asks of its grass, as far as it is wanted here. */
interface Grassy {
  draw(pass: GPURenderPassEncoder, scene: GPUBindGroup, ...rest: unknown[]): void;
}
interface Sheet {
  buffers: GPUBuffer[];
  indices: GPUBuffer;
  count: number;
}

export class LaidPass {
  /** Resolved once its shaders are in. */
  readonly ready: Promise<void>;
  private readonly buffer: GPUBuffer;
  private readonly bind: GPUBindGroup;
  private readonly data = new Float32Array(FLOATS);
  private readonly ours: GPUBindGroupLayout;
  private laid: Laid | undefined;
  private marks: Sheet | undefined;
  private burnt: Sheet | undefined;
  private stain?: GPURenderPipeline;
  private burn?: GPURenderPipeline;
  private alight?: GPURenderPipeline;
  private wet?: GPURenderPipeline;

  constructor(
    private readonly device: GPUDevice,
    private readonly renderer: GameRenderer,
  ) {
    this.ours = device.createBindGroupLayout({
      label: 'laid',
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      ],
    });
    this.buffer = device.createBuffer({
      label: 'laid',
      size: FLOATS * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.bind = device.createBindGroup({
      label: 'laid',
      layout: this.ours,
      entries: [{ binding: 0, resource: { buffer: this.buffer } }],
    });
    this.ready = this.build();
  }

  private async build(): Promise<void> {
    const { device } = this;
    const module = device.createShaderModule({ label: 'laid', code: LAID_WGSL });
    const layout = device.createPipelineLayout({
      label: 'laid',
      bindGroupLayouts: [within(this.renderer).sceneLayout, this.ours],
    });
    /** Nothing of ours in the fourth channel, whatever is done to the colour. */
    const pipeline = (
      name: string,
      buffers: GPUVertexBufferLayout[],
      srcFactor: GPUBlendFactor,
      dstFactor: GPUBlendFactor,
      vs = name,
    ) =>
      device.createRenderPipelineAsync({
        label: `laid ${name}`,
        layout,
        vertex: { module, entryPoint: `vs${vs}`, buffers },
        fragment: {
          module,
          entryPoint: `fs${name}`,
          targets: [
            {
              format: 'rgba16float',
              blend: {
                color: { srcFactor, dstFactor, operation: 'add' },
                alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' },
              },
            },
          ],
        },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        // a little toward the eye, so that what lies flat on a thing never fights with it for the same place, however far off
        depthStencil: {
          format: 'depth24plus',
          depthWriteEnabled: false,
          depthCompare: 'less-equal',
          depthBias: -4,
          depthBiasSlopeScale: -1,
        },
      });
    const marks: GPUVertexBufferLayout[] = [
      {
        arrayStride: MARK_FLOATS * 4,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x2' },
          { shaderLocation: 2, offset: 20, format: 'float32x2' },
        ],
      },
    ];
    const ground: GPUVertexBufferLayout[] = [
      { arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] },
      { arrayStride: 4, attributes: [{ shaderLocation: 1, offset: 0, format: 'uint8x4' }] },
      { arrayStride: 4, attributes: [{ shaderLocation: 2, offset: 0, format: 'unorm8x4' }] },
    ];
    [this.stain, this.burn, this.alight, this.wet] = await Promise.all([
      pipeline('Mark', marks, 'zero', 'src'),
      pipeline('Burnt', ground, 'zero', 'src', 'Burn'),
      pipeline('Alight', ground, 'one', 'one', 'Burn'),
      pipeline('Afloat', [], 'one', 'one-minus-src-alpha'),
    ]);
  }

  /** What there is to lay, handed over once, when the scene is made. */
  lay(laid: Laid): void {
    this.laid = laid;
    const buffer = (label: string, from: Float32Array | Uint32Array | Uint8Array, usage: number): GPUBuffer => {
      const made = this.device.createBuffer({
        label: `laid ${label}`,
        size: from.byteLength,
        usage: usage | GPUBufferUsage.COPY_DST,
      });
      this.device.queue.writeBuffer(made, 0, from as Float32Array<ArrayBuffer>);
      return made;
    };
    const { corners, indices } = marksOf(laid.marks);
    if (indices.length > 0)
      this.marks = {
        buffers: [buffer('marks', corners, GPUBufferUsage.VERTEX)],
        indices: buffer('marks, faces', indices, GPUBufferUsage.INDEX),
        count: indices.length,
      };
    const { burnt } = laid;
    if (burnt && burnt.indices.length > 0)
      this.burnt = {
        buffers: [burnt.positions, burnt.whose, burnt.say].map((a, k) =>
          buffer(`burnt ${k}`, a, GPUBufferUsage.VERTEX),
        ),
        indices: buffer('burnt, faces', burnt.indices, GPUBufferUsage.INDEX),
        count: burnt.indices.length,
      };
  }

  /** Put into the renderer's passes: after its grass, or in its place where there is none, and before its smoke. */
  stand(): void {
    const inner = within(this.renderer);
    const cover = inner.grass as Grassy | null | undefined;
    if (cover) {
      const own = cover.draw.bind(cover);
      cover.draw = (pass, scene, ...rest) => {
        own(pass, scene, ...rest);
        this.draw(pass, scene);
      };
    } else
      inner.grass = {
        live: true,
        multisampled: true,
        casts: false,
        grow: () => true,
        drawShadow: () => {},
        draw: (pass: GPURenderPassEncoder, scene: GPUBindGroup) => this.draw(pass, scene),
        multisample: async () => {},
        dispose: () => {},
      };
    const { particles } = this.renderer;
    const own = particles.drawOwn.bind(particles);
    particles.drawOwn = (pass: GPURenderPassEncoder) => {
      if (inner.sceneBind) this.float(pass, inner.sceneBind);
      own(pass);
    };
  }

  /** The frame's, if any of it is otherwise than at the last. */
  write(): void {
    const { laid, data } = this;
    if (!laid?.moved) return;
    laid.moved = false;
    data.set(laid.shows);
    data.set(laid.afloat, PLACES);
    this.device.queue.writeBuffer(this.buffer, 0, data);
  }

  private draw(pass: GPURenderPassEncoder, scene: GPUBindGroup): void {
    const { stain, burn, alight, marks, burnt } = this;
    if (!stain || !burn || !alight) return;
    pass.setBindGroup(0, scene);
    pass.setBindGroup(1, this.bind);
    if (burnt) {
      this.issue(pass, burn, burnt);
      this.issue(pass, alight, burnt);
    }
    if (marks) this.issue(pass, stain, marks);
  }
  private issue(pass: GPURenderPassEncoder, pipeline: GPURenderPipeline, { buffers, indices, count }: Sheet): void {
    pass.setPipeline(pipeline);
    for (let k = 0; k < buffers.length; k++) pass.setVertexBuffer(k, buffers[k]);
    pass.setIndexBuffer(indices, 'uint32');
    pass.drawIndexed(count);
  }

  private float(pass: GPURenderPassEncoder, scene: GPUBindGroup): void {
    const boats = this.laid?.boats ?? 0;
    if (!this.wet || boats === 0) return;
    pass.setBindGroup(0, scene);
    pass.setBindGroup(1, this.bind);
    pass.setPipeline(this.wet);
    pass.draw(6, boats);
  }
}
