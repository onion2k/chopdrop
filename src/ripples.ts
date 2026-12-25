/**
 * What is stirred on the water: the place the rotor blows on while it is low over any, which goes with it, and the rings that spread from
 * under it, one every half second, and from the bucket as it goes in and while it is in. Each ring stays where it was made, and goes out and
 * fades by the game's own time, so a game held behind the panel holds them, and the same flight makes the same ones.
 *
 * The renderer draws at most twelve rings, and bends the light on the water by them; here is which twelve. The first is the place blown on, told
 * as a ring of no age yet, which the renderer passes over and our own lines in its shader read (`wtBlown` in `matter/water.ts`). The rotor's
 * rings have their own room and the bucket's theirs, so that neither takes the other's, each written over the oldest of its kind. Nothing is made
 * after the first. It is only looked at: nothing in the game reads it.
 */
import { RING_LIFE } from './clear-water';
import { ROTOR_SPRAY } from './effects';

/**
 * How often the rotor makes one and for how long it lasts, in seconds, how many are kept for the rotor and how many for the bucket;
 * and how big they are: the rotor's at its lowest and hardest, the bucket's as it goes in, and each `lap` seconds while it is in. The place
 * under the rotor is stirred up and settles again, and follows it, by `settles` seconds; `hover` is as hard as a rotor pulls that holds it up,
 * which is as rough as the water gets.
 */
export const RIPPLES = {
  every: 0.5,
  life: RING_LIFE,
  rotor: 7,
  bucket: 4,
  settles: 0.6,
  hover: 0.5,
  blown: 0.9,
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
  /** Where the bucket is, which its rings go out from. */
  bucketX: number;
  bucketY: number;
}

/** What a ring is, here and to the renderer: where it is, x and y, when it was made or how old it is, and how big. */
const FLOATS = 4;
/** A shade over a step's rounding, so a ring that falls due on a step is made on it. */
const SOON = 1e-6;
/** The age the place under the rotor is told as having, by which it is known for what it is, and how little of it is none. */
const PLACE = -1;
const NONE = 0.01;

export class Ripples {
  /** What there is as the renderer takes it, the first `count`, written over in place at each step: the place under the rotor, where it is stirred, and the rings. */
  readonly data = new Float32Array((1 + RIPPLES.rotor + RIPPLES.bucket) * FLOATS);
  count = 0;

  private readonly made = new Float64Array(this.data.length - FLOATS);
  /** The place under the rotor: where it is, how rough, 0 to 1, and when it was last worked out. */
  private readonly place = { x: 0, y: 0, rough: 0, at: -Infinity };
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
    // as strong as the spray it throws up
    const { reach, full } = ROTOR_SPRAY;
    const low = Math.max(0, Math.min(1, (reach - by.above) / (reach - full)));
    this.settle(t, by, low * Math.min(1, by.thrust / RIPPLES.hover));
    const beat = Math.floor(t / every + SOON);
    if (beat !== this.beat) {
      this.beat = beat;
      const size = low * by.thrust * blown;
      if (size > 0) {
        this.make(this.rotorNext, by.x, by.y, t, size);
        this.rotorNext = (this.rotorNext + 1) % rotor;
      }
    }
    const entered = by.dipped && !this.dipped;
    if (entered || (by.dipped && t - this.lapped >= lap - SOON)) {
      this.make(rotor + this.bucketNext, by.bucketX, by.bucketY, t, entered ? splash : small);
      this.bucketNext = (this.bucketNext + 1) % bucket;
      this.lapped = t;
    }
    this.dipped = by.dipped;

    this.count = 0;
    if (this.place.rough > NONE) {
      const { x, y, rough } = this.place;
      this.put(x, y, PLACE, rough);
    }
    for (let o = 0; o < this.made.length; o += FLOATS) {
      const age = t - this.made[o + 2];
      if (age >= life) continue;
      this.put(this.made[o], this.made[o + 1], age, this.made[o + 3]);
    }
  }

  private put(x: number, y: number, age: number, size: number): void {
    const at = this.count++ * FLOATS;
    this.data[at] = x;
    this.data[at + 1] = y;
    this.data[at + 2] = age;
    this.data[at + 3] = size;
  }

  /** The place under the rotor brought on to the time `t`: toward the helicopter, and toward as rough as `wanted`. One begun out of nothing begins under it. */
  private settle(t: number, { x, y }: Readonly<Stirred>, wanted: number): void {
    const { place } = this;
    // the first step there is has no time behind it, and a place stirred up all at once was whole on the first frame
    const past = place.at === -Infinity ? 0 : t - place.at;
    const come = 1 - Math.exp(-past / RIPPLES.settles);
    const begun = place.rough > NONE;
    // it is left where it was by a helicopter that has gone up or in over the land, and settles there
    if (wanted > 0) {
      place.x = begun ? place.x + (x - place.x) * come : x;
      place.y = begun ? place.y + (y - place.y) * come : y;
    }
    place.rough += (wanted - place.rough) * come;
    place.at = t;
  }

  private make(slot: number, x: number, y: number, t: number, size: number): void {
    const o = slot * FLOATS;
    this.made[o] = x;
    this.made[o + 1] = y;
    this.made[o + 2] = t;
    this.made[o + 3] = size;
  }
}
