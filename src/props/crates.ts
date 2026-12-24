/**
 * What is carried and what is hidden: the parcel, a timber crate on runners with battens nailed over its ends, ratchet straps
 * round it and its marks sprayed on; and the package, a moulded case of the kind that is dropped out of aircraft, its
 * blue-grey paint scuffed through at the corners.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { shop } from '../shapes';
import { HUES } from './coats';
import {
  Maker,
  SECTION,
  clamp,
  coatAt,
  dice,
  mix3,
  mottleAt,
  noiseAt,
  seen,
  smooth,
  times,
  type Coating,
  type V3,
} from './maker';
import { stencil } from './stencil';

/** The parcel's size, said once: the crate that is drawn, and what it sits on and hangs under. */
export const CRATE = { side: 1.5, height: 1.1 };

/** Sawn pine that has stood outside: grey at the ends and where it is wet, yellow where it is new. */
const PINE = { new: seen(0x937a56), old: seen(0x8a7355), wet: seen(0x42321f) };

const board = (salt: number, shade: number, long: 0 | 1 | 2, foot = 0): Coating => {
  const at = [0, 0, 0];
  return (x, y, z) => {
    [at[0], at[1], at[2]] = [x, y, z];
    // the grain runs the way the board does, so what varies does so across it, and slowly along it
    const run = at[long];
    const [p, q] = [at[(long + 1) % 3], at[(long + 2) % 3]];
    const grain = noiseAt(run * 1.6 + salt * 3.7, p * 14, q * 14 + salt);
    const old = mottleAt(run * 1.7 + salt * 9, p * 3, q * 3);
    let c = mix3(PINE.new, PINE.old, smooth(0.25, 0.7, old * 0.6 + shade * 0.6));
    // damp gets in at the ends of a board first, and up from the ground
    const end = smooth(0.5, 0.75, Math.abs(run) + (grain - 0.5) * 0.25);
    c = mix3(
      c,
      PINE.wet,
      clamp(smooth(0.5, 0.85, grain) * 0.4 + end * 0.3 + smooth(0.32, 0, z - foot + (grain - 0.5) * 0.3) * 0.6),
    );
    return { c: times(c, 1 + shade * 0.45), rough: 0.9 };
  };
};

/** The parcel, `side` square and `height` tall, stood on nought: its timber, and what holds it shut. */
export function crateMeshes({ side, height }: { side: number; height: number }): { wood: Mesh; straps: Mesh } {
  const wood = new Maker();
  const roll = dice(4242);
  const h = side / 2;
  const foot = 0.1;
  let n = 0;
  /** A board standing on `at`, its grain along `long`, without the faces that are against others. */
  const plank = (at: V3, size: V3, long: 0 | 1 | 2, without = '', open = 1) => {
    const coat = board(++n, roll(), long);
    const cuts: V3 = [1, 1, 1];
    cuts[long] = 4;
    wood.block(at, size, (x, y, z, ...f) => ({ ...coatAt(coat, x, y, z, ...f), open }), cuts, without);
  };
  const inner = h - 0.035;
  // dark inside, seen only in the gaps between the boards
  wood.block([0, 0, foot], [2 * inner - 0.04, 2 * inner - 0.04, height - foot - 0.05], {
    c: times(PINE.wet, 0.25),
    rough: 1,
    open: 0.3,
  });
  for (const y of [-0.55, 0, 0.55]) plank([0, y, 0], [side - 0.04, 0.12, foot], 0, '+z', 0.7);
  const rows = 6;
  const tall = (height - foot - 0.03) / rows;
  for (let k = 0; k < rows; k++) {
    const z = foot + k * tall;
    const gap = 0.012 + roll() * 0.012;
    for (const s of [-1, 1]) {
      plank([0, s * inner, z], [2 * inner, 0.03, tall - gap], 0, s < 0 ? '+y-x+x' : '-y-x+x');
      plank([s * inner, 0, z], [0.03, 2 * inner - 0.06, tall - gap], 1, s < 0 ? '+x-y+y' : '-x-y+y');
    }
  }
  const across = 7;
  for (let k = 0; k < across; k++) {
    const wide = (2 * h) / across;
    plank([0, -h + (k + 0.5) * wide, height - 0.032], [side, wide - 0.012 - roll() * 0.01, 0.032], 0, '-z');
  }
  // battens: up every corner, round the top and the foot, and one aslant on two of the sides
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      plank([x * (h - 0.055), y * (h - 0.006), foot], [0.11, 0.03, height - foot - 0.035], 2, y < 0 ? '+y+z' : '-y+z');
      plank([x * (h - 0.006), y * (h - 0.07), foot], [0.03, 0.11, height - foot - 0.035], 2, x < 0 ? '+x+z' : '-x+z');
    }
  for (const s of [-1, 1])
    for (const z of [foot, height - 0.145]) {
      plank([0, s * (h - 0.006), z], [side - 0.23, 0.028, 0.1], 0, s < 0 ? '+y-x+x' : '-y-x+x');
      plank([s * (h - 0.006), 0, z], [0.028, side - 0.26, 0.1], 1, s < 0 ? '+x-y+y' : '-x-y+y');
    }
  for (const s of [-1, 1]) {
    const [a, b]: V3[] = [
      [s * (h - 0.004), -h + 0.16, foot + 0.12],
      [s * (h - 0.004), h - 0.16, height - 0.17],
    ];
    wood.bar(SECTION.flat(0.1, 0.024), a, b, [0, -0.6, 1], board(++n, roll(), 1), { lengths: 4 });
  }
  const nails: V3[] = [];
  for (const s of [-1, 1])
    for (const x of [-h + 0.05, h - 0.05])
      for (let k = 0; k < rows; k++) nails.push([x, s * (h + 0.009), foot + (k + 0.5) * tall]);
  for (const p of nails) wood.studs(0.011, [p], [0, Math.sign(p[1]), 0], { c: HUES.rustDark, rough: 0.7 });

  // ---- the straps: two bands of webbing, a ratchet on each, corner boards under them, and the marks
  const m = new Maker();
  const web =
    (salt: number): Coating =>
    (x, y, z) => {
      const t = mottleAt(x * 3 + salt, y * 3, z * 3);
      return {
        c: times(mix3(ORANGE, HUES.soil, smooth(0.45, 0.85, t) * 0.4), 0.85 + 0.25 * t),
        rough: 0.9,
        wear: -0.6,
      };
    };
  const iron: Coating = (x, y, z) => {
    const t = mottleAt(x * 5, y * 5, z * 5);
    return { c: mix3(HUES.zinc, HUES.rust, smooth(0.4, 0.7, t)), rough: 0.5, metal: 0.5, wear: t * 0.6 };
  };
  const [w, p] = [0.12, 0.012];
  const top = height + p;
  for (const x of [-0.36, 0.4]) {
    const lie = (roll() - 0.5) * 0.05;
    const round: V3[] = [
      [x, -h - 0.014 - p, 0.02],
      [x + lie * 0.4, -h - 0.014 - p, height - 0.05],
      [x + lie * 0.6, -h + 0.03, top],
      [x + lie, 0, top + 0.004],
      [x + lie, h - 0.03, top],
      [x + lie * 0.5, h + 0.014 + p, height - 0.05],
      [x, h + 0.014 + p, 0.02],
    ];
    for (let k = 0; k + 1 < round.length; k++)
      m.bar(SECTION.strip(w), round[k], round[k + 1], [1, 0, 0], web(x * 7), { lengths: k === 0 || k === 5 ? 3 : 2 });
    for (const s of [-1, 1]) {
      m.bar(
        SECTION.angle(0.09),
        [x - s * 0.1, s * (h + 0.018), height + 0.006],
        [x + s * 0.1, s * (h + 0.018), height + 0.006],
        [0, -s, 0],
        iron,
      );
    }
    // the ratchet, half way up the near side
    const z = 0.55 + roll() * 0.12;
    m.block([x, -h - 0.05, z], [0.15, 0.045, 0.17], iron);
    m.bar(SECTION.round(0.02, 6), [x - 0.09, -h - 0.06, z + 0.04], [x + 0.09, -h - 0.06, z + 0.04], [0, 0, 1], iron, {
      round: true,
      ends: true,
    });
    m.bar(SECTION.flat(0.13, 0.012), [x, -h - 0.075, z + 0.02], [x, -h - 0.1, z + 0.2], [1, 0, 0], iron, {
      ends: true,
    });
    // and its loose end, hanging
    m.bar(SECTION.strip(w), [x + 0.005, -h - 0.045, z], [x + 0.03, -h - 0.04, z - 0.32], [1, 0, 0.05], web(9), {
      lengths: 2,
    });
  }
  // a ring at each corner of the lid, which it is slung by, and an amber light stick pushed in under the webbing on top and on each long side
  for (const x of [-1, 1])
    for (const y of [-1, 1]) m.block([x * (h - 0.045), y * (h - 0.045), height], [0.06, 0.06, 0.03], iron);
  for (const [from, to] of [
    [
      [-0.62, 0.2, top + 0.035],
      [-0.08, 0.27, top + 0.035],
    ],
    [
      [0.14, -h - 0.06, 0.95],
      [0.66, -h - 0.06, 0.93],
    ],
    [
      [-0.1, h + 0.06, 0.94],
      [-0.62, h + 0.06, 0.96],
    ],
  ] as [V3, V3][])
    lightStick(m, from, to, [0.95, 0.3, 0.02], 0.26);
  const ink =
    (c: V3): Coating =>
    (x, y, z) => ({ c, rough: 0.9, wear: -0.1 + noiseAt(x * 6, y * 6, z * 6) * 0.5 });
  const black = ink(seen(0x231d18));
  const off = h + 0.013;
  stencil(m, 'CHOPDROP', [-0.32, -off, 0.72], [1, 0, 0], [0, 0, 1], 0.105, black);
  stencil(m, 'CARGO 72', [-0.32, -off, 0.34], [1, 0, 0], [0, 0, 1], 0.1, black);
  stencil(m, 'FRAGILE', [0.34, off, 0.62], [-1, 0, 0], [0, 0, 1], 0.12, ink(seen(0x7a1f16)));
  stencil(m, '^^', [0.02, off, 0.3], [-1, 0, 0], [0, 0, 1], 0.2, ink(seen(0x7a1f16)));
  return { wood: wood.build(), straps: m.build() };
}

/** The orange that what must be found from the air is dyed. */
const ORANGE = seen(0xe8641a);

/** A light stick from one point to another, capped at both its ends, alight in a colour by so much of its group's glow. */
function lightStick(m: Maker, from: V3, to: V3, colour: V3, glow: number): void {
  const cap: Coating = { c: times(CASE.dark, 0.7), rough: 0.7 };
  const along = (t: number): V3 => [0, 1, 2].map((k) => from[k] + (to[k] - from[k]) * t) as V3;
  m.pipe([along(0.07), along(0.93)], 0.032, 6, { c: colour, rough: 0.4, glow });
  m.pipe([from, along(0.08)], 0.04, 6, cap);
  m.pipe([along(0.92), to], 0.04, 6, cap);
}

/**
 * The panel laid out on a pad by a parcel that waits, for whoever is looking for it from the air: a strip of orange cloth 3 m long and 0.6 wide with a white bar at
 * each end, rucked, and held down by a bag of sand at each corner. It is nowhere a hand high.
 */
export function panelMesh(): Mesh {
  const m = new Maker();
  const [L, W] = [3, 0.6];
  const k = 6;
  // across it, and twice at each edge of the white bars, so that one is sewn to the other and does not run into it
  const along = [1.12, 1.32].flatMap((at) => [-at - 0.004, -at + 0.004, at - 0.004, at + 0.004]);
  for (let i = 0; i <= 20; i++) along.push((i / 20 - 0.5) * L);
  along.sort((a, b) => a - b);
  const high = (x: number, y: number): number => {
    const edge = smooth(0, 0.12, Math.min(L / 2 - Math.abs(x), W / 2 - Math.abs(y)));
    return 0.018 + edge * (0.012 + 0.035 * smooth(0.5, 0.9, noiseAt(x * 3.1 + y * 1.3 + 9, y * 1.1)));
  };
  const cloth: Coating = (x, y) => {
    const t = mottleAt(x * 2.3, y * 2.3, 4);
    const bar = Math.abs(Math.abs(x) - 1.22) < 0.1;
    const ruck = (high(x + 0.05, y) - high(x - 0.05, y)) * 9;
    return {
      c: times(
        mix3(bar ? HUES.white : ORANGE, HUES.soil, smooth(0.5, 0.85, t) * 0.35),
        clamp(0.95 + 0.12 * t - ruck, 0.6, 1.15),
      ),
      rough: 0.85,
      glow: 0.5,
    };
  };
  let first = -1;
  for (const x of along)
    for (let j = 0; j <= k; j++) {
      const y = (j / k - 0.5) * W;
      const hem = (noiseAt(x * 2.2, y * 9 + 3) - 0.5) * 0.05;
      const e = 0.04;
      const z = [high(x - e, y), high(x + e, y), high(x, y - e), high(x, y + e)];
      const at = m.corner([x, y + hem, high(x, y)], [(z[0] - z[1]) / (2 * e), (z[2] - z[3]) / (2 * e), 1], cloth);
      if (first < 0) first = at;
    }
  m.stitch(first, along.length, k + 1);
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      const sand: Coating = (a, b, c) => ({
        c: times(mix3(seen(0x8d8062), HUES.soil, mottleAt(a * 9, b * 9, c * 9) * 0.7), 0.7 + 3 * c),
        rough: 1,
      });
      const [px, py] = [x * (L / 2 - 0.1), y * (W / 2 - 0.04)];
      m.limb(
        [
          [px - 0.13, py + 0.03 * x, 0.045],
          [px - 0.06, py + 0.01, 0.055],
          [px + 0.06, py - 0.01, 0.055],
          [px + 0.13, py - 0.03 * y, 0.045],
        ],
        [
          [0.05, 0.03],
          [0.085, 0.045],
          [0.085, 0.045],
          [0.05, 0.03],
        ],
        8,
        [0, 1, 0],
        sand,
        { ends: true },
      );
    }
  return m.build();
}

/** The case's own paint, and what it is scuffed to. */
export const CASE = { blue: seen(0x465962), pale: seen(0x657278), dark: seen(0x22282c) };

/** The hidden package, stood on nought, 2.1 long: a case of two halves, ribbed, latched and strapped, with the wood's dirt on it. */
export function caseMesh(): Mesh {
  const m = new Maker();
  const { box } = shop();
  const [L, W, H] = [2.1, 1.45, 1.2];
  const seam = 0.74;
  const shell =
    (part: number): Coating =>
    (x, y, z, _nx, _ny, nz) => {
      const t = mottleAt(x * 1.7 + part, y * 1.7, z * 1.7);
      const fine = noiseAt(x * 8, y * 8, z * 8 + part);
      // how near one of its edges it is: the second nearest of its three pairs of faces
      const off = [L / 2 - Math.abs(x), W / 2 - Math.abs(y), Math.min(z, H + 0.03 - z)].sort((a, b) => a - b)[1];
      const edge = smooth(0.13, 0.02, off + (fine - 0.5) * 0.12);
      let c = mix3(CASE.blue, CASE.pale, clamp(smooth(0.45, 0.8, t) * 0.6 + edge * 0.35));
      // mud splashed up from the ground, and what has fallen on the lid
      const mud = clamp(
        smooth(0.6, 0.05, z + (fine - 0.5) * 0.6) * 0.85 +
          (nz > 0.7 ? smooth(0.48, 0.7, t) * 0.8 : smooth(0.6, 0.8, fine) * 0.35),
      );
      c = mix3(c, mix3(HUES.soil, HUES.moss, smooth(0.4, 0.7, fine) * 0.6), mud);
      return {
        c: times(c, 0.85 + 0.25 * fine),
        rough: 0.55 + 0.35 * mud,
        wear: -0.12 + t * 0.26 + edge * 0.5,
        glow: 0.03 * (1 - mud * 0.8),
      };
    };
  const dark: Coating = (x, y, z) => ({
    c: times(CASE.dark, 0.7 + 0.6 * mottleAt(x * 4, y * 4, z * 4)),
    rough: 0.7,
    wear: 0.1,
  });
  const scuffed: Coating = (x, y, z) => ({
    c: mix3(times(CASE.dark, 0.9), HUES.soil, smooth(0.35, 0.05, z) * 0.7),
    rough: 0.75,
    wear: 0.15 + 0.4 * noiseAt(x * 9, y * 9, z * 9),
  });
  const iron: Coating = (x, y, z) => ({
    c: mix3(HUES.zinc, HUES.rust, smooth(0.45, 0.7, mottleAt(x * 6, y * 6, z * 6))),
    rough: 0.45,
    metal: 0.6,
  });
  const rib = (at: V3, size: V3, coat: Coating, without: string) =>
    m.block(at, size, coat, [1, size[1] > 0.5 ? 3 : 1, size[2] > 0.3 ? 2 : 1], without);
  // the two halves, and the lip where they meet
  m.mesh(box(L - 0.06, W - 0.06, seam, 0.07, 0, 0, seam / 2 + 0.04), shell(1), 0.3);
  m.mesh(box(L - 0.06, W - 0.06, H - seam, 0.09, 0, 0, seam + (H - seam) / 2 + 0.03), shell(2), 0.3);
  m.mesh(box(L + 0.02, W + 0.02, 0.05, 0.018, 0, 0, seam + 0.01), shell(3), 0.6);
  m.mesh(box(L + 0.02, W + 0.02, 0.05, 0.018, 0, 0, seam + 0.068), shell(4), 0.6);
  // ribs moulded up its sides and over its lid, and the blocks at its corners it is stacked by
  for (const x of [-0.72, -0.36, 0.36, 0.72])
    for (const s of [-1, 1]) {
      if (Math.abs(x) > 0.5)
        rib([x, s * (W / 2 - 0.025), 0.09], [0.13, 0.06, seam - 0.14], shell(x * 9), s < 0 ? '+y' : '-y');
      rib([x, s * (W / 2 - 0.025), seam + 0.11], [0.13, 0.06, H - seam - 0.2], shell(x * 9 + 4), s < 0 ? '+y' : '-y');
    }
  for (const y of [-0.32, 0.32])
    for (const s of [-1, 1])
      rib([s * (L / 2 - 0.025), y, 0.09], [0.06, 0.13, seam - 0.14], shell(y * 9), s < 0 ? '+x' : '-x');
  for (const x of [-0.72, -0.36, 0, 0.36, 0.72]) rib([x, 0, H + 0.005], [0.13, W - 0.34, 0.05], shell(x * 5 + 7), '-z');
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      m.mesh(box(0.24, 0.24, 0.3, 0.05, x * (L / 2 - 0.1), y * (W / 2 - 0.1), 0.15), scuffed);
      m.mesh(box(0.22, 0.22, 0.24, 0.05, x * (L / 2 - 0.1), y * (W / 2 - 0.1), H - 0.07), scuffed);
    }
  // latches along the seam, handles at the ends, and a valve
  for (const s of [-1, 1])
    for (const x of [-0.54, 0, 0.54]) {
      m.block([x, s * (W / 2 + 0.02), seam - 0.09], [0.13, 0.035, 0.22], iron);
      m.block([x, s * (W / 2 + 0.045), seam - 0.03], [0.08, 0.02, 0.12], iron);
    }
  for (const s of [-1, 1]) {
    m.block([s * (L / 2 - 0.02), 0, 0.36], [0.05, 0.36, 0.2], { c: times(CASE.dark, 0.5), rough: 0.8, open: 0.5 });
    m.pipe(
      [
        [s * (L / 2 + 0.01), -0.13, 0.5],
        [s * (L / 2 + 0.045), -0.11, 0.42],
        [s * (L / 2 + 0.045), 0.11, 0.42],
        [s * (L / 2 + 0.01), 0.13, 0.5],
      ],
      0.018,
      6,
      dark,
    );
  }
  // two straps round it, faded, and its number
  for (const x of [-0.54, 0.54]) {
    const web: Coating = (a, b, c) => ({ c: times(CASE.dark, 0.9 + 0.7 * mottleAt(a * 4, b * 4, c * 4)), rough: 0.9 });
    const [w, h] = [W / 2 + 0.012, H + 0.062];
    for (const [a, b] of [
      [
        [x, -w, 0.05],
        [x, -w, h - 0.05],
      ],
      [
        [x, -w, h - 0.05],
        [x, -w + 0.05, h],
      ],
      [
        [x, -w + 0.05, h],
        [x, w - 0.05, h],
      ],
      [
        [x, w - 0.05, h],
        [x, w, h - 0.05],
      ],
      [
        [x, w, h - 0.05],
        [x, w, 0.05],
      ],
    ] as [V3, V3][])
      m.bar(SECTION.strip(0.08), a, b, [1, 0, 0], web, { lengths: 3 });
  }
  // light sticks pushed in under the straps, cold blue, which are what is seen of it by night
  const stick = (from: V3, to: V3) => lightStick(m, from, to, [0.05, 0.32, 0.62], 1);
  stick([-0.66, -0.3, H + 0.098], [0.02, -0.24, H + 0.098]);
  stick([0.66, 0.34, H + 0.098], [-0.04, 0.27, H + 0.098]);
  for (const s of [-1, 1]) stick([-0.3 * s, s * (W / 2 + 0.05), 0.98], [0.36 * s, s * (W / 2 + 0.05), 1.0]);
  const white: Coating = (x, y, z) => ({
    c: times(HUES.white, 0.85),
    rough: 0.8,
    wear: 0.1 + noiseAt(x * 6, y * 6, z * 6) * 0.5,
    glow: 0.03,
  });
  stencil(m, 'DROP-04', [-0.4, -W / 2 + 0.024, 0.34], [1, 0, 0], [0, 0, 1], 0.13, white);
  stencil(m, 'DROP-04', [0.4, W / 2 - 0.024, 0.34], [-1, 0, 0], [0, 0, 1], 0.13, white);
  return m.build();
}
