/**
 * What of the helicopter is seen through: the glass, the hub's arms and the tail rotor as they are seen turning, and
 * the glare of its lamps. They are truly laid over the picture and not scattered over its pixels, which is the most
 * looked-at thing there is with a screen door's dots on it, so they have a pass of their own among the renderer's.
 *
 * They go in where the renderer draws its smoke: over the finished land, the water and the haze, tested against the
 * depth of it all and leaving none, and before the picture is developed. What is behind the glass is then simply there:
 * the crew, the far door, and the hill past it. Of the glass itself there is little to see but what it gives back
 * (`heli-mirror.ts`), the sun's spark and the dust round its edges.
 *
 * A thing that turns as fast as these do is seen as the share of the time it is in each place, which is what is drawn
 * of it: the hub's arms as a drum, and the tail rotor as a disc with its bands. At rest the hub is the mechanism it is,
 * and is drawn with the rest of the machine (`heli-draw.ts`).
 */
import type { GameRenderer } from 'artshape-render/game/renderer';
import { sceneWith } from 'artshape-render/game/shaders';
import type { Mesh } from 'artshape-render/mesh/types';
import { HELICOPTER } from './helicopter';
import { HELI_LAMPS, lampAt } from './heli-lamps';
import { BLUR, TAIL_BLADE } from './heli-lines';
import { drum, glass, tailDisc } from './heli-mesh';
import { HELI_MIRROR } from './heli-mirror';
import { GROUND_BINDINGS, ON_THINGS } from './matter/clouds';
import { OURS, oursWGSL } from './ours';
import { within } from './within';

const { tailRotorAt, tailRotorRadius } = HELICOPTER.size;
const N = HELI_LAMPS.length;

/** What a corner is of, which its shader goes by. */
const KIND = { clear: 0, smoked: 1, hub: 2, tail: 3 } as const;

/**
 * What is written for a frame: the body's matrix; the tail's angle, how far it turns while a shutter is open, whether
 * the hub blurs, and how dark it is; and each lamp's light.
 */
const FLOATS = 16 + 4 + N * 4;

const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : v.toFixed(5));
const rgb = (c: readonly number[]) => `vec3f(${c.map(f).join(', ')})`;

const STAGE = /* wgsl */ `
struct Heli { body: mat4x4f, tail: f32, swept: f32, hub: f32, dark: f32, lamps: array<vec4f, ${N}> };
@group(1) @binding(0) var<uniform> heli: Heli;
struct Seen {
  @builtin(position) pos: vec4f,
  @location(0) world: vec3f, @location(1) normal: vec3f, @location(2) local: vec3f, @location(3) told: vec3f,
};
/** What the lamps about throw on a thin thing at a place, whichever way it faces. */
fn lampsOn(w: vec3f) -> vec3f {
  var sum = vec3f(0.0);
  for (var i = 0u; i < u32(frame.lightCount); i++) {
    let p = points[i]; let to = p.position - w; let d2 = dot(to, to);
    if (d2 > p.radius * p.radius) { continue; }
    let reach = 1.0 - d2 / (p.radius * p.radius); let half = max(frame.falloffHalf, 1e-6);
    sum += p.colour * p.intensity * 0.5 * reach * reach / (1.0 + d2 / (half * half)) * smoothstep(p.cosOuter, p.cosInner, dot(-to * inverseSqrt(max(d2, 1e-6)), p.direction));
  }
  return sum;
}
@vertex fn vsBody(@location(0) position: vec3f, @location(1) normal: vec3f, @location(2) told: vec3f) -> Seen {
  var out: Seen;
  let world = heli.body * vec4f(position, 1.0);
  out.pos = frame.viewProj * world;
  out.world = world.xyz; out.normal = (heli.body * vec4f(normal, 0.0)).xyz; out.local = position; out.told = told;
  // the hub's drum is put away with the hub at rest
  if (told.z > 1.5 && told.z < 2.5 && heli.hub < 0.5) { out.pos = vec4f(0.0, 0.0, 2.0, 1.0); }
  return out;
}
const AT = array<vec3f, ${N}>(${HELI_LAMPS.map((l) => rgb(l.at)).join(', ')});
const WAY = array<vec3f, ${N}>(${HELI_LAMPS.map((l) => rgb(l.way)).join(', ')});
struct Glare { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) light: vec3f };
@vertex fn vsGlare(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> Glare {
  var out: Glare;
  let lamp = heli.lamps[k];
  let c = vec2f(select(-1.0, 1.0, (v & 1u) == 1u), select(-1.0, 1.0, v > 1u && v != 3u));
  let at = (heli.body * vec4f(AT[k], 1.0)).xyz;
  let v0 = frame.camPos - at; let far = length(v0); let to = v0 / far;
  let right = normalize(vec3f(-to.y, to.x, 0.0) + vec3f(1e-5, 0.0, 0.0)); let up = cross(to, right);
  // a lens looks one way, and throws its glare that way the most
  let facing = clamp(dot(to, (heli.body * vec4f(WAY[k], 0.0)).xyz) * 0.75 + 0.45, 0.0, 1.0);
  // never less than a pixel or two of it, however far off, or a machine by night is not to be found
  let wide = max(lamp.w, far * 0.004) * step(1e-4, lamp.w);
  // before its own lens, and a little over it
  out.pos = frame.viewProj * vec4f(at + to * 0.12 + (right * c.x + up * c.y) * wide, 1.0);
  out.at = c; out.light = lamp.xyz * facing;
  return out;
}
`;

const FRAGMENTS = /* wgsl */ `
fn sunOn(w: vec3f) -> f32 {
  if (shadows.sunParams.z < 0.5) { return 1.0; }
  let sp = shadows.sun * vec4f(w, 1.0); let uv = vec2f(sp.x, -sp.y) * 0.5 + 0.5;
  return textureSampleCompareLevel(sunShadow, cmp, uv, sp.z - shadows.sunParams.y * 2.0);
}
@fragment fn fsGlass(in: Seen) -> @location(0) vec4f {
  let v = normalize(frame.camPos - in.world);
  var n = normalize(in.normal);
  let inside = dot(n, v) < 0.0;
  if (inside) { n = -n; }
  let ndv = max(dot(n, v), 1e-3); let r = reflect(-v, n);
  // both faces of it, and the bow in a moulded sheet, by which what it gives back is never quite straight
  let back = 0.075 + 0.925 * pow(1.0 - ndv, 5.0);
  var light = heliMirror(r, in.world, 0.03) * back * select(1.0, 0.45, inside);
  let l = normalize(frame.sunDir);
  let sun = frame.sunColour * sunOn(in.world + n * 0.15) * mtSun(in.world, l, ours.time);
  if (!inside) { let a = 0.09 * 0.09; light += sun * min(ggx(n, v, l, ndv, a * a, a * 0.5), 60.0) * max(dot(n, l), 0.0) * 0.06; }
  // dust, that the wipers and a cloth do not reach the edges of, and seen where the light falls on it
  let e = length(in.told.xy);
  let dust = (smoothstep(0.72, 1.0, e) * 0.1 + 0.012) * (0.6 + 0.8 * mtBroad(in.local.xz * 0.31 + in.local.y * 0.17, 0.0).a);
  light += vec3f(0.55, 0.5, 0.42) * dust * (sun * DIFFUSE * max(dot(n, l), 0.0) * 1.6 + textureSampleLevel(envSpecular, samp, n, frame.maxLod).rgb * frame.ambient + lampsOn(in.world) * DIFFUSE);
  // clear in the doors and the screens, and smoked in the roof and the chin
  let through = select(0.84, 0.42, in.told.z > 0.5) * (1.0 - back) * (1.0 - dust);
  return vec4f(finite(light * frame.exposure), 1.0 - through);
}
/** The share of the time a place a round from a blade's middle was under it, the blade so wide in angle having come through swept to there. */
fn under(a: f32, wide: f32, swept: f32) -> f32 {
  return max(0.0, min(swept, wide * 0.5 - a) - max(0.0, -wide * 0.5 - a)) / swept;
}
@fragment fn fsBlur(in: Seen) -> @location(0) vec4f {
  let v = normalize(frame.camPos - in.world);
  var n = normalize(in.normal); if (dot(n, v) < 0.0) { n = -n; }
  let l = normalize(frame.sunDir);
  let sun = frame.sunColour * sunOn(in.world + l * 0.2) * mtSun(in.world, l, ours.time);
  var share = in.told.x; var paint = vec3f(in.told.y);
  var shine = 0.04;
  if (in.told.z > 2.5) {
    let p = vec2f(in.local.x - ${f(tailRotorAt[0])}, ${f(tailRotorAt[2])} - in.local.z) / ${f(tailRotorRadius)};
    let r = length(p); let gap = 6.2831853 / ${f(TAIL_BLADE.count)}; let wide = ${f(TAIL_BLADE.chord / tailRotorRadius)} / max(r, 0.05);
    let a = (fract((atan2(p.y, p.x) - heli.tail) / gap + 0.5) - 0.5) * gap;
    share = 0.0;
    for (var k = -1; k <= 2; k++) { share += under(a - f32(k) * gap, wide, heli.swept); }
    // it goes round more than once while an eye takes it in, so most of it is the disc all round
    share = mix(share, wide / gap, 0.7) * smoothstep(${f(TAIL_BLADE.root / tailRotorRadius)} - 0.05, ${f(TAIL_BLADE.root / tailRotorRadius)} + 0.05, r) * (1.0 - smoothstep(0.975, 1.0, r));
    paint = ${rgb(TAIL_BLADE.black)};
${TAIL_BLADE.bands.map((b) => `    paint = mix(paint, ${rgb(b.colour)}, smoothstep(-0.008, 0.008, r - ${f(1 - b.from / tailRotorRadius)}));`).join('\n')}
    // the bands are thin and bright and are hardly there to be seen, or they are a ring hung on the tail
    share = clamp(share * 1.4, 0.0, 0.9) * (1.0 - 0.55 * smoothstep(-0.008, 0.008, r - ${f(1 - Math.max(...TAIL_BLADE.bands.map((b) => b.from)) / tailRotorRadius)}));
  } else { shine = 0.25; }
  let h = normalize(l + v);
  let light = paint * (sun * DIFFUSE * abs(dot(n, l)) + textureSampleLevel(envSpecular, samp, n, frame.maxLod).rgb * frame.ambient + lampsOn(in.world) * DIFFUSE)
    // the sheen where its faces, tilted this way and that, come round to the sun
    + sun * shine * pow(abs(dot(n, h)), 24.0) * 0.35;
  return vec4f(finite(light * frame.exposure) * share, share);
}
@fragment fn fsGlare(in: Glare) -> @location(0) vec4f {
  let r = length(in.at);
  if (r > 1.0) { discard; }
  // a hot middle, a soft round of light about it, and the thin rays a lens and an eye put on a bright point
  let rays = pow(max(0.0, 1.0 - abs(in.at.x * in.at.y) * 60.0 * (0.2 + r)), 3.0) * (1.0 - r) * 0.1;
  let soft = (1.0 - r) * (1.0 - r);
  return vec4f(in.light * (exp(-r * r * 260.0) * 6.0 + exp(-r * r * 26.0) * 0.5 + soft * soft * 0.1 + rays * soft), 0.0);
}
`;

/**
 * Its shader, for the layout the renderer's scene is drawn with: made of the renderer's own words for the light, the
 * clouds and ours.
 */
export function throughSource(): string {
  const whole = sceneWith(STAGE, { matte: true });
  const end = whole.indexOf('@fragment fn fsMain(');
  if (end < 0) throw new Error('the glass: the renderer’s shader does not end as it did');
  return (
    whole
      .slice(0, end)
      .replace(STAGE, () => `${GROUND_BINDINGS}${oursWGSL(OURS.scene)}${ON_THINGS}${HELI_MIRROR}${STAGE}`) + FRAGMENTS
  );
}

/** Where the helicopter is and how fast its rotors go. */
interface Turning {
  readonly tailRotor: number;
  readonly rotorSpeed: number;
}
interface Part {
  readonly vertices: GPUBuffer;
  readonly indices: GPUBuffer;
  readonly count: number;
}

export class HeliThrough {
  /** Resolved once its shaders are in. */
  readonly ready: Promise<void>;
  private readonly data = new Float32Array(FLOATS);
  private readonly buffer: GPUBuffer;
  private readonly bind: GPUBindGroup;
  private readonly glass: Part;
  private readonly blurs: Part;
  /** The far side of the glass, what turns, the near side of the glass, and the lamps, in the order they are laid. */
  private far?: GPURenderPipeline;
  private blur?: GPURenderPipeline;
  private near?: GPURenderPipeline;
  private glare?: GPURenderPipeline;

  /** Put into `renderer`, where it draws its smoke. */
  constructor(
    private readonly device: GPUDevice,
    renderer: GameRenderer,
  ) {
    const inner = within(renderer);
    const layout = device.createBindGroupLayout({
      label: 'helicopter through',
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
          buffer: { type: 'uniform' },
        },
      ],
    });
    this.buffer = device.createBuffer({
      label: 'helicopter through',
      size: FLOATS * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.bind = device.createBindGroup({
      label: 'helicopter through',
      layout,
      entries: [{ binding: 0, resource: { buffer: this.buffer } }],
    });
    const { clear, smoked } = glass();
    this.glass = this.part([
      [clear, KIND.clear],
      [smoked, KIND.smoked],
    ]);
    this.blurs = this.part([
      [drum(), KIND.hub],
      [tailDisc(), KIND.tail],
    ]);
    this.ready = this.build(inner.sceneLayout, layout);
    const { particles } = renderer;
    // it is asked for its pass whether it has any smoke to draw or not
    Object.defineProperty(particles, 'drawing', { get: () => true });
    const own = particles.drawOwn.bind(particles);
    particles.drawOwn = (pass: GPURenderPassEncoder) => {
      if (inner.sceneBind) this.draw(pass, inner.sceneBind);
      own(pass);
    };
  }

  /** Meshes on the GPU as one, nine floats a corner: its place, its facing, what its uvs tell, and what it is of. */
  private part(meshes: readonly (readonly [mesh: Mesh, kind: number])[]): Part {
    const corners = meshes.reduce((n, [m]) => n + m.positions.length / 3, 0);
    const data = new Float32Array(corners * 9),
      indices = new Uint32Array(meshes.reduce((n, [m]) => n + m.indices.length, 0));
    let at = 0,
      face = 0;
    for (const [{ positions, normals, uvs, indices: own }, kind] of meshes) {
      indices.set(
        own.map((v) => v + at),
        face,
      );
      face += own.length;
      for (let v = 0; v < positions.length / 3; v++, at++) {
        data.set(positions.subarray(v * 3, v * 3 + 3), at * 9);
        data.set(normals.subarray(v * 3, v * 3 + 3), at * 9 + 3);
        data.set([uvs[v * 2], uvs[v * 2 + 1], kind], at * 9 + 6);
      }
    }
    const buffer = (label: string, from: Float32Array | Uint32Array, usage: number) => {
      const made = this.device.createBuffer({
        label: `helicopter ${label}`,
        size: from.byteLength,
        usage: usage | GPUBufferUsage.COPY_DST,
      });
      this.device.queue.writeBuffer(made, 0, from as Float32Array<ArrayBuffer>);
      return made;
    };
    return {
      vertices: buffer('through', data, GPUBufferUsage.VERTEX),
      indices: buffer('through, faces', indices, GPUBufferUsage.INDEX),
      count: indices.length,
    };
  }

  private async build(scene: GPUBindGroupLayout, own: GPUBindGroupLayout): Promise<void> {
    const { device } = this;
    const module = device.createShaderModule({ label: 'helicopter through', code: throughSource() });
    const layout = device.createPipelineLayout({ label: 'helicopter through', bindGroupLayouts: [scene, own] });
    const corners: GPUVertexBufferLayout[] = [
      {
        arrayStride: 36,
        attributes: [0, 1, 2].map((k) => ({ shaderLocation: k, offset: k * 12, format: 'float32x3' as const })),
      },
    ];
    const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' } as const;
    const pipeline = (name: string, vs: string, fs: string, cullMode: GPUCullMode) =>
      device.createRenderPipelineAsync({
        label: `helicopter ${name}`,
        layout,
        vertex: { module, entryPoint: vs, buffers: vs === 'vsBody' ? corners : [] },
        fragment: {
          module,
          entryPoint: fs,
          targets: [{ format: 'rgba16float', blend: { color: over, alpha: over } }],
        },
        primitive: { topology: 'triangle-list', cullMode },
        depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal' },
      });
    [this.far, this.blur, this.near, this.glare] = await Promise.all([
      pipeline('glass, far', 'vsBody', 'fsGlass', 'front'),
      pipeline('blur', 'vsBody', 'fsBlur', 'none'),
      pipeline('glass, near', 'vsBody', 'fsGlass', 'back'),
      pipeline('glare', 'vsGlare', 'fsGlare', 'none'),
    ]);
  }

  /**
   * The frame's: the helicopter's matrix as it is drawn, `body`, how its rotors turn, and its lamps at game time `t`,
   * so `dark` and with so much of its beam on. Makes nothing.
   */
  write(body: Float32Array, h: Turning, t: number, dark: number, beam: number): void {
    const { data } = this;
    data.set(body);
    data[16] = h.tailRotor;
    data[17] = Math.min(1.6, Math.max(0.02, (h.rotorSpeed / 60) * BLUR.open * HELICOPTER.tailRotorRatio));
    data[18] = h.rotorSpeed > BLUR.from ? 1 : 0;
    data[19] = dark;
    for (let k = 0; k < N; k++) {
      const { colour, glare } = HELI_LAMPS[k];
      const on = lampAt(k, t, beam);
      // by day there is no more to it than a point, and the eye opens to it as the light goes
      const bright = on * (0.1 + 0.9 * dark);
      const o = 20 + k * 4;
      data[o] = colour[0] * bright;
      data[o + 1] = colour[1] * bright;
      data[o + 2] = colour[2] * bright;
      data[o + 3] = on > 0.01 ? glare * (0.2 + 0.8 * dark) : 0;
    }
    this.device.queue.writeBuffer(this.buffer, 0, data);
  }

  private draw(pass: GPURenderPassEncoder, scene: GPUBindGroup): void {
    const { far, blur, near, glare } = this;
    if (!far || !blur || !near || !glare) return;
    pass.setBindGroup(0, scene);
    pass.setBindGroup(1, this.bind);
    this.issue(pass, far, this.glass);
    this.issue(pass, blur, this.blurs);
    this.issue(pass, near, this.glass);
    pass.setPipeline(glare);
    pass.draw(6, N);
  }

  private issue(pass: GPURenderPassEncoder, pipeline: GPURenderPipeline, part: Part): void {
    pass.setPipeline(pipeline);
    pass.setVertexBuffer(0, part.vertices);
    pass.setIndexBuffer(part.indices, 'uint32');
    pass.drawIndexed(part.count);
  }
}
