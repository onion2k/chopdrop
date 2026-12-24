/**
 * The bucket under the helicopter, as those that fight fires are: a bag of orange cloth over upright battens, hung by a dozen
 * thin wires from a hoop round its mouth that come together over it at a weight. The cable on from there is made one long, to be drawn
 * out to whatever length it hangs on; and so is the one a person is winched on, with its hook beside it.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { HUES } from './coats';
import {
  Maker,
  SECTION,
  clamp,
  coatAt,
  mix3,
  mottleAt,
  noiseAt,
  seen,
  smooth,
  times,
  type Coating,
  type V3,
} from './maker';
import { stencilOn } from './stencil';

const RIBS = 14;
/** How far over the mouth its cable begins, at the top of the weight that its wires meet at, which is `weight` tall. */
export const RIGGING = { meet: 0.52, weight: 0.08 };
/** Where the reflecting band is, as shares of the bucket's height. */
const BAND = { from: 0.7, to: 0.76 };

/** The bucket, stood on nought, `width` across its mouth and `height` tall. */
export function bucketMesh({ width, height }: { width: number; height: number }): Mesh {
  const m = new Maker();
  const R = width / 2;
  const foot = 0.16;
  const wideAt = (z: number) => R * (0.8 + 0.2 * smooth(foot, height, z)) * (1 - 0.1 * smooth(0.32, foot, z));
  const bag: Coating = (x, y, z, _nx, _ny, nz) => {
    const a = Math.atan2(y, x);
    const t = mottleAt(Math.cos(a) * 3, Math.sin(a) * 3, z * 2.4);
    const run = noiseAt(Math.cos(a) * 9, Math.sin(a) * 9, z * 0.8);
    const rib = Math.abs((((a / (Math.PI * 2)) * RIBS + RIBS) % 1) - 0.5) * 2;
    let c = mix3(seen(0xb84a12), seen(0xbf7f52), smooth(0.35, 0.8, t) * 0.65);
    // soot and mud from the ground up, and a pale line where the water has stood
    c = mix3(c, HUES.soil, clamp(smooth(0.6, 0.15, z) * 0.6 + smooth(0.6, 0.8, run) * 0.35));
    if (z > BAND.from * height && z < BAND.to * height) c = mix3(HUES.white, HUES.soil, 0.2 + 0.45 * t);
    return {
      c: times(c, 0.78 + 0.22 * smooth(0, 0.35, 1 - rib) + 0.1 * t),
      rough: 0.62,
      open: 1 - 0.25 * smooth(0.72, 1, rib) + 0.05 * nz,
      wear: -0.1 + t * 0.3,
    };
  };
  const rows = 8;
  const round = RIBS * 4;
  /** How far out the cloth is at a height, `k` of the corners round: it bellies out between the battens, more in the middle of its height. */
  const clothAt = (z: number, k: number): number => {
    const between = Math.abs(((k / 4) % 1) - 0.5) * 2;
    const belly = (1 - between * between) * 0.05 * Math.sin(clamp((z - foot) / (height - foot)) * Math.PI);
    return wideAt(z) + belly + (noiseAt(k * 0.6, z * 5) - 0.5) * 0.012;
  };
  const skin = (z: number, way: 1 | -1): V3[] =>
    Array.from({ length: round }, (_, k) => {
      const a = (k / round) * Math.PI * 2;
      const r = clothAt(z, k) - (way > 0 ? 0 : 0.02);
      return [Math.cos(a) * r, Math.sin(a) * r, z];
    });
  // a ring either side of each edge of the band, so that its edge is one
  const levels = [
    ...Array.from({ length: rows + 1 }, (_, k) => foot + (k / rows) * (height - foot)),
    ...[BAND.from, BAND.to].flatMap((s) => [s * height - 0.002, s * height + 0.002]),
  ].sort((a, b) => a - b);
  m.loft(
    levels.map((z) => skin(z, 1)),
    bag,
  );
  m.loft(
    [...levels].reverse().map((z) => skin(z, -1)),
    (x, y, z, ...n) => ({ ...coatAt(bag, x, y, z, ...n), open: 0.25 + 0.45 * smooth(foot, height, z) }),
  );
  // the battens in their sleeves, the hoop at the mouth and the weights at the foot
  const sleeve: Coating = (x, y, z) => ({
    c: times(mix3(seen(0x8a350c), HUES.soil, smooth(0.5, 0.1, z) * 0.6), 0.8 + 0.4 * mottleAt(x * 5, y * 5, z * 5)),
    rough: 0.8,
  });
  for (let k = 0; k < RIBS; k++) {
    const a = (k / RIBS) * Math.PI * 2;
    m.pipe(
      [foot, height * 0.4, height * 0.75, height - 0.02].map((z): V3 => [
        Math.cos(a) * (wideAt(z) + 0.012),
        Math.sin(a) * (wideAt(z) + 0.012),
        z,
      ]),
      0.021,
      5,
      sleeve,
    );
  }
  const steel: Coating = (x, y, z) => ({
    c: mix3(HUES.zinc, HUES.rust, smooth(0.45, 0.7, mottleAt(x * 6, y * 6, z * 6))),
    rough: 0.4,
    metal: 0.6,
  });
  const hoop = (r: number, z: number, w: number, coat: Coating) =>
    m.pipe(
      Array.from({ length: 40 }, (_, k): V3 => [Math.cos((k / 40) * 6.2832) * r, Math.sin((k / 40) * 6.2832) * r, z]),
      w,
      6,
      coat,
      { shut: true },
    );
  hoop(wideAt(height) + 0.004, height - 0.01, 0.028, steel);
  hoop(wideAt(foot) + 0.01, foot + 0.02, 0.034, { c: HUES.black, rough: 0.8 });
  // the valve it empties by, a skirt of black rubber gathered under it
  const valve: V3[][] = [0.0, 0.05, 0.11, foot].map((z, j) =>
    Array.from({ length: 28 }, (_, k): V3 => {
      const a = (k / 28) * Math.PI * 2;
      const r = [0.24, 0.27, 0.4, wideAt(foot)][j] * (1 + (j < 3 ? (k % 2 ? 0.05 : -0.05) : 0));
      return [Math.cos(a) * r, Math.sin(a) * r, z];
    }),
  );
  m.loft(valve, { c: times(HUES.black, 1.1), rough: 0.7 }, true);
  const ink: Coating = { c: times(HUES.black, 0.8), rough: 0.8 };
  // its size, on the cloth and bent as that is, two figures to the space between one batten and the next
  const FIGURE = 0.13;
  const apart = (Math.PI * 2) / RIBS / 2;
  for (const middle of [4, 4 + RIBS / 2])
    [...'1000'].forEach((figure, n) => {
      const centre = (middle / RIBS) * Math.PI * 2 + (n - 1.5) * apart;
      stencilOn(
        m,
        figure,
        (along, over) => {
          const z = height * 0.42 + over;
          const a = centre + (along - FIGURE / 3) / wideAt(z);
          const out: V3 = [Math.cos(a), Math.sin(a), 0];
          const r = clothAt(z, (a / (Math.PI * 2)) * round) + 0.008;
          return { at: [out[0] * r, out[1] * r, z], n: out };
        },
        FIGURE,
        ink,
      );
    });
  rigging(m, wideAt(height), height);
  return m.build();
}

/** The wires from the mouth, `across` from its middle and `z` up, to where they meet, and the weight they meet at. */
function rigging(m: Maker, across: number, z: number): void {
  const wire: Coating = { c: HUES.steel, rough: 0.45, metal: 0.5 };
  const meet = z + RIGGING.meet - RIGGING.weight;
  for (let k = 0; k < RIBS; k++) {
    const a = (k / RIBS) * Math.PI * 2;
    m.bar(
      SECTION.round(0.0085, 3),
      [Math.cos(a) * across, Math.sin(a) * across, z],
      [Math.cos(a) * 0.05, Math.sin(a) * 0.05, meet],
      [Math.cos(a), Math.sin(a), 0],
      wire,
      { round: true },
    );
  }
  m.turned(
    [
      [0.03, meet - 0.012],
      [0.11, meet],
      [0.12, meet + 0.05],
      [0.09, meet + 0.07],
      [0.03, meet + RIGGING.weight],
    ],
    10,
    (_x, _y, up) => ({ c: mix3(seen(0xa06a14), HUES.black, up > meet + 0.045 ? 0.7 : 0.1), rough: 0.5 }),
  );
}

/** Its cable, one long from nought, which is where the wires meet. */
export const bucketCable = (): Mesh => cable(0.022, { c: HUES.black, rough: 0.6, metal: 0.3 });

/** The cable a person is winched on, one long. */
export const winchCable = (): Mesh => cable(0.016, { c: HUES.steel, rough: 0.4, metal: 0.4 });

/** A plain cable `r` thick, one long up from nought, to be drawn out to whatever length it is: nothing is on it that would be drawn out with it. */
function cable(r: number, coat: Coating): Mesh {
  return new Maker().bar(SECTION.round(r, 6), [0, 0, 0], [0, 0, 1], [1, 0, 0], coat, { round: true }).build();
}

/** What is on the end of the winch's cable, its eye at nought: a weight that keeps the cable taut, and the hook under it. */
export function winchHook(): Mesh {
  const m = new Maker();
  const yellow: Coating = (x, y, z) => ({
    c: mix3(seen(0xa06a14), HUES.black, smooth(0.45, 0.75, mottleAt(x * 30, y * 30, z * 30)) * 0.6),
    rough: 0.5,
  });
  m.turned(
    [
      [0.02, -0.12],
      [0.05, -0.105],
      [0.055, -0.03],
      [0.02, 0.01],
    ],
    9,
    yellow,
    true,
  );
  const steel: Coating = { c: HUES.steel, rough: 0.35, metal: 0.6 };
  m.pipe(
    [
      [0, 0, -0.11],
      [0.045, 0, -0.15],
      [0.05, 0, -0.2],
      [0.0, 0, -0.235],
      [-0.045, 0, -0.205],
    ],
    0.012,
    5,
    steel,
    { ends: true },
  );
  return m.build();
}

/** The water in it when it is full, a disc `across` with its top at `thick`, dark and moving. */
export function bucketWater(across: number, thick: number): Mesh {
  const m = new Maker();
  const water: Coating = (x, y) => {
    const t = mottleAt(x * 5, y * 5);
    return { c: mix3([0.02, 0.075, 0.09], [0.07, 0.17, 0.19], smooth(0.45, 0.8, t)), rough: 0.12, glow: 0.6 };
  };
  const rings = 5;
  let last = -1;
  const sides = 28;
  for (let j = 0; j <= rings; j++) {
    let first = -1;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const r = (across / 2) * (j / rings);
      const [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
      const [dx, dy] = [
        noiseAt(x * 7 + 0.2, y * 7) - noiseAt(x * 7 - 0.2, y * 7),
        noiseAt(x * 7, y * 7 + 0.2) - noiseAt(x * 7, y * 7 - 0.2),
      ];
      const i = m.corner([x, y, thick + (noiseAt(x * 6, y * 6) - 0.5) * 0.03], [-dx, -dy, 1], water);
      if (first < 0) first = i;
    }
    if (last >= 0) for (let k = 0; k < sides; k++) m.square(last + k, first + k, first + k + 1, last + k + 1);
    last = first;
  }
  return m.build();
}
