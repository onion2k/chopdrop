/**
 * The skirts of the woods: shrubs a man's height and more, at the feet of the trees that stand at a wood's edge, on the side that is open. A wood grows down to the ground where the light gets
 * in under it, and one that did not was a row of legs from the side, with the brown floor and the daylight seen between them.
 *
 * They are only looked at, and the game knows of none: so each stands under the crown of its own tree, where a helicopter has the tree to
 * keep clear of already, bows with it in the rotor's air, and is kept well away from whatever a player has to find or land on.
 */
import type { TreeKind, TreeShape } from '../arena';
import type { Kept } from '../cover-land';
import { seeded } from '../random';
import { STAND, type Standing, type Stands } from './stands';

export const SKIRT = {
  /** Floats to a shrub: x, y, z, yaw, how wide and how tall it is for a bush of the island's own at a size of one. */
  stride: 6,
  /** How far off anything kept bare one has to be, past where that says it is bare already; how high over the sea they grow, and on how steep a slope, rise over run. */
  clear: 4,
  low: 0.6,
  high: 74,
  steep: 0.8,
  /** How many trees there are about one that is at the edge of a wood, and not of a few that stand together. */
  wood: 5,
  /** How many places are tried beside a tree, and how far to either side of the open way, in radians. */
  tries: 4,
  either: 0.95,
  /** How far off one is still drawn, and how far off its shadow is, in metres. */
  seen: 340,
  shades: 90,
} as const;

/** The land they stand on: `terrain` its own height, and `ground` that of the water where there is any over it. */
export interface Land {
  terrain: { heightAt(x: number, y: number): number };
  ground: { heightAt(x: number, y: number): number };
  seaLevel: number;
}

/** What they are planted by: the land, what is kept bare on it, and the size of each kind of tree there is. */
export interface Planted {
  land: Land;
  bare: readonly Kept[];
  shapes: Readonly<Record<TreeKind, Pick<TreeShape, 'radius' | 'top'>>>;
}

export interface Skirts {
  /** Those of tree `t` are from `first[t]` up to `first[t + 1]`. */
  first: Uint32Array;
  at: Float32Array;
}

/** How far a place is outside everything that is kept bare, in metres. */
export function clearOf(bare: readonly Kept[], x: number, y: number): number {
  let least = Infinity;
  for (const k of bare) {
    const [dx, dy, c, s] = [x - k.x, y - k.y, Math.cos(k.yaw), Math.sin(k.yaw)];
    const along = Math.max(0, Math.abs(dx * c + dy * s) - k.long);
    const across = Math.max(0, Math.abs(dy * c - dx * s) - k.wide);
    least = Math.min(least, Math.hypot(along, across) - k.round);
  }
  return least;
}

export function skirtsOf(
  stands: Stands,
  { trees, stride, count, low }: Standing,
  kinds: readonly TreeKind[],
  { land, bare, shapes }: Planted,
): Skirts {
  const first = new Uint32Array(count + 1);
  const at: number[] = [];
  const r = seeded(83);
  const { terrain, ground, seaLevel } = land;
  for (let t = 0; t < count; t++) {
    first[t + 1] = first[t];
    const kind = kinds[trees[t * stride]];
    const [x, y, size] = [1, 2, 5].map((k) => trees[t * stride + k]);
    if (kind === 'palm' || trees[t * stride] === low) continue;
    if (stands.near[t] < SKIRT.wood || stands.gap[t] <= STAND.open) continue;
    const { radius, top } = shapes[kind];
    for (let k = 0; k < SKIRT.tries; k++) {
      const way = stands.way[t] + Math.min(SKIRT.either, stands.gap[t] / 2 - 0.1) * (2 * r() - 1);
      const out = radius * size * (0.45 + 0.55 * r());
      const tall = Math.min(0.95 + 0.65 * r(), (0.55 * top * size) / shapes.bush.top);
      const wide = tall * (0.75 + 0.4 * r());
      const [yaw, stays] = [r() * 2 * Math.PI, r() < 0.55];
      const [px, py] = [x + Math.cos(way) * out, y + Math.sin(way) * out];
      const z = terrain.heightAt(px, py);
      if (!stays || tall * shapes.bush.top < 1.3) continue;
      if (z < seaLevel + SKIRT.low || z > seaLevel + SKIRT.high || ground.heightAt(px, py) > z + 0.01) continue;
      const slope = Math.hypot(
        terrain.heightAt(px + 1, py) - terrain.heightAt(px - 1, py),
        terrain.heightAt(px, py + 1) - terrain.heightAt(px, py - 1),
      );
      if (slope > 2 * SKIRT.steep || clearOf(bare, px, py) < SKIRT.clear) continue;
      at.push(px, py, z, yaw, wide, tall);
      first[t + 1]++;
    }
  }
  return { first, at: Float32Array.from(at) };
}
