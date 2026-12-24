/**
 * The grass, as content: the eight kinds of it, and which of them grows in each square of the land. How it is grown
 * and drawn is `cover-grass-pass.ts`, which is handed this.
 */
import type { CoverLand } from './cover-land';
import { GROWTHS, type GrowthKind } from './growth';
import { SURFACE } from './island';

type Rgb = [number, number, number];

/** A kind of grass. Lengths in metres. */
export interface GrassKind {
  /** The share it has of all the blades there is room for, 0 to 1. */
  share: number;
  height: number;
  /** How much one blade's height differs from the next. */
  spread: number;
  width: number;
  /** Its colour at the root and at the tip: a share of the ground's own, or its own where `own` is one. */
  root: Rgb;
  tip: Rgb;
  own: 0 | 1;
  /** How far across a tussock is; under what share of the noise that makes them there is none; how many stalks have seed on them, or a flower; how much of it is straw. */
  tussock: number;
  gaps: number;
  stalks: number;
  flowers: number;
  straw: number;
  /** How far it leans by itself, and how much the air moves it. */
  lean: number;
  give: number;
}

/** What each kind is in the field, one more than its place in `KINDS`. */
export const MEADOW = 1,
  TURF = 2,
  WOOD = 3,
  TUFTS = 4,
  DUNE = 5,
  REED = 6,
  HEATH = 7,
  LUSH = 8;

export const KINDS: readonly GrassKind[] = [
  // where it is let go to straw: long, uneven, seeding, and no darker at the foot than the pale ground it stands on lets it be
  {
    share: 0.98,
    height: 0.46,
    spread: 0.4,
    width: 0.011,
    root: [0.5, 0.48, 0.38],
    tip: [1.22, 1.14, 0.9],
    own: 0,
    tussock: 2.1,
    gaps: 0.06,
    stalks: 0.22,
    flowers: 0.03,
    straw: 0.6,
    lean: 0.34,
    give: 1,
  },
  // what is cropped short, and green
  {
    share: 1,
    height: 0.19,
    spread: 0.45,
    width: 0.011,
    root: [0.36, 0.38, 0.33],
    tip: [1.12, 1.1, 0.94],
    own: 0,
    tussock: 1.3,
    gaps: 0.12,
    stalks: 0.03,
    flowers: 0.06,
    straw: 0.1,
    lean: 0.38,
    give: 0.7,
  },
  // what grows in the shade of a wood
  {
    share: 0.2,
    height: 0.24,
    spread: 0.5,
    width: 0.015,
    root: [0.5, 0.52, 0.44],
    tip: [1.25, 1.3, 0.95],
    own: 0,
    tussock: 2.6,
    gaps: 0.42,
    stalks: 0.0,
    flowers: 0,
    straw: 0.22,
    lean: 0.5,
    give: 0.6,
  },
  // tufts on bare ground, in the cracks of rock, and what bracken leaves the light for
  {
    share: 0.85,
    height: 0.3,
    spread: 0.45,
    width: 0.011,
    root: [0.6, 0.58, 0.46],
    tip: [1.15, 1.08, 0.78],
    own: 0,
    tussock: 1.0,
    gaps: 0.6,
    stalks: 0.05,
    flowers: 0.03,
    straw: 0.6,
    lean: 0.55,
    give: 0.7,
  },
  // the long grass behind the beach
  {
    share: 0.75,
    height: 0.7,
    spread: 0.4,
    width: 0.013,
    root: [0.15, 0.14, 0.075],
    tip: [0.36, 0.33, 0.18],
    own: 1,
    tussock: 1.7,
    gaps: 0.46,
    stalks: 0.05,
    flowers: 0,
    straw: 0.4,
    lean: 0.55,
    give: 1.2,
  },
  // reeds, at the edge of fresh water and in it
  {
    share: 0.55,
    height: 1.45,
    spread: 0.38,
    width: 0.016,
    root: [0.055, 0.06, 0.024],
    tip: [0.165, 0.172, 0.066],
    own: 1,
    tussock: 3.2,
    gaps: 0.4,
    stalks: 0.07,
    flowers: 0,
    straw: 0.26,
    lean: 0.22,
    give: 0.55,
  },
  // the heaths and the heights
  {
    share: 1,
    height: 0.17,
    spread: 0.5,
    width: 0.014,
    root: [0.34, 0.33, 0.32],
    tip: [0.98, 0.9, 0.86],
    own: 0,
    tussock: 1.1,
    gaps: 0.34,
    stalks: 0.04,
    flowers: 0.05,
    straw: 0.45,
    lean: 0.5,
    give: 0.4,
  },
  // the beds of the gullies and the banks of streams
  {
    share: 0.75,
    height: 0.5,
    spread: 0.4,
    width: 0.017,
    root: [0.38, 0.42, 0.34],
    tip: [1.05, 1.2, 0.86],
    own: 0,
    tussock: 1.5,
    gaps: 0.2,
    stalks: 0.05,
    flowers: 0.04,
    straw: 0.1,
    lean: 0.5,
    give: 0.9,
  },
];

/** The grass of each growth of the open country (`growth.ts`). */
const OF_GROWTH: Record<GrowthKind, number> = { green: TURF, straw: MEADOW, heath: HEATH, bracken: TUFTS };

/**
 * Which kind grows in each square of the land, a row at a time: 0 for none. In the open it is that of whichever growth has most of the square, which the
 * ground is painted by and the plants stand by. The edge between two is made ragged where it is drawn.
 */
export function grassField(land: CoverLand): Uint8Array<ArrayBuffer> {
  const { squares: n, island, cell, originX, originY, growth } = land;
  const { terrain, surface, seaLevel } = island;
  const { cols, heights: h } = terrain;
  const out = new Uint8Array(n * n);
  for (let j = 0, q = 0; j < n; j++) {
    const y = originY + (j + 0.5) * cell;
    for (let i = 0; i < n; i++, q++) {
      const k = j * cols + i;
      const height = (h[k] + h[k + cols + 1]) / 2 - seaLevel;
      const [fresh, sea, slope] = [land.fresh[q], land.sea[q], land.slopes[q]];
      if (height < 0.2 || slope > 1.15 || (sea === 0 && height < 0.6)) continue;
      const x = originX + (i + 0.5) * cell;
      const near = land.wander(x, y, 0),
        wide = land.wander(x, y, 1, 0.45);
      if (fresh <= 6 && slope < 0.75 && land.wander(x, y, 0, 0.7) + 0.35 * wide > 0.12 + fresh * 0.05) {
        out[q] = REED;
        continue;
      }
      if (slope > 0.62 + 0.14 * near) {
        if (near > -0.1 && slope < 0.95) out[q] = TUFTS;
        continue;
      }
      const s = surface[land.triangle(x + 4 * near, y + 4 * land.wander(x, y, 1))];
      if (s === SURFACE.snow || s === SURFACE.none) continue;
      if (s === SURFACE.sand) {
        if (fresh < 9) out[q] = fresh > 1.5 && wide > -0.25 ? LUSH : near > 0.1 ? TUFTS : 0;
        else if (height > 1.0 && wide + near * 0.4 > -0.05) out[q] = DUNE;
      } else if (s === SURFACE.rock) out[q] = near > 0.05 ? (height > 70 ? HEATH : TUFTS) : 0;
      else if (s === SURFACE.dirt) out[q] = TUFTS;
      else if (height > 78 + 20 * wide) out[q] = HEATH;
      else if (s === SURFACE.gully || (fresh < 7 && near > -0.2)) out[q] = LUSH;
      else if (land.shade[q] > 0.32 + 0.2 * near) out[q] = WOOD;
      else {
        let most: GrowthKind = 'green';
        for (const what of GROWTHS) if (growth.of[what][q] > growth.of[most][q]) most = what;
        out[q] = OF_GROWTH[most];
      }
    }
  }
  // a blade may stand a square from the one it is asked of, and none is to stand in the snow
  for (let t = 0; t < surface.length; t++)
    if (surface[t] === SURFACE.snow)
      for (let k = 0; k < 9; k++) out[(t >> 1) + (k % 3) - 1 + n * (Math.floor(k / 3) - 1)] = 0;
  return out;
}
