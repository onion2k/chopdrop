/**
 * A tankful let go over a fire: the ropes and the drops of it that fall, what the air tears off them and leaves hanging, the splash where it comes
 * down, and the steam off what it puts out. The game puts a patch out as the helicopter goes over it, which is a second or two before the water would
 * be there; so the flames there burn out in their own time and the steam comes up as the water comes down.
 *
 * It goes on along the way the helicopter was going, slowing in the air, and so it comes down in a line on the ground, and later the higher it was
 * let go: where it lands is worked out as it leaves, by the fall the renderer gives it, and the splash is that moment's and that place's.
 */
import { longest, phase, type Bursts, type Look, type Rgb } from './bursts';
import { PATCH } from './fire';
import { MM_PER_UNIT } from './metres';
import { hash01 } from './noise';

type Stream = Look & { rate: number };

/** The light of a fire on what is thrown up over it by night: it was a grey as pale as the moon had it, with the flames beside it lighting everything else. */
const BY_FIRE = {
  steam: { hot: [0.2, 0.06, 0.015] as Rgb, keeps: 0.4, hides: 0.55 },
  water: { hot: [0.24, 0.075, 0.02] as Rgb, hides: 0.75 },
};

/** What the water is of, each at its `rate` a second while the pour goes, sent down at `POUR.down` with `POUR.along` of the helicopter's own way on it. */
export const POUR = {
  down: 7,
  along: 0.85,
  /** What is seen of it: ropes of water drawn out down the way they fall, ragged and full of holes. */
  ropes: {
    kind: 'water',
    rate: 330,
    spread: 3.6,
    life: 3.2,
    lifeSpread: 0.12,
    size: 0.5,
    growth: 0.95,
    colour: [0.88, 0.93, 0.98],
    alpha: 0.46,
    gravity: 1,
    ...BY_FIRE.water,
  } as Stream,
  /** And between them, drops. */
  drops: {
    kind: 'water',
    rate: 1100,
    spread: 5,
    life: 3.2,
    lifeSpread: 0.12,
    size: 0.05,
    growth: 0.02,
    colour: [0.86, 0.91, 0.96],
    alpha: 0.6,
    gravity: 1,
    ...BY_FIRE.water,
  } as Stream,
  /** What is torn off as it goes is too fine to fall fast, and hangs where it was. */
  veil: {
    kind: 'water',
    rate: 100,
    spread: 4.4,
    life: 1.9,
    lifeSpread: 0.4,
    size: 1,
    growth: 2.4,
    colour: [0.9, 0.94, 0.98],
    alpha: 0.36,
    gravity: 0.12,
    ...BY_FIRE.water,
  } as Stream,
} as const;

/** Where it comes down: a sheet of mist going out and up, and drops thrown, `n` of each for each length of the pour that lands. */
export const SPLASH = {
  every: 0.1,
  over: 0.5,
  up: 2.6,
  mist: {
    kind: 'water',
    n: 9,
    spread: 6,
    life: 1.5,
    lifeSpread: 0.45,
    size: 1.4,
    growth: 3.2,
    colour: [0.78, 0.84, 0.88],
    alpha: 0.26,
    gravity: -0.02,
    ...BY_FIRE.water,
  } as Look & { n: number },
  drops: {
    kind: 'water',
    n: 55,
    spread: 7.5,
    life: 1,
    lifeSpread: 0.3,
    size: 0.045,
    growth: 0.03,
    colour: [0.86, 0.91, 0.96],
    alpha: 0.6,
    gravity: 1,
    ...BY_FIRE.water,
  } as Look & { n: number },
} as const;

/** The steam off a patch that has just been put out: thick for a second or two, a second after, and a wisp for a while when that has blown away. */
export const STEAM = {
  after: 0.4,
  thick: { rate: 22, for: 2.6 },
  wisp: { rate: 1.3, until: 16 },
  rise: 7,
  range: 400,
  puff: {
    kind: 'smoke',
    spread: 1.8,
    life: 2.4,
    lifeSpread: 0.45,
    size: 1.3,
    growth: 2.4,
    colour: [0.86, 0.88, 0.9],
    fade: [0.9, 0.92, 0.94],
    alpha: 0.64,
    gravity: -1.05,
  } as Look,
} as const;

/** What it is while there is a fire's light on it: while any of the fire burns, and in the thick of it whatever does, since the smoke it goes up among is as red as the flames left it. */
const LIT: Look = { ...STEAM.puff, ...BY_FIRE.steam, night: 0.6 };
/** The wisps off a fire with nothing left alight have the air's light alone, and less of that than smoke high up has. */
const COLD: Look = { ...STEAM.puff, night: 0.6 };

/** How a drop slows in the renderer's air each second, and the pull on it. */
const DRAG = 2.4 * 0.15;
const PULL = 9810 / MM_PER_UNIT;

/** How long water let go at `POUR.down` takes to fall `height` metres. It is within a fiftieth of a second of what the renderer's own steps come to, from anywhere a drop may be let go. */
export function fallTime(height: number): number {
  const { down } = POUR;
  const free = (Math.sqrt(down * down + 2 * PULL * Math.max(0, height)) - down) / PULL;
  return free * (1 + free * (0.126 - 0.008 * free));
}

/** How many lengths of a pour can be in the air at once: more than one goes out in the longest fall. */
const FALLING = 32;

export class Pour {
  /** Whether the game's pour goes, where the bucket's bottom is and how fast it is carried, and the ground below it. */
  private on = false;
  private x = 0;
  private y = 0;
  private z = 0;
  private vx = 0;
  private vy = 0;
  private floor = 0;
  private readonly acc = new Float64Array(3);
  /** The lengths of it still falling: where each lands and in how long, a ring of them. */
  private readonly lands = new Float64Array(FALLING * 4).fill(-1);
  private next = 0;
  private since = 0;
  /** For each patch, how it was and how long ago it was put out, or less than nothing for one that was not. */
  private readonly was: Int8Array;
  private readonly gone: Float32Array;
  private readonly steam: Float64Array;

  constructor(
    private readonly patches: readonly { x: number; y: number; z: number }[],
    private readonly groundAt?: (x: number, y: number) => number,
  ) {
    this.was = new Int8Array(patches.length).fill(-1);
    this.gone = new Float32Array(patches.length).fill(-1);
    this.steam = new Float64Array(patches.length);
  }

  /** The most bursts it can have in a frame. */
  static room(patches: number): number {
    return 3 + 2 * FALLING + patches;
  }

  tell(on: boolean, x: number, y: number, z: number, floor: number, vx: number, vy: number): void {
    if (on && !this.on) {
      for (let k = 0; k < 3; k++) this.acc[k] = phase(k + 1);
      this.since = SPLASH.every;
    }
    this.on = on;
    this.x = x;
    this.y = y;
    this.z = z;
    this.floor = floor;
    this.vx = vx;
    this.vy = vy;
  }

  /** What it puts in `out` for `dt` seconds, and how many particles that is. */
  step(dt: number, out: Bursts): number {
    let count = this.land(dt, out);
    if (!this.on) return count;
    const { x, y, z, vx, vy, floor } = this;
    const { along, down, ropes, drops, veil } = POUR;
    count += this.stream(ropes, 0, dt, out, along, -down);
    count += this.stream(drops, 1, dt, out, along, -down);
    count += this.stream(veil, 2, dt, out, 1, -down * 0.25);
    for (this.since += dt; this.since >= SPLASH.every; this.since -= SPLASH.every) {
      const o = this.next * 4;
      this.next = (this.next + 1) % FALLING;
      const t = fallTime(z - floor);
      const gone = (along * (1 - Math.exp(-DRAG * t))) / DRAG;
      this.lands[o] = x + vx * gone;
      this.lands[o + 1] = y + vy * gone;
      this.lands[o + 2] = this.groundAt ? this.groundAt(this.lands[o], this.lands[o + 1]) : floor;
      this.lands[o + 3] = t;
    }
    return count;
  }

  private stream(look: Stream, k: number, dt: number, out: Bursts, along: number, vz: number): number {
    this.acc[k] += look.rate * dt;
    const n = Math.floor(this.acc[k]);
    this.acc[k] -= n;
    if (n === 0) return 0;
    // all along the way the bucket has come since the last frame, or the pour is a knot of water to a frame
    const back = 0.5 * dt * hash01(this.next, Math.round(this.since * 1000), k);
    const { vx, vy } = this;
    // it falls past the ground under the bucket where the land falls away, and is hidden by it where it rises
    out.put(look, this.x - vx * back, this.y - vy * back, this.z, vx * along, vy * along, vz, n, this.floor - 6);
    return n;
  }

  /** The lengths of it that come down in these `dt` seconds. */
  private land(dt: number, out: Bursts): number {
    const { lands } = this;
    let count = 0;
    for (let k = 0; k < FALLING; k++) {
      const o = k * 4;
      if (lands[o + 3] < 0) continue;
      lands[o + 3] -= dt;
      if (lands[o + 3] >= 0) continue;
      lands[o + 3] = -1;
      const x = lands[o];
      const y = lands[o + 1];
      const z = lands[o + 2];
      const { mist, drops, up, over } = SPLASH;
      out.put(mist, x, y, z + over, 0, 0, up * 0.4, mist.n, z - 1);
      out.put(drops, x, y, z + over, 0, 0, up, drops.n, z);
      count += mist.n + drops.n;
    }
    return count;
  }

  /** The steam off patch `i`, which is `state` now, for `dt` seconds: `near` whether the camera is near enough to see it, `lit` whether any of its fire burns still. */
  boil(i: number, state: number, dt: number, near: boolean, lit: boolean, wx: number, wy: number, out: Bursts): number {
    if (state === PATCH.burning) this.gone[i] = -1;
    else if (state === PATCH.out && this.was[i] === PATCH.burning) {
      this.gone[i] = 0;
      this.steam[i] = phase(i);
    }
    this.was[i] = state;
    if (this.gone[i] < 0) return 0;
    this.gone[i] += dt;
    const since = this.gone[i] - STEAM.after;
    const { thick, wisp, rise } = STEAM;
    if (since > wisp.until) this.gone[i] = -1;
    if (since < 0 || !near) return 0;
    this.steam[i] += dt * (thick.rate * Math.max(0, 1 - since / thick.for) + wisp.rate * (1 - since / wisp.until));
    const n = Math.floor(this.steam[i]);
    if (n <= 0) return 0;
    this.steam[i] -= n;
    const p = this.patches[i];
    const beat = Math.round(since * 60);
    const dx = (hash01(i, beat, 11) - 0.5) * 2 * PATCH.half;
    const dy = (hash01(i, beat, 12) - 0.5) * 2 * PATCH.half;
    const z = this.groundAt ? this.groundAt(p.x + dx, p.y + dy) : p.z;
    const r = out.put(lit || since < thick.for ? LIT : COLD, p.x + dx, p.y + dy, z + 0.4, wx, wy, rise, n, -1e9);
    // what is left when the most of it has gone is thin, and small
    if (since > thick.for) {
      r.alpha *= 0.5;
      r.size *= 0.6;
    }
    return n;
  }

  /** The most particles it can have thrown up in `seconds`, with `patches` put out by the one pour, which goes for `pour` of them. */
  static most(seconds: number, patches: number, pour: number): number {
    const { ropes, drops, veil } = POUR;
    const lengths = Math.ceil(pour / SPLASH.every) + 1;
    const { thick, wisp } = STEAM;
    return (
      (ropes.rate + drops.rate + veil.rate) * pour +
      lengths * (SPLASH.mist.n + SPLASH.drops.n) +
      patches * (thick.rate * thick.for * 0.5 + wisp.rate * Math.min(seconds, wisp.until))
    );
  }
}

/** The longest any of it lives. */
export const POUR_LASTS = Math.max(
  ...[POUR.ropes, POUR.drops, POUR.veil, SPLASH.mist, SPLASH.drops, STEAM.puff].map(longest),
);
