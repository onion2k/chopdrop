/**
 * The lines of the helicopter: the skins it is drawn over, the edges cut in them and what its blades are, which the
 * machine is built to, its paint is drawn by, and the shaders are told. It is of the sort of a Hughes 500: an egg,
 * short and tall, widest just behind the front seats and drawn in fast to a thin straight boom that leaves it high on
 * its back. X is ahead, Y to the left and Z up, with the skids' base at nought. The rotors and the skids are where the
 * game has them (`HELICOPTER.size`), and the rest is in proportion to those, a tenth over the real one's size.
 */
import { HELICOPTER } from './helicopter';
import { Loft } from './heli-form';

/** The egg. Its nose is as round as it is because it is drawn by where a ball's would be, and not by even steps. */
export const HULL = new Loft([
  [-2.12, 0.14, 1.97, 2.26, 2.12, 2, 2],
  [-2.0, 0.25, 1.75, 2.31, 2.05, 2, 2],
  [-1.8, 0.395, 1.41, 2.36, 1.92, 2.05, 2.05],
  [-1.55, 0.54, 1.095, 2.405, 1.78, 2.1, 2.1],
  [-1.2, 0.69, 0.825, 2.455, 1.62, 2.2, 2.2],
  [-0.8, 0.8, 0.655, 2.495, 1.49, 2.3, 2.3],
  [-0.35, 0.86, 0.578, 2.515, 1.41, 2.35, 2.35],
  [0.1, 0.875, 0.555, 2.505, 1.37, 2.35, 2.4],
  [0.55, 0.858, 0.56, 2.45, 1.33, 2.3, 2.35],
  [0.95, 0.805, 0.582, 2.345, 1.3, 2.25, 2.3],
  [1.3, 0.72, 0.625, 2.18, 1.27, 2.15, 2.25],
  [1.6, 0.605, 0.69, 1.975, 1.23, 2.1, 2.15],
  [1.83, 0.462, 0.785, 1.735, 1.2, 2.05, 2.05],
  [1.96, 0.335, 0.885, 1.535, 1.18, 2, 2],
  [2.03, 0.225, 0.97, 1.385, 1.17, 2, 2],
  [2.058, 0.15, 1.035, 1.302, 1.168, 2, 2],
  [2.07, 0.085, 1.095, 1.24, 1.167, 2, 2],
  [2.075, 0.02, 1.147, 1.187, 1.167, 2, 2],
]);
/**
 * The fairing on its roof, from the mouth the engine breathes by, round the mast's foot, and back down into the hull.
 */
export const DOGHOUSE = new Loft([
  [-2.0, 0.05, 2.12, 2.325, 2.24, 2, 2],
  [-1.7, 0.15, 2.14, 2.445, 2.28, 2.1, 2],
  [-1.25, 0.24, 2.24, 2.575, 2.37, 2.3, 2],
  [-0.75, 0.315, 2.29, 2.7, 2.41, 2.5, 2],
  [-0.25, 0.365, 2.32, 2.775, 2.43, 2.6, 2],
  [0.15, 0.385, 2.32, 2.775, 2.42, 2.6, 2],
  [0.42, 0.38, 2.29, 2.71, 2.38, 2.6, 2],
  [0.52, 0.37, 2.26, 2.665, 2.35, 2.6, 2],
]);
/** The boom: round, thin and all but straight, from inside the egg's back to the tail rotor's gearbox. */
export const BOOM = new Loft([
  [-6.4, 0.02, 2.37, 2.41, 2.39, 2, 2],
  [-6.375, 0.068, 2.322, 2.458, 2.39, 2, 2],
  [-6.3, 0.096, 2.292, 2.484, 2.388, 2, 2],
  [-6.1, 0.106, 2.279, 2.491, 2.385, 2, 2],
  [-4.0, 0.14, 2.127, 2.407, 2.267, 2, 2],
  [-2.1, 0.17, 1.985, 2.325, 2.155, 2, 2],
  [-1.6, 0.17, 1.955, 2.295, 2.125, 2, 2],
]);

/** The edges of what opens in it, along x, and up z. */
export const LINES = {
  /**
   * The boom's joint, the back of the rear door at its sill, where the two doors meet, and the front of the front door
   * at its sill and at its head.
   */
  joint: -2.18,
  back: -0.86,
  split: 0.04,
  front: 1.3,
  pillar: 0.84,
  /** Up z: the doors' feet, the sills and the heads of the windows. */
  foot: 0.79,
  sill: 1.24,
  head: 2.2,
} as const;

/** From nought to one between two places along x, easily. */
const over = (x: number, a: number, b: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/**
 * How high the white of its belly comes up the egg's side at `x`: along under the doors, and from there up by no more than a hand
 * or two, to go round the back well under the pipe. It is a belly and no more: the back is what is seen the longest, and is orange.
 */
export const sweepAt = (x: number): number => 1.19 - 0.07 * over(x, 0.2, 2.1) + 0.15 * over(x, -0.6, -1.9);
/** And how high the line along the boom is, from its collar to where it runs out under it. */
export const boomLineAt = (x: number): number => 1.98 + 0.07 * over(x, -2.3, -4.2);

/**
 * The exhaust: one pipe out of the very back of the egg, `out` from its foot to its mouth and pointing a little `down`, in radians;
 * how `wide` it is from its middle to the edge of its lip, up and down, and how much wider across; and how `deep` it goes in.
 */
export const EXHAUST = { at: [-1.56, 0, 1.69], down: 0.16, out: 0.634, wide: 0.152, oval: 1.22, deep: 0.9 } as const;
/**
 * The louvre the engine breathes out by, low on its left door: where its middle is, how long and how tall it is, and of how many slats. There is
 * one, since a pair either side of the pipe is a face.
 */
export const LOUVRE = { x: -1.4, z: 1.5, long: 0.21, tall: 0.15, slats: 5 } as const;

/**
 * What a blade of each rotor is, drawn as itself or as its blur: how wide and where it begins, how many there are, and
 * the bands at its tip, each from so far in from the end, which are there to be seen turning.
 */
export const BLADE = {
  count: 5,
  chord: 0.215,
  root: 0.62,
  black: [0.021, 0.022, 0.025],
  bands: [
    { from: 0.36, colour: [0.36, 0.33, 0.27] },
    { from: 0.18, colour: [0.36, 0.075, 0.012] },
  ],
} as const;
export const TAIL_BLADE = {
  count: 2,
  chord: 0.15,
  root: 0.2,
  black: [0.021, 0.022, 0.025],
  bands: [
    { from: 0.17, colour: [0.36, 0.33, 0.27] },
    { from: 0.07, colour: [0.36, 0.03, 0.012] },
  ],
} as const;

/**
 * How far its blades stand up from level, in radians, its rotor turning at `speed` and pulling so hard: they droop at
 * rest, and lift as they are flung out and loaded. The blades, their blur and their shadow all go by it, so that none
 * of them jumps as one gives way to another.
 */
export function coneAt(speed: number, thrust: number): number {
  const share = Math.min(1, speed / HELICOPTER.rotorFull) ** 2;
  return CONE.rest + (CONE.full - CONE.rest) * share * (0.45 + 0.55 * thrust);
}
const CONE = { rest: -0.035, full: 0.055 };

/**
 * Its skids: tubes so thick, so far out either side and so far up, flat from one place along to another and turned up
 * from there to the toe.
 */
export const SKID = { out: 1.08, up: 0.045, thick: 0.045, from: -1.84, to: 1.75, toe: [2.14, 0.405] } as const;
/** Where each strut leaves the hull and where it stands on its skid, on the left. */
export const STRUTS = [
  { top: [0.86, 0.46, 0.74], foot: [1.02, 1.07, 0.1] },
  { top: [-0.42, 0.46, 0.76], foot: [-0.72, 1.07, 0.1] },
] as const;

/**
 * Where the cargo hook hangs under its belly and where the hoist's cable leaves its drum, for what is slung from them.
 */
export const HOOK: readonly [number, number, number] = [0, 0, 0.18];
export const HOIST: readonly [number, number, number] = [-0.34, -1.03, 2.2];

/**
 * The speed over which what turns is drawn as its blur, in radians a second, and how much of a sixtieth of a second an
 * eye is open.
 */
export const BLUR = { from: 9, open: 0.85 } as const;
