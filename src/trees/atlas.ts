/**
 * Where everything is in the trees' card images: four layers of `ATLAS.side` texels square, painted by `paint-leaves.ts` and
 * worn by the meshes `broadleaf.ts` and the rest build. A tree wears one layer, so each has its own leaves and its own bark.
 *
 * A cell is told as the corner nearest nought and how far it goes, in shares of the layer, a little inside where it is painted so
 * that nothing of its neighbour is read at the smaller sizes.
 */
import type { TreeKind } from '../arena';
import { CARD_LAYER } from '../card-layers';

export interface Cell {
  u: number;
  v: number;
  w: number;
  h: number;
}

export const ATLAS = { side: 512 } as const;

/** A cell of texels as the shares of the layer the meshes use, `inset` texels in from each side. */
const cell = (x: number, y: number, w: number, h: number, inset = 1.5): Cell => ({
  u: (x + inset) / ATLAS.side,
  v: (y + inset) / ATLAS.side,
  w: (w - 2 * inset) / ATLAS.side,
  h: (h - 2 * inset) / ATLAS.side,
});

/** What each layer of leaves holds. A spray grows from the middle of its bottom edge; bark runs up its cell, and meets itself across it. */
export interface Foliage {
  layer: number;
  /** Leaves on their twigs, from the bottom of the cell up: no two alike. */
  sprays: readonly Cell[];
  /** The bark, `w` once round the trunk. */
  bark: Cell;
  /** Bare twigs, for what is dead. */
  twigs: Cell;
}

/** The layout the first three layers share: three squares of leaves; and in the fourth the bark and the bare twigs. */
const LEFT = cell(0, 0, 256, 256);
const RIGHT = cell(256, 0, 256, 256);
const UNDER = cell(0, 256, 256, 256);
const wood = { bark: cell(256, 256, 128, 256, 2), twigs: cell(384, 384, 128, 128) };

export const BROADLEAF: Foliage = { layer: CARD_LAYER.broadleaf, sprays: [LEFT, RIGHT, UNDER], ...wood };
export const PINE: Foliage = { layer: CARD_LAYER.pine, sprays: [LEFT, RIGHT, UNDER], ...wood };
/** The poplar's small leaves in two sprays, and the bush's leathery ones in the other. */
export const POPLAR: Foliage = { layer: CARD_LAYER.poplar, sprays: [LEFT, RIGHT], ...wood };
export const BUSH: Foliage = { layer: CARD_LAYER.poplar, sprays: [UNDER], ...wood };

/**
 * The palm's: half a frond a strip, its rib along the top edge and its leaflets hanging from it, from the root at the left to the
 * tip at the right: three green ones, and a dead one. The bark is ringed.
 */
export const PALM = {
  layer: CARD_LAYER.palm,
  fronds: [cell(0, 0, 512, 112), cell(0, 112, 512, 112), cell(0, 224, 512, 96)],
  dead: cell(0, 320, 384, 96),
  bark: cell(384, 320, 128, 192, 2),
} as const;

/** How many variants there are of each kind, the last of the broadleaves and of the pines dead. */
export const VARIANTS: Readonly<Record<TreeKind, number>> = { broadleaf: 7, pine: 4, poplar: 3, palm: 3, bush: 2 };
