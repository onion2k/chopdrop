/**
 * The lamps of the island, and everything else on it that throws light by night: the ring of small green ones let into the edge
 * of every pad, the red one on every tower's top and the pale ones down its faces, the row along each bridge's rails, the beam
 * under the helicopter's nose, the fires and the flares.
 *
 * A lamp is two things. What is seen of it is a bulb, a bead of glass the scene draws giving out its own light, which costs next
 * to nothing and shows from right across the island. What it lights is a flood, which the renderer walks, so there is one for a
 * stretch of a bridge and not one for each of its lamps, and only those near enough for what they light to be made out are
 * handed over. A pad's own lamps each throw one too, a fan on the slab a few paces across with the dark between them, but only
 * at the pads the eye is near. By day there are none at all, and the page pays for none.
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
 * at, one every `every` metres from its top, where its bands meet, `off` the face, and one `over` its top; and along a rail,
 * `over` it, one about every `every` metres. What holds each of them is made where this says it is. `size` is how wide a bulb is, and
 * `dusk` how dark it is when the first comes on, the last, and how long each takes.
 */
export const LAMPS = {
  pad: { count: 12, inside: 0.35, over: 0.11, size: 0.14 },
  tower: { every: 7, off: 0.16, size: 0.16, over: 0.42, top: 0.34 },
  rail: { every: 6, inside: 0.15, over: 0.09, size: 0.13 },
  dusk: { first: 0.3, last: 0.7, takes: 0.08 },
};

/**
 * What throws light, and how much: `reach` is where it ends, in metres, and `strength` how bright it is, in the light the
 * renderer lights; `up` is how far over the thing itself it stands, so that it lights the ground round it and not a spot.
 * Past `range` times its reach from the eye a light is not handed over, and it fades over the last `fade` of those before that: a pad's
 * is gone at 340 m, and a fire's, which lights a wood, at 1350. What the lamps at a pad's edge light, each its own few paces, is gone
 * before the eye can be near two pads at once, so that only one pad's are ever handed over.
 *
 * The helicopter's beam comes from before its nose, `ahead` of its middle, `down` below the level by that many radians, and
 * is whole inside the first angle of its cone and gone past the second, in degrees. Its `strength` is what falls on the first
 * thing it meets, land or treetop, and it is turned up for one further off, up to `most` metres, as an eye opens: one bright
 * enough from thirty metres up burnt the ground out white at a hover. Going by a tree that stands over it, it is turned up for
 * no further than `beside`. Grass, earth and leaves give back a third of what concrete, sand and bare rock do, and a pool on them
 * was lost beside the moon's light, so on what gives back `under` so much of it or less it has the strength that `dim` says,
 * coming down to its own on what gives back `over` that: the grass is plain, and the rock is not burnt. What it meets is looked
 * for at so many `looks` along it, and what stands on the island by so many `strides`, and it `opens` and closes to that by so
 * much of the way a second, or at once where the helicopter has gone faster than `carried`, in metres a second, which is to have
 * been put there.
 *
 * `half` is how far any lamp carries before it is down to half. A fire's is two, one over either end of what burns, up where its
 * flames end, so that the wood and the slopes for a good way round are lit from between the trees and the ground under it no harder
 * than they are. It grows with the root of how many of its patches burn, `full` being all that are lit at its start, and each half
 * of it flickers by `flicker` of itself.
 */
export const FLOODS = {
  range: 10,
  fade: 3,
  half: 8,
  pad: { reach: 34, strength: 2.6, up: 4, colour: [0.78, 1, 0.82] as Rgb },
  edge: {
    reach: 3,
    strength: 7.5,
    up: 0.45,
    in: 0.25,
    range: 22,
    fade: 12,
    pads: 1,
    colour: [0.14, 1, 0.34] as Rgb,
    wanted: [1, 0.5, 0.1] as Rgb,
  },
  tower: { reach: 40, strength: 5, up: 1.5, colour: [1, 0.16, 0.08] as Rgb },
  deck: { reach: 30, strength: 3, up: 3, every: 18, colour: [1, 0.72, 0.42] as Rgb },
  fire: { reach: 135, strength: 190, up: 15, full: 10, flicker: 0.22, colour: [1, 0.33, 0.075] as Rgb },
  flare: { reach: 42, strength: 14, up: 2.2, flicker: 0.3, colour: [1, 0.3, 0.12] as Rgb },
  beam: {
    reach: 170,
    strength: 7,
    dim: { strength: 11, under: 0.08, over: 0.16 },
    most: 48,
    beside: 9,
    ahead: 3.4,
    over: 0.4,
    down: 0.5,
    looks: 12,
    strides: 24,
    opens: 4,
    carried: 60,
    cone: [6, 28],
    colour: [0.98, 0.98, 1] as Rgb,
  },
};

/** The sorts of lamp there are: the green ones let into a pad's edge, the pale ones on the towers' faces and the bridges' rails, and the red that warns flyers off a tower's top. */
export const LAMP_KINDS = ['pad', 'lantern', 'warning'] as const;
export type LampKind = (typeof LAMP_KINDS)[number];

/** A bulb: where, how big, which sort, and how dark it is when it comes on. */
export interface Bulb {
  x: number;
  y: number;
  z: number;
  size: number;
  kind: LampKind;
  on: number;
}

/** A light that stands where it is: a pad's, one of the lamps at its edge, a tower's or a stretch of a bridge's; and which pad's it is, or −1. */
export interface Flood {
  kind: 'pad' | 'edge' | 'tower' | 'deck';
  pad: number;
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

/** Which way each of a pad's lamps is from its middle, from the way the pad faces. */
export const padLamps = (): number[] =>
  Array.from({ length: LAMPS.pad.count }, (_, k) => (2 * Math.PI * (k + 0.5)) / LAMPS.pad.count);
/** How far along a deck so many metres `long` each lamp of a rail is from its middle. */
export function railLamps(long: number): number[] {
  const n = Math.max(2, Math.round(long / LAMPS.rail.every));
  return Array.from({ length: n }, (_, k) => long * ((k + 0.5) / n - 0.5));
}
/** How far up a tower so many metres `tall` each lamp of a face is. */
export function towerLamps(tall: number): number[] {
  const { every } = LAMPS.tower;
  return Array.from({ length: Math.ceil((tall - 1) / every) - 1 }, (_, k) => tall - (k + 1) * every);
}

/** Every bulb and every light there is on the pads and the structures, the pads' first, each pad's together and in their order. */
export function lampsOn(pads: readonly Pad[], blocks: readonly Block[]): { bulbs: Bulb[]; floods: Flood[] } {
  const bulbs: Bulb[] = [];
  const floods: Flood[] = [];
  const bulb = (kind: LampKind, x: number, y: number, z: number, size: number) =>
    bulbs.push({ kind, x, y, z, size, on: onAt(x, y, z) });
  const flood = (kind: Flood['kind'], x: number, y: number, z: number, pad = -1) =>
    floods.push({ kind, pad, x, y, z: z + FLOODS[kind].up, on: onAt(x, y, z) });
  for (const [k, p] of pads.entries()) {
    const { over, size } = LAMPS.pad;
    for (const a of padLamps()) {
      const [cos, sin] = [Math.cos(p.yaw + a), Math.sin(p.yaw + a)];
      const out = p.radius - LAMPS.pad.inside;
      bulb('pad', p.x + cos * out, p.y + sin * out, p.z + over, size);
      // what it lights is a little in from it, so that most of it falls on the slab
      flood('edge', p.x + cos * (out - FLOODS.edge.in), p.y + sin * (out - FLOODS.edge.in), p.z, k);
    }
    flood('pad', p.x, p.y, p.z, k);
  }
  for (const b of blocks) {
    const [cos, sin] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const top = b.z + b.height;
    if (b.kind === 'tower') {
      const { over, off, size } = LAMPS.tower;
      bulb('warning', b.x, b.y, top + over, LAMPS.tower.top);
      flood('tower', b.x, b.y, top);
      for (const up of towerLamps(b.height))
        for (const face of [-1, 1]) {
          const out = face * (b.length / 2 + off);
          bulb('lantern', b.x + cos * out, b.y + sin * out, b.z + up, size);
        }
    } else if (b.kind === 'deck') {
      const { inside, over, size } = LAMPS.rail;
      for (const along of railLamps(b.length))
        for (const side of [-1, 1]) {
          const across = side * (b.width / 2 - inside);
          bulb('lantern', b.x + along * cos - across * sin, b.y + along * sin + across * cos, top + over, size);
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

/**
 * What the beam can fall on, for it to be set by: the land at a point, the top of whatever is there, land or treetop, how far a
 * point is from the nearest structure, and how pale the ground is.
 */
export interface Tops {
  landAt(x: number, y: number): number;
  heightAt(x: number, y: number): number;
  distanceAt(x: number, y: number, z: number): number;
  /** How much of the light that falls on it the ground at a point gives back, nought to one. */
  paleAt(x: number, y: number, z: number): number;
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

/** The way in which `patches` are spread the furthest. */
function longestOf(patches: readonly { x: number; y: number }[]): Point {
  const n = patches.length;
  const mx = patches.reduce((s, p) => s + p.x, 0) / n;
  const my = patches.reduce((s, p) => s + p.y, 0) / n;
  let [xx, xy, yy] = [0, 0, 0];
  for (const p of patches) {
    xx += (p.x - mx) ** 2;
    xy += (p.x - mx) * (p.y - my);
    yy += (p.y - my) ** 2;
  }
  const way = Math.atan2(2 * xy, xx - yy) / 2;
  return [Math.cos(way), Math.sin(way), 0];
}

export class Lamps {
  /** Room for every light there is at once: each flood, but only so many pads' edges, both ends of each fire, each flare and the beam. */
  readonly capacity: number;
  /** The lights of the last step, the first so many of them, each written over where it is. */
  readonly lights: PointLight[];
  /** The pad that is wanted, whose own lamps throw amber as they shine it (`props/parcels.ts`), or −1. */
  padWanted = -1;
  private readonly beam: PointLight;
  private n = 0;
  private readonly edges: number;
  /** The way each fire is longest, by which its patches are of one end of it or the other. */
  private readonly longest: readonly Point[];
  /** How far off the beam is set for and how strong it is there, and the game time it was last set at. */
  private met = 0;
  private strong = 0;
  private metAt = -Infinity;
  private readonly view = { x: 0, y: 0, z: 0, dx: 1, dy: 0, dz: 0, cos: 0, sin: 1, all: true };

  constructor(
    private readonly floods: readonly Flood[],
    private readonly fires: readonly FirePlace[],
    private readonly people: readonly { x: number; y: number; z: number }[],
    private readonly tops: Tops,
  ) {
    const edges = floods.filter((f) => f.kind === 'edge').length;
    this.edges = Math.min(edges, FLOODS.edge.pads * LAMPS.pad.count);
    this.longest = fires.map(({ patches }) => longestOf(patches));
    this.capacity = floods.length - edges + this.edges + 2 * fires.length + people.length + 1;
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
    let edges = 0;
    for (let k = 0; k < this.floods.length; k++) {
      const f = this.floods[k];
      const what = FLOODS[f.kind];
      const bright = what.strength * lit(f.on, dark);
      if (f.kind !== 'edge') this.put(f.x, f.y, f.z, what.reach, what.colour, bright);
      else if (edges < this.edges) {
        const { range, fade, wanted, colour } = FLOODS.edge;
        if (this.put(f.x, f.y, f.z, what.reach, f.pad === this.padWanted ? wanted : colour, bright, range, fade))
          edges++;
      }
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
    const cos = Math.cos(craft.yaw);
    const sin = Math.sin(craft.yaw);
    const b = this.beam;
    const p = b.position;
    const x = craft.x + cos * ahead;
    const y = craft.y + sin * ahead;
    const z = craft.z + over;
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
    const land = this.meets(p, cos, sin);
    const built = this.strikes(p, d);
    const meets = Math.min(land, built);
    // paint and concrete are as pale as anything there is
    const strongest = built < land ? strength : this.wanted(p, d, land);
    // eased, as the tops of a wood come and go under it, unless the helicopter has been put somewhere else, or time has. A
    // metre is let by, which is more than its nose swings round by in a frame
    const dt = t - this.metAt;
    const flown = dt >= 0 && gone <= 1 + carried * dt;
    const share = flown ? 1 - Math.exp(-dt * opens) : 1;
    this.met = share < 1 ? this.met + (meets - this.met) * share : meets;
    this.strong = share < 1 ? this.strong + (strongest - this.strong) * share : strongest;
    this.metAt = t;
    b.intensity = this.strong * on * (1 + (this.met / FLOODS.half) ** 2);
    this.n = 1;
  }

  /**
   * How strong the beam is to be where its middle has gone so `far`: by the ground there and by that where its near side has come as
   * low, which is lit the hardest, whichever is the paler.
   */
  private wanted(from: Point, way: Point, far: number): number {
    const { strength, dim, down, cone } = FLOODS.beam;
    const { tops } = this;
    const z = from[2] + way[2] * far;
    const middle = tops.paleAt(from[0] + way[0] * far, from[1] + way[1] * far, z);
    // the same drop, steeper, as a share of how far out the middle has gone
    const share = (far * Math.tan(down)) / Math.tan(down + (cone[1] * Math.PI) / 180 / 2);
    const near = tops.paleAt(from[0] + way[0] * share, from[1] + way[1] * share, z);
    return dim.strength + (strength - dim.strength) * smooth(dim.under, dim.over, Math.max(middle, near));
  }

  /**
   * How far along its middle the beam goes to be as low as the first thing under it, and never past `most`: looked for along
   * the near side of its cone, where a treetop under the nose is lit the hardest. A tree that stands higher than the lamp does is
   * beside the beam and not under it, its low outer leaves with it, or a clearing would have no light in it but where the nose was turned
   * from the trees: it goes on to the land there, and is set for no more than `beside`, so that the leaves it goes by are not burnt.
   */
  private meets(from: Point, cos: number, sin: number): number {
    const { most, down, cone, looks, beside } = FLOODS.beam;
    const near = down + (cone[1] * Math.PI) / 180 / 2;
    const deepest = most * Math.sin(down);
    let furthest: number = most;
    // the first treetop it comes to, until that is seen to be the skirt of a tree that goes on up
    let crown = most;
    for (let k = 0; k <= looks; k++) {
      const drop = (deepest * k) / looks;
      const out = drop / Math.tan(near);
      const x = from[0] + cos * out;
      const y = from[1] + sin * out;
      const land = this.tops.landAt(x, y);
      const top = this.tops.heightAt(x, y);
      const beyond = top > from[2] && top > land;
      if (beyond) {
        furthest = beside;
        crown = most;
      }
      const height = beyond ? land : top;
      if (height < from[2] - drop) continue;
      // between this look and the last, where it is met: no nearer than the last, since it was not met there
      const met = Math.max(from[2] - height, (deepest * Math.max(0, k - 1)) / looks, 0) / Math.sin(down);
      crown = Math.min(crown, met);
      if (height === land) break;
    }
    return Math.min(furthest, crown);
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

  /** The light of fire `which`, over the two ends of what burns of it, or over it all when it is all at one. */
  private glow(t: number, dark: number, which: number, view: FireView): void {
    if (view.burning <= 0) return;
    const { patches } = this.fires[which];
    const [ax, ay] = this.longest[which];
    let mx = 0;
    let my = 0;
    let n = 0;
    for (let k = 0; k < patches.length; k++) {
      if (view.states[k] !== PATCH.burning) continue;
      mx += patches[k].x;
      my += patches[k].y;
      n++;
    }
    if (n === 0) return;
    const middle = (mx * ax + my * ay) / n;
    const { reach, strength, up, full, flicker: by, colour } = FLOODS.fire;
    const bright = strength * dark * Math.sqrt(n / full);
    for (let end = 0; end < 2; end++) {
      let x = 0;
      let y = 0;
      let z = 0;
      let m = 0;
      for (let k = 0; k < patches.length; k++) {
        const { x: px, y: py, z: pz } = patches[k];
        if (view.states[k] !== PATCH.burning || px * ax + py * ay >= middle !== (end === 0)) continue;
        x += px;
        y += py;
        z += pz;
        m++;
      }
      if (m > 0) this.put(x / m, y / m, z / m + up, reach, colour, (bright * m * flicker(t, which * 2 + end, by)) / n);
    }
  }

  /** The eye, and the way it looks, for `put`. */
  private look({ eye, toward, half }: Readonly<Seen>): void {
    const v = this.view;
    v.x = eye[0];
    v.y = eye[1];
    v.z = eye[2];
    const dx = toward[0] - v.x;
    const dy = toward[1] - v.y;
    const dz = toward[2] - v.z;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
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
   * renderer walks every light it is handed for every pixel there is, and most of those near are behind the eye or beside it. Whether it was.
   */
  private put(
    x: number,
    y: number,
    z: number,
    reach: number,
    colour: Rgb,
    strength: number,
    range = FLOODS.range,
    fade = FLOODS.fade,
  ): boolean {
    const v = this.view;
    const ox = x - v.x;
    const oy = y - v.y;
    const oz = z - v.z;
    const far = Math.sqrt(ox * ox + oy * oy + oz * oz);
    if (!v.all && far > reach) {
      // how far its middle is outside the cone the screen is inside, against how far it reaches
      const along = ox * v.dx + oy * v.dy + oz * v.dz;
      const across = Math.sqrt(Math.max(0, far * far - along * along));
      if (across * v.cos - along * v.sin > reach) return false;
    }
    const bright = strength * (1 - smooth((range - fade) * reach, range * reach, far));
    if (!(bright > 0)) return false;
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
    return true;
  }
}
