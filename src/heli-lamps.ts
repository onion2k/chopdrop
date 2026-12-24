/**
 * The lamps the helicopter carries: where each is, how wide its lens, what light it gives, and when. A real machine's
 * are small and deep in colour, hardly told by day, and by night a glare that hides the lens: so a lens is never drawn
 * larger than it is, and what makes a lamp of it is the glare round it (`heli-through.ts`) and what it throws on the
 * tail (`heli-paint.ts`), both of which go by the dark.
 */
import type { V3 } from './shapes';

export type When = 'steady' | 'beacon' | 'strobe' | 'landing';
interface HeliLamp {
  readonly at: V3;
  /** Which way its lens looks. */
  readonly way: V3;
  readonly wide: number;
  readonly colour: V3;
  readonly when: When;
  /** How far its glare reaches from it at midnight, in metres. */
  readonly glare: number;
}

const RED: V3 = [1, 0.012, 0.004];
const GREEN: V3 = [0.01, 1, 0.22];
const WHITE: V3 = [1, 0.97, 0.92];
const WARM: V3 = [1, 0.84, 0.6];

/**
 * Red is to the left and green to the right, as at sea, and white behind; the beacons stand on the fin and hang under
 * the belly.
 */
export const HELI_LAMPS: readonly HeliLamp[] = [
  { at: [-6.17, 1.012, 3.33], way: [0, 1, 0], wide: 0.034, colour: RED, when: 'steady', glare: 0.3 },
  { at: [-6.17, -1.012, 3.33], way: [0, -1, 0], wide: 0.034, colour: GREEN, when: 'steady', glare: 0.3 },
  { at: [-6.41, 0, 2.39], way: [-1, 0, 0], wide: 0.035, colour: WARM, when: 'steady', glare: 0.22 },
  { at: [-6.3, 0, 3.385], way: [0, 0, 1], wide: 0.075, colour: RED, when: 'beacon', glare: 0.8 },
  { at: [-0.9, 0, 0.625], way: [0, 0, -1], wide: 0.075, colour: RED, when: 'beacon', glare: 0.8 },
  { at: [-6.44, 0.99, 3.4], way: [-1, 0, 0], wide: 0.03, colour: WHITE, when: 'strobe', glare: 1.1 },
  { at: [-6.44, -0.99, 3.4], way: [-1, 0, 0], wide: 0.03, colour: WHITE, when: 'strobe', glare: 1.1 },
  { at: [1.62, 0.2, 0.71], way: [0.8, 0, -0.6], wide: 0.11, colour: WARM, when: 'landing', glare: 0.7 },
  { at: [1.62, -0.2, 0.71], way: [0.8, 0, -0.6], wide: 0.11, colour: WARM, when: 'landing', glare: 0.7 },
  // the searchlight under its nose, which is where the beam it throws ahead comes from
  { at: [1.45, 0, 0.445], way: [0.955, 0, -0.296], wide: 0.2, colour: WARM, when: 'landing', glare: 0.85 },
];

/** How long a beacon's sweep and a strobe's spark last, and how often each comes, in seconds of the game. */
export const FLASH = { beacon: { every: 1.1, long: 0.2 }, strobe: { every: 1.3, long: 0.05, again: 0.16 } } as const;

/**
 * How bright lamp `k` is at game time `t`, 0 to 1; `beam` is how far the beam ahead of the helicopter has come on,
 * which the lamps under the nose are.
 */
export function lampAt(k: number, t: number, beam: number): number {
  switch (HELI_LAMPS[k].when) {
    case 'steady':
      return 1;
    case 'beacon':
      return beaconAt(t, k);
    case 'strobe':
      return strobeAt(t);
    case 'landing':
      return beam;
  }
}

/** The beacons turn one after the other: a swell as the lamp comes round, and dark between. */
export function beaconAt(t: number, k: number): number {
  const since = ago(t - k * 0.37, FLASH.beacon.every) / FLASH.beacon.long;
  return since < 1 ? Math.sin(since * Math.PI) ** 2 : 0;
}
/** The strobes go twice together, full at once and gone. */
export function strobeAt(t: number): number {
  const { every, long, again } = FLASH.strobe;
  return ago(t, every) < long || ago(t - again, every) < long ? 1 : 0;
}
/** How long ago it was last due, coming round every `every` seconds. */
const ago = (t: number, every: number): number => ((t % every) + every) % every;
