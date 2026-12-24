/**
 * What stands and lies on the ground besides grass, as content: the kinds of it, and which of them is where. The small
 * things are chosen a cell of eight metres at a time as somebody flies by (`fillCell`); what is seen from far off, the tussocks, the
 * heather and the bracken that give a hillside its scale, the thickets, the rushes along the water and the boulders, all at once at load (`landmarks`).
 * Both go by the ground as `cover-land.ts` tells it and by chance that is the place's own, so that the same fern is there each time
 * it is flown back to. How they are drawn is `cover-things-pass.ts`.
 *
 * What the open country is of is said by `growth.ts`, which the ground is painted by as well: tussocks where it is straw, heather where
 * it is heath, bracken in its beds, and thickets where scrub stands, each thick at the heart of its own and straying a little past the edge.
 *
 * None of it is solid, so nothing hard stands higher than a helicopter's skids on ground that one may be set down on, nor out
 * of water higher than one hangs over it (`ceilingAt`).
 */
import { newSite, type CoverLand, type Site } from './cover-land';
import { SHAPE, STONES, type Extent, type PlantShape } from './cover-meshes';
import { Things, newThing } from './cover-store';
import { SURFACE } from './island';
import { seeded } from './random';

/** A kind of plant. Lengths in metres. */
interface PlantKind {
  shape: PlantShape;
  size: readonly [number, number];
  tall: number;
  colour: readonly [number, number, number];
  /** How far off the furthest seen of them is. */
  reach: number;
  give: number;
  /** How many of its leaves are dead. */
  dead: number;
  /** How much of its colour is that of the ground it is on, a fifth on the mean if it is not said: grass is the green of the grass about it, and nothing else would be told from a stain. */
  ground?: number;
}
const PLANTS = {
  fern: { shape: 'fern', size: [0.7, 1.5], tall: 0.95, colour: [0.07, 0.096, 0.028], reach: 80, give: 0.9, dead: 0.08 },
  bracken: {
    shape: 'bracken',
    size: [1, 1.7],
    tall: 1,
    colour: [0.092, 0.108, 0.034],
    reach: 84,
    give: 0.9,
    dead: 0.1,
  },
  rust: { shape: 'bracken', size: [0.8, 1.3], tall: 0.7, colour: [0.1, 0.1, 0.036], reach: 80, give: 0.8, dead: 0.8 },
  bramble: {
    shape: 'bramble',
    size: [0.8, 1.6],
    tall: 0.75,
    colour: [0.062, 0.08, 0.026],
    reach: 84,
    give: 0.4,
    dead: 0.06,
  },
  bush: { shape: 'bush', size: [0.7, 1.3], tall: 0.9, colour: [0.076, 0.09, 0.032], reach: 86, give: 0.35, dead: 0.05 },
  ivy: { shape: 'creeper', size: [0.8, 1.7], tall: 1, colour: [0.052, 0.072, 0.024], reach: 60, give: 0.05, dead: 0.1 },
  leaves: {
    shape: 'creeper',
    size: [0.8, 1.8],
    tall: 1,
    colour: [0.052, 0.045, 0.021],
    reach: 60,
    give: 0.02,
    dead: 1,
    ground: 0.6,
  },
  runner: {
    shape: 'creeper',
    size: [0.9, 2.0],
    tall: 1,
    colour: [0.105, 0.125, 0.048],
    reach: 66,
    give: 0.08,
    dead: 0.2,
  },
  dock: { shape: 'dock', size: [0.5, 1.0], tall: 1, colour: [0.078, 0.1, 0.032], reach: 60, give: 0.5, dead: 0.12 },
  swords: {
    shape: 'swords',
    size: [0.7, 1.2],
    tall: 0.95,
    colour: [0.095, 0.114, 0.046],
    reach: 86,
    give: 0.4,
    dead: 0.2,
  },
  sapling: {
    shape: 'sapling',
    size: [0.8, 1.6],
    tall: 1,
    colour: [0.082, 0.104, 0.032],
    reach: 86,
    give: 0.6,
    dead: 0,
  },
  // what is seen from further off, each in its own growth
  tussock: {
    shape: 'sward',
    size: [0.75, 1.5],
    tall: 0.95,
    colour: [0.106, 0.102, 0.053],
    reach: 340,
    give: 0.7,
    dead: 0.05,
    ground: 0.68,
  },
  bent: {
    shape: 'tussock',
    size: [0.4, 0.75],
    tall: 0.72,
    colour: [0.082, 0.08, 0.043],
    reach: 130,
    give: 0.5,
    dead: 0.2,
    ground: 0.5,
  },
  brake: {
    shape: 'brake',
    size: [2.4, 3.7],
    tall: 1,
    colour: [0.078, 0.098, 0.032],
    reach: 340,
    give: 0.5,
    dead: 0.1,
  },
  turned: {
    shape: 'brake',
    size: [2.2, 3.4],
    tall: 0.85,
    colour: [0.112, 0.074, 0.032],
    reach: 340,
    give: 0.5,
    dead: 0.45,
  },
  sedge: {
    shape: 'tussock',
    size: [0.7, 1.2],
    tall: 0.8,
    colour: [0.095, 0.11, 0.036],
    reach: 170,
    give: 0.6,
    dead: 0.2,
    ground: 0.4,
  },
  marram: {
    shape: 'sward',
    size: [0.8, 1.5],
    tall: 1.25,
    colour: [0.16, 0.155, 0.075],
    reach: 260,
    give: 0.9,
    dead: 0.35,
    ground: 0.35,
  },
  rushes: {
    shape: 'rush',
    size: [0.8, 1.35],
    tall: 1,
    colour: [0.108, 0.118, 0.05],
    reach: 220,
    give: 0.45,
    dead: 0.15,
  },
  heather: {
    shape: 'heather',
    size: [0.7, 1.5],
    tall: 0.75,
    colour: [0.078, 0.067, 0.04],
    reach: 320,
    give: 0.25,
    dead: 0.12,
    ground: 0.4,
  },
  broom: {
    shape: 'bush',
    size: [0.8, 1.7],
    tall: 0.9,
    colour: [0.066, 0.082, 0.028],
    reach: 340,
    give: 0.3,
    dead: 0.03,
  },
  brier: {
    shape: 'bramble',
    size: [1, 2.2],
    tall: 0.8,
    colour: [0.066, 0.076, 0.032],
    reach: 300,
    give: 0.3,
    dead: 0.16,
  },
  // what is as high as a young tree: thorn on the dry ground, and sallow by the water
  thorn: {
    shape: 'shrub',
    size: [1.9, 4.4],
    tall: 1,
    colour: [0.054, 0.069, 0.025],
    reach: 340,
    give: 0.22,
    dead: 0.02,
  },
  sallow: {
    shape: 'shrub',
    size: [1.9, 4.3],
    tall: 1.1,
    colour: [0.076, 0.093, 0.042],
    reach: 340,
    give: 0.4,
    dead: 0.02,
  },
} as const satisfies Record<string, PlantKind>;
type Plant = keyof typeof PLANTS;
/** What stands higher than a knee, and so nowhere that it would be before something a player has to find. */
const TALL: Partial<Record<Plant | Small, true>> = {
  bracken: true,
  bramble: true,
  bush: true,
  sapling: true,
  brake: true,
  turned: true,
  broom: true,
  brier: true,
  thorn: true,
  sallow: true,
};
type Small = 'log' | 'bough' | 'sticks' | 'pebbles' | 'stone';

/** How far off the furthest thing chosen by the cell is seen: under how far the square of cells is sure to reach, by a test. */
export const REACH = 95;
/** The furthest any of the rest is. */
export const FURTHEST = 340;

/**
 * How high a hard thing's top may be over the ground a helicopter may be set down on, how steep that is at the most, and how steep a
 * face is that nothing comes near; how far out of water it may stand, which is less than the hover over it; and the highest of all where none of these is.
 */
const HARD = { low: 0.55, steep: 0.62, sheer: 1.15, water: 1.05, highest: 5 };

/**
 * Where a plant may stand. On the open slopes it does as far as `slope`, rise over run. Steeper than `wall` it wants a ledge, a place no more than
 * `ledge` of as steep as the land about it, and there is none past `sheer`: roots hold in a crack, and not on the face of a rock. And past `bare` over the
 * sea there is nothing but heather and low tufts of grass, ferns giving out from `fern` on.
 */
const GROWS = { slope: 0.85, wall: 0.95, ledge: 0.6, sheer: 1.5, fern: 42, bare: 72 };
/** Whether a plant holds at a place, by how steep it is there. */
const holds = (land: CoverLand, s: Readonly<Site>, x: number, y: number): boolean =>
  s.slope <= GROWS.wall || (s.slope < GROWS.sheer && s.slope < GROWS.ledge * land.steepness(x, y));

/** The cells of the ground that small things are chosen in, their side in metres, and the places tried in each, a side. */
export const CELL = { side: 8, tries: 10 };
export const ROOM = CELL.tries * CELL.tries;

const HASH = (a: number, b: number) => (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) >>> 0;
const { min, max } = Math;
const site: Site = newSite();
const round: Site = newSite();
const thing = newThing();

const AROUND = [0, 0, 1, 0, 1, 1, 0, 1, -1, 1, -1, 0, -1, -1, 0, -1, 1, -1];

/**
 * How a thing comes, as somebody flies up to it: a plant is let in a little at a time from the end of its reach over `over` metres of the way, or over `share` of its reach
 * where that is more; and what is hard, which is small there, grows to its size as far as `hard` of its own. Where a plant was all there within a few metres of the way
 * it was seen to shoot up.
 */
export const COMES = { over: 28, share: 0.22, hard: 0.55 } as const;
/** How far off a plant is all there that is first seen at `reach`. */
export const wholeAt = (reach: number): number => reach - max(COMES.over, COMES.share * reach);

/** How high over the sea the top of a hard thing at (x, y) may be that reaches `r` metres from its middle: the least of what each place under it allows. Makes nothing. */
export function ceilingAt(land: CoverLand, x: number, y: number, r: number): number {
  let least = Infinity;
  for (let k = 0; k < 9; k++) {
    // its middle, and eight ways round it
    const off = k & 1 ? r : r * Math.SQRT1_2;
    const s = land.at(x + off * AROUND[2 * k], y + off * AROUND[2 * k + 1], round);
    const steep = min(1, max(0, (s.slope - HARD.steep) / (HARD.sheer - HARD.steep)));
    // in the shallows there is a bank beside it to be set down on, so it is only out from there that it may stand as high as over water
    const flat = max(HARD.low, min(s.under + HARD.water, HARD.low + 2.2 * (s.under - 0.3)));
    least = min(least, s.z + flat + (HARD.highest - flat) * steep);
  }
  return least;
}

/** How far off the ground a flat thing on (x, y) would hang that reaches `r` metres and lies as the ground does at `s`: what lies over an edge is seen from under it. Makes nothing. */
function hangs(land: CoverLand, s: Readonly<Site>, x: number, y: number, r: number): number {
  const gx = -s.nx / s.nz,
    gy = -s.ny / s.nz;
  let most = 0;
  for (let k = 0; k < 4; k++) {
    const dx = k === 0 ? r : k === 1 ? -r : 0,
      dy = k === 2 ? r : k === 3 ? -r : 0;
    land.onto(x + dx, y + dy, round);
    most = max(most, s.z + gx * dx + gy * dy - round.z);
  }
  return most;
}
/** The most of that there may be. */
const HANG = 0.14;

/** What was thrown for a place, and whether it falls in the next `share` of it. */
let thrown = 0;
const take = (share: number): boolean => {
  if (share <= 0) return false;
  thrown -= share;
  return thrown < 0;
};
/** The chance a cell draws on: `seeded`'s own numbers, without a source made for every cell. */
let dice = 0;
const throwOne = (): number => {
  dice = (Math.imul(dice, 1664525) + 1013904223) >>> 0;
  return dice / 4294967296;
};
/** How deep in a bed a place is whose noise is `v`, 0 to 1: beds with an edge, and not a little of a thing everywhere. */
const bed = (v: number, from: number, over = 0.14): number => min(1, max(0, (v - from) / over));

/**
 * What the bank of a stream is there: from -1, where a bar of shingle and stones lies, to 1, where rushes stand; about nought it is neither, and turf comes
 * down to the water. It goes by the stretch, some tens of metres of each.
 */
const bankAt = (land: CoverLand, x: number, y: number): number => {
  const v = land.wander(x, y, 0, 0.3) * 1.5 + land.wander(y, x, 1, 0.75) * 0.8;
  return max(-1, min(1, 2.4 * v));
};

/** What is at a place by the throw of `u`: the first of these whose share it falls in. `drift` and `patch` are the land's own wandering, about -0.4 to 0.5, so that a thing comes in beds. */
function choose(s: Site, u: number, drift: number, patch: number, bank: number): Plant | Small | null {
  thrown = u;
  if (s.surface === SURFACE.snow) return s.slope < 1 && take(0.03) ? 'stone' : null;
  if (s.under > 0.02) {
    if (s.under > 0.45 || s.sea < s.fresh) return null;
    if (take(0.012 + 0.42 * max(0, -bank - 0.1) * bed(patch, -0.05, 0.2))) return 'stone';
    return take(0.03 + 0.14 * max(0, -bank)) ? 'pebbles' : null;
  }
  const fern = 1 - bed(s.height, GROWS.fern, GROWS.bare - GROWS.fern);
  // a cliff has its plants where there is a ledge to hold them (`holds`), many together and then none
  if (s.slope > GROWS.wall) {
    if (s.slope > GROWS.sheer || s.height > GROWS.bare) return null;
    if (take(0.6 * fern * bed(drift, -0.05))) return 'fern';
    if (take(0.5 * bed(patch, 0))) return 'bush';
    return take(0.2 * bed(patch, -0.1)) ? 'bramble' : null;
  }
  // what has come down from over it lies on whatever is there
  if (s.scree > 0.15) {
    const run = s.scree * (0.1 + 0.9 * bed(patch, -0.04, 0.25));
    if (take(0.4 * run)) return 'stone';
    if (take(0.4 * run)) return 'pebbles';
  }
  // the bank of a stream, a stretch of it shingle, a stretch rushes, and the rest as the land behind it is
  if (s.fresh < 4) {
    const bar = max(0, -bank);
    if (take(0.004 + 0.34 * bar * bed(patch, -0.1, 0.2))) return 'stone';
    if (take(0.5 * bar * bed(patch, -0.2, 0.2))) return 'pebbles';
    if (s.surface !== SURFACE.sand && take(0.16 * bed(drift, 0.12) * fern * (1 - bar))) return 'dock';
    if (take(0.34 * bed(-drift, 0.14) * fern * (1 - bar))) return 'fern';
    if (take(0.012)) return 'bough';
  }
  if (s.surface === SURFACE.sand) {
    if (s.fresh < 12) {
      if (take(0.3 * bed(patch, 0.1))) return 'pebbles';
      if (take(0.012)) return 'stone';
      return take(0.02) ? 'sticks' : null;
    }
    // the strand line, where what the sea brings is left
    if (s.height > 0.5 && s.height < 1.5) {
      if (take(0.012 + 0.03 * bed(patch, 0.1))) return 'bough';
      if (take(0.004)) return 'log';
      if (take(0.015 + 0.12 * bed(patch, 0.05))) return 'sticks';
      return take(0.012 + 0.1 * bed(drift, 0.16)) ? 'pebbles' : null;
    }
    if (s.height < 1.5) return take(0.01 + 0.08 * bed(drift, 0.2)) ? 'pebbles' : null;
    if (take(0.5 * bed(drift, 0.05))) return 'runner';
    if (take(0.05 * bed(patch, 0.1))) return 'swords';
    if (take(0.016)) return 'bough';
    return take(0.03) ? 'sticks' : null;
  }
  if ((s.surface === SURFACE.rock || s.height > GROWS.bare) && s.shade < 0.32) {
    if (take(0.07 + 0.1 * bed(patch, 0.1))) return 'pebbles';
    if (take(0.035 + 0.08 * bed(patch, 0.16))) return 'stone';
    return take(0.16 * bed(drift, 0.18) * fern) ? 'fern' : null;
  }
  if (s.shade > 0.32) {
    // the floor of a wood: what has fallen from the trees, and ferns in drifts with nothing between them
    if (take(0.82 * bed(drift, 0.03, 0.17))) return 'fern';
    if (take(0.5 * bed(patch, 0.14))) return 'bramble';
    if (take(0.4 * bed(-patch, 0.14))) return 'ivy';
    if (take(0.012)) return 'fern';
    // these only where the land is brown with them already, or each lay by itself on the grass under a tree as a mat
    if (take(0.11 * bed(s.floor, 0.4, 0.25))) return 'leaves';
    if (take(0.075)) return 'sticks';
    if (take(0.02)) return 'bough';
    if (take(0.007)) return 'log';
    if (take(0.012 + 0.05 * bed(patch, 0.2))) return 'stone';
    if (take(0.012 + 0.05 * bed(-drift, 0.2))) return 'sapling';
    return take(0.016) ? 'bush' : null;
  }
  if (s.shade > 0.03) {
    // its edge, where the bracken and the brambles come out of it into the open
    if (take(0.6 * bed(drift, 0.05) * max(0.25, s.bracken))) return take(0.05) ? 'rust' : 'bracken';
    if (take(0.55 * bed(patch, 0.12) * max(0.4, s.scrub))) return 'bramble';
    if (take(0.022 + 0.03 * s.scrub)) return 'bush';
    if (take(0.012 + 0.03 * s.scrub)) return 'sapling';
    if (take(0.02)) return 'sticks';
    return take(0.007) ? 'stone' : take(0.012) ? 'dock' : null;
  }
  if (s.surface === SURFACE.gully) {
    if (take(0.03 + 0.1 * bed(patch, 0.12))) return 'stone';
    if (take(0.05)) return 'pebbles';
    if (take(0.5 * bed(drift, 0.06))) return 'fern';
    if (take(0.3 * bed(-patch, 0.1))) return 'bramble';
    if (take(0.03)) return 'dock';
    return take(0.012) ? 'bough' : null;
  }
  if (s.surface === SURFACE.dirt) {
    if (take(0.02 + 0.2 * bed(patch, 0.06))) return 'pebbles';
    if (take(0.02)) return 'stone';
    return take(0.02) ? 'sticks' : take(0.02 + 0.06 * bed(drift, 0.1)) ? 'dock' : null;
  }
  // the open: what strays out of the beds and the thickets that are seen from far off, and mostly nothing
  if (take(0.3 * s.bracken * (1 - 0.6 * s.bracken))) return take(0.14) ? 'rust' : 'bracken';
  if (take(0.12 * s.scrub * bed(patch, -0.1, 0.3))) return 'bramble';
  if (take(0.03 * s.scrub)) return 'sapling';
  if (take(0.1 * bed(-drift, 0.24) * (1 - s.straw))) return 'dock';
  return take(0.0035) ? 'stone' : take(0.004) ? 'pebbles' : null;
}

/** The land under a thing written into it, `lift` over the ground. */
function stand(s: Site, x: number, y: number, lift: number): void {
  thing.x = x;
  thing.y = y;
  thing.z = s.z + lift;
  thing.gx = -s.nx / s.nz;
  thing.gy = -s.ny / s.nz;
}

/** A plant of a kind made ready but for its place: `w` how large it is among its kind, `t` how light, `v` how far off it is seen. */
function planted(what: Plant, s: Site, w: number, t: number, v: number): void {
  const p: PlantKind = PLANTS[what];
  const { colour } = p;
  thing.shape = SHAPE[p.shape];
  thing.size = p.size[0] + (p.size[1] - p.size[0]) * w;
  thing.tall = p.tall * (0.85 + 0.3 * t);
  thing.chance = t;
  thing.lie = 1;
  // its own colour, some way toward the ground's, one further and one lighter than the next; and that a little lighter than the ground is, since a plant is
  // half in its own shade and its ground is not
  const light = 0.78 + 0.44 * t;
  const under = min(1, (p.ground ?? 0.2) * (0.4 + 1.2 * ((t * 7.3) % 1)));
  const lighter = 1.25 * under;
  thing.r = (colour[0] * (1 - under) + s.r * lighter) * light * (0.94 + 0.16 * w);
  thing.g = (colour[1] * (1 - under) + s.g * lighter) * light;
  thing.b = (colour[2] * (1 - under) + s.b * lighter) * light;
  thing.about = p.dead;
  // one from further than the next, or they would all come along one line; but of those near by none from so near that it is seen to come
  const least = p.reach > REACH ? 0.4 : 0.7;
  thing.reach = p.reach * (least + (1 - least) * v);
  thing.give = p.give;
  // under trees and a wall of them there is less sky, and what is pale is the first to show it if it is not told so
  thing.open = 1 - 0.45 * s.shade;
}

/** How much grows on a stone: more where it is damp and in the shade, and next to nothing by the sea. */
const mossAt = (s: Site): number =>
  min(1, 0.2 + 0.65 * s.shade + (s.fresh < 5 ? 0.3 : 0)) *
  (s.surface === SURFACE.sand || s.sea < 12 ? 0.2 : 1) *
  (s.height > 100 ? 0.5 : 1);

/** All of a stone but where it is and how large. */
function stony(s: Readonly<Site>, w: number, tall: number): void {
  thing.shape = SHAPE.stone0 + min(STONES - 1, Math.floor(w * STONES));
  thing.tall = tall;
  thing.lie = 0.6;
  thing.chance = w;
  thing.r = s.r;
  thing.g = s.g;
  thing.b = s.b;
  thing.about = mossAt(s);
  thing.give = 0;
  thing.open = 1;
}

/** A stone made ready and put where it goes, no larger than it may be there, and let further into a slope, or its underside is seen from below. Whether there is room for one at all. */
function stoned(
  land: CoverLand,
  extents: readonly Extent[],
  s: Site,
  x: number,
  y: number,
  size: number,
  w: number,
  t: number,
): boolean {
  stony(s, w, 0.72 + 0.4 * t);
  const { top } = extents[thing.shape];
  const sunk = 0.02 + 0.1 * t - 0.4 * min(1, s.slope);
  const rises = max(0.1, top * thing.tall + max(0, sunk));
  size = min(size, (ceilingAt(land, x, y, size * 0.5) - s.z) / rises, HARD.highest / rises);
  if (size < 0.1) return false;
  thing.size = size;
  stand(s, x, y, size * sunk);
  return true;
}

/** The small things in the cell (cx, cy), written into `out` from its `at`-th place; how many there are. */
export function fillCell(
  land: CoverLand,
  extents: readonly Extent[],
  cx: number,
  cy: number,
  out: Things,
  at: number,
): number {
  dice = HASH(cx + 977, cy + 3121);
  const { side, tries } = CELL;
  let n = 0;
  for (let j = 0; j < tries; j++)
    for (let i = 0; i < tries; i++) {
      // the same number of throws for every place, whatever comes of them
      const a = throwOne();
      const b = throwOne();
      const u = throwOne();
      const v = throwOne();
      const w = throwOne();
      const t = throwOne();
      const x = land.originX + (cx + (i + a) / tries) * side,
        y = land.originY + (cy + (j + b) / tries) * side;
      if (land.isBare(x, y)) continue;
      const s = land.at(x, y, site);
      if (s.height < 0.1 && s.under < 0) continue;
      const drift = land.wander(x, y, 0, 1.1) * 0.7 + land.wander(x, y, 1, 0.34) * 0.5,
        patch = land.wander(y, x, 1, 1.0) * 0.7 + land.wander(y, x, 0, 0.4) * 0.5;
      const what = choose(s, u, drift, patch, s.fresh < 4 ? bankAt(land, x, y) : 0);
      if (!what) continue;
      thing.yaw = v * Math.PI * 2;
      // a number that has nothing to do with the rest, for the order they are thinned in
      thing.rank = (v * 977 + t * 61) % 1;
      thing.open = 1;
      if (what === 'stone') {
        if (!stoned(land, extents, s, x, y, 0.16 + 0.6 * w ** 2.4, (w * 7.7) % 1, t)) continue;
        thing.reach = min(REACH, 50 + 90 * thing.size) * (0.7 + 0.3 * v);
      } else if (what === 'pebbles') {
        thing.shape = SHAPE.pebbles;
        thing.size = 1.0 + 1.3 * w;
        thing.tall = 1;
        thing.lie = 1;
        thing.chance = t;
        stand(s, x, y, 0);
        thing.r = s.r;
        thing.g = s.g;
        thing.b = s.b;
        thing.about = mossAt(s) * 0.8;
        thing.reach = 50 * (0.55 + 0.45 * v);
        thing.give = 0;
      } else if (what === 'log' || what === 'bough' || what === 'sticks') {
        thing.shape = SHAPE[what];
        const long = what === 'log' ? 2.2 + 2.2 * w : what === 'bough' ? 1.2 + 1.5 * w : 0.9 + 0.8 * w;
        const { top, round: half } = extents[thing.shape];
        thing.size = min(long, max(0.4, (ceilingAt(land, x, y, long * half) - s.z) / top));
        thing.tall = 1;
        thing.lie = 1;
        thing.chance = t;
        stand(s, x, y, -0.02);
        thing.r = s.r;
        thing.g = s.g;
        thing.b = s.b;
        // bleached where the sea has had it, and brown and mossed where the sun does not come
        thing.about = s.surface === SURFACE.sand ? 0.85 : (0.06 + 0.3 * t) * (1 - 0.7 * min(1, 2 * s.shade));
        thing.reach = (what === 'log' ? 94 : what === 'bough' ? 78 : 36) * (0.7 + 0.3 * v);
        thing.give = 0;
      } else {
        if (!holds(land, s, x, y) || (what in TALL && land.isLow(x, y))) continue;
        planted(what, s, w, t, v);
        stand(s, x, y, -0.03);
      }
      const reach = thing.size * extents[thing.shape].round;
      const flat = thing.shape === SHAPE.creeper || (what !== 'stone' && thing.give === 0);
      if (land.crowds(x, y, reach) || (flat && hangs(land, s, x, y, reach) > HANG)) continue;
      out.put(at + n++, thing);
    }
  return n;
}

/** What is seen from far off, of the whole island, sorted into blocks `side` metres across: the things, each block's first, and the lowest and the highest of each. */
export interface Landmarks {
  /** Them, from the `before`-th place on. */
  things: Things;
  count: number;
  side: number;
  across: number;
  first: Uint32Array;
  low: Float32Array;
  high: Float32Array;
}

/** How far apart the places tried for a boulder are, how wide the blocks are they are sorted into, and room for all there is. */
const FALL = { apart: 6, side: 32, room: 140000 };

/** How far the ground is down outside a pool for its rim to have stones laid on it. */
const RIM_OVER = 3;
/** All of them, put behind `before` places that are left for others. */
export function landmarks(land: CoverLand, extents: readonly Extent[], before = 0): Landmarks {
  const next = seeded(4177);
  const things = new Things(FALL.room);
  let n = 0;
  const { originX, originY, cell, squares } = land;
  const width = squares * cell;
  const s = newSite();
  const add = (x: number, y: number, share = 1) => {
    if (n >= FALL.room) throw new Error(`cover: there are more than ${FALL.room} things to be seen from far off`);
    thing.yaw = next() * Math.PI * 2;
    thing.rank = next() * share;
    if (!land.crowds(x, y, thing.size * extents[thing.shape].round)) things.put(n++, thing);
  };
  const clear = (x: number, y: number) =>
    x > originX && y > originY && x < originX + width && y < originY + width && !land.isBare(x, y);
  const lay = (x: number, y: number, size: number): boolean => {
    if (!clear(x, y)) return false;
    land.at(x, y, s);
    if (s.slope > 1.4 || s.under > 2.4 || !stoned(land, extents, s, x, y, size, next(), next())) return false;
    thing.reach = min(FURTHEST, 40 + 150 * thing.size);
    add(x, y);
    return true;
  };
  /** A plant of a kind, `size` of its size, where the ground will have one. */
  const plant = (what: Plant, x: number, y: number, size = 1): void => {
    if (!clear(x, y)) return;
    land.at(x, y, s);
    if (s.slope > GROWS.slope || s.surface === SURFACE.snow || s.height < 0.3) return;
    if (s.under > (what === 'rushes' ? 0.5 : 0.05) || (what === 'rushes' && s.height > GROWS.bare)) return;
    root(what, x, y, size);
  };
  /** The same, of a place whose square is known to have them and has been looked at. */
  const root = (what: Plant, x: number, y: number, size: number): void => {
    if (what in TALL && land.isLow(x, y)) return;
    planted(what, s, next(), next(), next());
    // on the tops the wind keeps all of it down
    thing.size *= size * (s.height > GROWS.bare ? 0.6 : 1);
    stand(s, x, y, -0.04 - 0.1 * min(1, s.slope));
    add(x, y);
  };

  const { fresh, sea, shade, slopes, scree, growth } = land;
  const { straw, heath, bracken } = growth.of;
  const squareOf = (x: number, y: number): number =>
    min(squares - 1, ((y - originY) / cell) | 0) * squares + min(squares - 1, ((x - originX) / cell) | 0);

  // the boulders, each with what broke off it or came down with it
  const tries = Math.floor(width / FALL.apart);
  for (let j = 0; j < tries; j++)
    for (let i = 0; i < tries; i++) {
      const x = originX + (i + next()) * FALL.apart,
        y = originY + (j + next()) * FALL.apart;
      const u = next(),
        w = next();
      // only under a cliff is there more than a third of a chance of one, so most places need no looking at
      if (u > 0.34 && scree[squareOf(x, y)] < 0.05) continue;
      land.at(x, y, s);
      const patch = max(0, land.wander(x, y, 1, 0.55) + 0.2);
      let share = 0.003 + 0.012 * patch;
      let size = 0.5 + 0.5 * w;
      if (s.under > 0.02) {
        // the sea's edge under rising ground, and the beds of streams; nothing out in the deep
        if (s.sea < s.fresh) share = s.under < 1.5 ? 0.02 + 0.3 * patch * patch : 0;
        else share = s.under < 0.9 ? 0.05 + 0.12 * patch : 0;
        size = 0.6 + 1.9 * w * w;
      } else if (s.slope > 1.3) share = 0;
      else {
        if (s.scree > 0.05) {
          share += 0.7 * s.scree * (0.2 + 1.1 * patch);
          size = 0.6 + 3.4 * w ** 2.4;
        }
        if (s.slope > 0.5) {
          share += 0.04 + 0.14 * patch;
          size = max(size, 0.6 + 3 * w ** 3);
        }
        if (s.surface === SURFACE.rock || s.height > 90) share += 0.05 + 0.12 * patch;
        if (s.surface === SURFACE.sand && s.sea > 6) share *= 0.2;
      }
      if (u > share) continue;
      const [downX, downY] = [s.nx, s.ny];
      if (!lay(x, y, size)) continue;
      const family = Math.floor(2 + 5 * next() * min(1.6, size));
      for (let k = 0; k < family; k++) {
        const a = next() * Math.PI * 2;
        const off = size * (0.5 + 1.1 * next()) + 0.2;
        const fell = next() * 2.4 * size;
        lay(
          x + Math.cos(a) * off + downX * fell,
          y + Math.sin(a) * off + downY * fell,
          size * (0.14 + 0.42 * next() ** 1.8),
        );
      }
    }

  /** Whether a square is by the edge of what `from` says how far off is: out of it by no more than one, or in it with dry land beside. */
  const banked = (from: Float32Array, q: number): boolean =>
    from[q] > 0
      ? from[q] <= 1.5 * cell
      : from[q - 1] > 0 || from[q + 1] > 0 || from[q - squares] > 0 || from[q + squares] > 0;

  // and the rest by the square of the land
  for (let j = 0, q = 0; j < squares; j++)
    for (let i = 0; i < squares; i++, q++) {
      const x0 = originX + i * cell,
        y0 = originY + j * cell;
      const wet = banked(fresh, q),
        shore = banked(sea, q);
      if (wet || shore) edge(x0, y0, shore && sea[q] <= fresh[q]);
    }
  // what grows in the open, where what the ground is of and how high it is are asked for once for four squares
  for (let j = 0; j < squares; j += 2) for (let i = 0; i < squares; i += 2) open(i, j);

  /** What grows in the open in the four squares from (i, j): each by how much of the square is its own. */
  function open(i: number, j: number): void {
    let some = 0;
    for (let k = 0; k < 4; k++) {
      const q = (j + (k >> 1)) * squares + i + (k & 1);
      if (sea[q] > 0 && fresh[q] > 0 && slopes[q] <= GROWS.slope && shade[q] <= 0.5) some |= 1 << k;
    }
    if (!some) return;
    const x = originX + (i + 1) * cell,
      y = originY + (j + 1) * cell;
    land.at(x, y, s);
    if (s.height < 1 || s.surface === SURFACE.snow) return;
    const { surface, height } = s;
    const drift = land.wander(x, y, 0, 0.42) * 0.75 + land.wander(y, x, 1, 1.15) * 0.5;
    // which of its two kinds a bed of bracken is of and a thicket, by the bed
    const kind = land.wander(y, x, 0, 0.45);
    const poor = surface === SURFACE.rock ? 0.3 : 1;
    const bare = height > GROWS.bare;
    for (let k = 0; k < 4; k++) {
      if (!(some & (1 << k))) continue;
      const q = (j + (k >> 1)) * squares + i + (k & 1);
      if (surface === SURFACE.sand) {
        if (sea[q] > 12) scatter(q, 'marram', 2.4 * bed(drift, 0.02, 0.3), bed(drift, 0, 0.4));
        continue;
      }
      if (fresh[q] < 14) scatter(q, 'sedge', 0.5, 0.35);
      if (surface === SURFACE.gully) scatter(q, 'sedge', 0.9, 0.5);
      const [dry, high, frond] = [straw[q], heath[q], bracken[q]];
      if (dry > 0.12) scatter(q, 'tussock', poor * 3.6 * dry, dry, 0.75 + 0.3 * dry);
      if (high > 0.12) scatter(q, 'heather', poor * 3.8 * high, high, (poor < 1 ? 0.55 : 0.7) + 0.3 * high);
      if (bare) continue;
      scatter(q, 'bent', 0.4 * poor * (1 - dry), 0.2);
      if (frond > 0.2) scatter(q, kind > 0.06 ? 'turned' : 'brake', poor * 1.45 * frond, frond, 0.6 + 0.4 * frond);
      // a thicket, its heart high and its edge low, and broken into heads with a way in between them
      const thick = growth.scrub[q] * poor;
      if (thick < 0.06) continue;
      const [tall, short]: [Plant, Plant] = fresh[q] < 12 && kind > -0.15 ? ['sallow', 'broom'] : ['thorn', 'brier'];
      scatter(q, tall, 1.0 * thick, thick, 0.36 + 0.7 * thick);
      scatter(q, next() < 0.6 ? 'broom' : short, 0.75 * thick * (1.35 - thick), 0.5 * thick, 0.7 + 0.5 * thick);
    }
  }
  /**
   * So many of a plant put about in a square on the mean, a little past the edges of it and fewer in the shade, by what was last looked at of the ground there. `heart` is
   * how far in its bed the square is, nought to one: the nearer the edge, the more it is only where the ground suits it, in clumps of a few with nothing between them.
   */
  function scatter(q: number, what: Plant, many: number, heart: number, size = 1): void {
    for (let k = many * (1 - shade[q]); k > 0; k--) {
      if (k <= next()) continue;
      const x = originX + ((q % squares) - 0.3 + 1.6 * next()) * cell,
        y = originY + (Math.floor(q / squares) - 0.3 + 1.6 * next()) * cell;
      if (land.wander(x, y, 1, 2.3) < 0.24 - 0.62 * heart || !clear(x, y)) continue;
      const by = size * (0.8 + 0.4 * next());
      // beside the water each has to be asked for itself whether it stands in it, and on the tops whether it is in the snow
      if (fresh[q] <= 2 * cell || s.height > GROWS.bare - 8) plant(what, x, y, by);
      else {
        land.shadeAt(land.onto(x, y, s), s);
        if (s.slope <= GROWS.slope) root(what, x, y, by);
      }
    }
  }

  /** What stands and lies along the edge of the water through a square: rushes and sedge by a river or a lake, stones by either, and blocks under a cliff in the sea. */
  function edge(x0: number, y0: number, salt: boolean): void {
    for (let k = 0; k < 5; k++) {
      let x = x0 + next() * cell,
        y = y0 + next() * cell;
      const [u, w, off] = [next(), next(), next()];
      land.at(x, y, s);
      if (s.slope < 0.02 || Math.abs(s.under) > 1.6 * max(0.12, s.slope)) continue;
      // brought to the very line the water leaves off at, along the way the ground falls, and then a little off it
      const flat = Math.sqrt(s.nx * s.nx + s.ny * s.ny);
      const by = s.under / s.slope;
      x -= (s.nx / flat) * by;
      y -= (s.ny / flat) * by;
      const patch = land.wander(x, y, 0, 0.7) * 0.8 + land.wander(x, y, 1, 1.8) * 0.4;
      const [upX, upY] = [-s.nx / flat, -s.ny / flat];
      const cliff = s.slope > 0.5;
      if (salt) {
        // a beach is left clean but for a few; a rocky shore is all stones
        const rocky = cliff || s.surface === SURFACE.rock || s.scree > 0.1;
        if (cliff && u < 0.4) lay(x - upX * off * 1.6, y - upY * off * 1.6, 1.6 + 3.2 * w * w);
        else if (u < (rocky ? 0.85 : 0.02 + 0.2 * bed(patch, 0.2)))
          lay(x + upX * (off * 1.6 - 1), y + upY * (off * 1.6 - 1), 0.25 + (rocky ? 1.5 : 0.9) * w ** 2.2);
        continue;
      }
      // rushes in a stand, out into the shallows; or a bar of stones, each with what lies about it; or neither, and the turf comes down
      const bank = bankAt(land, x, y);
      const close = bed(land.wander(x, y, 1, 2.3), -0.25, 0.3);
      const [reeds, bar] = [bed(bank, 0.1, 0.4) * close, bed(-bank, 0.1, 0.4) * close];
      const out = 2.2 * off - 1.4;
      if (u < 0.9 * reeds) plant('rushes', x + upX * out, y + upY * out, 0.8 + 0.3 * w);
      else if (u < 0.7 * bar) {
        const size = 0.25 + 0.95 * w ** 2.2;
        lay(x + upX * out, y + upY * out, size);
        for (let c = 0; c < 3; c++)
          lay(x + upX * out + (next() - 0.5) * 2.6, y + upY * out + (next() - 0.5) * 2.6, size * (0.25 + 0.4 * next()));
      } else if (u > 0.93) plant('sedge', x + upX * (0.1 + off), y + upY * (0.1 + off));
    }
  }

  rims();

  /**
   * The rim of a pool that stands over a drop is one row of the land's corners, as straight as a tank's: stones lie along it, their tops a little
   * over the water, and where the row has a gap in it one great stone dams it, or the water would stand there with nothing to hold it.
   * What these may stand up to is said by the water and not by the ground, which is metres down on one side or on both.
   */
  function rims(): void {
    const { heights, cols } = land.island.terrain;
    for (let j = 1; j < squares; j++)
      for (let i = 1; i < squares; i++) {
        if (fresh[j * squares + i] > cell) continue;
        const x = originX + i * cell,
          y = originY + j * cell;
        const z = land.waterAt(x, y);
        // a corner of the row is at the water's level, and up to a hand's breadth over it
        const over = (k: number) => heights[(j + AROUND[k + 1]) * cols + i + AROUND[k]] - z;
        const inRow = (k: number) => over(k) >= 0 && over(k) < 0.3;
        if (!inRow(0)) continue;
        let drop = 0;
        for (let k = 2; k < 18; k += 2) {
          const water = land.waterAt(x + AROUND[k] * cell, y + AROUND[k + 1] * cell) - z;
          // none beside a fall, which it would stand in: no number is more than this, nor the more of the two
          drop = max(drop, water <= over(k) ? -over(k) : water < -0.02 ? NaN : 0);
        }
        if (!(drop > RIM_OVER)) continue;
        /** A stone so far from the corner and so large, its top a little over the water. */
        const set = (dx: number, dy: number, size: number): void => {
          land.at(x + dx, y + dy, s);
          stony(s, next(), 1.3 - 0.4 * next());
          // always wet, so it is green over the top and not the pale stone that lies about in the grass
          thing.about = 0.9;
          thing.size = size;
          thing.reach = FURTHEST;
          s.nx = s.ny = 0;
          stand(s, x + dx, y + dy, z - s.z + 0.35 * next() - size * thing.tall * extents[thing.shape].top);
          // the last to go where there are fewer drawn, since what they hide is not
          add(x + dx, y + dy, 0);
        };
        set(0, 0, 1.2 + 1.7 * next());
        // and along the row to the next of it, half the ways round being each of them once
        for (let k = 2; k < 10; k += 2) {
          if (!inRow(k)) continue;
          const dx = AROUND[k] * cell,
            dy = AROUND[k + 1] * cell;
          for (let c = 0.15; c < 0.8; c += 0.35) {
            const t = c + 0.35 * next();
            set(dx * t, dy * t, 0.4 + 1.3 * next() ** 2);
          }
          land.onto(x + dx / 2, y + dy / 2, s);
          // what is as large as the gap is deep reaches to the ground in it
          if (s.z < z - 0.8) set(dx / 2, dy / 2, 2 + z - s.z);
        }
      }
  }

  // sorted into blocks, so that whole blocks of them can be passed over
  const across = Math.ceil(width / FALL.side);
  const first = new Uint32Array(across * across + 1);
  const low = new Float32Array(across * across).fill(Infinity),
    high = new Float32Array(across * across).fill(-Infinity);
  const { told } = things;
  const stride = told.length / FALL.room;
  const block = (k: number) =>
    Math.floor((told[k * stride + 1] - originY) / FALL.side) * across +
    Math.floor((told[k * stride] - originX) / FALL.side);
  for (let k = 0; k < n; k++) {
    const b = block(k);
    first[b + 1]++;
    low[b] = min(low[b], told[k * stride + 2]);
    high[b] = max(high[b], told[k * stride + 2]);
  }
  for (let q = 0; q < across * across; q++) first[q + 1] += first[q];
  const sorted = new Things(before + n);
  const filled = first.slice();
  for (let k = 0; k < n; k++) sorted.copy(things, k, before + filled[block(k)]++);
  return { things: sorted, count: n, side: FALL.side, across, first, low, high };
}
