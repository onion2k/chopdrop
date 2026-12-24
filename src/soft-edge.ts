/**
 * What lets smoke, flame, spray and dust end softly where they meet something. The renderer draws each particle as a flat card, tested against the
 * depth of the scene and no more, so that a puff on the water stopped along a ruled line and a flame had its foot cut square. Told how far
 * off what is behind it stands, a card can thin out toward it as a ball of smoke would (`matter/smoke.ts`), and here that is made
 * readable: the depth is put beside the haze in the group those shaders are bound to, and the pass they are drawn in, which wrote it back as it
 * was, is asked only to read it.
 *
 * And the fourth number of the picture is left alone there, which says how far a tree has gone of itself (`stirred.ts`): a share of a puff's
 * own thickness mixed into it was a way no tree had gone, and one that swayed behind smoke was laid over itself in strokes.
 */
import type { GameRenderer } from 'artshape-render/game/renderer';
import { asPassBegins, type Before } from './passes';
import { within } from './within';

const SMOKE = 'particle fog';
const PASS = 'game particles fogged';
const DRAWN = /^(?:particle|sprite) draw fogged$/;
/** Where in that group it is. */
export const BEHIND = 1;
/** Red, green and blue, as the browser counts them. */
const COLOUR = 0x7;

/** The smoke's pass, with the depth only read. */
const onlyRead: Before = (_, { depthStencilAttachment: depth }) => {
  if (!depth) return;
  depth.depthReadOnly = true;
  depth.depthLoadOp = undefined;
  depth.depthStoreOp = undefined;
};

export class SoftEdge {
  /** A depth of nothing, for before there is a scene. */
  private readonly none: GPUTexture;
  private depth: GPUTexture | null = null;
  /** What the renderer asked for when it made the group, to make it again by. */
  private asked: GPUBindGroupDescriptor | null = null;
  private readonly group: GPUDevice['createBindGroup'];

  /** Readies `device`, before the renderer is made with it. */
  constructor(device: GPUDevice) {
    this.none = device.createTexture({
      label: 'no depth behind',
      size: [1, 1],
      format: 'depth24plus',
      usage: 0x4 | 0x10, // read by a shader, and drawn into, without which a browser will not make one of a depth
    });
    const layout = device.createBindGroupLayout.bind(device);
    device.createBindGroupLayout = (d) =>
      layout(
        d.label === SMOKE
          ? { ...d, entries: [...d.entries, { binding: BEHIND, visibility: 0x2, texture: { sampleType: 'depth' } }] }
          : d,
      );
    this.group = device.createBindGroup.bind(device);
    device.createBindGroup = (d) => {
      if (d.label !== SMOKE) return this.group(d);
      this.asked = d;
      return this.made(d);
    };
    const pipeline = device.createRenderPipelineAsync.bind(device);
    device.createRenderPipelineAsync = (d) => {
      const { fragment } = d;
      if (!fragment || !DRAWN.test(d.label ?? '')) return pipeline(d);
      const targets = [...fragment.targets].map((t) => t && { ...t, writeMask: COLOUR });
      return pipeline({ ...d, fragment: { ...fragment, targets } });
    };
    asPassBegins(device, PASS, onlyRead);
  }

  /** Before a frame is drawn: what `renderer` draws the smoke with, once that is in, given the scene's depth as it is at the size of now. */
  follow(renderer: GameRenderer): void {
    const { depth } = within(renderer);
    // the renderer keeps it to itself, and the test reads that it is there still
    const { own } = renderer.particles as unknown as { own: { bind: GPUBindGroup } | null };
    if (!depth || !own || !this.asked || depth === this.depth) return;
    this.depth = depth;
    own.bind = this.made(this.asked);
  }

  private made(d: GPUBindGroupDescriptor): GPUBindGroup {
    const behind = { binding: BEHIND, resource: (this.depth ?? this.none).createView() };
    return this.group({ ...d, entries: [...d.entries, behind] });
  }
}
