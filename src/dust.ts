/**
 * What the rotor raises off dry ground: a low ring of dust that rolls out from under the hub, grains skittering ahead of it, and whatever lies there
 * and is light enough to go, straw and leaves and ash. It is of whatever is under each place the wind strikes, so that over a beach half of it is
 * sand and half of it is spray, and over stone and concrete there is hardly any.
 *
 * It begins well out from the middle and goes outward, and is never as high as the skids for long, because what is in the middle is a pad, or a
 * person, that the player has come down to see.
 */
import type { Bursts, Look, Rgb } from './bursts';
import { HELICOPTER } from './helicopter';

/** What is under a place, as the rotor's air finds it. */
export interface Under {
  /** The ground, and the water over it, `-Infinity` for none. */
  z: number;
  level: number;
  /** How much of it goes up as dust, 0 to 1, and of what colour. */
  dust: number;
  colour: Rgb;
  /** How much lies about on it that would be blown away, 0 to 1, and of what colour. */
  litter: number;
  leaf: Rgb;
  /** How much of the light in the open it has, 0 to 1: all of it but in the shade of something. */
  shade: number;
}

/** Writes what is under a place into `out`. */
export type Underfoot = (x: number, y: number, out: Under) => void;

export const nothingUnder = (): Under => ({
  z: 0,
  level: -Infinity,
  dust: 0,
  colour: [0, 0, 0],
  litter: 0,
  leaf: [0, 0, 0],
  shade: 1,
});

type Stream = Look & { rate: number; out: number; up: number };

/** What it has of the night's air, which is what smoke high up has of it: it lies on ground that has less, and shone there. */
const NIGHT = 0.45;

/**
 * It is all there is of it with the skids `full` metres over the ground, and none at `reach`. Each of the streams comes up at a ring of places `radius`
 * from under the hub, the nearest of them no nearer than `near` of that, and by its `rate` a second at each place.
 */
export const DUST = {
  full: 3,
  reach: 12,
  radius: 6.2,
  near: 0.72,
  /** How far it falls behind when the helicopter goes over, in seconds of its way for each metre it is up. */
  lags: 1 / 14,
  /** The steepest the ground may go up or down and the dust go with it. */
  slope: 0.7,
  /** Up the wind it stands for less long, by this share, or what is blown back would lie over what is under the hub. */
  upwind: 0.45,
  /** How much of its thickness is left to it where there is no light at all: in a wood what is seen to fly is mostly leaves. */
  unlit: 0.4,
  puffs: {
    kind: 'dust',
    rate: 18,
    out: 14,
    up: 0.9,
    spread: 2.6,
    life: 2.4,
    lifeSpread: 0.45,
    size: 0.8,
    growth: 1.6,
    colour: [0, 0, 0],
    alpha: 1,
    gravity: -0.012,
    night: NIGHT,
  } as Stream,
  grains: {
    kind: 'leaf',
    rate: 26,
    out: 11,
    up: 1.3,
    spread: 4.5,
    life: 0.75,
    lifeSpread: 0.4,
    size: 0.04,
    growth: 0,
    colour: [0, 0, 0],
    alpha: 0.85,
    gravity: 1,
    tumble: 3,
    night: NIGHT,
  } as Stream,
  litter: {
    kind: 'leaf',
    rate: 5,
    out: 9,
    up: 2.6,
    spread: 3.2,
    life: 2.3,
    lifeSpread: 0.5,
    size: 0.1,
    growth: 0,
    colour: [0, 0, 0],
    alpha: 1,
    gravity: 0.22,
    tumble: 1.6,
    night: NIGHT,
  } as Stream,
} as const;

/** How much of it there is with the skids so far over the ground and the rotor pulling so hard. */
export function dustAt(height: number, strength: number): number {
  const k = Math.min(1, Math.max(0, (DUST.reach - height) / (DUST.reach - DUST.full)));
  return k * k * Math.min(1, strength / 0.5);
}

/** What the dust reads of the helicopter: where its skids are, how it goes, and how hard its rotor blows, 0 to 1. */
export interface Blown {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  strength: number;
}

const STREAMS = [DUST.puffs, DUST.grains, DUST.litter] as const;

export class Dust {
  private readonly acc: Float64Array;
  private readonly beyond: Under = nothingUnder();
  private readonly tint: Rgb = [0, 0, 0];

  /** `n` places at a time round the ring. */
  constructor(n: number) {
    this.acc = Float64Array.from({ length: n * STREAMS.length }, (_, k) => (k * 0.6180339887498949) % 1);
  }

  static room(n: number): number {
    return n * STREAMS.length;
  }

  /**
   * Place `k` of the ring, `under` it what there is, `dt` seconds of it: its middle at (x, y) and the way out from it (c, s). What it puts in `out`,
   * and how many particles.
   */
  step(
    k: number,
    dt: number,
    from: Readonly<Blown>,
    under: Readonly<Under>,
    x: number,
    y: number,
    c: number,
    s: number,
    windX: number,
    windY: number,
    underfoot: Underfoot,
    out: Bursts,
  ): number {
    if (under.level > under.z || (under.dust <= 0 && under.litter <= 0)) return 0;
    const much = dustAt(from.z - under.z, from.strength);
    if (much <= 0) return 0;
    const { acc, beyond, tint } = this;
    let count = 0;
    for (let i = 0; i < STREAMS.length; i++) {
      const look = STREAMS[i];
      const a = k * STREAMS.length + i;
      acc[a] += look.rate * dt * much * (i === 2 ? under.litter : under.dust);
      const n = Math.floor(acc[a]);
      if (n === 0) continue;
      acc[a] -= n;
      // it goes along the ground, up a slope or down it
      if (count === 0) underfoot(x + c * 5, y + s * 5, beyond);
      const rise = Math.max(-DUST.slope, Math.min(DUST.slope, (Math.max(beyond.z, beyond.level) - under.z) / 5));
      const fast = look.out * (0.55 + 0.45 * much);
      const floor = under.z - (rise < 0 ? 5 : 1);
      const r = out.put(look, x, y, under.z + 0.25, c * fast, s * fast, look.up + rise * fast, n, floor);
      // it is in the light there is where it is let go and where it is going to, half and half
      const lit = (under.shade + beyond.shade) / 2;
      const of = i === 2 ? under.leaf : under.colour;
      for (let c = 0; c < 3; c++) tint[c] = of[c] * lit;
      out.tint(look, tint);
      const facing = windX * c + windY * s;
      if (i === 0) {
        if (facing < 0) r.life *= 1 - DUST.upwind * Math.min(1, -facing / 5);
        r.alpha += look.alpha * (Math.sqrt(under.dust * much) * (DUST.unlit + (1 - DUST.unlit) * lit) - 1);
      }
      count += n;
    }
    return count;
  }

  /** The most particles a second there can be of it. */
  static most(n: number): number {
    return n * STREAMS.reduce((sum, look) => sum + look.rate, 0);
  }
}

/** The ring's middle lies behind a helicopter that goes on, by how far its air has to come down. */
export function lagOf(from: Readonly<Blown>, ground: number): number {
  return Math.max(0, from.z + HELICOPTER.size.mastTop - ground) * DUST.lags;
}
