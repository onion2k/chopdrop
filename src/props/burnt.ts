/**
 * What a fire leaves that stands or lies on the ground it has burnt (`burntGround`, in `laid.ts`): wood that did not burn, and the trunks left
 * standing, their branches burnt back to stubs.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import type { Heightfield } from '../heightfield';
import { Maker, clamp, dice, mix3, mottleAt, noiseAt, smooth, times, type Coating, type V2, type V3 } from './maker';

/**
 * How much of what did not burn lies about on a patch: how many pieces of it, how far across each is and how high it may stand, which is
 * less than a skid is off the ground, and how far out from the patch's middle they lie.
 */
export const LITTER = { pieces: 4, across: 4.4, high: 0.42, out: { from: 0.8, to: 3.1 } } as const;

/**
 * The litter of patch `patch`, whose middle is at `spot`, as it lies on `land`, written into `out` after that of the patches before
 * it: each piece turned and sized by the dice, and sheared to the slope it is on.
 */
export function layLitter(out: Float32Array, patch: number, spot: { x: number; y: number }, land: Heightfield): void {
  const roll = dice(patch * 53 + 11);
  for (let k = 0; k < LITTER.pieces; k++) {
    const a = ((k + roll() * 0.7) / LITTER.pieces) * Math.PI * 2 + patch;
    const far = LITTER.out.from + (LITTER.out.to - LITTER.out.from) * Math.sqrt(roll());
    const [yaw, size] = [roll() * Math.PI * 2, 0.7 + roll() * 0.3];
    const [x, y] = [spot.x + Math.cos(a) * far, spot.y + Math.sin(a) * far];
    const e = LITTER.across * 0.3;
    const gx = (land.heightAt(x + e, y) - land.heightAt(x - e, y)) / (2 * e);
    const gy = (land.heightAt(x, y + e) - land.heightAt(x, y - e)) / (2 * e);
    const [c, s] = [Math.cos(yaw) * size, Math.sin(yaw) * size];
    const o = (patch * LITTER.pieces + k) * 16;
    out.set([c, s, gx * c + gy * s, 0, -s, c, gy * c - gx * s, 0, 0, 0, size, 0], o);
    out.set([x, y, land.heightAt(x, y), 1], o + 12);
  }
}

/** Wood that has been through a fire: black, split in squares, and grey with ash along its top. */
const charred =
  (salt: number): Coating =>
  (x, y, z, _nx, _ny, nz) => {
    const split = smooth(0.38, 0.55, noiseAt(x * 11 + salt, y * 11, z * 11));
    const ash = smooth(0.45, 0.8, mottleAt(x * 2.2, y * 2.2, salt)) * smooth(0.1, 0.9, nz);
    return {
      c: times(mix3([0.014, 0.0125, 0.0115], [0.1, 0.095, 0.088], ash * 0.45), 0.5 + 0.7 * split),
      rough: 1,
      open: 0.45,
    };
  };

/**
 * What did not burn: a bough or two come down, bent and forked, sticks strewn anyhow, the stalks of a bush still standing, and
 * lumps of charcoal. Low enough for a helicopter to come down among.
 */
export function litterMesh(): Mesh {
  const m = new Maker();
  const roll = dice(67);
  const r = LITTER.across / 2;
  /** A piece of wood lying from a place, `long` and `thick` at its butt, that bends as it goes, with so many boughs left on it. */
  const lying = (x: number, y: number, way: number, long: number, thick: number, boughs: number, salt: number) => {
    const n = Math.max(3, Math.round(long / 0.32));
    const path: V3[] = [];
    let a = way;
    let [px, py] = [x, y];
    for (let k = 0; k <= n; k++) {
      // it lies on the ground at its butt and is held off it by what is under the rest
      path.push([px, py, thick * 0.7 + 0.05 * Math.sin((k / n) * Math.PI * 1.4 + salt)]);
      a += (roll() - 0.5) * 0.5;
      px += (Math.cos(a) * long) / n;
      py += (Math.sin(a) * long) / n;
    }
    m.limb(
      path,
      path.map((_, k): V2 => {
        const w = thick * (1 - (0.75 * k) / n) * (0.85 + 0.3 * roll());
        return [w, w * 0.9];
      }),
      thick > 0.05 ? 6 : 4,
      [0, 0, 1],
      charred(salt),
      { ends: true },
    );
    for (let k = 0; k < boughs; k++) {
      const at = path[1 + Math.floor(roll() * (n - 1))];
      const off = a + (roll() < 0.5 ? 1 : -1) * (0.5 + roll() * 0.6);
      const l = long * (0.18 + 0.22 * roll());
      const up = Math.min(LITTER.high - at[2] - 0.05, roll() * 0.3);
      m.limb(
        [
          at,
          [at[0] + Math.cos(off) * l * 0.5, at[1] + Math.sin(off) * l * 0.5, at[2] + up * 0.7],
          [at[0] + Math.cos(off + 0.3) * l, at[1] + Math.sin(off + 0.3) * l, at[2] + up],
        ],
        [thick * 0.42, thick * 0.3, thick * 0.14].map((w): V2 => [w, w]),
        4,
        [0, 0, 1],
        charred(salt + k),
      );
    }
  };
  lying(-r * 0.7, -0.4, 0.35, 3.1, 0.095, 4, 1);
  lying(0.5, r * 0.75, -1.9, 1.9, 0.055, 3, 5);
  for (let k = 0; k < 9; k++) {
    const [a, out] = [roll() * 6.28, Math.sqrt(roll()) * r * 0.85];
    lying(Math.cos(a) * out, Math.sin(a) * out, roll() * 6.28, 0.35 + roll() * 0.8, 0.012 + roll() * 0.02, 0, k + 9);
  }
  // the stalks of a bush burnt back to its root, each leaning out from it
  for (let k = 0; k < 9; k++) {
    const a = k * 2.4 + roll();
    const [lean, tall] = [0.1 + roll() * 0.28, 0.16 + roll() * (LITTER.high - 0.18)];
    const [x, y] = [0.9 + Math.cos(a) * 0.08, -1.1 + Math.sin(a) * 0.08];
    m.limb(
      [
        [x, y, -0.05],
        [x + Math.cos(a) * lean * 0.5, y + Math.sin(a) * lean * 0.5, tall * 0.6],
        [x + Math.cos(a + 0.4) * lean, y + Math.sin(a + 0.4) * lean, tall],
      ],
      [0.016, 0.012, 0.006].map((w): V2 => [w, w]),
      4,
      [1, 0, 0],
      charred(k),
    );
  }
  // charcoal, in lumps no two of which are one shape
  for (let k = 0; k < 12; k++) {
    const [a, out, big] = [roll() * 6.28, Math.sqrt(roll()) * r * 0.8, 0.02 + roll() * 0.035];
    const at: V3 = [Math.cos(a) * out, Math.sin(a) * out, big * 0.3];
    const turn = roll() * 6.28;
    const ring = (z: number, w: number): V3[] =>
      Array.from({ length: 4 }, (_, s) => {
        const b = turn + s * 1.571 + (roll() - 0.5) * 0.5;
        return [at[0] + Math.cos(b) * big * w, at[1] + Math.sin(b) * big * w * 0.7, at[2] + z * big];
      });
    m.loft([ring(-0.6, 1.1), ring(0.6, 0.8)], charred(k + 30), true);
  }
  return m.build();
}

/** One tree in so many is broken off, and stands so much of its height as this at the least and the most. */
export const BROKEN = { oneIn: 3, from: 0.4, to: 0.7 } as const;

/** How much of its height a burnt tree is left standing: all of it, or what is under where it broke. */
export function standing(tree: number): number {
  const roll = dice(tree * 7919 + 13);
  return roll() * BROKEN.oneIn < 1 ? BROKEN.from + (BROKEN.to - BROKEN.from) * roll() : 1;
}

/** Whether a burnt tree is one that forked: nearly all of the broad ones, and one in so many of the rest. */
export const forked = (tree: number, broad: boolean): boolean => dice(tree * 6841 + 5)() < (broad ? 0.85 : 0.15);

/** How many of its own radii a trunk is tall, about: it is made so, and then brought down to one tall. */
const TALL = 60;

/**
 * A trunk left standing, one tall and one wide at its foot, to be drawn out to each tree's own: a pole nearly as thick at its top as at its foot,
 * a little off upright and bent, broken off, with the stubs of its boughs hanging from it all the way up. A thick one that came to a point, with a few
 * long boughs that curled up, was a thorn. It is made as tall as it will stand and pressed down after:
 * made one tall, a round of it square to the way it leans was as long as the tree.
 */
export function charredTrunk(): Mesh {
  const m = new Maker();
  const roll = dice(29);
  const path: V3[] = [];
  const levels = [-0.03, 0.015, 0.06, 0.2, 0.38, 0.56, 0.74, 0.9, 0.975, 1];
  for (const t of levels) path.push([...bend(Math.max(0, t)), t * TALL]);
  m.limb(
    path,
    levels.map((t) => [wide(t), wide(t) * 0.93]),
    8,
    [1, 0, 0],
    bark,
    { ends: true, lump: ([x, y, z]) => (noiseAt(x * 2, y * 2, (z * 14) / TALL) - 0.5) * 0.2 },
  );
  // where it broke it is all splinters
  const [tx, ty] = bend(1);
  for (let k = 0; k < 5; k++) {
    const a = k * 1.26 + roll();
    const [x, y] = [tx + Math.cos(a) * 0.24, ty + Math.sin(a) * 0.24];
    m.limb(
      [
        [x, y, 0.99 * TALL],
        [x + (roll() - 0.5) * 0.3, y + (roll() - 0.5) * 0.3, (1.004 + 0.022 * roll()) * TALL],
      ],
      [0.16, 0.03].map((w): V2 => [w, w * 0.6]),
      3,
      [1, 0, 0],
      bark,
    );
  }
  for (let k = 0; k < 36; k++) {
    const t = 0.14 + ((k + roll() * 0.8) / 36) * 0.84;
    const a = k * 2.39996 + roll() * 0.7;
    const [bx, by] = bend(t);
    // most have burnt back to a stub, and a few are left longer, the lower the longer, crooked where they are
    const long = (1.7 + roll() ** 4 * 9) * (1.15 - 0.75 * t);
    const from = wide(t) * 0.5;
    const hangs = roll() < 0.82 ? -0.004 - roll() * 0.0036 * long : 0.004 + roll() * 0.01;
    const crook = (roll() - 0.5) * 0.9;
    const out = (share: number, up: number, off: number): V3 => {
      const [dx, dy] = [Math.cos(a + off), Math.sin(a + off)];
      return [bx + dx * (from + long * share), by + dy * (from + long * share), (t + up) * TALL];
    };
    m.limb(
      [out(0, 0, 0), out(0.55, hangs * 0.25, crook * 0.25), out(1, hangs, crook)],
      [0.26, 0.17, 0.09].map((w): V2 => [w, w]),
      3,
      [-Math.sin(a), Math.cos(a), 0],
      bark,
    );
  }
  return pressed(m.build());
}

/**
 * What a tree that forked has over its pole, made as that is and placed with it: the great limbs of its crown, going up and out and burnt off short, each
 * with a bough or two on it.
 */
export function charredFork(): Mesh {
  const m = new Maker();
  const roll = dice(83);
  /** A limb from a place, so far out and up in all, bowed up as it goes, and what is left on it. */
  const limb = (from: V3, a: number, out: number, up: number, thick: number, boughs: number) => {
    const turns = (roll() - 0.5) * 0.8;
    const at = (t: number): V3 => [
      from[0] + Math.cos(a + turns * t) * out * t ** 0.8,
      from[1] + Math.sin(a + turns * t) * out * t ** 0.8,
      from[2] + up * TALL * t ** 1.25,
    ];
    const cuts = [0, 0.3, 0.65, 1];
    m.limb(
      cuts.map(at),
      cuts.map((t): V2 => [thick * (1 - 0.55 * t), thick * (1 - 0.55 * t)]),
      thick > 0.3 ? 6 : 4,
      [-Math.sin(a), Math.cos(a), 0],
      bark,
      { ends: true },
    );
    for (let k = 0; k < boughs; k++)
      limb(
        at(0.35 + 0.5 * roll()),
        a + (k % 2 ? 1 : -1) * (0.6 + roll() * 0.7),
        out * (0.3 + 0.3 * roll()),
        up * (0.15 + 0.35 * roll()),
        thick * 0.45,
        0,
      );
  };
  for (const [t, a, out, up] of [
    [0.34, 0.4, 7.5, 0.3],
    [0.42, 2.7, 8.5, 0.26],
    [0.5, 4.5, 6.5, 0.32],
    [0.62, 1.5, 5, 0.2],
  ])
    limb([...bend(t), t * TALL], a, out, up, 0.62 - 0.3 * t, 3);
  return pressed(m.build());
}

/** Charred bark: black, split in squares, with ash on what faces up and to one side. */
const bark: Coating = (x, y, high, nx) => {
  const z = high / TALL;
  const a = Math.atan2(y, x);
  const split = smooth(0.4, 0.55, noiseAt(Math.cos(a) * 3.5, Math.sin(a) * 3.5, z * 46));
  const ash = smooth(0.35, 0.75, noiseAt(Math.cos(a) * 1.4 + 3, Math.sin(a) * 1.4, z * 6)) * clamp(0.35 + 0.65 * nx);
  return {
    c: times(mix3([0.016, 0.014, 0.0125], [0.115, 0.108, 0.098], ash * 0.7), 0.45 + 0.8 * split),
    rough: 1,
    // it gives nothing back of the sky but its colour
    open: 0.5,
  };
};
/** How far out of upright a pole is so far up it. A radius is a hand or so and a height some metres, so what looks a lean of four degrees is several of its own widths. */
const bend = (t: number): [number, number] => [
  3.1 * t + Math.sin(t * 5.2) * 0.34,
  Math.sin(t * 3.7 + 2) * 0.5 - 0.4547,
];
/** And how wide it is there. */
const wide = (t: number) =>
  (1.3 - smooth(-0.02, 0.06, t) * 0.3) * (1 - 0.45 * Math.max(0, t) ** 1.6) * (t > 0.99 ? 0.7 : 1);
/** What was made `TALL`, one tall: the renderer turns a way out as it does a place, by how tall and how wide the tree is, so both are pressed down alike. */
function pressed(made: Mesh): Mesh {
  for (let k = 2; k < made.positions.length; k += 3) {
    made.positions[k] /= TALL;
    made.normals[k] /= TALL;
  }
  return made;
}
