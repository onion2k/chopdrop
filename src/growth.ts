/**
 * What grows on each square of the land, and how thick the scrub stands there, said once for whatever draws either: the ground, which is
 * painted by it, and the plants, which are put about by it. Open country of one grass is a lawn, whatever its colours: what is seen of a real
 * hillside from the air is how one growth gives way to another, by where the wet gathers, by how high it is and by how near the woods are.
 *
 * It is worked out once, at boot, from the island and from noise, and the game knows nothing of it.
 */
import { boxBlur } from './heightfield';
import { TREE_STRIDE, type Island } from './island';
import { inTile } from './noise';

/** What the open country is of: grass cropped short and green, grass left to go to straw, heath, and bracken. */
export const GROWTHS = ['green', 'straw', 'heath', 'bracken'] as const;
export type GrowthKind = (typeof GROWTHS)[number];

export interface Growth {
  /** How much of each square of the land is each, nought to one, and one between the four of them. */
  readonly of: Readonly<Record<GrowthKind, Float32Array>>;
  /** How thick scrub stands on it, nought to one: in the hollows, along the water, and about the edges of the woods, and nowhere it would be blown or slide off. */
  readonly scrub: Float32Array;
}

/** Lengths in metres. */
const GROWS = {
  /** How far across are the beds of it, the patches in those, and how ragged those are; and how much each is worth in the choosing. */
  beds: { cell: 3, worth: 1.5 },
  patches: { cell: 1.75, worth: 0.85 },
  ragged: { cell: 0.56, worth: 0.6 },
  /** How sharply one gives way to the next: the more, the less there is of a square that is half of each. */
  edge: 26,
  /** How far off fresh water is felt, and how many squares off a wood is. */
  water: 24,
  wood: 4,
  /** Heath has the heights from the first of these to the second, and bracken goes no further than the second. */
  high: { from: 34, to: 78 },
  /** Nothing taller than grass holds on anything steeper than this, rise over run. */
  steep: { from: 0.7, to: 0.95 },
} as const;

const ramp = (from: number, to: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

/**
 * What grows on `island`. `fresh` is how far each square is from fresh water, in metres; `hollow` how far each lies in a hollow, 1 to −1; `slopes` its
 * rise over its run; and `wide` and `fine` are two tiles of noise (`noiseTile`).
 */
export function growthOf(
  island: Island,
  fresh: ArrayLike<number>,
  hollow: ArrayLike<number>,
  slopes: ArrayLike<number>,
  wide: Float32Array,
  fine: Float32Array,
): Growth {
  const { terrain, seaLevel, trees, treeCount } = island;
  const { cols, cell, originX, originY, heights } = terrain;
  const n = cols - 1;
  const grid = () => new Float32Array(n * n);
  const of = { green: grid(), straw: grid(), heath: grid(), bracken: grid() };
  const scrub = grid();
  const wood = grid();
  for (let t = 0; t < treeCount; t++) {
    const o = t * TREE_STRIDE;
    const i = Math.min(n - 1, Math.max(0, Math.floor((trees[o + 1] - originX) / cell)));
    const j = Math.min(n - 1, Math.max(0, Math.floor((trees[o + 2] - originY) / cell)));
    wood[j * n + i]++;
  }
  boxBlur(wood, grid(), n, n, GROWS.wood, 2);
  const { beds, patches, ragged, edge, high, steep } = GROWS;
  for (let j = 0, q = 0; j < n; j++)
    for (let i = 0; i < n; i++, q++) {
      const k = j * cols + i;
      const z = heights[k] - seaLevel;
      if (z < 0.5) {
        of.green[q] = 1;
        continue;
      }
      const x = originX + (i + 0.5) * cell;
      const y = originY + (j + 0.5) * cell;
      const slope = slopes[q];
      const rough = ragged.worth * fine[inTile(x, y, ragged.cell)];
      // the same two tiles read three times over, turned about, so that no two growths have their beds in the same places
      const lies = (a: number, b: number) =>
        beds.worth * wide[inTile(a, b, beds.cell)] + patches.worth * fine[inTile(b, a, patches.cell)];
      const wet = Math.max(0, 1 - fresh[q] / GROWS.water);
      const damp = 0.75 * hollow[q] + 0.6 * wet;
      const trod = Math.min(1, 14 * wood[q]);
      const skirt = 4 * trod * (1 - trod);
      const up = ramp(high.from, high.to, z);
      const green = Math.exp(edge * (0.4 + 0.7 * damp + rough));
      const straw = Math.exp(edge * (0.2 + lies(x, y) - 0.55 * damp - 0.3 * up));
      const heath = Math.exp(edge * (0.06 + lies(-y, x + 211) + 0.75 * up - 0.35 * damp - rough));
      const bracken = Math.exp(edge * (0.02 + lies(y + 97, -x) + 0.4 * skirt + 0.25 * slope - 0.9 * up));
      const all = green + straw + heath + bracken;
      of.green[q] = green / all;
      of.straw[q] = straw / all;
      of.heath[q] = heath / all;
      of.bracken[q] = bracken / all;
      const thick = 0.75 * Math.max(0, hollow[q]) + 0.45 * wet + 0.5 * skirt + 0.9 * lies(-x, -y);
      scrub[q] = ramp(0.35, 0.85, thick) * (1 - ramp(steep.from, steep.to, slope)) * (1 - up);
    }
  return { of, scrub };
}
