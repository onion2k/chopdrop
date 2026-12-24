/**
 * What the ground is under the rotor, told from the picture the land is painted by: how much of it is loose and dry enough to go up, of what colour,
 * what lies on it, and how much of the light it has. It is asked a dozen places a frame, and makes nothing.
 */
import type { Rgb } from './bursts';
import type { Under, Underfoot } from './dust';
import { PATCH } from './fire';
import { KINDS, type GroundMap } from './ground-map';
import type { GridTrees } from './tree-grid';
import type { Weather } from './weather';

/** What goes up off each kind of ground: how much of it, and its colour in the sun, which is paler than the ground is, being dry and fine. */
const LOOSE: Readonly<Record<keyof typeof KINDS | 'snow', { much: number; colour: Rgb }>> = {
  green: { much: 0.22, colour: [0.62, 0.56, 0.41] },
  earth: { much: 0.8, colour: [0.66, 0.53, 0.39] },
  sand: { much: 1, colour: [0.88, 0.76, 0.58] },
  stone: { much: 0.08, colour: [0.7, 0.67, 0.62] },
  snow: { much: 1, colour: [1.15, 1.2, 1.28] },
};
/** The same in the order the picture has them, and snow last, which is what is left when the four have had their shares. */
const MADE = (Object.keys(KINDS) as (keyof typeof KINDS)[])
  .sort((a, b) => KINDS[a] - KINDS[b])
  .map((kind) => LOOSE[kind]);
/** Where a fire has been there is ash. */
const ASH = { much: 0.8, colour: [0.16, 0.15, 0.145] as Rgb, litter: 0.8, leaf: [0.3, 0.29, 0.28] as Rgb };
/** What lies in the grass, and under trees. */
const STRAW = { much: 0.3, colour: [0.36, 0.31, 0.15] as Rgb };
const LEAVES = { much: 1, colour: [0.2, 0.12, 0.05] as Rgb };
/** Within so many metres of a crown the ground is mould, damp and dark, and what goes up off it has this much of the colour of what does in the open. */
const MOULD = { near: 6, of: [0.66, 0.62, 0.56] as Rgb };
/** From this far over the water to as far, the ground is dry. */
const DRY = { from: 0.25, to: 1.1 };

/**
 * How much of the open's light there is where something stands between the place and the sun, and how much of that again under a crown, which
 * shuts out the sky as well: dust as pale as it is in the sun was the brightest thing in a wood. By night there is little of a sun to be out of,
 * and it is `night` at the least. It is looked for up the ray to the sun: a crown at so many metres over the ground, and the land at so many
 * along it.
 */
const SHADE = { sun: 0.36, roof: 0.72, night: 0.7, crowns: [1.5, 4, 8, 13], land: [14, 40] };
/** The squares the crowns are laid out in, in metres. */
const CROWNS = 3;

/** A place made of something else, and how far that reaches from its middle: a pad, which is swept, or a patch that may have burnt. */
export interface Swept {
  x: number;
  y: number;
  radius: number;
}

export interface Ground {
  heightAt(x: number, y: number): number;
  /** How high the water is drawn there, `-Infinity` for none. */
  levelAt(x: number, y: number): number;
  seaLevel: number;
  /** The top of the crown that is over it, whose leaves lie there, `-Infinity` for none. */
  crownAt(x: number, y: number): number;
  /** The light of the hour, as `day.ts` writes it: the way to what casts the shadows, and how dark it is. */
  light: { readonly sunDir: Readonly<Rgb>; readonly dark: number };
  pads: readonly Swept[];
  patches: readonly Swept[];
  /** Whether patch `k` has burnt, or does. */
  burnt(k: number): boolean;
}

/** Whether patch `k` of all the fires' has burnt, or does, a fire's patches after those of the one before. */
export function hasBurnt(fires: readonly { states: Uint8Array }[], k: number): boolean {
  for (let f = 0; f < fires.length; f++) {
    if (k < fires[f].states.length) return fires[f].states[k] !== PATCH.unburnt;
    k -= fires[f].states.length;
  }
  return false;
}

/**
 * How high the crown over a place stands, `-Infinity` for none, laid out once in squares from every tree there is. To look among the trees each
 * time, as the camera does for the one place it is at, was a tenth of a millisecond a frame and more over a wood.
 */
export function crownsOver(all: {
  trees: GridTrees;
  kinds: readonly { top: number; radius: number }[];
}): Ground['crownAt'] {
  const { trees, stride, count, bounds } = all.trees;
  const { minX, minY } = bounds;
  const cols = Math.ceil((bounds.maxX - minX) / CROWNS) + 1;
  const rows = Math.ceil((bounds.maxY - minY) / CROWNS) + 1;
  const tops = new Float32Array(cols * rows).fill(-Infinity);
  const last = (v: number, n: number) => Math.min(n - 1, Math.floor(v));
  for (let t = 0; t < count; t++) {
    const o = t * stride;
    const { top, radius } = all.kinds[trees[o]];
    const u = (trees[o + 1] - minX) / CROWNS;
    const v = (trees[o + 2] - minY) / CROWNS;
    const r = (radius * trees[o + 5]) / CROWNS;
    const z = trees[o + 3] + top * trees[o + 5];
    for (let j = Math.max(0, Math.floor(v - r)); j <= last(v + r, rows); j++)
      for (let i = Math.max(0, Math.floor(u - r)); i <= last(u + r, cols); i++) {
        const [du, dv] = [i + 0.5 - u, j + 0.5 - v];
        // its own square always, however slight it is
        if (du * du + dv * dv > r * r && (Math.abs(du) > 0.5 || Math.abs(dv) > 0.5)) continue;
        const at = j * cols + i;
        if (z > tops[at]) tops[at] = z;
      }
  }
  return (x, y) => {
    const i = Math.floor((x - minX) / CROWNS);
    const j = Math.floor((y - minY) / CROWNS);
    return i >= 0 && j >= 0 && i < cols && j < rows ? tops[j * cols + i] : -Infinity;
  };
}

/** Whether the sun, which is the way `to`, is kept from a place at `z` by a tree or by the land. */
function keptFrom(ground: Ground, x: number, y: number, z: number): boolean {
  const [tx, ty, tz] = ground.light.sunDir;
  const up = Math.max(tz, 0.02);
  for (let k = 0; k < SHADE.crowns.length; k++) {
    const h = SHADE.crowns[k];
    if (ground.crownAt(x + (tx / up) * h, y + (ty / up) * h) > z + h) return true;
  }
  const flat = Math.max(Math.hypot(tx, ty), 1e-3);
  for (let k = 0; k < SHADE.land.length; k++) {
    const d = SHADE.land[k];
    if (ground.heightAt(x + (tx / flat) * d, y + (ty / flat) * d) > z + (d * up) / flat) return true;
  }
  return false;
}

const smooth = (from: number, to: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
const within = (places: readonly Swept[], x: number, y: number): number => {
  for (let k = 0; k < places.length; k++) {
    const p = places[k];
    const dx = x - p.x;
    const dy = y - p.y;
    if (dx * dx + dy * dy < p.radius * p.radius) return k;
  }
  return -1;
};

/** Whether there is a crown within `MOULD.near` on any of four sides. */
const byTrees = (ground: Ground, x: number, y: number): boolean => {
  const { near } = MOULD;
  return (
    ground.crownAt(x + near, y) > -Infinity ||
    ground.crownAt(x - near, y) > -Infinity ||
    ground.crownAt(x, y + near) > -Infinity ||
    ground.crownAt(x, y - near) > -Infinity
  );
};

/** What the rotor lifts off ground that is wet through: the water on it, a little and as a mist, and nothing that lies there. */
const SPRAY = { much: 0.18, colour: [0.55, 0.6, 0.65] } as const;

/** What is under the rotor in a `weather` that is written over as it changes, where `dry` tells what it is on a dry day: wet, it is all held down. */
export function wetted(dry: Underfoot, weather: Readonly<Weather>): Underfoot {
  return (x, y, out) => {
    dry(x, y, out);
    const { wet } = weather;
    if (wet <= 0 || out.level > out.z) return;
    out.dust += (SPRAY.much - out.dust) * wet;
    out.litter *= 1 - wet;
    for (let c = 0; c < 3; c++) out.colour[c] += (SPRAY.colour[c] - out.colour[c]) * wet;
  };
}

/** Of the picture, only its kinds are kept. */
export function underfoot({ kinds, across }: Pick<GroundMap, 'kinds' | 'across'>, ground: Ground): Underfoot {
  const side = Math.round(Math.sqrt(kinds.length / 4));
  const fold = (v: number) => {
    const t = Math.floor((v / across - Math.floor(v / across)) * side);
    return t < side ? t : 0;
  };
  return (x: number, y: number, out: Under): void => {
    const { colour, leaf } = out;
    out.z = ground.heightAt(x, y);
    out.level = ground.levelAt(x, y);
    out.dust = out.litter = 0;
    out.shade = 1;
    if (out.level > out.z || within(ground.pads, x, y) >= 0) return;
    const dry = smooth(DRY.from, DRY.to, out.z - Math.max(ground.seaLevel, out.level));
    const patch = within(ground.patches, x, y);
    if (patch >= 0 && ground.burnt(patch)) {
      out.dust = ASH.much;
      out.litter = ASH.litter;
      for (let c = 0; c < 3; c++) {
        colour[c] = ASH.colour[c];
        leaf[c] = ASH.leaf[c];
      }
      return;
    }
    const at = fold(y) * side + fold(x);
    let left = 255;
    let much = 0;
    colour[0] = colour[1] = colour[2] = 0;
    for (let k = 0; k < MADE.length; k++) {
      const share = kinds[at * 4 + k];
      left -= share;
      const w = share * MADE[k].much;
      much += w;
      for (let c = 0; c < 3; c++) colour[c] += MADE[k].colour[c] * w;
    }
    const w = Math.max(0, left) * LOOSE.snow.much;
    much += w;
    for (let c = 0; c < 3; c++) colour[c] = much > 0 ? (colour[c] + LOOSE.snow.colour[c] * w) / much : 0;
    out.dust = (much / 255) * dry;
    const roofed = ground.crownAt(x, y) > out.z;
    if (roofed || keptFrom(ground, x, y, out.z)) {
      const lit = SHADE.sun * (roofed ? SHADE.roof : 1);
      out.shade = lit + (Math.max(lit, SHADE.night) - lit) * ground.light.dark;
    }
    if (roofed || byTrees(ground, x, y)) for (let c = 0; c < 3; c++) colour[c] *= MOULD.of[c];
    const lies = roofed ? LEAVES : STRAW;
    out.litter = (kinds[at * 4 + KINDS.green] / 255) * dry * lies.much;
    for (let c = 0; c < 3; c++) leaf[c] = lies.colour[c];
  };
}
