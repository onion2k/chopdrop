/**
 * The helicopter's own shadow, from a picture of nothing else: how deep it is as the light sees it, a centimetre to a texel. The sun's map is of
 * the whole country round, fifteen centimetres to one, in which a skid is a row of dashes and a strut is not there; and with some of the machine
 * in that and the rest worked out by itself, it had shadows of three kinds, that did not meet. From this all of it but the blades has one, whose
 * edge is as sharp as it is near what throws it (`matter/rotor-shade.ts`).
 *
 * It is drawn with what the renderer draws its own maps with, of the groups the renderer already has, so there is no shader of ours to wait for.
 */
import type { GameRenderer } from 'artshape-render/game/renderer';
import { CASTS } from './heli-draw';
import { HELICOPTER } from './helicopter';
import { within, type Within } from './within';

/**
 * The ball all of the machine is in, whichever way it is turned: where its middle is, along the helicopter and up from its skids, and how big it
 * is `round`, with a little to spare; and how many texels the picture of it is across.
 */
export const CAST = { ahead: -2.19, up: 1.94, round: 4.95, side: 1024 } as const;

/** Where the ball's middle is from the hub, which is what the light is told of, along the helicopter's up. */
export const CAST_UP = CAST.up - HELICOPTER.size.mastTop;

/**
 * What puts a place in the picture, into `out`: the ball's middle in the middle of it, across it level with the ground, and what is nearer the
 * light in front. `told` is what the light is told of the helicopter (`tellOfHelicopter`), and `sun` the way to the light. The shader has the same
 * in `mtPlace`. Makes nothing.
 */
export function castAlong(out: Float32Array, told: Readonly<Float32Array>, sun: Readonly<ArrayLike<number>>): void {
  const [x, y, z] = [sun[0], sun[1], sun[2]];
  // level, and across the light; and any way at all when it is overhead
  const l = Math.hypot(y + 1e-5, x);
  const rx = (y + 1e-5) / l,
    ry = -x / l;
  row(out, 0, told, rx / CAST.round, ry / CAST.round, 0, 0);
  row(out, 1, told, (-z * ry) / CAST.round, (z * rx) / CAST.round, (x * ry - y * rx) / CAST.round, 0);
  row(out, 2, told, -x / (2 * CAST.round), -y / (2 * CAST.round), -z / (2 * CAST.round), 0.5);
  out[3] = out[7] = out[11] = 0;
  out[15] = 1;
}
/** One row of a matrix kept a column after another, which has the ball's middle at `at`. */
function row(
  out: Float32Array,
  k: number,
  told: Readonly<Float32Array>,
  a: number,
  b: number,
  c: number,
  at: number,
): void {
  out[k] = a;
  out[k + 4] = b;
  out[k + 8] = c;
  out[k + 12] =
    at -
    a * (told[0] + told[4] * CAST_UP + told[8] * CAST.ahead) -
    b * (told[1] + told[5] * CAST_UP + told[9] * CAST.ahead) -
    c * (told[2] + told[6] * CAST_UP + told[10] * CAST.ahead);
}

export class HeliCast {
  /** The picture, made at once, since the scene's shaders are bound to it from the first. */
  readonly picture: GPUTexture;
  private readonly matrix = new Float32Array(16);
  private readonly told: GPUBuffer;
  private readonly pass: GPURenderPassDescriptor;
  private inside: Within | null = null;
  private bound: GPUBindGroup | null = null;

  constructor(private readonly device: GPUDevice) {
    this.picture = device.createTexture({
      label: 'helicopter cast',
      size: [CAST.side, CAST.side],
      format: 'depth32float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.told = device.createBuffer({
      label: 'helicopter cast',
      size: 64,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.pass = {
      label: 'helicopter cast',
      colorAttachments: [],
      depthStencilAttachment: {
        view: this.picture.createView(),
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    };
  }

  /** Told what draws it, once there is a renderer. */
  prepare(renderer: GameRenderer): void {
    this.inside = within(renderer);
    this.bound = this.device.createBindGroup({
      label: 'helicopter cast',
      layout: this.inside.depthLayout,
      entries: [{ binding: 0, resource: { buffer: this.told } }],
    });
  }

  /** The picture for the frame about to be drawn, of the groups as they were last handed over. */
  draw(told: Readonly<Float32Array>, sun: Readonly<ArrayLike<number>>): void {
    const { device, inside, matrix } = this;
    if (!inside?.depthPipeline) return;
    castAlong(matrix, told, sun);
    device.queue.writeBuffer(this.told, 0, matrix);
    const encoder = device.createCommandEncoder({ label: 'helicopter cast' });
    const pass = encoder.beginRenderPass(this.pass);
    pass.setPipeline(inside.depthPipeline);
    pass.setBindGroup(0, this.bound);
    for (const k of CASTS) {
      const g = inside.dynamicGroups[k];
      if (g.count === 0) continue;
      pass.setVertexBuffer(0, g.position);
      pass.setVertexBuffer(1, g.instance);
      pass.setIndexBuffer(g.index, 'uint32');
      pass.drawIndexed(g.indexCount, g.count);
    }
    pass.end();
    device.queue.submit([encoder.finish()]);
  }
}
