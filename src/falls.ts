/**
 * The falls: where a river goes over an edge, the white it stands in where it lands, and the mist that hangs there.
 *
 * A river is a list of points with a height at each, and nothing says that a stretch of it is a fall but how fast it goes down. Here each such
 * stretch is found once, as the place it lands at. What is round that place is told to the water's shader by the sheets themselves, in the one
 * number they have to spare: which way a sheet faces is a length of one, and what is over one is how white the water is there. The mist is a few
 * of the renderer's sprites at the falls nearest the eye, placed by the game's own time as the fires' columns are, and it is only looked at.
 */
import { SPRITE_STRIDE } from 'artshape-render/game/particles';
import { FALLS } from './clear-water';
import { DAYLIGHT, type OnSmoke } from './effects';
import type { Island } from './island';
import { hash01 } from './noise';

/** One fall: where it lands, which way it was going, half how wide it is and how far it fell. */
export interface Fall {
  x: number;
  y: number;
  z: number;
  alongX: number;
  alongY: number;
  half: number;
  drop: number;
}

/**
 * Which stretches are falls: as steep as is white (`FALLS.slope`) over `over` metres of the way, `least` metres down in all, and those with less
 * than `rest` metres of gentler water between them are one.
 */
export const FALLING = { least: 2.5, rest: 2, over: 3 } as const;

/**
 * Every fall of the rivers, in the order of the rivers and down each. `drawnAt` is how high the water is drawn at a place where the river has it at
 * so much: a river comes down in its list of points more evenly than its sheet does, which goes down with the ground, and by the list alone the
 * white was metres past where the water is seen to land.
 */
export function fallsOf(
  { rivers }: Pick<Island, 'rivers'>,
  drawnAt: (x: number, y: number, level: number) => number = (_x, _y, level) => level,
): Fall[] {
  const found: Fall[] = [];
  for (const { points: p } of rivers) {
    const n = p.length / 4;
    const height = Array.from({ length: n }, (_, k) => drawnAt(p[4 * k], p[4 * k + 1], p[4 * k + 2]));
    // where the stretch now going down began, where it was last steep, and how far it has gone since
    let from = -1;
    let foot = -1;
    let rested = 0;
    const end = () => {
      if (from >= 0 && height[from] - height[foot] >= FALLING.least) {
        const dx = p[4 * foot] - p[4 * from];
        const dy = p[4 * foot + 1] - p[4 * from + 1];
        const long = Math.hypot(dx, dy) || 1;
        found.push({
          x: p[4 * foot],
          y: p[4 * foot + 1],
          z: height[foot],
          alongX: dx / long,
          alongY: dy / long,
          half: p[4 * foot + 3],
          drop: height[from] - height[foot],
        });
      }
      from = -1;
    };
    /** How steep it is on the way into each point, over the last `FALLING.over` metres: the sheet's own squares are as wide as that. */
    let back = 0;
    let span = 0;
    for (let k = 1; k < n; k++) {
      const step = Math.hypot(p[4 * k] - p[4 * k - 4], p[4 * k + 1] - p[4 * k - 3]);
      span += step;
      while (back + 1 < k) {
        const first = Math.hypot(p[4 * back + 4] - p[4 * back], p[4 * back + 5] - p[4 * back + 1]);
        if (span - first < FALLING.over) break;
        span -= first;
        back++;
      }
      if ((height[back] - height[k]) / Math.max(span, 1) > FALLS.slope) {
        if (from < 0) from = back;
        foot = k;
        rested = 0;
      } else if (from >= 0 && (rested += step) > FALLING.rest) end();
    }
    end();
  }
  return found;
}

/** A stretch of gentler water with a fall over it and another under it, three numbers a point, and half how wide it is. */
export interface Rapid {
  points: Float32Array;
  half: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Broken water: where a river has fallen and in less than `apart` metres falls again, it does not go clear in between, and is `froth` white all that way. Without
 * it a steep reach was a ladder of white bars with the river's dark between them, joined to nothing.
 */
export const RAPIDS = { apart: 26, froth: 0.6, past: 1.5 } as const;

/** Every such stretch of the rivers. `drawnAt` is as it is for `fallsOf`. */
export function rapidsOf(
  { rivers }: Pick<Island, 'rivers'>,
  drawnAt: (x: number, y: number, level: number) => number = (_x, _y, level) => level,
): Rapid[] {
  const found: Rapid[] = [];
  for (const { points: p } of rivers) {
    const n = p.length / 4;
    const height = Array.from({ length: n }, (_, k) => drawnAt(p[4 * k], p[4 * k + 1], p[4 * k + 2]));
    let last = -1;
    let since = 0;
    let back = 0;
    for (let k = 1; k < n; k++) {
      since += Math.hypot(p[4 * k] - p[4 * k - 4], p[4 * k + 1] - p[4 * k - 3]);
      while (Math.hypot(p[4 * k] - p[4 * back], p[4 * k + 1] - p[4 * back + 1]) > FALLING.over && back < k - 1) back++;
      const span = Math.max(1, Math.hypot(p[4 * k] - p[4 * back], p[4 * k + 1] - p[4 * back + 1]));
      if ((height[back] - height[k]) / span <= FALLS.slope) continue;
      if (last >= 0 && k - last > 1 && since < RAPIDS.apart) {
        const points = Float32Array.from(
          Array.from({ length: k - last + 1 }, (_, i) => [
            p[4 * (last + i)],
            p[4 * (last + i) + 1],
            height[last + i],
          ]).flat(),
        );
        const half = p[4 * last + 3];
        const [xs, ys] = [points.filter((_, i) => i % 3 === 0), points.filter((_, i) => i % 3 === 1)];
        const past = half + RAPIDS.past;
        const box = {
          minX: Math.min(...xs) - past,
          minY: Math.min(...ys) - past,
          maxX: Math.max(...xs) + past,
          maxY: Math.max(...ys) + past,
        };
        found.push({ points, half, ...box });
      }
      last = k;
      since = 0;
    }
  }
  return found;
}

/** How white the water is at (x, y, z) for being between two falls, 0 to `RAPIDS.froth`. */
export function rapidAt(rapids: readonly Rapid[], x: number, y: number, z: number): number {
  for (const { points: p, half, minX, minY, maxX, maxY } of rapids) {
    if (x < minX || x > maxX || y < minY || y > maxY) continue;
    const reach = (half + RAPIDS.past) ** 2;
    for (let k = 0; k < p.length; k += 3)
      if ((x - p[k]) ** 2 + (y - p[k + 1]) ** 2 < reach && Math.abs(z - p[k + 2]) < 3) return RAPIDS.froth;
  }
  return 0;
}

/** How far from where a fall lands the water is white, in metres: half its width, and more the farther it fell, up to `most`; and as far again downstream by `on`. */
export const BOIL = { half: 1.1, drop: 0.25, most: 9, on: 0.6 } as const;

/** How white the water is at (x, y, z) from the falls that land near it, 0 to 1; and `apart` metres farther out, for a sheet whose corners are that far apart. */
export function boilAt(falls: readonly Fall[], x: number, y: number, z: number, apart = 0): number {
  let white = 0;
  for (const f of falls) {
    // most of the water there is lies near no fall, and is let go by the cheapest question first: a sheet asks it of every corner at load
    if (Math.abs(z - f.z) >= 3) continue;
    const reach = Math.min(BOIL.most, f.half * BOIL.half + f.drop * BOIL.drop) + 2;
    const far = (reach + apart) * (1 + BOIL.on);
    const dx = x - f.x;
    const dy = y - f.y;
    if (Math.abs(dx) > far || Math.abs(dy) > far) continue;
    const along = dx * f.alongX + dy * f.alongY;
    const across = dx * f.alongY - dy * f.alongX;
    // it is carried on downstream, and does not climb back up what it fell down
    const off = Math.max(0, Math.hypot(along > 0 ? along / (1 + BOIL.on) : along * 1.6, across) - apart) / reach;
    if (off < 1) white = Math.max(white, 1 - off * off);
  }
  return white;
}

/**
 * Where a sheet comes down: a corner with one beside it `rise` metres over it, and none under it by more than `on` of that. It is `first` white, and those
 * beside it at about its level `second`.
 */
const LANDED = { rise: 2, on: 0.4, first: 1, second: 0.55 } as const;

/**
 * How white each corner of a sheet is for lying at the foot of a steep part of it. A river's list of points is one line down the middle of it, and a fall wider
 * than that comes down in places the list says nothing of, where the white of it ended in a hem, on water as dark and still as any other.
 */
export function landedOf({
  positions: p,
  indices,
}: {
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
}): Float32Array {
  const count = p.length / 3;
  const [over, under, white] = [new Float32Array(count), new Float32Array(count), new Float32Array(count)];
  /** Every corner with each of those beside it. */
  const beside = (say: (a: number, b: number, rise: number) => void) => {
    for (let t = 0; t < indices.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [indices[t + k], indices[t + ((k + 1) % 3)]];
        const rise = p[3 * b + 2] - p[3 * a + 2];
        say(a, b, rise);
        say(b, a, -rise);
      }
  };
  beside((a, _, rise) => {
    over[a] = Math.max(over[a], rise);
    under[a] = Math.max(under[a], -rise);
  });
  for (let v = 0; v < count; v++) if (over[v] > LANDED.rise && under[v] < LANDED.on * over[v]) white[v] = LANDED.first;
  beside((a, b, rise) => {
    if (white[a] === 0 && white[b] === LANDED.first && Math.abs(rise) < LANDED.rise / 2) white[a] = LANDED.second;
  });
  return white;
}

/**
 * Writes how white the water is into a sheet of it: every normal is made longer by as much. `landed` is as `landedOf` has it, and `apart` is about how far a place on it can be from any of
 * its corners: the sea's are metres off, and the white of a fall into it ended in a ruled line where the river's own sheet did.
 */
export function whiten(
  { positions: p, normals }: { positions: ArrayLike<number>; normals: Float32Array },
  falls: readonly Fall[],
  apart = 0,
  rapids: readonly Rapid[] = [],
  landed?: ArrayLike<number>,
): void {
  for (let v = 0; v < p.length; v += 3) {
    const [x, y, z] = [p[v], p[v + 1], p[v + 2]];
    const white = Math.max(boilAt(falls, x, y, z, apart), rapidAt(rapids, x, y, z), landed?.[v / 3] ?? 0);
    if (white > 0) for (let m = 0; m < 3; m++) normals[v + m] *= 1 + white;
  }
}

/** Where the way a sheet faces is evened out: not at all as level as `from` and wholly as steep as `to`, by how much of its facing is up, over `reach` metres round. */
const EVENED = { from: 0.992, to: 0.976, reach: 9 } as const;

/**
 * Turns the way a sheet faces, where it is steep, to the way that all of it near by goes down, and leaves how steep it is and how white it is told to be. The
 * white of a fall is drawn out in strands down the way the sheet faces, which where two folds of it meet, or where it rounds off at its foot, is out to either
 * side: they met down the middle, as on a feather. It is not the way the river goes, which at the foot of a fall may be off to one side of it.
 */
export function evened({ positions: p, normals }: { positions: ArrayLike<number>; normals: Float32Array }): void {
  const steep: number[] = [];
  for (let v = 0; v < p.length; v += 3) {
    const up = normals[v + 2] / Math.hypot(normals[v], normals[v + 1], normals[v + 2]);
    if (up < EVENED.from)
      steep.push(v, normals[v], normals[v + 1], Math.min(1, (EVENED.from - up) / (EVENED.from - EVENED.to)));
  }
  for (let i = 0; i < steep.length; i += 4) {
    const v = steep[i];
    const [nx, ny, share] = [steep[i + 1], steep[i + 2], steep[i + 3]];
    let [x, y] = [0, 0];
    for (let j = 0; j < steep.length; j += 4) {
      const u = steep[j];
      const [dx, dy, dz] = [p[v] - p[u], p[v + 1] - p[u + 1], (p[v + 2] - p[u + 2]) / 2];
      if (Math.abs(dx) > EVENED.reach || Math.abs(dy) > EVENED.reach) continue;
      const near = Math.max(0, 1 - (dx * dx + dy * dy + dz * dz) / (EVENED.reach * EVENED.reach)) ** 2;
      x += steep[j + 1] * near;
      y += steep[j + 2] * near;
    }
    const [flat, long] = [Math.hypot(nx, ny), Math.hypot(x, y)];
    if (long < 1e-4) continue;
    const [wx, wy] = [nx + ((x / long) * flat - nx) * share, ny + ((y / long) * flat - ny) * share];
    const keep = flat / (Math.hypot(wx, wy) || 1);
    normals[v] = wx * keep;
    normals[v + 1] = wy * keep;
  }
}

/**
 * The mist: `puffs` to a fall for the `falls` nearest the eye, none past `range` and all of it `near` that. Each lives `life` seconds, rising
 * `rise` metres and carried `on` by the fall, growing from one size to the other, more for a tall fall, and `alpha` thick at the middle of its life.
 */
export const FALL_MIST = {
  falls: 4,
  puffs: 8,
  range: 260,
  near: 190,
  life: 3.6,
  rise: 2.2,
  on: 3,
  size: { from: 1.3, to: 4.2 },
  tall: 14,
  colour: [0.74, 0.78, 0.82],
  alpha: 0.2,
} as const;

export class FallMist {
  /** How many sprites it takes. */
  static readonly sprites = FALL_MIST.falls * FALL_MIST.puffs;
  /** Which fall each of the places for one has now, or -1. A fall keeps its place while it is in range, since a puff's shape is its place's. */
  private readonly at = new Int16Array(FALL_MIST.falls).fill(-1);

  constructor(private readonly falls: readonly Fall[]) {}

  /**
   * The mist of the falls nearest `eye` at game time `t`, written into `data` from sprite `from` on, in the light there is: how many sprites there
   * are then. A place with no fall has its sprites and nothing in them, and with no fall in range there are none.
   */
  write(
    data: Float32Array,
    from: number,
    t: number,
    eye: readonly [number, number, number],
    { air }: Readonly<OnSmoke> = DAYLIGHT,
  ): number {
    const { falls, puffs, range, near, life, rise, on, size, tall, colour, alpha } = FALL_MIST;
    const { at } = this;
    let any = false;
    for (let slot = 0; slot < falls; slot++) if (at[slot] >= 0 && this.off(at[slot], eye) >= range) at[slot] = -1;
    for (let slot = 0; slot < falls; slot++) {
      if (at[slot] < 0) at[slot] = this.nearest(eye);
      if (at[slot] >= 0) any = true;
    }
    if (!any) return from;
    for (let slot = 0; slot < falls; slot++) {
      const which = at[slot];
      const f = which < 0 ? undefined : this.falls[which];
      const seen = f ? Math.min(1, (range - this.off(which, eye)) / (range - near)) : 0;
      for (let k = 0; k < puffs; k++) {
        const o = (from + slot * puffs + k) * SPRITE_STRIDE;
        data[o + 7] = 0;
        if (!f || seen <= 0) continue;
        const turns = t / life + k / puffs + which * 0.618;
        const round = Math.floor(turns);
        const lived = turns - round;
        const across = (hash01(k, round, which) * 2 - 1) * f.half;
        const along = (hash01(k, round, which + 97) - 0.35) * 2 + on * lived;
        const big = 0.6 + 0.8 * Math.min(1, f.drop / tall);
        data[o] = f.x + f.alongX * along + f.alongY * across;
        data[o + 1] = f.y + f.alongY * along - f.alongX * across;
        data[o + 2] = f.z + 0.6 + rise * lived * big;
        data[o + 3] = (size.from + (size.to - size.from) * lived) * big;
        for (let c = 0; c < 3; c++) data[o + 4 + c] = colour[c] * air[c];
        data[o + 7] = alpha * seen * Math.sin(Math.PI * Math.sqrt(lived));
      }
    }
    return from + falls * puffs;
  }

  /** How far fall `k` is from the eye. */
  private off(k: number, eye: readonly [number, number, number]): number {
    const f = this.falls[k];
    return Math.hypot(f.x - eye[0], f.y - eye[1], f.z - eye[2]);
  }

  /** The nearest fall in range that has no place yet, or -1. */
  private nearest(eye: readonly [number, number, number]): number {
    let best = -1;
    let least: number = FALL_MIST.range;
    for (let k = 0; k < this.falls.length; k++) {
      const off = this.off(k, eye);
      if (off >= least || this.at.includes(k)) continue;
      best = k;
      least = off;
    }
    return best;
  }
}
