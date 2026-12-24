/**
 * The people who wait: somebody of life's own size, 1.8 tall, in boots, walking trousers and a jacket, with a rescue vest over
 * it whose orange is what is seen of them from far off, and one arm up, which is a mesh of its own so that it can wave.
 * They stand on nought and face along x. And the boat one of them waits in, an inflatable with an outboard on its stern.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { shop } from '../shapes';
import { HUES } from './coats';
import {
  Maker,
  add,
  coatAt,
  mix3,
  mottleAt,
  noiseAt,
  seen,
  smooth,
  sub,
  times,
  unit,
  upright,
  type Coating,
  type V2,
  type V3,
} from './maker';
import { stencilOn } from './stencil';

const WORN = {
  vest: seen(0xe0581a),
  tape: seen(0xc4c8c2),
  jacket: seen(0x44463f),
  trousers: seen(0x585141),
  boot: seen(0x2a211a),
  skin: seen(0xb5825f),
  hair: seen(0x2a1d14),
  hat: seen(0x8a2f22),
  pack: seen(0x4a4f33),
};

/** How far the hips are thrown to the side that the weight is on. */
const HIP = 0.022;
/** Where the arm that waves is hung, and what it turns about: the shoulder. */
export const SHOULDER: V3 = [0, 0.205, 1.43];
/** Where the winch's hook is before somebody who stands, when it has been put on them: a little over their breast, which both hands hold it at. */
export const HOOKED: V3 = [0.25, 0, 1.56];

const cloth =
  (hue: V3, salt: number, rough = 0.9): Coating =>
  (x, y, z, _nx, _ny, nz) => {
    const t = mottleAt(x * 6 + salt, y * 6, z * 5);
    // darker where it is folded under, and dirtied low down
    return {
      c: times(mix3(hue, HUES.soil, smooth(0.5, 0.8, t) * 0.25 + smooth(0.5, 0.1, z) * 0.3), 0.8 + 0.3 * t + 0.08 * nz),
      rough,
      open: 0.85 + 0.15 * nz,
    };
  };
/** How far a fold stands out at a place, in metres, or in. */
type Fold = (p: V3) => number;
/** The slack cloth takes up all over: pushed out and in by noise, drawn out along whichever way it hangs. */
const folds =
  (deep: number, salt: number, down = 9): Fold =>
  (p) =>
    (noiseAt(p[0] * 9 + salt, p[1] * 9, p[2] * down) - 0.5) * 2 * deep;
/** And the creases it is pushed into where a limb bends or it is gathered: `at` a height, over so much either side of it, each `apart` from the next and running round askew. */
const creased =
  (slack: Fold, ...bends: { at: number; over: number; deep: number; apart: number }[]): Fold =>
  (p) =>
    bends.reduce((sum, { at, over, deep, apart }) => {
      const near = Math.exp(-(((p[2] - at) / over) ** 2));
      const askew = p[1] * 0.35 + noiseAt(p[0] * 14 + at * 50, p[1] * 14, p[2] * 6) * apart * 1.6;
      return sum + Math.sin(((p[2] + askew) / apart) * Math.PI * 2) * deep * near;
    }, slack(p));
/** Cloth in its folds: darker in the bottom of each, where less light gets, and paler along the top, where it is rubbed. */
const folded =
  (coat: Coating, fold: Fold, deep = 0.012): Coating =>
  (x, y, z, ...n) => {
    const [of, k] = [coatAt(coat, x, y, z, ...n), Math.max(-1, Math.min(1, fold([x, y, z]) / deep))];
    return { ...of, c: times(of.c, 1 + 0.3 * k), open: (of.open ?? 1) * (k < 0 ? 1 + 0.45 * k : 1) };
  };

/** Half the outline of a sole, from the heel round to the toe, as x forward and y out from its middle. */
const SOLE: readonly V2[] = [
  [-0.118, 0],
  [-0.104, 0.034],
  [-0.06, 0.048],
  [0.03, 0.044],
  [0.12, 0.058],
  [0.18, 0.049],
  [0.213, 0.026],
  [0.221, 0],
];

/** Which way everybody who waits is turned, on the island. */
export const FACING = 0.6;
/** Where the middle of each sole is on the ground, and how far each is turned out. */
export const SOLES = [
  { x: -0.05 + 0.05 * Math.cos(0.14), y: 0.125 + 0.05 * Math.sin(0.14), turned: 0.14 },
  { x: 0.05 + 0.05 * Math.cos(0.42), y: -0.125 - 0.05 * Math.sin(0.42), turned: -0.42 },
] as const;

/** A hand flare, burnt down by half and tipped over: a tube a forearm long, scorched and split at its mouth, with fire still in it. */
export function canister(m: Maker): void {
  const tube: Coating = (x, _y, z, _nx, _ny, nz) => {
    const burnt = smooth(-0.08, 0.1, x + (noiseAt(x * 30, z * 30, 3) - 0.5) * 0.1);
    return {
      c: mix3(times(x < -0.06 ? HUES.white : HUES.orange, 0.8 + 0.2 * nz), [0.018, 0.016, 0.014], burnt * 0.95),
      rough: 0.55 + 0.4 * burnt,
      wear: 0.2,
    };
  };
  const [r, up] = [0.034, 0.034];
  m.pipe(
    [-0.15, -0.146, -0.06, 0.02, 0.09, 0.12].map((x): V3 => [x, 0, up]),
    (k) => (k === 0 ? r * 0.8 : k === 5 ? r * 1.12 : r),
    9,
    tube,
  );
  m.face(
    Array.from({ length: 9 }, (_, k): V3 => {
      const a = (-k / 9) * Math.PI * 2;
      return [-0.15, Math.cos(a) * r * 0.8, up + Math.sin(a) * r * 0.8];
    }),
    { c: HUES.zinc, rough: 0.5, metal: 0.5 },
  );
  // the fire in its mouth, a little way in, and what has run out of it and burns on the ground
  const alight = (heat: number): Coating => ({
    c: mix3([0.3, 0.02, 0.005], [1, 0.4, 0.09], heat),
    rough: 1,
    glow: heat,
  });
  m.face(
    Array.from({ length: 9 }, (_, k): V3 => {
      const a = (k / 9) * Math.PI * 2;
      return [0.105, Math.cos(a) * r, up + Math.sin(a) * r];
    }),
    alight(1),
  );
  for (let k = 0; k < 4; k++) {
    const a = k * 1.7;
    m.studs(
      0.01 + 0.004 * (k % 2),
      [[0.14 + k * 0.018, Math.sin(a) * 0.022, 0.004]],
      [0, 0, 1],
      alight(0.5 - k * 0.12),
    );
  }
}

/** A boot whose sole is on `frame`: narrow under the arch, with a round toe, and a shaft that goes up under the trousers. `s` says which foot. */
function boot(m: Maker, frame: Parameters<Maker['within']>[0], s: number): void {
  m.within(frame, () => {
    const tread = (z: number) => [
      ...SOLE.map(([x, y]): V3 => [x, y, z]),
      ...SOLE.slice(1, -1)
        .reverse()
        .map(([x, y]): V3 => [x, -y, z]),
    ];
    m.loft([tread(0), tread(0.044)], { c: times(WORN.boot, 0.75), rough: 0.9 }, true);
    m.limb(
      [
        [-0.111, 0, 0.06],
        [-0.105, 0, 0.066],
        [-0.088, 0, 0.074],
        [-0.03, 0, 0.088],
        [0.06, 0, 0.083],
        [0.14, 0, 0.068],
        [0.19, 0, 0.058],
        [0.21, 0, 0.05],
      ],
      [
        [0.008, 0.01],
        [0.026, 0.034],
        [0.041, 0.056],
        [0.045, 0.06],
        [0.044, 0.056],
        [0.054, 0.044],
        [0.045, 0.034],
        [0.024, 0.018],
      ],
      10,
      [0, 1, 0],
      cloth(WORN.boot, s, 0.6),
      { ends: true },
    );
    m.limb(
      [
        [-0.02, 0, 0.08],
        [-0.025, 0, 0.16],
        [-0.02, 0, 0.25],
      ],
      [
        [0.05, 0.06],
        [0.048, 0.055],
        [0.055, 0.06],
      ],
      10,
      [0, 1, 0],
      cloth(WORN.boot, s + 3, 0.6),
    );
  });
}

/** A pack on the back, with its lid, a roll under it, and straps over the shoulders. */
function pack(m: Maker): void {
  const { box } = shop();
  const canvas = cloth(WORN.pack, 21);
  m.mesh(box(0.16, 0.29, 0.4, 0.05, -0.225, 0, 1.2), canvas);
  m.mesh(box(0.17, 0.3, 0.1, 0.04, -0.225, 0, 1.43), canvas);
  m.mesh(box(0.06, 0.2, 0.17, 0.025, -0.32, 0, 1.13), canvas);
  m.limb(
    [
      [-0.23, -0.2, 0.965],
      [-0.23, 0.2, 0.965],
    ],
    [
      [0.06, 0.06],
      [0.06, 0.06],
    ],
    9,
    [1, 0, 0],
    cloth(seen(0x2f4650), 7),
    { ends: true },
  );
  for (const s of [-1, 1])
    m.limb(
      [
        [-0.14, s * 0.1, 1.42],
        [-0.03, s * 0.115, 1.49],
        [0.09, s * 0.125, 1.41],
        [0.15, s * 0.13, 1.27],
        [0.1, s * 0.18, 1.08],
      ],
      Array.from({ length: 5 }, (): V2 => [0.026, 0.008]),
      6,
      [0, 1, 0],
      cloth(times(WORN.pack, 0.6), s),
    );
}

/** The legs of somebody hung up under the arms: their thighs nearly level and their knees bent, one more than the other, with their boots hanging. */
function dangling(m: Maker): void {
  for (const s of [-1, 1]) {
    const up = s < 0 ? 0.06 : -0.05;
    const y = s * 0.115;
    const knee: V3 = [0.43, y + s * 0.03, 0.83 + up];
    const ankle: V3 = [0.4 - up, y + s * 0.02, 0.4 + up];
    const [toe, heel] = [Math.cos(0.55 + up), Math.sin(0.55 + up)];
    boot(
      m,
      { at: add(ankle, [-0.05, 0, -0.17]), x: [toe, s * 0.12, -heel], y: [-s * 0.12, 1, 0], z: [heel, 0, toe] },
      s,
    );
    const sag = folds(0.009, s * 4, 12);
    m.limb(
      [
        add(ankle, [-0.03, 0, -0.05]),
        add(ankle, [-0.02, 0, 0.02]),
        add(ankle, [0, 0, 0.12]),
        add(ankle, [0.02, 0, 0.26]),
        add(knee, [0.02, 0, -0.08]),
        add(knee, [0.035, 0, 0]),
        add(knee, [-0.02, 0, 0.045]),
        add(knee, [-0.12, 0, 0.04]),
        [0.18, y, 0.875 + up * 0.5],
        [0.05, y * 0.95, 0.87],
        [-0.05, y * 0.8, 0.88],
      ],
      [
        [0.07, 0.074],
        [0.077, 0.082],
        [0.07, 0.077],
        [0.074, 0.08],
        [0.077, 0.082],
        [0.076, 0.078],
        [0.082, 0.08],
        [0.088, 0.088],
        [0.098, 0.098],
        [0.104, 0.106],
        [0.09, 0.09],
      ],
      13,
      [0, 1, 0],
      folded(cloth(WORN.trousers, s * 5), sag),
      { lump: sag, ends: true },
    );
  }
}

/** Both arms brought up in front to the hook, and the strop that holds them up: from the hook under each arm and round the back, where it is padded. */
function clasping(m: Maker, skin: Coating): void {
  for (const s of [-1, 1]) {
    const sleeve = folds(0.007, 9 + s, 14);
    const wrist: V3 = add(HOOKED, [-0.045, s * 0.075, -0.09]);
    m.limb(
      [
        [0, s * 0.165, 1.44],
        [0.03, s * 0.215, 1.4],
        [0.09, s * 0.25, 1.31],
        [0.15, s * 0.262, 1.235],
        [0.185, s * 0.25, 1.225],
        [0.205, s * 0.21, 1.27],
        [0.212, s * 0.14, 1.38],
        wrist,
      ],
      [
        [0.06, 0.066],
        [0.062, 0.068],
        [0.055, 0.06],
        [0.054, 0.058],
        [0.054, 0.056],
        [0.052, 0.054],
        [0.045, 0.048],
        [0.038, 0.04],
      ],
      11,
      [1, 0, 0],
      folded(cloth(WORN.jacket, 31 + s), sleeve),
      { lump: sleeve, ends: true },
    );
    hand(
      m,
      { at: add(wrist, [0.002, -s * 0.004, 0.01]), x: [0, 0.2, 1], y: [1, 0, 0], z: [0.35, -s * 0.8, 0.5] },
      skin,
      0.9,
    );
  }
  const webbing: Coating = (x, y, z) => ({
    c: times(
      mix3(seen(0xc99a1c), HUES.soil, smooth(0.5, 0.8, mottleAt(x * 9, y * 9, z * 9)) * 0.4),
      x < -0.02 ? 0.8 : 1,
    ),
    rough: 0.8,
  });
  const half: V3[] = [
    add(HOOKED, [0, 0.012, 0.02]),
    [0.225, 0.09, 1.44],
    [0.16, 0.18, 1.32],
    [0.06, 0.235, 1.265],
    [-0.05, 0.225, 1.26],
    [-0.13, 0.15, 1.27],
    [-0.165, 0.05, 1.275],
  ];
  const round = [...half, ...half.map(([x, y, z]): V3 => [x, -y, z]).reverse()];
  m.limb(
    round,
    round.map(([x]): V2 => (x > 0.1 ? [0.026, 0.006] : [0.05, 0.014])),
    6,
    [0, 0, 1],
    webbing,
    { ends: true },
  );
}

/** Somebody made standing as they hang: tipped back in the strop, with nought at the hook. */
function hungFrom(mesh: Mesh): Mesh {
  const [c, s] = [Math.cos(0.2), Math.sin(0.2)];
  const { positions: p, normals: n } = mesh;
  for (let k = 0; k < p.length; k += 3) {
    const [x, z] = [p[k] - HOOKED[0], p[k + 2] - HOOKED[2]];
    [p[k], p[k + 2]] = [x * c - z * s, x * s + z * c];
    const [nx, nz] = [n[k], n[k + 2]];
    [n[k], n[k + 2]] = [nx * c - nz * s, nx * s + nz * c];
  }
  return mesh;
}

/**
 * Somebody, standing on nought, with a pack on their back or without one. Or `hung` from the winch, with nought where its hook is: sat back in a strop that goes under their
 * arms, both hands on the hook, and their knees up.
 */
export function personMesh(how: 'packed' | 'bare' | 'hung' = 'packed'): Mesh {
  const m = new Maker();
  const hung = how === 'hung';
  if (hung) dangling(m);
  // the weight is on one leg, straight under that hip, and the other is bent and a little before it with its foot turned out
  for (const s of hung ? [] : [-1, 1]) {
    const eased = s < 0;
    const step = eased ? 0.07 : -0.03;
    boot(m, upright([step - 0.02, s * 0.125, 0], eased ? -0.42 : 0.14), s);
    // the leg, its trousers gathered on the boot and creased behind the knee
    const knee = eased ? 0.085 : 0;
    const down: [z: number, x: number, across: number, deep: number][] = [
      [0.165, step - 0.035, 0.066, 0.07],
      [0.19, step - 0.036, 0.077, 0.082],
      [0.215, step - 0.035, 0.07, 0.076],
      [0.24, step - 0.032, 0.078, 0.084],
      [0.265, step - 0.03, 0.07, 0.077],
      [0.32, step - 0.02, 0.07, 0.077],
      [0.39, step * 0.9 + knee * 0.3, 0.071, 0.081],
      [0.43, step * 0.8 + knee * 0.55, 0.069, 0.08],
      [0.465, step * 0.75 + knee * 0.8, 0.074, 0.083],
      [0.5, step * 0.7 + knee * 0.95 + 0.012, 0.073, 0.083],
      [0.535, step * 0.65 + knee + 0.014, 0.079, 0.087],
      [0.57, step * 0.6 + knee * 0.95 + 0.01, 0.078, 0.085],
      [0.66, step * 0.45 + knee * 0.65, 0.084, 0.092],
      [0.75, step * 0.2 + knee * 0.35, 0.091, 0.101],
      [0.81, knee * 0.15, 0.094, 0.104],
      [0.86, 0, 0.1, 0.108],
      [0.95, 0, 0.1, 0.11],
    ];
    const sag = creased(
      folds(0.008, s * 4, 16),
      { at: 0.215, over: 0.06, deep: 0.007, apart: 0.052 },
      { at: 0.5, over: 0.09, deep: eased ? 0.008 : 0.005, apart: 0.07 },
      { at: 0.82, over: 0.06, deep: 0.006, apart: 0.06 },
    );
    m.limb(
      down.map(([z, x]): V3 => [x, s * (0.123 - (z - 0.17) * 0.03) + HIP * smooth(0.3, 0.9, z), z]),
      down.map(([, , a, b]): V2 => [a, b]),
      13,
      [0, 1, 0],
      folded(cloth(WORN.trousers, s * 5), sag),
      { lump: sag },
    );
  }
  // the trunk: a jacket, and the vest over it with its tape, open a little at the throat
  const trunk: [number, number, number][] = [
    [0.79, 0.045, 0.05],
    [0.82, 0.09, 0.12],
    [0.87, 0.122, 0.182],
    [0.944, 0.13, 0.19],
    [0.946, 0.136, 0.196],
    [1.03, 0.122, 0.172],
    [1.15, 0.13, 0.18],
    [1.28, 0.142, 0.198],
    [1.38, 0.135, 0.2],
    [1.44, 0.112, 0.18],
    [1.49, 0.078, 0.11],
  ];
  const [jacket, seat] = [cloth(WORN.jacket, 11), cloth(WORN.trousers, 5)];
  // the hips thrown to the side the weight is on, and the shoulders rounded forward under the pack
  const lean = (z: number) => -0.02 + smooth(0.95, 1.45, z) * 0.034;
  const sway = (z: number) => HIP * smooth(1.35, 0.9, z);
  const slack = creased(
    folds(0.007, 2),
    { at: 0.9, over: 0.05, deep: 0.006, apart: 0.06 },
    { at: 1.02, over: 0.05, deep: 0.006, apart: 0.055 },
  );
  m.limb(
    trunk.map(([z]): V3 => [lean(z), sway(z), z]),
    trunk.map(([, a, b]): V2 => [b, a]),
    20,
    [0, 1, 0],
    folded((x, y, z, ...n) => coatAt(z > 0.945 ? jacket : seat, x, y, z, ...n), slack),
    { lump: slack, ends: true },
  );
  const vest: Coating = (x, y, z, _nx, _ny, nz) => {
    const t = mottleAt(x * 6, y * 6, z * 6);
    return {
      c: times(mix3(WORN.vest, HUES.soil, smooth(0.5, 0.85, t) * 0.25), 0.88 + 0.2 * t + 0.06 * nz),
      rough: 0.85,
      open: 0.9 + 0.1 * nz,
      glow: 1,
    };
  };
  const over: [number, number, number][] = [];
  for (const z of [0.965, 1, 1.042, 1.098, 1.172, 1.228, 1.27, 1.31, 1.35, 1.39, 1.42, 1.45]) {
    const i = Math.max(0, trunk.findIndex(([h]) => h >= z) - 1);
    const [a, b] = [trunk[i], trunk[i + 1]];
    const f = (z - a[0]) / (b[0] - a[0]);
    over.push([z, a[1] + (b[1] - a[1]) * f + 0.017, a[2] + (b[2] - a[2]) * f + 0.012 - smooth(1.36, 1.45, z) * 0.035]);
  }
  const drape = creased(
    folds(0.007, 6, 5),
    { at: 1.0, over: 0.05, deep: 0.005, apart: 0.075 },
    { at: 1.3, over: 0.06, deep: 0.004, apart: 0.09 },
  );
  m.limb(
    over.map(([z]): V3 => [lean(z), sway(z), z]),
    over.map(([, a, b]): V2 => [b, a]),
    28,
    [0, 1, 0],
    folded(vest, drape, 0.016),
    { lump: drape },
  );
  // the tape sewn on it, twice round and up over each shoulder, and the zip down the front: strips of their own, a little out
  // from the cloth, since a colour that ends between one corner and the next has no edge
  const cutAt = (z: number): [deep: number, wide: number] => {
    const i = Math.min(over.length - 2, Math.max(0, over.findIndex(([h]) => h >= z) - 1));
    const [a, b] = [over[i], over[i + 1]];
    const f = (z - a[0]) / (b[0] - a[0]);
    return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  };
  const strip = (coat: Coating, zs: readonly number[], cols: number, turnAt: (col: number, wide: number) => number) => {
    let first = -1;
    for (const z of zs)
      for (let col = 0; col <= cols; col++) {
        const [deep, wide] = cutAt(z);
        const t = turnAt(col, wide);
        const [x, y] = [Math.cos(t) * deep, Math.sin(t) * wide];
        const on: V3 = [lean(z) + x, sway(z) + y, z];
        const at = add(on, times(unit([x, y, 0]), drape(on) + 0.006));
        const i = m.corner(at, unit([Math.cos(t) / deep, Math.sin(t) / wide, 0]), coat);
        if (first < 0) first = i;
      }
    m.stitch(first, zs.length, cols + 1);
  };
  const tape: Coating = (x, y, z, _nx, _ny, nz) => ({
    c: times(mix3(WORN.tape, HUES.soil, smooth(0.45, 0.9, mottleAt(x * 6, y * 6, z * 6)) * 0.3), 0.92 + 0.08 * nz),
    rough: 0.35,
    glow: 0.7,
  });
  const [round, up] = [28, over.map(([z]) => z)];
  for (const z of [1.042, 1.172]) strip(tape, [z, z + 0.056], round, (col) => (col / round) * Math.PI * 2);
  /** From `y` to `y + across` out from the middle, on the front of it: the pack is over the back. */
  const upIt = (y: number, across: number) => (col: number, wide: number) =>
    Math.asin(Math.max(-1, Math.min(1, (y + col * across) / wide)));
  const shoulder = up.filter((z) => z >= 1.228);
  for (const s of [-1, 1]) strip(tape, shoulder, 1, upIt(s * 0.09 - 0.024, 0.048));
  strip({ c: times(WORN.jacket, 0.7), rough: 0.6 }, up, 1, upIt(-0.008, 0.016));
  if (how === 'packed') pack(m);
  // the neck and the head: a jaw, a nose, a brow, ears, hair at the nape, and a knitted hat
  const skin: Coating = (x, y, z, nx) => {
    // a few weeks' beard, and the cheeks caught by the sun
    const beard = z > 1.54 ? smooth(1.625, 1.585, z) * smooth(-0.03, 0.03, x) * 0.72 : 0;
    const c = mix3(times(WORN.skin, y * y > 0.0012 ? 0.94 : 1), WORN.hair, beard);
    return { c: times(c, 0.92 + 0.1 * nx), rough: 0.6 };
  };
  m.limb(
    [
      [-0.02, 0, 1.45],
      [-0.012, 0, 1.52],
      [0, 0, 1.56],
    ],
    [
      [0.058, 0.06],
      [0.054, 0.056],
      [0.052, 0.054],
    ],
    12,
    [0, 1, 0],
    skin,
  );
  const head: [number, number, number, number][] = [
    [1.545, 0.03, 0.03, 0.032],
    [1.56, 0.03, 0.05, 0.055],
    [1.585, 0.018, 0.062, 0.078],
    [1.62, 0.008, 0.07, 0.092],
    [1.66, 0.002, 0.075, 0.097],
    [1.7, -0.002, 0.077, 0.098],
    [1.74, -0.004, 0.073, 0.092],
    [1.775, -0.006, 0.056, 0.07],
    [1.795, -0.006, 0.02, 0.026],
  ];
  m.limb(
    head.map(([z, x]): V3 => [x, 0, z]),
    head.map(([, , a, b]): V2 => [a, b]),
    18,
    [0, 1, 0],
    (x, y, z, ...n) => {
      const hair = x < -0.015 + (z - 1.6) * 0.25 && z > 1.56;
      return hair ? { c: WORN.hair, rough: 0.85 } : coatAt(skin, x, y, z, ...n);
    },
    { ends: true },
  );
  m.limb(
    [
      [0.088, 0, 1.668],
      [0.108, 0, 1.632],
      [0.112, 0, 1.615],
      [0.098, 0, 1.606],
    ],
    [
      [0.009, 0.01],
      [0.014, 0.014],
      [0.017, 0.012],
      [0.012, 0.006],
    ],
    7,
    [0, 1, 0],
    skin,
    { ends: true },
  );
  // eyes in the shade of a brow, and a mouth in the beard: nothing finer is seen from where a helicopter can be
  m.block([0.094, 0, 1.584], [0.012, 0.05, 0.007], { c: seen(0x6d3f32), rough: 0.7 });
  for (const s of [-1, 1]) {
    m.block([0.0865, s * 0.033, 1.65], [0.012, 0.024, 0.01], { c: seen(0x241d18), rough: 0.35 });
    m.block([0.09, s * 0.034, 1.669], [0.014, 0.038, 0.009], { c: WORN.hair, rough: 0.9 });
  }
  for (const s of [-1, 1])
    m.limb(
      [
        [0.0, s * 0.078, 1.612],
        [-0.008, s * 0.088, 1.64],
        [-0.006, s * 0.084, 1.668],
      ],
      [
        [0.008, 0.014],
        [0.008, 0.019],
        [0.007, 0.012],
      ],
      7,
      [0, 1, 0],
      skin,
      { ends: true },
    );
  const knit: Coating = (_x, _y, z) => ({
    c: times(WORN.hat, 0.75 + 0.3 * (Math.floor(z * 90) % 2) + (z < 1.725 ? 0.12 : 0)),
    rough: 1,
  });
  const hat: [number, number, number][] = [
    [1.683, 0.088, 0.109],
    [1.69, 0.093, 0.114],
    [1.73, 0.092, 0.113],
    [1.735, 0.084, 0.105],
    [1.775, 0.076, 0.094],
    [1.812, 0.05, 0.062],
    [1.828, 0.014, 0.017],
  ];
  m.limb(
    hat.map(([z, ,]): V3 => [-0.007 - (z - 1.68) * 0.12, 0, z]),
    hat.map(([, a, b]): V2 => [a, b]),
    18,
    [0, 1, 0],
    knit,
    { ends: true, lump: folds(0.003, 3) },
  );
  if (hung) {
    clasping(m, skin);
    return hungFrom(m.build());
  }
  // the arm that hangs, held a little off and bent, its sleeve pushed up in rolls at the elbow and the cuff, its hand half shut
  const sleeve = creased(
    folds(0.006, 9, 14),
    { at: 1.16, over: 0.07, deep: 0.007, apart: 0.052 },
    { at: 0.965, over: 0.04, deep: 0.006, apart: 0.042 },
  );
  const hangs: [x: number, y: number, z: number, across: number, deep: number][] = [
    [0.005, -0.165, 1.44, 0.062, 0.068],
    [0.004, -0.213, 1.4, 0.062, 0.068],
    [-0.012, -0.25, 1.3, 0.055, 0.061],
    [-0.028, -0.272, 1.21, 0.051, 0.056],
    [-0.034, -0.281, 1.175, 0.054, 0.059],
    [-0.032, -0.287, 1.14, 0.05, 0.055],
    [-0.018, -0.292, 1.105, 0.052, 0.056],
    [0.015, -0.296, 1.04, 0.046, 0.05],
    [0.045, -0.296, 0.985, 0.046, 0.049],
    [0.056, -0.296, 0.96, 0.041, 0.043],
    [0.068, -0.295, 0.935, 0.043, 0.045],
    [0.074, -0.295, 0.92, 0.036, 0.038],
  ];
  m.limb(
    hangs.map(([x, y, z]): V3 => [x, y, z]),
    hangs.map(([, , , a, b]): V2 => [a, b]),
    11,
    [0, 1, 0],
    folded(cloth(WORN.jacket, 31), sleeve),
    { lump: sleeve, ends: true },
  );
  hand(m, { at: [0.08, -0.294, 0.915], x: [0, 1, 0], y: [0.45, 0, 0.9], z: [0.42, 0, -0.9] }, skin, 0.75);
  return m.build();
}

/** A hand at its wrist, reaching along z with its palm across y: four fingers and a thumb, `shut` so far. */
function hand(m: Maker, frame: { at: V3; x: V3; y: V3; z: V3 }, coat: Coating, shut: number): void {
  const skin: Coating = { ...coatAt(coat, 0, 1, 0), c: times(WORN.skin, 0.95), open: 0.95 };
  m.within(frame, () => {
    m.limb(
      [
        [0, 0, -0.02],
        [0, 0, 0.02],
        [0, 0, 0.06],
        [0, 0, 0.095],
      ],
      [
        [0.026, 0.02],
        [0.034, 0.017],
        [0.042, 0.016],
        [0.04, 0.013],
      ],
      9,
      [1, 0, 0],
      skin,
      { ends: true },
    );
    for (let k = 0; k < 4; k++) {
      const x = -0.031 + k * 0.0205;
      const long = [0.062, 0.076, 0.08, 0.068][k];
      m.limb(
        [
          [x, 0, 0.088],
          [x * 1.1, 0.012 * shut, 0.088 + long * 0.5],
          [x * 1.12, 0.05 * shut, 0.088 + long * (1 - 0.35 * shut)],
        ],
        [
          [0.0098, 0.01],
          [0.0092, 0.0095],
          [0.007, 0.007],
        ],
        6,
        [1, 0, 0],
        skin,
        { ends: true },
      );
    }
    m.limb(
      [
        [0.03, 0, 0.02],
        [0.056, 0.01, 0.052],
        [0.066, 0.018, 0.085],
      ],
      [
        [0.013, 0.013],
        [0.011, 0.012],
        [0.008, 0.009],
      ],
      6,
      [0, 1, 0],
      skin,
      { ends: true },
    );
  });
}

/** The arm that waves, hung from nought: straight up from the shoulder and out, its palm to what it is waving at. */
export function armMesh(): Mesh {
  const m = new Maker();
  // the sleeve has slid down it, and lies in rolls over the elbow and at the shoulder
  const sleeve = creased(
    folds(0.006, 5, 14),
    { at: 0.24, over: 0.07, deep: 0.008, apart: 0.055 },
    { at: 0.05, over: 0.05, deep: 0.006, apart: 0.06 },
  );
  const raised: [y: number, x: number, z: number, across: number, deep: number][] = [
    [-0.05, 0, -0.02, 0.058, 0.066],
    [0.0, 0, 0.02, 0.066, 0.07],
    [0.025, -0.002, 0.07, 0.06, 0.066],
    [0.045, -0.005, 0.12, 0.056, 0.06],
    [0.065, -0.008, 0.19, 0.055, 0.059],
    [0.073, -0.01, 0.225, 0.051, 0.055],
    [0.076, -0.008, 0.255, 0.055, 0.059],
    [0.076, -0.002, 0.285, 0.05, 0.053],
    [0.074, 0.008, 0.33, 0.048, 0.05],
    [0.066, 0.02, 0.4, 0.043, 0.045],
    [0.052, 0.034, 0.47, 0.044, 0.045],
    [0.05, 0.035, 0.48, 0.036, 0.037],
  ];
  m.limb(
    raised.map(([y, x, z]): V3 => [x, y, z]),
    raised.map(([, , , a, b]): V2 => [a, b]),
    11,
    [0, 1, 0],
    folded((x, y, z, ...n) => coatAt(cloth(WORN.jacket, 41), x, y, z + 1, ...n), sleeve),
    { lump: sleeve, ends: true },
  );
  hand(
    m,
    { at: [0.038, 0.047, 0.49], x: [0, -1, 0], y: [1, 0, 0], z: [0.05, -0.05, 1] },
    { c: WORN.skin, rough: 0.6 },
    0.12,
  );
  return m.build();
}

/** How high the boards of the boat's floor are in its mesh, high enough for no swell to come up through them. */
export const BOAT_FLOOR = 0.3;
/**
 * The boat, afloat with the water at nought and its bow along x, 4.7 long and 2.4 wide: a tube round it that is drawn up at the
 * bow, boards on its floor, and a motor on its transom. It reaches further under the water than the swell drops.
 */
export function boatMesh(): Mesh {
  const m = new Maker();
  const { box } = shop();
  const hull = seen(0xb04a20);
  const tube: Coating = (x, y, z, _nx, _ny, nz) => {
    const t = mottleAt(x * 2.2, y * 2.2, z * 3);
    // what the sea has just washed is dark and shines, and over it is the line of scum it leaves
    const wet = smooth(0.27, 0.15, z + (noiseAt(x * 1.7, y * 1.7) - 0.5) * 0.08);
    const scum = smooth(0.05, 0, Math.abs(z - 0.27)) * noiseAt(x * 4, y * 4, 2);
    let c = mix3(hull, seen(0xd98a62), smooth(0.45, 0.85, t) * 0.55 + (nz > 0.8 ? 0.15 : 0));
    // seams each length, and a grey patch or two where it has been mended
    if (Math.abs(((x + 2.4) % 1.1) - 0.55) < 0.05) c = times(c, 0.72);
    c = mix3(c, seen(0x3a3a34), wet * 0.35 + scum * 0.4 + smooth(0.72, 0.8, t) * 0.25);
    return {
      c: times(c, (0.9 + 0.15 * t) * (1 - 0.45 * wet)),
      rough: 0.6 - 0.42 * wet,
      open: 1 - 0.25 * smooth(0.1, -0.2, z),
      glow: 1,
    };
  };
  const r = 0.33;
  const path: V3[] = [];
  const side = 0.84;
  const rise = (x: number) => 0.15 + smooth(0.6, 2.3, x) * 0.24;
  for (const x of [-2.45, -2.3, -2.05, -1.4, -0.7, 0, 0.7, 1.15]) path.push([x, side, rise(x)]);
  for (let k = 1; k < 10; k++) {
    const a = (k / 10) * Math.PI;
    const x = 1.15 + Math.sin(a) * 0.95;
    path.push([x, Math.cos(a) * side, rise(x)]);
  }
  for (const x of [1.15, 0.7, 0, -0.7, -1.4, -2.05, -2.3, -2.45]) path.push([x, -side, rise(x)]);
  const last = path.length - 1;
  const wide = (k: number) => {
    const e = Math.min(k, last - k);
    return e === 0 ? 0.06 : e === 1 ? 0.21 : e === 2 ? r : r;
  };
  // the tube, cut fine along so that its seams are seen
  const fine: V3[] = [];
  const radii: number[] = [];
  for (let k = 0; k < last; k++) {
    const n = Math.max(1, Math.ceil(Math.hypot(...sub(path[k + 1], path[k])) / 0.14));
    for (let i = 0; i < n; i++) {
      fine.push(add(path[k], times(sub(path[k + 1], path[k]), i / n)));
      radii.push(wide(k) + (wide(k + 1) - wide(k)) * (i / n));
    }
  }
  fine.push(path[last]);
  radii.push(wide(last));
  m.pipe(fine, (k) => radii[k], 14, tube, { ends: true });
  // the floor, its boards, the keel under it and the transom
  const floor: Coating = (x, y, z) => {
    const t = mottleAt(x * 3, y * 3, z);
    return {
      c: times(
        mix3(seen(0x4b4c49), seen(0x2a2b29), smooth(0.35, 0.7, t)),
        Math.abs(((x + 3) % 0.5) - 0.25) > 0.235 ? 0.5 : 1,
      ),
      rough: 0.6,
      open: 0.65,
    };
  };
  m.sheet([-2.0, -side + 0.1, BOAT_FLOOR], [3.9, 0, 0], [0, 2 * side - 0.2, 0], 36, 8, floor);
  m.sheet([-2.05, -side, -0.13], [3.6, 0, 0], [0, 2 * side, 0], 1, 1, { c: times(hull, 0.4), rough: 0.5 });
  m.mesh(box(0.09, 2 * side - 0.3, 0.62, 0.02, -2.02, 0, 0.3), (x, y, z) => ({
    c: times(seen(0x6e6250), 0.7 + 0.5 * mottleAt(x * 4, y * 3, z * 4)),
    rough: 0.7,
  }));
  m.mesh(box(0.3, 2 * side - 0.36, 0.05, 0.015, -0.85, 0, 0.56), (x, y, z) => ({
    c: times(seen(0x8a7e68), 0.7 + 0.4 * mottleAt(x * 4, y * 3, z)),
    rough: 0.8,
  }));
  m.mesh(box(0.34, 0.24, 0.3, 0.04, -1.55, -0.42, BOAT_FLOOR + 0.15), { c: seen(0x8c1f14), rough: 0.5, wear: 0.15 });
  // the motor: its cowl, its leg and its tiller
  const cowl: Coating = (x, y, z) => ({
    c: times(z > 0.86 ? seen(0x2a2d31) : seen(0x1c1e20), 0.9 + 0.3 * mottleAt(x * 5, y * 5, z * 5)),
    rough: 0.35,
    wear: 0.05,
  });
  m.mesh(box(0.44, 0.3, 0.34, 0.09, -2.24, 0, 0.88), cowl);
  m.mesh(box(0.3, 0.24, 0.12, 0.04, -2.24, 0, 0.67), cowl);
  m.mesh(box(0.15, 0.09, 1.1, 0.03, -2.26, 0, 0.12), cowl);
  m.pipe(
    [
      [-2.06, 0, 0.82],
      [-1.75, 0.02, 0.87],
      [-1.5, 0.05, 0.86],
    ],
    0.02,
    6,
    { c: HUES.black, rough: 0.8 },
    { ends: true },
  );
  m.sheet([-2.4, -0.152, 0.86], [0.3, 0, 0], [0, 0, 0.05], 1, 1, { c: HUES.white, rough: 0.5 });
  // the rubbing strake along its side, and the line over it, looped from patch to patch
  const from = 14;
  const reach = fine.length - 2 * from;
  const beside = (t: number, turn: number, off: number): V3 => {
    const at = Math.min(reach - 0.001, t * reach);
    const k = from + Math.floor(at);
    const w = unitFlat(sub(fine[k + 1], fine[k]));
    const p = add(fine[k], times(sub(fine[k + 1], fine[k]), at % 1));
    const out = Math.cos(turn) * (r + off);
    return [p[0] - w[1] * out, p[1] + w[0] * out, p[2] + Math.sin(turn) * (r + off)];
  };
  m.pipe(
    Array.from({ length: 90 }, (_, k) => beside(k / 89, -0.05, 0.0)),
    0.032,
    5,
    { c: seen(0x2c2d2e), rough: 0.8 },
    { ends: true },
  );
  const loops = 19;
  const steps = 6;
  const cord: V3[] = [];
  for (let k = 0; k <= loops * steps; k++)
    cord.push(beside(k / (loops * steps), 0.52 - Math.sin(((k % steps) / steps) * Math.PI) * 0.34, 0.012));
  m.pipe(cord, 0.013, 4, { c: seen(0xa89f88), rough: 0.9 });
  for (let k = 0; k <= loops; k++)
    m.studs(0.05, [beside(k / loops, 0.52, -0.004)], sub(beside(k / loops, 0.52, 1), beside(k / loops, 0.52, 0)), {
      c: seen(0x2c2d2e),
      rough: 0.8,
    });
  // its number, on the shoulder of each side
  const ink: Coating = { c: seen(0x1c1c1c), rough: 0.7 };
  const tall = 0.2;
  for (const s of [-1, 1])
    stencilOn(
      m,
      'S-14',
      (along, over) => {
        const turn = 0.72 + over / r;
        const n: V3 = [0, s * Math.cos(turn), Math.sin(turn)];
        return { at: [s * (0.4 - along), s * side + n[1] * (r + 0.004), rise(0) + n[2] * (r + 0.004)], n };
      },
      tall,
      ink,
    );
  return m.build();
}
const unitFlat = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / l, a[1] / l, 0];
};
