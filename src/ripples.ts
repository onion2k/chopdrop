/**
 * The rings on the water: spreading out from under the rotor while it is low over any water, one every half second, and from the
 * bucket as it goes in and while it is in. Each stays where it was made, and goes out and fades by the game's own time, so a game
 * held behind the panel holds them, and the same flight makes the same ones.
 *
 * The renderer draws at most twelve, and bends the light on the water by them; here is which twelve. The rotor has its own
 * and the bucket its own, so that neither takes the other's room, each written over the oldest of its kind. Nothing is made after
 * the first. It is only looked at: nothing in the game reads it.
 */
import { RING_LIFE } from './clear-water';
import { ROTOR_SPRAY } from './effects';

/**
 * How often the rotor makes one and for how long it lasts, in seconds, how many are kept for the rotor and how many for the bucket;
 * and how big they are: the rotor's at its lowest and hardest, the bucket's as it goes in, and each `lap` seconds while it is in.
 */
export const RIPPLES = {
  every: 0.5,
  life: RING_LIFE,
  rotor: 8,
  bucket: 4,
  blown: 1.6,
  splash: 1.8,
  lap: 0.8,
  small: 0.7,
} as const;

/** What stirs the water at a step: where the helicopter is, how far its hub is over the water under it, `Infinity` where there is none, how hard its rotor pulls, 0 to 1, and whether its bucket is in the water. */
export interface Stirred {
  x: number;
  y: number;
  above: number;
  thrust: number;
  dipped: boolean;
}

/** What a ring is, here and to the renderer: where it is, x and y, when it was made or how old it is, and how big. */
const FLOATS = 4;
/** A shade over a step's rounding, so a ring that falls due on a step is made on it. */
const SOON = 1e-6;

export class Ripples {
  /** The rings as the renderer takes them, the first `count` of them, written over in place at each step. */
  readonly data = new Float32Array((RIPPLES.rotor + RIPPLES.bucket) * FLOATS);
  count = 0;

  private readonly made = new Float64Array(this.data.length);
  /** Which of the rotor's half seconds it is, when the bucket last made one, whether it was in, and which of each kind is the oldest. */
  private beat = -1;
  private lapped = -Infinity;
  private dipped = false;
  private rotorNext = 0;
  private bucketNext = 0;

  constructor() {
    for (let k = 2; k < this.made.length; k += FLOATS) this.made[k] = -Infinity;
  }

  /** The water as it is at the game's time `t`, seconds, stirred by `by`. */
  step(t: number, by: Readonly<Stirred>): void {
    const { every, life, rotor, bucket, blown, splash, lap, small } = RIPPLES;
    const beat = Math.floor(t / every + SOON);
    if (beat !== this.beat) {
      this.beat = beat;
      // as strong as the spray it throws up, and as hard as it pulls
      const { reach, full } = ROTOR_SPRAY;
      const size = Math.min(1, (reach - by.above) / (reach - full)) * by.thrust * blown;
      if (size > 0) {
        this.make(this.rotorNext, by, t, size);
        this.rotorNext = (this.rotorNext + 1) % rotor;
      }
    }
    const entered = by.dipped && !this.dipped;
    if (entered || (by.dipped && t - this.lapped >= lap - SOON)) {
      this.make(rotor + this.bucketNext, by, t, entered ? splash : small);
      this.bucketNext = (this.bucketNext + 1) % bucket;
      this.lapped = t;
    }
    this.dipped = by.dipped;

    this.count = 0;
    for (let o = 0; o < this.made.length; o += FLOATS) {
      const age = t - this.made[o + 2];
      if (age >= life) continue;
      const at = this.count++ * FLOATS;
      this.data[at] = this.made[o];
      this.data[at + 1] = this.made[o + 1];
      this.data[at + 2] = age;
      this.data[at + 3] = this.made[o + 3];
    }
  }

  private make(slot: number, { x, y }: Readonly<Stirred>, t: number, size: number): void {
    const o = slot * FLOATS;
    this.made[o] = x;
    this.made[o + 1] = y;
    this.made[o + 2] = t;
    this.made[o + 3] = size;
  }
}
