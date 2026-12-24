/**
 * What has come down round the bridges: rock off the slopes that each end of a deck runs into, lying across the end of the road and spilt along it, and the bank of
 * stones heaped at the feet of the abutments. It is only drawn. On a deck none of it stands higher than what the deck is solid to, so that nothing is seen where a
 * helicopter can be that it does not stand on, and off one none stands knee high but where the ground is too steep to land.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { placeFrame } from '../matrix';
import type { Block } from '../solids';
import { ROAD } from './bridges';
import { HUES } from './coats';
import { lying } from './laid';
import { stain } from './stains';
import { Maker, add, cross, dice, mix3, mottleAt, noiseAt, seen, smooth, sub, times, unit, type V3 } from './maker';

/** How many of each lie at one end of a deck: across its very end, off it on the slope, along the road, and grit among them; and at each corner of an abutment. */
const LIE = { across: 26, off: 14, spilt: 14, grit: 64, corner: 18 } as const;
/** How far along the road from its end they are spilt, and how high over the ground one may stand, off a deck, at the most. */
export const SPILT = { along: 3.6, high: 0.6 } as const;
/** How thick a rock is made, for each metre it is across; and how steep the ground may be, as a rise for each metre along, for one to lie on it. */
const THICK = 0.62,
  HOLDS = 1.25;

/** The dark under a rock that lies on a road. */
const DARK = lying(0.8);

type Land = (x: number, y: number) => number;
const steep = (land: Land, x: number, y: number) =>
  Math.hypot(land(x + 1, y) - land(x - 1, y), land(x, y + 1) - land(x, y - 1)) / 2;

/**
 * A rock a metre from its middle to its furthest corner, as rock comes away: a block with its six sides out of true, and its corners broken off. Each face of it is
 * what is left of a plane when all the others have cut it, so its edges are as sharp as they broke.
 */
export function rockMesh(salt: number): Mesh {
  const roll = dice(salt * 77 + 5);
  const off = () => (roll() - 0.5) * 0.5;
  const half = [1, 0.74, THICK];
  const cuts = [0, 1, 2].flatMap((c) =>
    [-1, 1].map((way): { n: V3; far: number } => {
      const n: V3 = [off(), off(), off()];
      n[c] = way;
      return { n: unit(n), far: half[c] * (0.82 + 0.2 * roll()) };
    }),
  );
  for (let k = 0; k < 7; k++) {
    // round it, and up and down by turns, taking off less or more of whatever corner is there
    const a = (k / 7) * Math.PI * 2 + roll();
    const n = unit([Math.cos(a), Math.sin(a), k % 2 ? 0.9 : -0.7]);
    cuts.push({ n, far: Math.hypot(n[0] * half[0], n[1] * half[1], n[2] * half[2]) * (0.94 + 0.14 * roll()) });
  }
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const faces = cuts.map(({ n, far }, own) => {
    const u = unit(cross(Math.abs(n[2]) < 0.8 ? [0, 0, 1] : [1, 0, 0], n));
    const v = cross(n, u);
    let left: V3[] = [
      [-4, -4],
      [4, -4],
      [4, 4],
      [-4, 4],
    ].map(([s, t]) => add(times(n, far), add(times(u, s), times(v, t))));
    cuts.forEach((by, other) => {
      if (other === own) return;
      left = left.flatMap((p, k): V3[] => {
        const q = left[(k + 1) % left.length];
        const [a, b] = [dot(p, by.n) - by.far, dot(q, by.n) - by.far];
        const cut = add(p, times(sub(q, p), a / (a - b)));
        return a <= 0 ? (b <= 0 ? [p] : [p, cut]) : b <= 0 ? [cut] : [];
      });
    });
    return left;
  });
  const size = 1 / Math.max(...faces.flat().map((p) => Math.hypot(...p)));
  const m = new Maker();
  for (const [k, points] of faces.entries()) {
    if (points.length < 3) continue;
    // each face weathered as long as it has been open to the air, and earth on what lay lowest
    const aged = noiseAt(k * 3.7, salt * 9.1, 4);
    m.face(
      points.map((p) => times(p, size)),
      (x, y, z) => {
        const t = mottleAt(x * 1.9 + salt, y * 1.9, z * 1.9);
        const c = mix3(seen(0x6a5f50), seen(0x9a8d7c), smooth(0.2, 0.8, aged * 0.75 + t * 0.35));
        const low = smooth(0.15, -0.45, z + (t - 0.5) * 0.5);
        return { c: mix3(c, HUES.soil, low * 0.75), rough: 0.95, wear: -0.6 };
      },
    );
  }
  return m.build();
}

/**
 * Where all of it lies, sixteen numbers to each rock, for the first sort of rock and for the second by turns, on `land`, its height as it is drawn.
 * What lies on a road is dark under it, laid in `marks`.
 */
export function rockfall(blocks: readonly Block[], land: Land, marks: Maker): [Float32Array, Float32Array] {
  const lists: number[][] = [[], []];
  const one = new Float32Array(16);
  let n = 0;
  /** A rock `r` from its middle to its furthest whose middle is at a place, lying as it fell. */
  const lay = (x: number, y: number, z: number, r: number, roll: () => number, tipped: number) => {
    placeFrame(one, 0, x, y, z, roll() * 6.28, (roll() - 0.5) * tipped, (roll() - 0.5) * tipped);
    const wide = [r * (0.8 + 0.2 * roll()), r * (0.65 + 0.35 * roll()), r];
    for (let k = 0; k < 12; k++) if (k % 4 < 3) one[k] *= wide[k >> 2];
    lists[n++ % 2].push(...one);
  };
  for (const b of blocks) {
    const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const at = (a: number, y: number) => [b.x + a * c - y * s, b.y + a * s + y * c] as const;
    if (b.kind === 'deck')
      for (const e of [-1, 1]) {
        const roll = dice(Math.round(b.x * 7 + b.y) + e * 31);
        const half = b.length / 2;
        const road = b.z + ROAD;
        const room = b.height - ROAD;
        // most of it came down to one side
        const heap = (roll() - 0.5) * 3;
        const across = () => Math.max(-3.4, Math.min(3.4, heap + (roll() + roll() + roll() - 1.5) * 4.2));
        /** How far along the deck the slope comes up through the road, so far across: the end of it, as it is seen. */
        const foot = (y: number) => {
          const over = b.width / 2 - 0.3;
          for (let a = half - 9; a < half; a += 0.25)
            if (land(...at(e * a, Math.max(-over, Math.min(over, y)))) > road) return a;
          return half;
        };
        /** On the road where there is road, and in the ground where it is up through that or past it, unless it is too steep for anything to lie on. */
        const put = (a: number, y: number, r: number, sunk: number) => {
          const [px, py] = at(e * a, y);
          const g = land(px, py);
          const on = a < half && Math.abs(y) < b.width / 2 - 0.3;
          if (on && g < road) {
            const size = Math.min(r, (room * 0.94) / (THICK * 1.95));
            if (size > 0.09) {
              const wide = size * 1.25;
              stain(
                marks,
                'under',
                [px - wide, py - wide, road + 0.018],
                [2 * wide, 0, 0],
                [0, 2 * wide, 0],
                [0, 0, 1],
                {
                  coat: DARK,
                },
              );
            }
            return lay(px, py, road + size * THICK * 0.7, size, roll, 0.25);
          }
          if (g < road - 0.3 || steep(land, px, py) > HOLDS) return;
          lay(px, py, g + r * THICK * (0.2 - sunk), Math.min(r, SPILT.high / THICK / 1.5), roll, 1.2);
        };
        for (let k = 0; k < LIE.across; k++) {
          const y = -3.6 + (7.2 * (k + roll())) / LIE.across;
          put(foot(y) - 0.2 + (roll() - 0.5) * 1.1, y, 0.16 + roll() ** 2 * 0.7, 0.1 + 0.3 * roll());
        }
        for (let k = 0; k < LIE.off; k++) {
          const y = (roll() - 0.5) * 11;
          put(foot(y) + 0.3 + roll() ** 1.5 * 5, y, 0.3 + roll() ** 2 * 0.6, 0.3 * roll());
        }
        for (let k = 0; k < LIE.spilt; k++) {
          const [y, far] = [across(), roll() ** 1.6];
          put(foot(y) - 0.3 - far * (SPILT.along - 0.6), y, (room - 0.3 * far) * (0.35 + 0.65 * roll()), 0);
        }
        for (let k = 0; k < LIE.grit; k++) {
          const y = across() * 1.05;
          put(foot(y) + 0.1 - roll() ** 1.4 * SPILT.along, y, 0.03 + 0.1 * roll() ** 3, 0);
        }
      }
    if (b.kind === 'abutment')
      for (const e of [-1, 1])
        for (const w of [-1, 1]) {
          const roll = dice(Math.round(b.x * 5 + b.y * 3) + e * 17 + w * 5);
          for (let k = 0; k < LIE.corner; k++) {
            // along whichever wall it is by, thickest at the corner
            const [along, off] = [roll() ** 1.5 * 3.4 - 0.4, 0.1 + roll() ** 1.6 * 1.5];
            const [a, y] =
              k % 2 ? [b.length / 2 + off, b.width / 2 - along] : [b.length / 2 - along, b.width / 2 + off];
            const [px, py] = at(e * a, w * y);
            const g = land(px, py);
            if (g > b.z + b.height - 1.5 || steep(land, px, py) > HOLDS) continue;
            const r = 0.18 + roll() ** 2 * 0.5;
            lay(px, py, g + r * THICK * 0.3, r, roll, 1);
          }
        }
  }
  return [new Float32Array(lists[0]), new Float32Array(lists[1])];
}
