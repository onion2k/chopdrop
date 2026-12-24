/**
 * What the page emits into the renderer's particles each frame it draws: the fires' flames and smoke, the rescue's
 * flare, and the spray and mist of a drop, and the rotor's air that pushes them about. Every stream has a rate in
 * particles per game second, kept in an accumulator, so the same time gives the same count however it is cut into
 * frames, and a source that is out of range, not burning or not waiting emits nothing at all. It is pure: handed where
 * things are and how much time has passed, it fills a list of `Emit` records it made once and says how many it filled,
 * and the page hands those to the renderer, which moves the particles only as it draws a frame. Without it the fires
 * would be glowing ground and nothing more, and a rescue's flare would be a stack of boxes.
 *
 * The renderer's pool is a ring of `PARTICLES.capacity` and takes at most `PARTICLES.emitters` bursts a frame. The ring is
 * filled in order and a particle is overwritten when it comes round again, so what must fit is not what is alive at once
 * but everything emitted over the longest life of any stream: the flames, which live a second, cycle it as fast as they
 * are born, and would take the smoke's from under it. So the rates are small, the longest life is short, and what is
 * emitted is held by the range each stream is cut off at and by a fire's smoke thickening only up to a cap:
 * `test/effects.test.ts` holds the worst case the model allows to within the pool, by the renderer's own rule. Chance is the renderer's own
 * hash, so nothing here draws on it.
 */
import type { Emit } from 'artshape-render/game/particles';
import { washFollow, type Wash } from 'artshape-render/game/wash';
import type { FirePlace } from './arena';
import { Bursts, DAYLIGHT, phase, type OnSmoke, type Rgb } from './bursts';
import { DOWNWASH, washStrength, type WashSource } from './downwash';
import { DUST, Dust, lagOf, nothingUnder, type Blown, type Underfoot } from './dust';
import { PATCH } from './fire';
import { HELICOPTER } from './helicopter';
import type { Level } from './mission';
import { hash01 } from './noise';
import { Pour, STEAM } from './pour';
import { windAt, type Wind } from './wind';

export { DAYLIGHT, longest, type OnSmoke } from './bursts';
export { MM_PER_UNIT } from './metres';

/**
 * The renderer's particle pool: the ring's size, which is its own default, and how many bursts it takes a frame, which
 * is its own limit too (`emit` says no past it), so this is said here once for the page to build the renderer by.
 */
export const PARTICLES = { capacity: 32768, emitters: 128 };

/**
 * The island's wind at game time `t` as the renderer's particles are handed it, written into `out`: metres a second, as
 * `windAt` has it, so many times as hard as it `blows` in weather, and unscaled. They are carried by it from where they are, gusts and all; the column, which is put where the wind of a
 * moment would have it, has its own (`Skies.blow`), with gusts no greater in a storm.
 */
export function particleWindAt(t: number, out: Wind, blows = 1): Wind {
  return windAt(t, out, blows);
}

/**
 * The flames on a burning patch, and the sparks they throw up. A flame is a tongue, and stands up where it is born and tears off as it burns
 * out. They come up at `spots` places a patch, scattered to its edges and past them so that no row of patches is to be seen in a fire, and each
 * place burns by so much of its own (`burns`): most of a fire is low flame, with gaps in it, and here and there it stands up. Where a tree is burning
 * it goes up the trunk, `torches` a patch at the most, and those are what is tall. A spark is a few centimetres across and goes high. A patch farther
 * than `range` from the camera has none: that is as far as a fire is looked for from, since the ground under one is black and it is the flames that
 * are seen of it through the trees.
 */
export const FLAMES = {
  range: 450,
  spots: 11,
  out: 4.6,
  burns: { least: 0.55, most: 1.55 },
  tongues: {
    kind: 'flame',
    rate: 24,
    spread: 0.7,
    life: 0.85,
    lifeSpread: 0.5,
    size: 1.05,
    growth: 0.7,
    colour: [1, 1, 1] as Rgb,
    alpha: 1,
    gravity: -0.3,
    rise: 0.5,
    over: 0,
  },
  torches: 2,
  torch: {
    kind: 'flame',
    rate: 8,
    spread: 0.6,
    life: 0.75,
    lifeSpread: 0.4,
    size: 1.25,
    growth: 0.9,
    colour: [1, 1, 1] as Rgb,
    alpha: 0.95,
    gravity: -0.35,
    rise: 1.4,
    /** From how far up the trunk to how far, and as high as this at the most, in metres. */
    from: 0.05,
    to: 0.72,
    most: 9,
  },
  sparks: {
    kind: 'spark',
    rate: 3,
    spread: 3.2,
    life: 2,
    lifeSpread: 0.5,
    size: 0.045,
    growth: 0,
    colour: [5, 1.7, 0.35] as Rgb,
    alpha: 1,
    gravity: -1.1,
    rise: 8,
    over: 0.8,
  },
} as const;

/**
 * The smoke over a burning fire, dark and dense at the flames and pale as it towers. A fire sends up `perPatch` a second
 * for each patch burning up to `cap` of them, shared among its burning patches, so a fire dying down thins and a very
 * large one is no thicker than a large one. Floating things feel a strong drag in the renderer (2.4 a second), so one
 * climbs at a steady 9.81 × |gravity| / 2.4 metres a second: about 4.5 at a gravity of −1.1, which is the column of sprites'
 * own climb, so the particles' base rises into the column and does not hang under it. It is born at `rise` metres a second
 * and `over` metres over the ground, and leans in the wind as it goes. It is seen from afar, so its `range` is wide.
 */
export const SMOKE = {
  kind: 'smoke',
  range: 500,
  perPatch: 5,
  cap: 8,
  spread: 1.4,
  life: 4.4,
  lifeSpread: 0.5,
  size: 2.5,
  growth: 1.8,
  colour: [0.3, 0.27, 0.24] as Rgb,
  fade: [0.5, 0.49, 0.48] as Rgb,
  hot: [0.46, 0.115, 0.017] as Rgb,
  keeps: 0.45,
  hides: 0.75,
  alpha: 0.76,
  gravity: -1.1,
  rise: 3,
  over: 2,
} as const;

/**
 * The rescue's flare, held out at the person's feet: a hard red light that spits, and off it orange smoke that thins and pales as it swells, as far
 * seen as a fire's. It snakes as it goes, and no two puffs of it last as long, since a straight one all of whose smoke ended together was a comet. A short plume: it climbs at a steady 9.81 × 0.6 / 2.4, some 2.5 metres a second, so that in the island's wind it lies over and
 * drifts off downwind, as a flare does, and is not a pillar.
 */
export const FLARE = {
  kind: 'smoke',
  range: 500,
  rate: 21,
  spread: 1.7,
  life: 4.1,
  lifeSpread: 0.6,
  size: 0.46,
  growth: 1.2,
  colour: [0.95, 0.17, 0.01] as Rgb,
  fade: [0.88, 0.52, 0.36] as Rgb,
  hot: [0.6, 0.13, 0.02] as Rgb,
  keeps: 0.22,
  hides: 0.6,
  alpha: 0.6,
  gravity: -0.6,
  out: [1.2, 0.6, 0.3],
  velocity: [0.6, 0.3, 3],
  /** How far to a side of the wind it is let go, in metres, back and forth over so many seconds by each of two sways that never fall in step. */
  sways: [
    { by: 0.9, period: 3.7 },
    { by: 0.45, period: 1.6 },
  ],
  /** The light itself, as large as what is seen of so bright a thing and not as the stick is, and what it spits. */
  core: {
    kind: 'spark',
    rate: 14,
    spread: 0.15,
    life: 0.22,
    lifeSpread: 0.5,
    size: 0.42,
    growth: 0,
    colour: [7, 1.1, 0.32] as Rgb,
    alpha: 1,
    gravity: -0.05,
    rise: 0.5,
  },
  spits: {
    kind: 'spark',
    rate: 26,
    spread: 2.6,
    life: 0.5,
    lifeSpread: 0.5,
    size: 0.035,
    growth: 0,
    colour: [9, 3.2, 1.1] as Rgb,
    alpha: 1,
    gravity: 0.8,
    rise: 2.4,
  },
} as const;

/**
 * The water the rotor throws up when the hub is low over any water, a river's too: drops torn off it at the edge of the place it blows on and
 * flung out along it, and a thin sheet of mist going out low over the water after them. Most of what is seen of it is on the water itself, which is
 * scored and whitened there (`wtBlown` in `matter/water.ts`): a ring of thick white puffs in its place was a wreath of cotton. It is full from
 * `full` metres of hub over the water and thins to nothing at `reach`. Each ring is `n` emitters set round a circle of `radius` about the point
 * under the hub, `over` above the water's face, and the circle is turned by `turn` every frame drawn, the golden angle, so the spray is a ring and
 * not `n` streams.
 */
export const ROTOR_SPRAY = {
  reach: 16,
  full: 4,
  turn: 2.39996,
  over: 0.2,
  ring: {
    kind: 'water',
    n: 12,
    radius: 6.5,
    out: 10,
    up: 2,
    rate: 125,
    spread: 3.5,
    life: 0.55,
    lifeSpread: 0.5,
    size: 0.032,
    growth: 0.03,
    colour: [0.86, 0.9, 0.94] as Rgb,
    fade: [0.92, 0.95, 0.98] as Rgb,
    alpha: 0.6,
    gravity: 1,
  },
  mist: {
    kind: 'water',
    n: 12,
    radius: 6,
    out: 9,
    up: 0.7,
    rate: 11,
    spread: 2.4,
    life: 1.5,
    lifeSpread: 0.4,
    size: 0.9,
    growth: 3.4,
    colour: [0.86, 0.9, 0.93] as Rgb,
    fade: [0.92, 0.95, 0.97] as Rgb,
    alpha: 0.25,
    gravity: -0.05,
  },
} as const;

/**
 * The rotor's air as the renderer is told it: how fast it blows at full speed, in metres a second, which smoke takes
 * nearly all of. Its width and the most it reaches are the downwash's own, and its strength goes as the trees feel it; and it reaches `past` the ground
 * by that share of the hub's height, and never less than `least`.
 */
export const WASH = { speed: 14, past: 1.15, least: 3 };

/** What the effects read of a fire: how each patch is, and how many burn. A `Fire` is one. */
export interface FireView {
  states: Uint8Array;
  burning: number;
}

/** Where a person waits, and whose they are. */
export interface Place {
  id: string;
  x: number;
  y: number;
  z: number;
}

/** The people waiting to be rescued, one for each level that begins with a winch or a boarding, in the levels' order. */
export function rescuePeople(levels: readonly Pick<Level, 'id' | 'steps'>[]): Place[] {
  return levels.flatMap(({ id, steps: [first] }) =>
    first.kind === 'winch' || first.kind === 'board' ? [{ id, x: first.x, y: first.y, z: first.z }] : [],
  );
}

/**
 * Which people are waiting, written into `out` as one or nought for each, and how many: all of them but the one whose
 * level is `going` (they are aboard) and the one being `winched` (they are on the rope).
 */
export function waitingFlares(
  people: readonly { id: string }[],
  going: string | null,
  winched: string | null,
  out: Uint8Array,
): number {
  let n = 0;
  for (let k = 0; k < people.length; k++) {
    const waiting = people[k].id !== going && people[k].id !== winched;
    out[k] = waiting ? 1 : 0;
    if (waiting) n++;
  }
  return n;
}

/**
 * What the rotor's spray and dust read of the helicopter: where it is, its skids' height as the helicopter's is, the level of
 * the water under it, `-Infinity` where there is none, and, where they are told, how it goes and how hard its rotor blows.
 */
export interface Air {
  x: number;
  y: number;
  z: number;
  level: number;
  vx?: number;
  vy?: number;
  strength?: number;
}

/** A burning trunk, for the flames that climb it: its foot and how tall it is left standing. */
export interface Trunk {
  x: number;
  y: number;
  z: number;
  tall: number;
}

/** What each kind of burst emitted at the last step, in particles. */
export interface Counts {
  flames: number;
  smoke: number;
  flares: number;
  /** The drop's water, its splash and the steam it makes. */
  spray: number;
  /** The water off the rotor, and the dust. */
  wash: number;
  dust: number;
}

/** What the renderer's drag takes of the speed of a thing that floats, each second. */
const DRAG = 2.4;
/** A patch's streams: its flames, those up its trunks, its sparks and its smoke. */
const STREAMS = 4;
const NO_TRUNKS: readonly Trunk[] = [];
const NO_WASH: readonly Wash[] = [];
const NO_WIND: Readonly<Wind> = { x: 0, y: 0 };

export class Effects {
  private readonly out: Bursts;
  /** What each kind emitted at the last step, in particles. */
  readonly counts: Counts = { flames: 0, smoke: 0, flares: 0, spray: 0, wash: 0, dust: 0 };
  /** How many flares are lit: the people waiting at the last step, whether or not one was born in it. */
  flaring = 0;

  /** Where each fire's patches start, and for each patch four accumulators, its flames', its torches', its sparks' and its smoke's, and whether each has been born yet. */
  private readonly first: Uint32Array;
  private readonly born: Float64Array;
  private readonly lit: Uint8Array;
  /** Where on each patch a flame comes up and how much of one, four numbers each, and which of them is next. */
  private readonly spots: Float32Array;
  private readonly next: Uint8Array;
  /** The trunks that burn on each patch, and how many bursts have gone up them. */
  private readonly trunks: readonly (readonly Trunk[])[];
  private readonly climbs: Uint32Array;
  /** Each person's flare: its smoke, its light and what it spits. */
  private readonly flare: Float64Array;
  private readonly flareLit: Uint8Array;
  /** How long they have burnt, by which their smoke sways. */
  private burnt = 0;
  private readonly pour: Pour;
  /** The rotor's spray: each emitter's accumulator, the ring's then the mist's, and the turn of the circles, in frames drawn. */
  private readonly airAcc = new Float64Array(ROTOR_SPRAY.ring.n + ROTOR_SPRAY.mist.n);
  private turn = 0;
  private readonly dust = new Dust(ROTOR_SPRAY.ring.n);
  private readonly under = nothingUnder();
  /** How high what is under the hub stands, ground or water, once something says what that is. */
  private below = -Infinity;
  private readonly blown: Blown = { x: 0, y: 0, z: 0, vx: 0, vy: 0, strength: 0 };
  /** What says what the ground is, once there is one to ask. */
  underfoot: Underfoot | null = null;
  private readonly wash_: Wash = {
    position: [0, 0, 0],
    radius: HELICOPTER.size.rotorRadius,
    speed: 0,
    reach: DOWNWASH.depth,
  };
  private readonly washes: readonly Wash[];

  /**
   * `groundAt` is how high the ground is under a flame, which left out is as high as the middle of its patch; and `trunks` what stands burning on
   * each patch, every fire's after the one before, the tallest first.
   */
  constructor(
    private readonly fires: readonly FirePlace[],
    private readonly people: readonly Place[],
    groundAt?: (x: number, y: number) => number,
    trunks: readonly (readonly Trunk[])[] = [],
  ) {
    this.first = new Uint32Array(fires.length + 1);
    fires.forEach((f, k) => (this.first[k + 1] = this.first[k] + f.patches.length));
    const patches = this.first[fires.length];
    this.born = new Float64Array(patches * STREAMS);
    this.lit = new Uint8Array(patches * STREAMS);
    this.next = new Uint8Array(patches);
    this.trunks = trunks;
    this.climbs = new Uint32Array(patches);
    this.spots = new Float32Array(patches * FLAMES.spots * 4);
    let o = 0;
    for (const { patches: places } of fires)
      for (const { x, y, z } of places)
        for (let k = 0; k < FLAMES.spots; k++, o += 4) {
          // the golden angle again, no two patches the same way round, and none of it evenly
          const a = k * ROTOR_SPRAY.turn + o + 0.9 * hash01(o, k, 1);
          const r = FLAMES.out * Math.sqrt((k + hash01(o, k, 2)) / FLAMES.spots);
          const { least, most } = FLAMES.burns;
          this.spots[o] = x + Math.cos(a) * r;
          this.spots[o + 1] = y + Math.sin(a) * r;
          this.spots[o + 2] = groundAt ? groundAt(this.spots[o], this.spots[o + 1]) : z;
          this.spots[o + 3] = least + (most - least) * hash01(o, k, 3) ** 2;
        }
    // each emitter of the rotor's begins at a time of its own, or they all threw on one frame and none on the next
    for (let k = 0; k < this.airAcc.length; k++) this.airAcc[k] = phase(k);
    this.flare = new Float64Array(people.length * 3);
    this.flareLit = new Uint8Array(people.length * 3);
    this.washes = [this.wash_];
    this.pour = new Pour(
      fires.flatMap((f) => f.patches),
      groundAt,
    );
    // room for every source to burst in one frame: each patch's streams, each person's flare, the pour and what comes of it, and the rotor's
    const { ring, mist } = ROTOR_SPRAY;
    this.out = new Bursts(
      patches * STREAMS + people.length * 3 + Pour.room(patches) + ring.n + mist.n + Dust.room(ring.n),
    );
  }

  /** The bursts of the last step, the first `step` returned of them; made once and written into, as are their arrays. */
  get records(): readonly Emit[] {
    return this.out.records;
  }

  /**
   * The game's pour as it stands at this frame: `on` while it goes, from the bucket's bottom at (x, y, z) over the ground at
   * `floor` below it, which the page tells every frame it draws so that the spray trails along as the helicopter flies on.
   * The pour's length is the game's (`DROP.pour`) and said nowhere else here; it is the one pour, as the tank holds one
   * drop, so telling it again while it goes is the same pour and not another. It is carried on at (vx, vy), the helicopter's way.
   */
  pouring(on: boolean, x: number, y: number, z: number, floor: number, vx = 0, vy = 0): void {
    this.pour.tell(on, x, y, z, floor, vx, vy);
  }

  /**
   * The air of the rotor for the renderer: none while it idles, and otherwise one wash at its hub, written in place.
   * `h.z` is the skids' height, as the helicopter's is. It reaches a little past what was under the hub at the last step, since the renderer turns it
   * outward as it nears its end: going on down where the ground is, it drove whatever it had raised into the earth.
   */
  wash(h: Readonly<WashSource>): readonly Wash[] {
    const strength = washStrength(h);
    if (strength === 0) return NO_WASH;
    const w = this.wash_;
    w.position[0] = h.x;
    w.position[1] = h.y;
    w.position[2] = h.z + HELICOPTER.size.mastTop;
    w.speed = WASH.speed * strength;
    w.reach = Math.min(DOWNWASH.depth, Math.max(WASH.least, (w.position[2] - this.below) * WASH.past));
    return this.washes;
  }

  /**
   * One frame of `dt` seconds drawn: the fires as `fires` say, in the order of the places, the people as `waiting` says
   * (one or nought each, in the order of the people), and the camera at `camera`. Writes this frame's bursts into
   * `records` and says how many. A step of no time emits nothing and keeps every accumulator, every pour and the last
   * `counts` as they were. The smoke and the flare are born moving with `wind`, the wind in metres a second,
   * so that they begin at the speed its drag settles them to and do not have to be carried up to it; none is none. All
   * but the flames, which are light themselves, is in the `light` there is.
   */
  step(
    dt: number,
    fires: readonly FireView[],
    waiting: ArrayLike<number>,
    camera: readonly [number, number, number],
    air?: Readonly<Air>,
    wind: Readonly<Wind> = NO_WIND,
    light: Readonly<OnSmoke> = DAYLIGHT,
  ): number {
    this.out.begin(light);
    this.flaring = 0;
    for (let k = 0; k < this.people.length; k++) if (waiting[k]) this.flaring++;
    // a frame of no time, as the paused page draws sixty a second, emits nothing and leaves `counts` as the last frame
    // that moved left them, which is what the test API reads
    if (!(dt > 0)) return 0;
    const counts = this.counts;
    counts.flames = counts.smoke = counts.flares = counts.spray = counts.wash = counts.dust = 0;
    this.burn(dt, fires, camera, wind);
    this.flares(dt, waiting, camera, wind);
    counts.spray += this.pour.step(dt, this.out);
    if (air) this.rotorSpray(dt, air, wind);
    return this.out.used;
  }

  /** A particle count for a source: the whole particles its accumulator has reached, taken from it. A source not born yet starts at its phase. */
  private take(acc: Float64Array, lit: Uint8Array, i: number, active: boolean, rate: number, dt: number): number {
    if (!active) {
      lit[i] = 0;
      return 0;
    }
    if (!lit[i]) {
      lit[i] = 1;
      acc[i] = phase(i);
    }
    acc[i] += rate * dt;
    const n = Math.floor(acc[i]);
    acc[i] -= n;
    return n;
  }

  /** The flames of every burning patch in range and the smoke of every burning fire, by the camera's distance from each. */
  private burn(
    dt: number,
    views: readonly FireView[],
    camera: readonly [number, number, number],
    wind: Readonly<Wind>,
  ): void {
    const counts = this.counts;
    const flameReach = FLAMES.range;
    const smokeReach = SMOKE.range;
    // born at the speed the wind settles it to, which is all of it for a floating particle, and not at rest in a gale
    const follow = washFollow(SMOKE.gravity);
    const vx = wind.x * follow;
    const vy = wind.y * follow;
    for (let f = 0; f < this.fires.length; f++) {
      const view = f < views.length ? views[f] : undefined;
      const { patches } = this.fires[f];
      // a fire's smoke is shared among its burning patches, so a big fire is no thicker than the cap says
      const share = view && view.burning > 0 ? (SMOKE.perPatch * Math.min(view.burning, SMOKE.cap)) / view.burning : 0;
      for (let k = 0; k < patches.length; k++) {
        const i = this.first[f] + k;
        const p = patches[k];
        const burning = view !== undefined && view.states[k] === PATCH.burning;
        const d = Math.hypot(p.x - camera[0], p.y - camera[1], p.z - camera[2]);
        const flames = burning && d <= flameReach;
        const nTongues = this.take(this.born, this.lit, i * STREAMS, flames, FLAMES.tongues.rate, dt);
        if (nTongues > 0) this.flame(FLAMES.tongues, i, nTongues);
        const trunks = i < this.trunks.length ? this.trunks[i] : NO_TRUNKS;
        const torches = Math.min(FLAMES.torches, trunks.length);
        const nTorch = this.take(
          this.born,
          this.lit,
          i * STREAMS + 1,
          flames && torches > 0,
          FLAMES.torch.rate * torches,
          dt,
        );
        if (nTorch > 0) this.climb(i, trunks[this.climbs[i] % torches], nTorch);
        const nSparks = this.take(this.born, this.lit, i * STREAMS + 2, flames, FLAMES.sparks.rate, dt);
        if (nSparks > 0) this.flame(FLAMES.sparks, i, nSparks);
        const nSmoke = this.take(this.born, this.lit, i * STREAMS + 3, burning && d <= smokeReach, share, dt);
        if (nSmoke > 0) {
          this.out.put(SMOKE, p.x, p.y, p.z + SMOKE.over, vx, vy, SMOKE.rise, nSmoke, -1e9);
          counts.smoke += nSmoke;
        }
        if (view)
          counts.spray += this.pour.boil(i, view.states[k], dt, d <= STEAM.range, view.burning > 0, vx, vy, this.out);
      }
    }
  }

  /** `n` flames or sparks of patch `i`, at the next of its spots. */
  private flame(look: typeof FLAMES.tongues | typeof FLAMES.sparks, i: number, n: number): void {
    const o = (i * FLAMES.spots + this.next[i]) * 4;
    this.next[i] = (this.next[i] + 1) % FLAMES.spots;
    const { spots } = this;
    const r = this.out.put(
      look,
      spots[o],
      spots[o + 1],
      spots[o + 2] + look.over,
      0,
      0,
      look.rise,
      n,
      spots[o + 2] - 1,
    );
    if (look.kind === 'flame') r.size *= spots[o + 3];
    this.counts.flames += n;
  }

  /** `n` flames up a trunk of patch `i`: the thickest of them low down on it, and each at a height of its own. */
  private climb(i: number, trunk: Readonly<Trunk>, n: number): void {
    const { torch } = FLAMES;
    const up = hash01(i, this.climbs[i]++, 7);
    const z = trunk.z + Math.min(torch.most, trunk.tall * (torch.from + (torch.to - torch.from) * up));
    const r = this.out.put(torch, trunk.x, trunk.y, z, 0, 0, torch.rise, n, -1e9);
    r.size *= 1.15 - 0.6 * up;
    this.counts.flames += n;
  }

  /** A flare from each person waiting in range. */
  private flares(
    dt: number,
    waiting: ArrayLike<number>,
    camera: readonly [number, number, number],
    wind: Readonly<Wind>,
  ): void {
    const follow = washFollow(FLARE.gravity);
    const { out, velocity, core, spits, sways } = FLARE;
    this.burnt += dt;
    let sway = 0;
    for (let k = 0; k < sways.length; k++) sway += sways[k].by * Math.sin((2 * Math.PI * this.burnt) / sways[k].period);
    // the drag takes up a push within so far of where it was given, so it is pushed as hard as takes it there
    const across = (sway * DRAG) / Math.max(Math.hypot(wind.x, wind.y), 0.1);
    for (let k = 0; k < this.people.length; k++) {
      const p = this.people[k];
      const active = !!waiting[k] && Math.hypot(p.x - camera[0], p.y - camera[1], p.z - camera[2]) <= FLARE.range;
      const x = p.x + out[0];
      const y = p.y + out[1];
      const z = p.z + out[2];
      const n = this.take(this.flare, this.flareLit, k * 3, active, FLARE.rate, dt);
      if (n > 0) {
        const [vx, vy, vz] = velocity;
        this.out.put(
          FLARE,
          x,
          y,
          z,
          vx + wind.x * follow - wind.y * across,
          vy + wind.y * follow + wind.x * across,
          vz,
          n,
          -1e9,
        );
      }
      const light = this.take(this.flare, this.flareLit, k * 3 + 1, active, core.rate, dt);
      if (light > 0) this.out.put(core, x, y, z, 0, 0, core.rise, light, -1e9);
      const spat = this.take(this.flare, this.flareLit, k * 3 + 2, active, spits.rate, dt);
      if (spat > 0) this.out.put(spits, x, y, z, velocity[0], velocity[1], spits.rise, spat, p.z);
      this.counts.flares += n + light + spat;
    }
  }

  /**
   * What the rotor throws up at the places its air strikes, round the point under the hub: spray and mist where there is water, while the hub is within
   * `ROTOR_SPRAY.reach` of it, at a strength that is full from `full` down; and dust and litter where there is dry ground. The circle turns by the golden
   * angle every frame drawn, whether or not a burst is born in it, so the same frames give the same ring.
   */
  private rotorSpray(dt: number, air: Readonly<Air>, wind: Readonly<Wind>): void {
    this.turn += ROTOR_SPRAY.turn;
    const { ring } = ROTOR_SPRAY;
    const { underfoot, under, blown } = this;
    if (!underfoot) {
      for (let k = 0; k < ring.n; k++) this.splashed(k, dt, air.x, air.y, air.z, air.level);
      return;
    }
    blown.x = air.x;
    blown.y = air.y;
    blown.z = air.z;
    blown.vx = air.vx ?? 0;
    blown.vy = air.vy ?? 0;
    blown.strength = air.strength ?? 1;
    underfoot(air.x, air.y, under);
    const ground = (this.below = Math.max(under.z, under.level));
    // over this there is none of either, and nothing to ask of the ground
    if (air.z - ground > Math.max(DUST.reach, ROTOR_SPRAY.reach) + 12) return;
    const lag = lagOf(blown, ground);
    const x = air.x - blown.vx * lag;
    const y = air.y - blown.vy * lag;
    for (let k = 0; k < ring.n; k++) {
      const angle = this.turn + (2 * Math.PI * k) / ring.n;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const out = DUST.radius * (DUST.near + (1 - DUST.near) * hash01(k, Math.round(this.turn * 100), 5));
      underfoot(x + c * out, y + s * out, under);
      if (under.level > under.z) this.splashed(k, dt, x, y, air.z, under.level);
      else
        this.counts.dust += this.dust.step(
          k,
          dt,
          blown,
          under,
          x + c * out,
          y + s * out,
          c,
          s,
          wind.x,
          wind.y,
          underfoot,
          this.out,
        );
    }
  }

  /** Place `k` of the ring, over water at `level`: `dt` seconds of its drops and of its mist. */
  private splashed(k: number, dt: number, x: number, y: number, z: number, level: number): void {
    const { reach, full, ring, mist } = ROTOR_SPRAY;
    const above = z + HELICOPTER.size.mastTop - level;
    if (!(above <= reach)) return;
    const strength = Math.min(1, (reach - above) / (reach - full)) * dt;
    this.thrown(ring, k, k, strength, x, y, level);
    this.thrown(mist, k, ring.n + k, strength, x, y, level);
  }

  /** One of the rotor's two circles at its place `k`, its accumulator `a`, for `dt` seconds of it at its whole strength. */
  private thrown(
    look: typeof ROTOR_SPRAY.ring | typeof ROTOR_SPRAY.mist,
    k: number,
    a: number,
    dt: number,
    x: number,
    y: number,
    level: number,
  ): void {
    this.airAcc[a] += look.rate * dt;
    const n = Math.floor(this.airAcc[a]);
    if (n === 0) return;
    this.airAcc[a] -= n;
    const angle = this.turn + (2 * Math.PI * k) / look.n;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const { radius, out, up } = look;
    this.out.put(look, x + c * radius, y + s * radius, level + ROTOR_SPRAY.over, c * out, s * out, up, n, level);
    this.counts.wash += n;
  }
}
