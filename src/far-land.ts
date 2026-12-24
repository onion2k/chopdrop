/**
 * The land there is past the edge of the game: a few low islands and one long coast, on the way to the horizon. An island with nothing but level sea round
 * it to the end of the world is a model on a table: what says how big a place is, from the air, is another beyond it, gone into the haze.
 *
 * It is only looked at. It lies where the air has all but a tenth of it, it has no beach and no tree and nothing else that asks to be flown to, and there
 * is none of it to the south, which is where the game is first seen looking. The game knows nothing of it. It is worked out once, at boot, from the
 * noise the island is made of.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { fbm, hash01, ridged } from './noise';

/** One piece of it: which way it lies, east being nought and north ninety, and over how many degrees; how far off its shore is, how far back it goes and how high, in metres; and how finely it is drawn along it. */
interface Piece {
  readonly bearing: number;
  readonly round: number;
  readonly out: number;
  readonly back: number;
  readonly high: number;
  readonly steps: number;
}
export const FAR_LAND: readonly Piece[] = [
  // the coast, to the north-west, behind the mountain from home
  { bearing: 128, round: 46, out: 4900, back: 900, high: 330, steps: 72 },
  { bearing: 93, round: 6, out: 4500, back: 300, high: 95, steps: 18 },
  { bearing: 63, round: 11, out: 4700, back: 500, high: 190, steps: 26 },
  { bearing: 50, round: 4, out: 4350, back: 220, high: 80, steps: 14 },
  { bearing: 14, round: 13, out: 4800, back: 600, high: 240, steps: 30 },
  { bearing: 173, round: 9, out: 4400, back: 420, high: 150, steps: 22 },
  { bearing: 199, round: 5, out: 4600, back: 300, high: 110, steps: 16 },
];

/** How far back from its shore each row of it is, and how much of its height it has there: up from the sea at once, as a shore does that is all cliffs from here. */
const ROWS = [
  [0, 0],
  [0.05, 0.24],
  [0.28, 0.62],
  [0.6, 1],
  [1, 0],
] as const;
/**
 * What it is of, which is near the colour of the air and not of grass and stone: the edges of things are smoothed before the air is laid over them, so that
 * dark land against the sky would have a dark line drawn round it, as a bright bed under the water would have a bright one.
 */
export const FAR_PAINT = {
  albedo: [0.16, 0.18, 0.21] as [number, number, number],
  roughness: 1,
  shadow: false,
  occlusion: false,
};
/** How far under the sea its edge is, so that no wave shows it. */
const UNDER = 6;

/** The mesh of all of it, standing in a sea at `seaLevel`, and which of its vertices each piece has, from the first to past the last. */
export function farLand(seaLevel: number): Mesh & { readonly parts: readonly (readonly [from: number, to: number])[] } {
  const rows = ROWS.length;
  const count = FAR_LAND.reduce((sum, { steps }) => sum + (steps + 1) * rows, 0);
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const indices = new Uint32Array(FAR_LAND.reduce((sum, { steps }) => sum + steps * (rows - 1) * 6, 0));
  const parts: [number, number][] = [];
  let [v, o] = [0, 0];
  FAR_LAND.forEach(({ bearing, round, out, back, high, steps }, piece) => {
    const from = v;
    const lean = hash01(piece, 3, 64);
    for (let i = 0; i <= steps; i++) {
      const along = i / steps;
      const way = ((bearing + round * (along - 0.5)) * Math.PI) / 180;
      // it comes down to the sea at either end, sooner at the one than at the other, with a long low point to it
      const in1 = lean < 0.5 ? along : 1 - along;
      const ends = Math.min(1, in1 / 0.55) ** 1.7 * Math.min(1, (1 - in1) / 0.3) ** 0.7;
      for (const [far, up] of ROWS) {
        const r = out + back * (far + 0.18 * fbm(along * round * 0.4, piece * 9, 61, 3));
        const [x, y] = [r * Math.cos(way), r * Math.sin(way)];
        const rises = 0.12 + 0.75 * ridged(x / 620, y / 620, 62, 4) + 0.6 * (0.5 + fbm(x / 900, y / 900, 63, 3));
        positions.set([x, y, seaLevel - UNDER + (high + UNDER) * up * ends * Math.min(1, rises)], 3 * v++);
      }
    }
    for (let i = 0; i < steps; i++)
      for (let k = 0; k < rows - 1; k++) {
        // round is against the clock and back is away, so these are the way up
        const [a, b] = [from + i * rows + k, from + (i + 1) * rows + k];
        indices.set([a, a + 1, b + 1, a, b + 1, b], o);
        o += 6;
      }
    parts.push([from, v]);
  });
  // each corner's way is the mean of its triangles', the larger counting for more
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [3 * indices[t], 3 * indices[t + 1], 3 * indices[t + 2]];
    const [ux, uy, uz] = [0, 1, 2].map((m) => positions[b + m] - positions[a + m]);
    const [wx, wy, wz] = [0, 1, 2].map((m) => positions[c + m] - positions[a + m]);
    for (const at of [a, b, c]) {
      normals[at] += uy * wz - uz * wy;
      normals[at + 1] += uz * wx - ux * wz;
      normals[at + 2] += ux * wy - uy * wx;
    }
  }
  for (let n = 0; n < normals.length; n += 3) {
    const long = Math.hypot(normals[n], normals[n + 1], normals[n + 2]);
    for (let m = 0; m < 3; m++) normals[n + m] /= long;
  }
  return { positions, normals, uvs: new Float32Array(count * 2), indices, parts };
}
