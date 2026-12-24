/**
 * The glow round what is too bright for the picture: a lamp's, a fire's, the sun's on wet paint. An eye and a lens both scatter a little of such a light, most of it
 * close by and some of it a long way off, and it is by that glow that a white dot is known for a lamp.
 *
 * The renderer has one of its own, which ends dead some thirty pixels out. That is kept as the innermost, and the rest are made from it: halved in size again and again, each
 * so far out as the last twice over, and then laid back one on another from the widest in, so that the glow falls away as it goes out and has no edge anywhere. They are
 * drawn among the renderer's own passes, before the one that lays the glow on the picture, into the very texture that reads: a picture has the glow of its own lamps and
 * not of those of a frame ago.
 */
import type { GameRenderer } from 'artshape-render/game/renderer';
import { swap } from './splices';
import { asPassBegins, type Encoder } from './passes';
import { within } from './within';

/** How many there are past the renderer's own, and how much of the glow at each size is what comes from the sizes wider than that. */
export const BLOOM = { sizes: 4, wider: 0.62 } as const;
/**
 * The most a place may be, for the glow it throws, in whites. A spark of the sun on wet paint is some hundreds, and what it threw was still a white where the renderer's
 * own glow is cut off, square: a pale box beside the rotor.
 */
const MOST = 9;

/** The share of all the glow there is at each size, from the renderer's own out. */
export const shares = (): number[] =>
  Array.from({ length: BLOOM.sizes + 1 }, (_, k) => BLOOM.wider ** k * (k < BLOOM.sizes ? 1 - BLOOM.wider : 1));

/** The renderer's shader that finds what is bright, with each of its four reads held to that. */
export function heldGlow(code: string): string {
  const read = (x: string, y: string) => `finite(textureSample(src, samp, in.uv + vec2f(${x}, ${y}) * t).rgb)`;
  for (const [x, y] of [['-1.0', '-1.0'], ['1.0', '-1.0'], ['-1.0', '1.0'], ['1.0', '1.0']]) code = swap(code, read(x, y), `held(${read(x, y)})`); // prettier-ignore
  return swap(
    code,
    '@fragment fn fsMain',
    `fn held(c: vec3f) -> vec3f { return c * min(1.0, ${MOST.toFixed(1)} / max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 1e-4)); }\n@fragment fn fsMain`,
  );
}

/**
 * Half the size, by five fours of reads laid over each other, or what is small and bright would come and go as it passed from one of these texels to the next; and twice the size,
 * spread by a texel as it goes.
 */
const WGSL = /* wgsl */ `
@group(0) @binding(0) var had: texture_2d<f32>;
@group(0) @binding(1) var smooth1: sampler;
@vertex fn vsMain(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
fn at(uv: vec2f, x: f32, y: f32) -> vec3f { return textureSampleLevel(had, smooth1, uv + vec2f(x, y) / vec2f(textureDimensions(had)), 0.0).rgb; }
@fragment fn halve(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy * 2.0 / vec2f(textureDimensions(had));
  var c = at(uv, 0.0, 0.0) * 0.125;
  c += (at(uv, -1.0, -1.0) + at(uv, 1.0, -1.0) + at(uv, -1.0, 1.0) + at(uv, 1.0, 1.0)) * 0.125;
  c += (at(uv, -2.0, 0.0) + at(uv, 2.0, 0.0) + at(uv, 0.0, -2.0) + at(uv, 0.0, 2.0)) * 0.0625;
  c += (at(uv, -2.0, -2.0) + at(uv, 2.0, -2.0) + at(uv, -2.0, 2.0) + at(uv, 2.0, 2.0)) * 0.03125;
  return vec4f(c, 1.0);
}
@fragment fn spread(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy * 0.5 / vec2f(textureDimensions(had));
  var c = at(uv, 0.0, 0.0) * 0.25;
  c += (at(uv, -1.0, 0.0) + at(uv, 1.0, 0.0) + at(uv, 0.0, -1.0) + at(uv, 0.0, 1.0)) * 0.125;
  c += (at(uv, -1.0, -1.0) + at(uv, 1.0, -1.0) + at(uv, -1.0, 1.0) + at(uv, 1.0, 1.0)) * 0.0625;
  return vec4f(c, 1.0);
}
`;

const FORMAT: GPUTextureFormat = 'rgba16float';

/** One of its passes: into what, and out of what. */
interface Step {
  readonly into: GPURenderPassDescriptor;
  readonly from: GPUBindGroup;
}

export class Bloom {
  /** Whether the glow goes as far as it does, or no further than the renderer's own. */
  wide = true;
  /** Its shaders in. */
  readonly ready: Promise<void>;
  private pipes: { halve: GPURenderPipeline; spread: GPURenderPipeline } | null = null;
  private readonly sampler: GPUSampler;
  private readonly layout: GPUBindGroupLayout;
  /** The renderer's own glow as it was when the rest were made, for its size; and they, and the passes that draw them. */
  private own: GPUTexture | null = null;
  private sizes: GPUTexture[] = [];
  private down: Step[] = [];
  private up: Step[] = [];
  private readonly mixed = { r: BLOOM.wider, g: BLOOM.wider, b: BLOOM.wider, a: BLOOM.wider };

  /** Among the passes of `renderer`, whose `device` is told to call it at its place in a frame. */
  constructor(
    private readonly device: GPUDevice,
    renderer: GameRenderer,
  ) {
    this.sampler = device.createSampler({ label: 'bloom', magFilter: 'linear', minFilter: 'linear' });
    this.layout = device.createBindGroupLayout({
      label: 'bloom',
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    });
    const module = device.createShaderModule({ label: 'bloom', code: WGSL });
    const layout = device.createPipelineLayout({ label: 'bloom', bindGroupLayouts: [this.layout] });
    // each size keeps its own share, and has the rest of what is wider laid on it
    const mix: GPUBlendComponent = { operation: 'add', srcFactor: 'constant', dstFactor: 'one-minus-constant' };
    const pipe = (entryPoint: string, blend?: GPUBlendState) =>
      device.createRenderPipelineAsync({
        label: `bloom ${entryPoint}`,
        layout,
        vertex: { module, entryPoint: 'vsMain' },
        fragment: { module, entryPoint, targets: [{ format: FORMAT, blend }] },
      });
    this.ready = Promise.all([pipe('halve'), pipe('spread', { color: mix, alpha: mix })]).then(([halve, spread]) => {
      this.pipes = { halve, spread };
    });
    const own = within(renderer);
    asPassBegins(device, 'game composite', (encoder) => {
      if (this.wide && own.bloomA) this.draw(encoder, own.bloomA);
    });
  }

  /** The rest of the glow laid into `own`, the renderer's, as the last frame left it. */
  draw(encoder: Encoder, own: GPUTexture): void {
    const { pipes } = this;
    if (!pipes) return;
    if (own !== this.own) this.fit(own);
    for (let k = 0; k < this.down.length; k++) this.pass(encoder, this.down[k], pipes.halve);
    for (let k = 0; k < this.up.length; k++) this.pass(encoder, this.up[k], pipes.spread);
  }

  private pass(encoder: Encoder, { into, from }: Step, pipe: GPURenderPipeline): void {
    const pass = encoder.plain(into);
    pass.setPipeline(pipe);
    pass.setBindGroup(0, from);
    pass.setBlendConstant(this.mixed);
    pass.draw(3);
    pass.end();
  }

  /** The sizes made for one so big, and all that is wanted to draw them. */
  private fit(own: GPUTexture): void {
    const { device } = this;
    for (const t of this.sizes) t.destroy();
    this.own = own;
    this.sizes = Array.from({ length: BLOOM.sizes }, (_, k) =>
      device.createTexture({
        label: `bloom ${k + 1}`,
        size: [Math.max(1, Math.ceil(own.width / 2 ** (k + 1))), Math.max(1, Math.ceil(own.height / 2 ** (k + 1)))],
        format: FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    const all = [own, ...this.sizes];
    const step = (from: number, into: number, loadOp: GPULoadOp): Step => ({
      into: { label: 'bloom', colorAttachments: [{ view: all[into].createView(), loadOp, storeOp: 'store' }] },
      from: device.createBindGroup({
        label: 'bloom',
        layout: this.layout,
        entries: [
          { binding: 0, resource: all[from].createView() },
          { binding: 1, resource: this.sampler },
        ],
      }),
    });
    this.down = this.sizes.map((_, k) => step(k, k + 1, 'clear'));
    this.up = this.sizes.map((_, k) => step(BLOOM.sizes - k, BLOOM.sizes - k - 1, 'load'));
  }
}
