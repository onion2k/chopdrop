/**
 * The clear water: how the sea, the lakes and the rivers look, as the renderer is asked for it, and how far each place on
 * them is from a shore, by which the surf is drawn. The picture was picked from a sheet of three on 23 December 2026: warm
 * shallows seen to the bottom with the light playing on the sand, over a blue deep.
 *
 * It is only looked at. What is water, how high it lies and what may be done over it is `water.ts`'s, which knows nothing
 * of this: the surface drawn heaves by a hand or so about the level the game flies by, and where a river falls it is drawn lower than that, down
 * with the ground (`river-sheet.ts`).
 */
import type { ClearWater } from 'artshape-render/game/clear';
import type { ShoreField } from 'artshape-render/game/shore';
import { chamfer } from './heightfield';
import type { Island, River } from './island';
import type { Waters } from './water';

type Rgb = [number, number, number];

/** A colour written as it is seen, in the linear light the renderer lights. */
const seen = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => (c / 255) ** 2.2) as Rgb;

/** A water's own look: the colour it comes to where it is deep, and its fine waves, by how many fit in a metre, how fast they run and how far they tilt it. */
export interface WaterPaint {
  deep: Rgb;
  scale: number;
  speed: number;
  tilt: number;
}

/**
 * The three waters. The sea is a clear one over sand, turquoise where it is shallow. What runs off a wooded hill is not: it is dark, and duller
 * and greyer than the sea is, but bluer than the grass round it, or from over it a river was a strip of shade; and it holds more of the bed it runs over, and is brought to the sea's colour over its last two metres of height by the shader, or there
 * was a line across its mouth where the one began.
 */
export const WATERS: Readonly<Record<'sea' | 'lakes' | 'rivers', WaterPaint>> = {
  sea: { deep: seen(0x0a3f58), scale: 0.07, speed: 1.2, tilt: 0.26 },
  lakes: { deep: seen(0x1c3132), scale: 0.12, speed: 0.8, tilt: 0.14 },
  rivers: { deep: seen(0x1d3036), scale: 0.16, speed: 1.4, tilt: 0.2 },
};

/**
 * The sheet the sea is drawn as: squares `cell` across over the grid and for `beyond` past it, so that the swell is carried as
 * far as it can be made out, then wider by a `grow`th of the way out from there to the horizon at `reach`. Squares are left out where
 * the land stands `under` or more over the sea for a square of the grid all round, further than the swell can lift the water or carry it.
 */
export const SEA_SHEET = { cell: 6, beyond: 240, grow: 6, reach: 12000, under: 0.6 };

/** A swell going `direction` round, `wavelength` from crest to crest and `amplitude` high, no steeper than those make it. */
function swell(direction: number, wavelength: number, amplitude: number) {
  return { direction, wavelength, amplitude, steepness: (2 * Math.PI * amplitude) / wavelength };
}

/** How long a ring on the water lasts, in seconds of the game: `ripples.ts` keeps them so long, and the renderer fades them out by it. */
export const RING_LIFE = 3;

/**
 * What the renderer is asked for, the same for every water there is. Every length is named, in metres: those left out are a
 * pond's, a few millimetres. The surf is a line along the shore and a thinner one beyond it, both frayed; its lengths are as
 * the shore field counts, where a metre is `SHORE.scale`, so that one of them is two and a half metres on the water: the grain of the foam goes by
 * its width, and by that is as fine as froth. Two swells cross, too low for a lake to look like the sea, and move the water sideways by no more
 * than they lift it (`steepness` is only what their height makes it): steeper, they carried the edge of a river a metre and a half over its
 * bank and back. Nothing glitters but toward the sun, along its lane.
 */
export const CLEAR = {
  clarity: 4.6,
  clearKnee: 0.4,
  refraction: 0.7,
  caustics: 0.3,
  causticScale: 2.6,
  foamWidth: 0.55,
  foamGap: 1.5,
  foamWidth2: 0.3,
  foamSoft: 0.9,
  foamGrain: 0.75,
  foam: [0.72, 0.76, 0.78] as Rgb,
  foamEdge: [0.4, 0.55, 0.56] as Rgb,
  glitter: 0,
  sunLane: 0.25,
  sunLaneWidth: 60,
  // the finest ripples are in the water's own picture (`matter/water.ts`), and are not the renderer's
  detailPixels: 0,
  waves: [swell(0.7, 34, 0.1), swell(1.3, 19, 0.06)],
  ringStrength: 0.45,
  ringWavelength: 0.7,
  ringSpeed: 6,
  ringTrain: 2.5,
  ringGrowth: 2,
  ringLife: RING_LIFE,
  ringPixels: 5,
} satisfies Partial<ClearWater>;

/**
 * The same on a machine that cannot keep up: without the light on the bed. The finest ripples go with it, and what stands round the water seen in
 * it, which are ours and not the renderer's: the page says so by `Ours.ripples`.
 */
export const PLAIN = { ...CLEAR, caustics: 0 } satisfies Partial<ClearWater>;

/**
 * The shore field: how many texels across it is, each a metre and a half, how far inland the shore runs, past which there is
 * none, how much it counts for a metre (see `CLEAR`), and what is written where there is no shore to speak of. The surf fades up
 * a river from the sea by `fades` a metre, and ends round a fall and inland by `ends` a metre, which is as soon as it can without a line ruled across it.
 */
export const SHORE = { size: 1024, inland: 5, scale: 0.4, far: 80, fades: 0.35, ends: 1 } as const;

/**
 * Where a river is white: where it goes down more than `slope` for each metre along, broken water with the green showing through it, and
 * more of it the steeper it is, until at `steep` there is next to none that is not. The two shores are how far from the shore it is said to be at each.
 */
export const FALLS = { slope: 0.5, shore: 0.75, steep: 1, steepShore: 0.3 } as const;

/**
 * How far each place is from the land, for the surf, `SHORE.scale` to a metre. A lake and a river are far from everything here,
 * or every river would be white from bank to bank, and so is the land past its first metres, since the swell runs up over a low
 * bar and would run white. Where a river falls it is near the shore from side to side, which makes the fall white (`FALLS`). None of these stops from one
 * texel to the next, which was a line ruled across the river. Where there is no surf the renderer draws a thin edge of its own by the depth, which is what laps at a lake.
 */
export function shoreField(
  { bounds, seaLevel, rivers }: Pick<Island, 'bounds' | 'seaLevel' | 'rivers'>,
  waters: Pick<Waters, 'surfaceAt'>,
): ShoreField {
  const { size, inland, scale, far, fades, ends } = SHORE;
  const texel = (bounds.maxX - bounds.minX) / size;
  const toLand = new Float32Array(size * size);
  const toSea = new Float32Array(size * size);
  // how far from a fall, begun at what is written on it, so that the whiter of two is the nearer
  const toFall = new Float32Array(size * size).fill(1e6);
  for (let j = 0, k = 0; j < size; j++)
    for (let i = 0; i < size; i++, k++) {
      const level = waters.surfaceAt(bounds.minX + (i + 0.5) * texel, bounds.minY + (j + 0.5) * texel);
      toLand[k] = level === -Infinity ? 0 : 1e6;
      toSea[k] = level === seaLevel ? 0 : 1e6;
    }
  for (const river of rivers) markFalls(river, bounds, texel, toFall);
  for (const field of [toLand, toSea, toFall]) chamfer(field, size, size, texel);
  for (let k = 0; k < toLand.length; k++) {
    const [land, sea] = [toLand[k], toSea[k]];
    const shore = land === 0 ? Math.max(0, sea - inland) * ends : land * scale + sea * fades;
    toLand[k] = Math.min(far, shore, toFall[k] * ends);
  }
  return {
    size,
    distances: toLand,
    min: [bounds.minX, bounds.minY],
    max: [bounds.maxX, bounds.maxY],
  };
}

/**
 * Writes how white it is into every texel of `field` under a stretch of `river` that falls, and a texel past its banks. But not up the river from where it
 * begins to: what is written is as wide as the river, and would go back as far as that from the lip and churn the still water of the pool behind.
 */
function markFalls({ points: p }: River, bounds: Island['bounds'], texel: number, field: Float32Array): void {
  const { size } = SHORE;
  /** Where the last such stretch begins, and which way, in texels; and whether it is still going. */
  let [lipX, lipY, wayX, wayY, falling] = [0, 0, 0, 0, false];
  for (let k = 4; k < p.length; k += 4) {
    const [x0, y0, z0] = [p[k - 4], p[k - 3], p[k - 2]];
    const [dx, dy] = [p[k] - x0, p[k + 1] - y0];
    const along = Math.hypot(dx, dy);
    const slope = (z0 - p[k + 2]) / (along || 1);
    const began = !falling;
    falling = slope > FALLS.slope;
    if (!falling) continue;
    const [fromX, fromY] = [(x0 - bounds.minX) / texel - 0.5, (y0 - bounds.minY) / texel - 0.5];
    if (began) [lipX, lipY, wayX, wayY] = [fromX, fromY, dx / along, dy / along];
    const share = Math.min(1, (slope - FALLS.slope) / (FALLS.steep - FALLS.slope));
    const shore = (FALLS.shore + (FALLS.steepShore - FALLS.shore) * share) / SHORE.ends;
    const reach = Math.max(p[k - 1], p[k + 3]) / texel + 1;
    const steps = Math.ceil(along / texel) + 1;
    for (let s = 0; s <= steps; s++) {
      const x = fromX + (dx * s) / steps / texel,
        y = fromY + (dy * s) / steps / texel;
      for (let j = Math.max(0, Math.ceil(y - reach)); j <= Math.min(size - 1, y + reach); j++)
        for (let i = Math.max(0, Math.ceil(x - reach)); i <= Math.min(size - 1, x + reach); i++) {
          if (Math.hypot(i - x, j - y) > reach) continue;
          if (Math.hypot(i - lipX, j - lipY) < 2 * reach && (i - lipX) * wayX + (j - lipY) * wayY < -1) continue;
          field[j * size + i] = Math.min(field[j * size + i], shore);
        }
    }
  }
}
