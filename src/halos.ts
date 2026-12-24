/**
 * The glare round each of the island's lamps, in the lamp's own colour: what an eye has round a small bright light by night, and the most of what a player sees of one. A
 * bulb as bright as it should be is white whatever its colour, and as few pixels across as it is from any way off it could be a star; it is the glare that says that this one is
 * green and stands on a pad, and that one red and on a tower.
 *
 * It is a disc that faces the eye, no smaller than a few pixels, that only adds to what is behind it. All there is to know of a lamp is told once, where it is, its colour and how
 * dark it is when it comes on, and how far on it is is worked out as it is drawn, so nothing is written for a frame. They go in where the helicopter's own lamps do
 * (`heli-through.ts`), after the land and the haze and before the picture is developed. By day they are not drawn at all.
 */
import type { GameRenderer } from 'artshape-render/game/renderer';
import { sceneWith } from 'artshape-render/game/shaders';
import { LAMPS, type Bulb, type LampKind } from './lamps';
import { OURS, oursWGSL } from './ours';
import { swap } from './splices';
import { within } from './within';

/** What each sort's glare is: its colour, as light, and how far it reaches from the lamp, in metres. */
export const GLARE: Readonly<Record<LampKind, { colour: readonly [number, number, number]; wide: number }>> = {
  pad: { colour: [0.03, 0.62, 0.12], wide: 0.75 },
  lantern: { colour: [0.72, 0.36, 0.1], wide: 0.9 },
  warning: { colour: [1.7, 0.03, 0.015], wide: 2.6 },
};
/** The glare of those round the pad that is wanted, which are amber (`props/parcels.ts`): by night it is all that tells that pad from the rest, once the beacon over it is out. */
export const WANTED = { colour: [0.8, 0.3, 0.03], wide: 1.2 } as const;
/** It is never drawn smaller than this share of how far off it is, some six pixels, and is gone in the haze by so many metres. */
const LEAST = 0.0052;
const LOST = 1500;

/** Floats a lamp: where it is and how far its glare reaches, its colour, and how dark it is when it comes on. */
const FLOATS = 8;

/** A lamp's eight, for each there is. */
export function told(bulbs: readonly Bulb[]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(bulbs.length * FLOATS);
  bulbs.forEach(({ x, y, z, kind, on }, k) => {
    const { colour, wide } = GLARE[kind];
    out.set([x, y, z, wide, ...colour, on], k * FLOATS);
  });
  return out;
}

/** The lamps of `pad`, the first there are being the pads' in their order, told in `all` as they are where it is `wanted`, or as they were: from which float on, and how many. */
export function tellPad(all: Float32Array, pad: number, wanted: boolean): { from: number; floats: number } {
  const { colour, wide } = wanted ? WANTED : GLARE.pad;
  const { count } = LAMPS.pad;
  for (let k = pad * count; k < (pad + 1) * count; k++) {
    all[k * FLOATS + 3] = wide;
    all.set(colour, k * FLOATS + 4);
  }
  return { from: pad * count * FLOATS, floats: count * FLOATS };
}

/**
 * The whole of a glare is as near as its own nearest edge would be, or the ground it stands on cuts it off in a line; and that of a lamp so far off that it is held to a few
 * pixels is the less bright for it. Most of the light is close in, and there is none at the rim.
 */
const STAGE = /* wgsl */ `
struct Halo { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) light: vec3f };
@vertex fn vsHalo(@builtin(vertex_index) v: u32, @location(0) lamp: vec4f, @location(1) told: vec4f) -> Halo {
  var out: Halo;
  let c = vec2f(select(-1.0, 1.0, (v & 1u) == 1u), select(-1.0, 1.0, v > 1u && v != 3u));
  let away = frame.camPos - lamp.xyz; let far = length(away); let to = away / far;
  let on = smoothstep(told.w, told.w + ${LAMPS.dusk.takes.toFixed(3)}, ours.dark);
  let wide = max(lamp.w, far * ${LEAST});
  let right = normalize(vec3f(-to.y, to.x, 0.0) + vec3f(1e-5, 0.0, 0.0)); let up = cross(to, right);
  out.pos = frame.viewProj * vec4f(lamp.xyz + (right * c.x + up * c.y) * wide, 1.0);
  let near = frame.viewProj * vec4f(lamp.xyz + to * min(wide, far * 0.5), 1.0);
  out.pos.z = near.z / near.w * out.pos.w;
  out.at = c; out.light = told.rgb * (on * min(1.0, 0.45 + 0.55 * lamp.w / wide) * exp(-far / ${LOST.toFixed(1)}));
  if (on <= 0.0) { out.pos = vec4f(0.0, 0.0, 2.0, 1.0); }
  return out;
}
`;
const FRAGMENT = /* wgsl */ `
@fragment fn fsHalo(in: Halo) -> @location(0) vec4f {
  let r2 = dot(in.at, in.at);
  if (r2 >= 1.0) { return vec4f(0.0); }
  let falls = 1.0 / (1.0 + r2 * 34.0) - 0.02857;
  return vec4f(finite(in.light * falls * (1.0 - r2) * 1.3), 0.0);
}
`;

export function haloSource(): string {
  const whole = sceneWith(STAGE, { matte: true });
  const head = whole.slice(0, whole.indexOf('@fragment fn fsMain('));
  return swap(head, STAGE, `${oursWGSL(OURS.scene)}${STAGE}`) + FRAGMENT;
}

export class Halos {
  /** Its shader in. */
  readonly ready: Promise<void>;
  /** How dark it is, by which there are any drawn at all. */
  dark = 0;
  private pipeline: GPURenderPipeline | null = null;
  private lamps: GPUBuffer | null = null;
  private count = 0;
  private all: Float32Array<ArrayBuffer> = new Float32Array(0);
  private wanted = -1;

  /** Among what `renderer` draws over its finished land. */
  constructor(
    private readonly device: GPUDevice,
    renderer: GameRenderer,
  ) {
    const inner = within(renderer);
    const module = device.createShaderModule({ label: 'halos', code: haloSource() });
    this.ready = device
      .createRenderPipelineAsync({
        label: 'halos',
        layout: device.createPipelineLayout({ label: 'halos', bindGroupLayouts: [inner.sceneLayout] }),
        vertex: {
          module,
          entryPoint: 'vsHalo',
          buffers: [
            {
              arrayStride: FLOATS * 4,
              stepMode: 'instance',
              attributes: [
                { shaderLocation: 0, offset: 0, format: 'float32x4' },
                { shaderLocation: 1, offset: 16, format: 'float32x4' },
              ],
            },
          ],
        },
        fragment: {
          module,
          entryPoint: 'fsHalo',
          targets: [
            {
              format: 'rgba16float',
              blend: {
                color: { operation: 'add', srcFactor: 'one', dstFactor: 'one' },
                alpha: { operation: 'add', srcFactor: 'zero', dstFactor: 'one' },
              },
            },
          ],
        },
        primitive: { topology: 'triangle-list' },
        depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal' },
      })
      .then((pipeline) => {
        this.pipeline = pipeline;
      });
    const { particles } = renderer;
    const own = particles.drawOwn.bind(particles);
    particles.drawOwn = (pass: GPURenderPassEncoder) => {
      own(pass);
      if (inner.sceneBind) this.draw(pass, inner.sceneBind);
    };
  }

  /** The lamps there are, told once. */
  place(bulbs: readonly Bulb[]): void {
    const data = told(bulbs);
    this.all = data;
    this.lamps = this.device.createBuffer({
      label: 'halos',
      size: data.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(this.lamps, 0, data);
    this.count = bulbs.length;
  }

  /** The pad that is wanted now, or −1, which is told only when it is another than it was. */
  want(pad: number): void {
    if (pad === this.wanted || !this.lamps) return;
    if (this.wanted >= 0) this.write(this.wanted, false);
    if (pad >= 0) this.write(pad, true);
    this.wanted = pad;
  }

  private write(pad: number, wanted: boolean): void {
    const { from, floats } = tellPad(this.all, pad, wanted);
    this.device.queue.writeBuffer(this.lamps!, from * 4, this.all, from, floats);
  }

  private draw(pass: GPURenderPassEncoder, scene: GPUBindGroup): void {
    if (!this.pipeline || !this.lamps || !(this.dark > LAMPS.dusk.first)) return;
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, scene);
    pass.setVertexBuffer(0, this.lamps);
    pass.draw(6, this.count);
  }
}
