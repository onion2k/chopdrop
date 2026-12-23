/**
 * The lamps of the island, and everything else on it that throws light by night: the ring of white ones round every
 * pad, the red one on every tower's top and the white ones down its faces, the row along each bridge's rails, the beam
 * under the helicopter's nose, the fires and the flares.
 *
 * A lamp is two things. What is seen of it is a bulb, a small box the scene draws giving out its own light, which costs next
 * to nothing and shows from right across the island. What it lights is a flood, a light the renderer walks for every
 * pixel there is, so there is one for a whole pad and not one for each of its lamps, and only those near enough for what
 * they light to be made out are handed over. By day there are none at all, and the page pays for none.
 *
 * Every lamp comes on at a darkness of its own, from a hash of where it is and never from chance, so a dusk is lamps coming
 * on here and there and not a switch thrown. It all follows from the game's time and the hour, so the same time is the
 * same light, and nothing is made: the lights are written where they were made, once.
 */
import type { PointLight } from 'artshape-render/game/lights';
import type { FirePlace } from './arena';
import { PATCH } from './fire';
import type { Pad } from './island';
import { hash01 } from './noise';
import type { Block } from './solids';

type Rgb = [number, number, number];
type Point = readonly [number, number, number];

/** What is on the screen: where the eye is and what it looks at, and how far off that way the furthest corner is, in radians. */
export interface Seen {
  eye: Point;
  toward: Point;
  half: number;
}

/**
 * Where the bulbs are: `count` round a pad, `inside` its edge and `over` its top; down a tower's two faces that are flown
 * at, one every `every` metres from its top, where its bands meet; and along a rail, one about every `every` metres.
 * `size` is a bulb's, and `dusk` how dark it is when the first comes on, the last, and how long each takes.
 */
export const LAMPS = {
  pad: { count: 12, inside: 0.35, over: 0.08, size: 0.32 },
  tower: { every: 7, size: 0.5, top: 1.1 },
  rail: { every: 6, inside: 0.15, size: 0.34 },
  dusk: { first: 0.3, last: 0.7, takes: 0.08 },
};

/**
 * What throws light, and how much: `reach` is where it ends, in metres, and `strength` how bright it is, in the light the
 * renderer lights; `up` is how far over the thing itself it stands, so that it lights the ground round it and not a spot.
 * Past `range` times its reach from the eye a light is not handed over, and it fades over the last `fade` of those before that: a pad's
 * is gone at 340 m, and a fire's, which lights a wood, at 950.
 *
 * The helicopter's beam comes from before its nose, `ahead` of its middle, `down` below the level by that many radians, and
 * is whole inside the first angle of its cone and gone past the second, in degrees. Its `strength` is what falls on the first
 * thing it meets, land or treetop, and it is turned up for one further off, up to `most` metres, as an eye opens: one bright
 * enough from thirty metres up burnt the ground out white at a hover. What it meets is looked for at so many `looks` along it,
 * and what stands on the island by so many `strides`, and it `opens` and closes to that by so much of the way a second, or at
 * once where the helicopter has gone faster than `carried`, in metres a second, which is to have been put there. `half` is how far any lamp carries before it is down to
 * half. A fire's grows with the root of how many of its patches burn, `full` being all that are lit at its start, and flickers
 * by `flicker` of itself.
 */
export const FLOODS = {
  range: 10,
  fade: 3,
  half: 8,
  pad: { reach: 34, strength: 5, up: 5, colour: [1, 0.86, 0.66] as Rgb },
  tower: { reach: 40, strength: 7, up: 1.5, colour: [1, 0.16, 0.08] as Rgb },
  deck: { reach: 30, strength: 4, up: 4, every: 18, colour: [1, 0.86, 0.66] as Rgb },
  fire: { reach: 95, strength: 60, up: 6, full: 10, flicker: 0.22, colour: [1, 0.42, 0.12] as Rgb },
  flare: { reach: 42, strength: 14, up: 2.2, flicker: 0.3, colour: [1, 0.3, 0.12] as Rgb },
  beam: {
    reach: 170,
    strength: 3.2,
    most: 48,
    ahead: 3.4,
    over: 0.4,
    down: 0.5,
    looks: 12,
    strides: 24,
    opens: 4,
    carried: 60,
    cone: [8, 26],
    colour: [1, 0.95, 0.84] as Rgb,
  },
};

/** A bulb: where, how big, whether it is a red one, and how dark it is when it comes on. */
export interface Bulb {
  x: number;
  y: number;
  z: number;
  size: number;
  red: boolean;
  on: number;
}

/** A light that stands where it is: a pad's, a tower's or a stretch of a bridge's. */
export interface Flood {
  kind: 'pad' | 'tower' | 'deck';
  x: number;
  y: number;
  z: number;
  on: number;
}

const smooth = (from: number, to: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

/** How far on a lamp is, 0 to 1, that comes on at `on`, when it is `dark`. */
export const lit = (on: number, dark: number): number => smooth(on, on + LAMPS.dusk.takes, dark);

/** How dark it is when the lamp at a place comes on: by where it is, to the metre. */
const onAt = (x: number, y: number, z: number) =>
  LAMPS.dusk.first +
  (LAMPS.dusk.last - LAMPS.dusk.first) * hash01(Math.round(x * 4) + Math.round(z * 4) * 7919, Math.round(y * 4), 77);

/** Every bulb and every light there is on the pads and the structures. */
export function lampsOn(pads: readonly Pad[], blocks: readonly Block[]): { bulbs: Bulb[]; floods: Flood[] } {
  const bulbs: Bulb[] = [];
  const floods: Flood[] = [];
  const bulb = (x: number, y: number, z: number, size: number, red = false) =>
    bulbs.push({ x, y, z, size, red, on: onAt(x, y, z) });
  const flood = (kind: Flood['kind'], x: number, y: number, z: number) =>
    floods.push({ kind, x, y, z: z + FLOODS[kind].up, on: onAt(x, y, z) });
  for (const p of pads) {
    const { count, inside, over, size } = LAMPS.pad;
    for (let k = 0; k < count; k++) {
      const a = p.yaw + (2 * Math.PI * (k + 0.5)) / count;
      bulb(p.x + Math.cos(a) * (p.radius - inside), p.y + Math.sin(a) * (p.radius - inside), p.z + over, size);
    }
    flood('pad', p.x, p.y, p.z);
  }
  for (const b of blocks) {
    const [cos, sin] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const top = b.z + b.height;
    if (b.kind === 'tower') {
      bulb(b.x, b.y, top, LAMPS.tower.top, true);
      flood('tower', b.x, b.y, top);
      for (let z = top - LAMPS.tower.every; z > b.z + 1; z -= LAMPS.tower.every)
        for (const face of [-1, 1])
          bulb(b.x + (face * cos * b.length) / 2, b.y + (face * sin * b.length) / 2, z, LAMPS.tower.size);
    } else if (b.kind === 'deck') {
      const { every, inside, size } = LAMPS.rail;
      const n = Math.max(2, Math.round(b.length / every));
      for (let k = 0; k < n; k++) {
        const along = b.length * ((k + 0.5) / n - 0.5);
        for (const side of [-1, 1]) {
          const across = side * (b.width / 2 - inside);
          bulb(b.x + along * cos - across * sin, b.y + along * sin + across * cos, top, size);
        }
      }
      const m = Math.max(1, Math.round(b.length / FLOODS.deck.every));
      for (let k = 0; k < m; k++) {
        const along = b.length * ((k + 0.5) / m - 0.5);
        flood('deck', b.x + along * cos, b.y + along * sin, top);
      }
    }
  }
  return { bulbs, floods };
}

/** What the beam reads of the helicopter: where it is and which way it points. */
export interface Craft {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** What the beam can fall on, for it to be set by: the top of whatever is under a point, land or treetop, and how far a point is from the nearest structure. */
export interface Tops {
  heightAt(x: number, y: number): number;
  distanceAt(x: number, y: number, z: number): number;
}

/** What the lights read of a fire: its patches, by state, and how many burn. */
interface FireView {
  states: Uint8Array;
  burning: number;
}

/** A flame's unsteadiness at time `t`, about one and up to `by` either way: three sines that never fall in step, and `which` puts one flame out of step with the next. */
const flicker = (t: number, which: number, by: number) =>
  1 +
  by *
    (0.5 * Math.sin(t * 9.1 + which * 2.4) + 0.3 * Math.sin(t * 14.7 + which * 5.1) + 0.2 * Math.sin(t * 23.3 + which));

export class Lamps {
  /** Room for every light there is at once: each flood, each fire, each flare and the beam. */
  readonly capacity: number;
  /** The lights of the last step, the first so many of them, each written over where it is. */
  readonly lights: PointLight[];
  private readonly beam: PointLight;
  private n = 0;
  /** How far off the beam is set for, and the game time it was last set at. */
  private met = 0;
  private metAt = -Infinity;
  private readonly view = { x: 0, y: 0, z: 0, dx: 1, dy: 0, dz: 0, cos: 0, sin: 1, all: true };

  constructor(
    private readonly floods: readonly Flood[],
    private readonly fires: readonly FirePlace[],
    private readonly people: readonly { x: number; y: number; z: number }[],
    private readonly tops: Tops,
  ) {
    this.capacity = floods.length + fires.length + people.length + 1;
    const light = (): PointLight => ({ position: [0, 0, 0], radius: 1, colour: [1, 1, 1], intensity: 0 });
    this.beam = { ...light(), direction: [1, 0, 0], cone: [FLOODS.beam.cone[0], FLOODS.beam.cone[1]] };
    this.lights = [this.beam, ...Array.from({ length: this.capacity - 1 }, light)];
  }

  /**
   * The lights at game time `t` when it is `dark`, as `seen`, written into `lights`, and how many: the helicopter's
   * beam from where `craft` is, first, then the floods near enough, the fires as `views` say and the flares of those `waiting`.
   */
  step(
    t: number,
    dark: number,
    seen: Readonly<Seen>,
    craft: Readonly<Craft>,
    views: readonly FireView[],
    waiting: ArrayLike<number>,
  ): number {
    this.n = 0;
    if (!(dark > 0)) return 0;
    this.look(seen);
    this.shine(t, craft, lit(LAMPS.dusk.first, dark));
    for (let k = 0; k < this.floods.length; k++) {
      const f = this.floods[k];
      const what = FLOODS[f.kind];
      this.put(f.x, f.y, f.z, what.reach, what.colour, what.strength * lit(f.on, dark));
    }
    for (let k = 0; k < this.fires.length && k < views.length; k++) this.glow(t, dark, k, views[k]);
    const { flare } = FLOODS;
    for (let k = 0; k < this.people.length; k++) {
      if (!waiting[k]) continue;
      const p = this.people[k];
      const strength = flare.strength * dark * flicker(t, k + 40, flare.flicker);
      this.put(p.x, p.y, p.z + flare.up, flare.reach, flare.colour, strength);
    }
    return this.n;
  }

  /** The beam under the nose, `on` of its strength, at game time `t`. */
  private shine(t: number, craft: Readonly<Craft>, on: number): void {
    if (on <= 0) return;
    const { reach, strength, ahead, over, down, colour, opens, carried } = FLOODS.beam;
    const [cos, sin] = [Math.cos(craft.yaw), Math.sin(craft.yaw)];
    const b = this.beam;
    const p = b.position;
    const [x, y, z] = [craft.x + cos * ahead, craft.y + sin * ahead, craft.z + over];
    const gone = Math.hypot(x - p[0], y - p[1], z - p[2]);
    p[0] = x;
    p[1] = y;
    p[2] = z;
    const d = b.direction!;
    d[0] = cos * Math.cos(down);
    d[1] = sin * Math.cos(down);
    d[2] = -Math.sin(down);
    b.radius = reach;
    b.colour = colour;
    const meets = Math.min(this.meets(p, cos, sin), this.strikes(p, d));
    // eased, as the tops of a wood come and go under it, unless the helicopter has been put somewhere else, or time has. A
    // metre is let by, which is more than its nose swings round by in a frame
    const dt = t - this.metAt;
    const flown = dt >= 0 && gone <= 1 + carried * dt;
    this.met = flown ? this.met + (meets - this.met) * (1 - Math.exp(-dt * opens)) : meets;
    this.metAt = t;
    b.intensity = strength * on * (1 + (this.met / FLOODS.half) ** 2);
    this.n = 1;
  }

  /**
   * How far along its middle the beam goes to be as low as the first thing under it, and never past `most`: looked for along
   * the near side of its cone, where a treetop under the nose is lit the hardest.
   */
  private meets(from: Point, cos: number, sin: number): number {
    const { most, down, cone, looks } = FLOODS.beam;
    const near = down + (cone[1] * Math.PI) / 180 / 2;
    const deepest = most * Math.sin(down);
    for (let k = 0; k <= looks; k++) {
      const drop = (deepest * k) / looks;
      const out = drop / Math.tan(near);
      const top = this.tops.heightAt(from[0] + cos * out, from[1] + sin * out);
      if (top >= from[2] - drop) {
        // between this look and the last, where it is met: no nearer than the last, since it was not met there
        const under = Math.max(0, from[2] - top);
        return Math.min(most, Math.max(under, (deepest * Math.max(0, k - 1)) / looks) / Math.sin(down));
      }
    }
    return most;
  }

  /**
   * How far along its middle the beam goes to a bridge or a tower, and never past `most`: walked by as far as there is
   * nothing at each step, so that a tower's face is met where it stands, and a bridge flown under is not met at all. Beside
   * one all the way it has not got far when its `strides` are done, and is taken to end there, being on it with its edge.
   */
  private strikes(from: Point, way: Point): number {
    const { most, strides } = FLOODS.beam;
    let gone = 0;
    for (let k = 0; k < strides && gone < most; k++) {
      const clear = this.tops.distanceAt(from[0] + way[0] * gone, from[1] + way[1] * gone, from[2] + way[2] * gone);
      if (clear < 0.1) break;
      gone += clear;
    }
    return Math.min(most, gone);
  }

  /** The light of fire `which`, over the middle of what burns of it. */
  private glow(t: number, dark: number, which: number, view: FireView): void {
    if (view.burning <= 0) return;
    const { patches } = this.fires[which];
    let [x, y, z, n] = [0, 0, 0, 0];
    for (let k = 0; k < patches.length; k++) {
      if (view.states[k] !== PATCH.burning) continue;
      x += patches[k].x;
      y += patches[k].y;
      z += patches[k].z;
      n++;
    }
    if (n === 0) return;
    const { reach, strength, up, full, flicker: by, colour } = FLOODS.fire;
    const bright = strength * dark * Math.sqrt(n / full) * flicker(t, which, by);
    this.put(x / n, y / n, z / n + up, reach, colour, bright);
  }

  /** The eye, and the way it looks, for `put`. */
  private look({ eye, toward, half }: Readonly<Seen>): void {
    const v = this.view;
    [v.x, v.y, v.z] = eye;
    const [dx, dy, dz] = [toward[0] - v.x, toward[1] - v.y, toward[2] - v.z];
    const l = Math.hypot(dx, dy, dz) || 1;
    v.dx = dx / l;
    v.dy = dy / l;
    v.dz = dz / l;
    v.cos = Math.cos(half);
    v.sin = Math.sin(half);
    // past a right angle there is no such cone, and everything is looked at
    v.all = half >= Math.PI / 2;
  }

  /**
   * The next light, if it is on at all, near enough for what it lights to be made out, and any of that is on the screen: the
   * renderer walks every light it is handed for every pixel there is, and most of those near are behind the eye or beside it.
   */
  private put(x: number, y: number, z: number, reach: number, colour: Rgb, strength: number): void {
    const v = this.view;
    const [ox, oy, oz] = [x - v.x, y - v.y, z - v.z];
    const far = Math.hypot(ox, oy, oz);
    if (!v.all && far > reach) {
      // how far its middle is outside the cone the screen is inside, against how far it reaches
      const along = ox * v.dx + oy * v.dy + oz * v.dz;
      const across = Math.sqrt(Math.max(0, far * far - along * along));
      if (across * v.cos - along * v.sin > reach) return;
    }
    const bright = strength * (1 - smooth((FLOODS.range - FLOODS.fade) * reach, FLOODS.range * reach, far));
    if (!(bright > 0)) return;
    // the beam has the first place whether or not it is lit, so that each of the rest is the same record from one step to the next
    if (this.n === 0) {
      this.beam.intensity = 0;
      this.n = 1;
    }
    const l = this.lights[this.n++];
    l.position[0] = x;
    l.position[1] = y;
    l.position[2] = z;
    l.radius = reach;
    l.colour = colour;
    l.intensity = bright;
  }
}
