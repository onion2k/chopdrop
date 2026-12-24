/**
 * What the ground is at a place, as far as what grows and lies on it goes: what it is made of, how steep, how high,
 * how far from water and how deep in it, how deep in the shade of the trees, how much falls on it from the cliffs over it, what colour
 * the ground's own picture has there, and whether it is to be kept bare. All of it is read from grids worked out once at load
 * from the island, so that asking costs a few look-ups and makes nothing.
 *
 * It says nothing of what grows where: that is `cover-grass.ts` for the grass and `cover-things.ts` for all the rest, which read it.
 * What is to be kept bare is handed in (`Kept`), since what the game has put on the island is the game's to know.
 */
import type { GroundMap } from './ground-map';
import { GROUND_MAP, OPEN, SHUT } from './ground-map';
import type { Growth } from './growth';
import { chamfer } from './heightfield';
import { SEA, TREE_STRIDE, type Island } from './island';
import { fbm } from './noise';

/** A place on the ground, as `CoverLand.at` writes it. */
export interface Site {
  /** A `SURFACE`, read a little way off so that the edge between two of them is ragged, as the ground's picture has it. */
  surface: number;
  /** The ground's height, its rise over its run, and which way is up from it. */
  z: number;
  slope: number;
  nx: number;
  ny: number;
  nz: number;
  /** How far over the sea. */
  height: number;
  /** How far to fresh water and to the sea, in metres, up to `FAR`; and how deep the water over it is, less than nothing over it and `-NONE` with none about. */
  fresh: number;
  sea: number;
  under: number;
  /** How many trees' worth of shade it lies in, 0 to 1. */
  shade: number;
  /** How much of what is drawn there is the floor of a wood, 0 to 1: not all that is in the shade is, since one tree on the grass has the grass under it. */
  floor: number;
  /** How much comes down on it from steeper ground above, 0 to 1. */
  scree: number;
  /** How much of what grows there is straw, heath and bracken, and how thick scrub stands (`growth.ts`), read as far off as the surface is. */
  straw: number;
  heath: number;
  bracken: number;
  scrub: number;
  /** The ground's own colour there, as its picture has it. */
  r: number;
  g: number;
  b: number;
  /** Whether nothing may stand there. */
  bare: boolean;
}

export const newSite = (): Site => ({
  surface: 0,
  z: 0,
  slope: 0,
  nx: 0,
  ny: 0,
  nz: 1,
  height: 0,
  fresh: FAR,
  sea: FAR,
  under: -1,
  shade: 0,
  floor: 0,
  scree: 0,
  straw: 0,
  heath: 0,
  bracken: 0,
  scrub: 0,
  r: 0,
  g: 0,
  b: 0,
  bare: false,
});

/**
 * How high the water is drawn at a place, or `-Infinity` for none, by the level the game has it at there and by what is drawn for one:
 * under a bank the game has none, and the sheet of a river goes on.
 */
export const asDrawn =
  (levelAt: (x: number, y: number) => number, drawnAt: (x: number, y: number, level: number) => number) =>
  (x: number, y: number): number => {
    const level = levelAt(x, y);
    const drawn = drawnAt(x, y, level === -Infinity ? Infinity : level);
    return drawn === Infinity ? -Infinity : drawn;
  };

/** A distance past which it does not matter, and how far over the water a place is said to be that has none by it. */
export const FAR = 60,
  NONE = 9;

/**
 * Something round which nothing may grow or lie: a rectangle about a place, `long` by `wide` from its middle and turned by `yaw`,
 * and `round` metres past it on every side, and nothing higher than a knee for `low` metres past it. Of no length and no width it is a disc.
 */
export interface Kept {
  x: number;
  y: number;
  yaw: number;
  long: number;
  wide: number;
  round: number;
  low: number;
}

/** How far off the surface is read, and how large its wandering is. */
const WANDER = { by: 5, across: 9 };

/** The side of the grid of what is bare, in metres: half a square of the land. */
export const FINE = 1.5;

export class CoverLand {
  /** Squares a side of the land, and of the finer grid. */
  readonly squares: number;
  readonly fine: number;
  readonly originX: number;
  readonly originY: number;
  readonly cell: number;
  /** One a fine square: 1 where it is to be kept bare, 2 where there is a little water over it, and 3 where there is more. */
  readonly bare: Uint8Array<ArrayBuffer>;
  /** One a square of the land each. */
  readonly fresh: Float32Array;
  readonly sea: Float32Array;
  readonly shade: Float32Array;
  readonly floor: Float32Array;
  readonly scree: Float32Array;
  /** The rise over the run of each triangle's square, the steeper of its two. */
  readonly slopes: Float32Array;
  /** What grows on each square, and how thick scrub stands. */
  readonly growth: Growth;
  /** One a square of the land: 1 where nothing higher than a knee may stand, or it would be between a player and what is to be found. */
  readonly low: Uint8Array;
  private readonly colours: Float32Array;
  /** Noise that wanders, a tile of it, `TILE` a side. */
  private readonly drift: Float32Array;

  constructor(
    readonly island: Island,
    /** How high the water is drawn at a place, or `-Infinity` for none: under the bank it goes on into as well, so that the line where it leaves off can be found. */
    readonly waterAt: (x: number, y: number) => number,
    ground: GroundMap,
    kept: readonly Kept[],
  ) {
    const { terrain } = island;
    const n = (this.squares = terrain.cols - 1);
    this.cell = terrain.cell;
    this.originX = terrain.originX;
    this.originY = terrain.originY;
    this.fine = Math.round((n * this.cell) / FINE);
    this.drift = tile();
    this.slopes = slopesOf(island);
    this.fresh = new Float32Array(n * n).fill(FAR);
    this.sea = new Float32Array(n * n).fill(FAR);
    for (let j = 0, q = 0; j < n; j++)
      for (let i = 0; i < n; i++, q++) {
        if (island.sea[q] !== SEA.dry) this.sea[q] = 0;
        else {
          const x = this.originX + (i + 0.5) * this.cell,
            y = this.originY + (j + 0.5) * this.cell;
          if (waterAt(x, y) > terrain.heightAt(x, y)) this.fresh[q] = 0;
        }
      }
    chamfer(this.fresh, n, n, this.cell);
    chamfer(this.sea, n, n, this.cell);
    this.shade = shadeOf(island);
    this.scree = screeOf(island, this.slopes);
    const { colours, floor } = picturedOf(island, ground);
    this.colours = colours;
    this.floor = floor;
    this.growth = ground.growth;
    this.bare = this.keep(kept);
    this.low = this.kneeHigh(kept);
  }

  /** Only how high and how steep the ground is at (x, y), on the very triangle that is drawn, written into `out`: for a thing more in a square that has been looked at. Which square it is. */
  onto(x: number, y: number, out: Site): number {
    const { squares: n, cell, originX, originY, island } = this;
    const { cols, heights: h } = island.terrain;
    const fx = Math.min(n - 1e-3, Math.max(0, (x - originX) / cell));
    const fy = Math.min(n - 1e-3, Math.max(0, (y - originY) / cell));
    const i = fx | 0,
      j = fy | 0;
    const u = fx - i,
      v = fy - j;
    const k = j * cols + i;
    const h00 = h[k],
      h11 = h[k + cols + 1];
    const right = h[k + 1],
      over = h[k + cols];
    const gx = (u >= v ? right - h00 : h11 - over) / cell;
    const gy = (u >= v ? h11 - right : over - h00) / cell;
    out.z = h00 + (u * gx + v * gy) * cell;
    out.slope = Math.sqrt(gx * gx + gy * gy);
    const l = 1 / Math.sqrt(1 + out.slope * out.slope);
    out.nx = -gx * l;
    out.ny = -gy * l;
    out.nz = l;
    return j * n + i;
  }

  /** The place (x, y), written into `out`, which is returned. */
  at(x: number, y: number, out: Site): Site {
    const { cell, island } = this;
    const { surface, seaLevel } = island;
    const q = this.onto(x, y, out);
    out.height = out.z - seaLevel;
    const read = this.triangle(x + WANDER.by * this.wander(x, y, 0), y + WANDER.by * this.wander(x, y, 1));
    out.surface = surface[read];
    const { of, scrub } = this.growth;
    const grows = read >> 1;
    out.straw = of.straw[grows];
    out.heath = of.heath[grows];
    out.bracken = of.bracken[grows];
    out.scrub = scrub[grows];
    out.fresh = this.fresh[q];
    out.sea = this.sea[q];
    // asked only where there is some: no water is drawn over ground that is further than two squares from the middle of a wet one
    out.under = out.fresh <= 3 * cell ? this.waterAt(x, y) - out.z : -NONE;
    // the sea has no water drawn under a beach, but its level is the same all the way in
    if (out.sea <= 2 * cell) out.under = Math.max(out.under, seaLevel - out.z);
    if (!(out.under > -NONE)) out.under = -NONE;
    this.shadeAt(q, out);
    out.scree = this.scree[q];
    out.bare = this.isBare(x, y);
    return out;
  }

  /** How deep in shade the square `q` is, how much of it is a wood's floor, and the colour of its ground, written into `out`. */
  shadeAt(q: number, out: Site): void {
    const { shade, floor, colours } = this;
    out.shade = shade[q];
    out.floor = floor[q];
    out.r = colours[3 * q];
    out.g = colours[3 * q + 1];
    out.b = colours[3 * q + 2];
  }

  /** Whether nothing may stand at (x, y). */
  isBare(x: number, y: number): boolean {
    const i = Math.floor((x - this.originX) / FINE),
      j = Math.floor((y - this.originY) / FINE);
    return i < 0 || j < 0 || i >= this.fine || j >= this.fine || this.bare[j * this.fine + i] === 1;
  }

  /** Whether nothing higher than a knee may stand at (x, y). */
  isLow(x: number, y: number): boolean {
    return this.low[this.triangle(x, y) >> 1] === 1;
  }

  /** Which triangle of `island.surface` a place is on. */
  triangle(x: number, y: number): number {
    const n = this.squares;
    const fx = Math.min(n - 1e-3, Math.max(0, (x - this.originX) / this.cell));
    const fy = Math.min(n - 1e-3, Math.max(0, (y - this.originY) / this.cell));
    return 2 * ((fy | 0) * n + (fx | 0)) + (fx - (fx | 0) >= fy - (fy | 0) ? 0 : 1);
  }

  /** Smooth noise over the land, about -1 to 1, one of two that have nothing to do with each other, as wide as `WANDER.across`, or that over `scale`. */
  wander(x: number, y: number, which: 0 | 1, scale = 1): number {
    const s = scale / WANDER.across;
    const fx = x * s + which * 91.7,
      fy = y * s + which * 37.3;
    const i = Math.floor(fx),
      j = Math.floor(fy);
    const u = fx - i,
      v = fy - j;
    const d = this.drift;
    const low = (j & TILE_MASK) << TILE_BITS,
      high = ((j + 1) & TILE_MASK) << TILE_BITS;
    const left = i & TILE_MASK,
      right = (i + 1) & TILE_MASK;
    return (
      (d[low | left] * (1 - u) + d[low | right] * u) * (1 - v) + (d[high | left] * (1 - u) + d[high | right] * u) * v
    );
  }

  /** How steep the land is over six metres about a place, by which a ledge is told from the wall it is on. */
  steepness(x: number, y: number): number {
    const { terrain } = this.island;
    const dx = terrain.heightAt(x + 3, y) - terrain.heightAt(x - 3, y),
      dy = terrain.heightAt(x, y + 3) - terrain.heightAt(x, y - 3);
    return Math.sqrt(dx * dx + dy * dy) / 6;
  }

  /** Whether what stands at a place, reaching `r` metres from it, would be over what is kept bare. */
  crowds(x: number, y: number, r: number): boolean {
    const { originX, originY, fine, bare } = this;
    const i0 = Math.floor((x - r - originX) / FINE),
      i1 = Math.floor((x + r - originX) / FINE),
      j0 = Math.floor((y - r - originY) / FINE),
      j1 = Math.floor((y + r - originY) / FINE);
    if (i0 < 0 || j0 < 0 || i1 >= fine || j1 >= fine) return true;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (bare[j * fine + i] === 1) return true;
    return false;
  }

  /** The squares that any part of is within `low` of what is kept clear. */
  private kneeHigh(kept: readonly Kept[]): Uint8Array {
    const { squares: n, cell, originX, originY } = this;
    const out = new Uint8Array(n * n);
    const at = (w: number, o: number) => Math.min(n - 1, Math.max(0, Math.floor((w - o) / cell)));
    for (const { x, y, yaw, long, wide, low } of kept) {
      const reach = Math.hypot(long, wide) + low;
      const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
      for (let j = at(y - reach, originY); j <= at(y + reach, originY); j++)
        for (let i = at(x - reach, originX); i <= at(x + reach, originX); i++) {
          const dx = originX + (i + 0.5) * cell - x,
            dy = originY + (j + 0.5) * cell - y;
          const along = Math.max(0, Math.abs(dx * c + dy * s) - long),
            across = Math.max(0, Math.abs(dy * c - dx * s) - wide);
          if (Math.hypot(along, across) <= low + cell * Math.SQRT1_2) out[j * n + i] = 1;
        }
    }
    return out;
  }

  /** What is kept bare, a fine square each: every one that any of what is kept clear is over. */
  private keep(kept: readonly Kept[]): Uint8Array<ArrayBuffer> {
    const side = this.fine;
    const out = new Uint8Array(side * side);
    const half = FINE * Math.SQRT1_2;
    for (const { x, y, yaw, long, wide, round } of kept) {
      const reach = Math.hypot(long, wide) + round + half;
      const at = (w: number, o: number) => Math.min(side - 1, Math.max(0, Math.floor((w - o) / FINE)));
      const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
      for (let j = at(y - reach, this.originY); j <= at(y + reach, this.originY); j++)
        for (let i = at(x - reach, this.originX); i <= at(x + reach, this.originX); i++) {
          const dx = this.originX + (i + 0.5) * FINE - x,
            dy = this.originY + (j + 0.5) * FINE - y;
          const along = Math.max(0, Math.abs(dx * c + dy * s) - long),
            across = Math.max(0, Math.abs(dy * c - dx * s) - wide);
          if (Math.hypot(along, across) <= round + half) out[j * side + i] = 1;
        }
    }
    // and under water, asked only where there is some about, in the fine squares of each such square of the land
    const { cell, originX, originY, squares, island, fresh, sea } = this;
    const { cols, heights: h } = island.terrain;
    const by = Math.round(cell / FINE);
    for (let q = 0; q < fresh.length; q++) {
      if (fresh[q] > cell && sea[q] > cell) continue;
      const i = q % squares,
        j = Math.floor(q / squares);
      const i0 = i * by,
        j0 = j * by;
      // the open sea is over all of its square, by the highest corner of it
      const k = j * cols + i;
      if (sea[q] === 0 && Math.max(h[k], h[k + 1], h[k + cols], h[k + cols + 1]) < island.seaLevel - 0.35) {
        for (let v = j0; v < j0 + by; v++)
          for (let u = i0; u < i0 + by; u++) if (!out[v * side + u]) out[v * side + u] = 3;
        continue;
      }
      for (let v = j0; v < j0 + by; v++)
        for (let u = i0; u < i0 + by; u++) {
          const o = v * side + u;
          if (out[o]) continue;
          const x = originX + (u + 0.5) * FINE,
            y = originY + (v + 0.5) * FINE;
          const z = island.terrain.heightAt(x, y);
          const under = Math.max(this.waterAt(x, y) - z, sea[q] > cell ? -1 : island.seaLevel + 0.35 - z);
          if (under > 0.03) out[o] = under > 0.7 ? 3 : 2;
        }
    }
    return out;
  }
}

const TILE_BITS = 7;
const TILE = 1 << TILE_BITS;
const TILE_MASK = TILE - 1;
const PERIODS = 16;

/** A tile of noise whose edges meet. */
function tile(): Float32Array {
  const out = new Float32Array(TILE * TILE);
  let most = 0;
  for (let j = 0; j < TILE; j++)
    for (let i = 0; i < TILE; i++) {
      const [u, v] = [i / TILE, j / TILE];
      const at = (a: number, b: number) => fbm((u + a) * PERIODS, (v + b) * PERIODS, 77, 2);
      const h = (at(0, 0) * (1 - u) + at(-1, 0) * u) * (1 - v) + (at(0, -1) * (1 - u) + at(-1, -1) * u) * v;
      out[j * TILE + i] = h;
      most = Math.max(most, Math.abs(h));
    }
  for (let o = 0; o < out.length; o++) out[o] /= most;
  return out;
}

/** The rise over the run of every square, the steeper of its two triangles. */
function slopesOf({ terrain }: Island): Float32Array {
  const { cols, cell, heights: h } = terrain;
  const n = cols - 1;
  const out = new Float32Array(n * n);
  for (let j = 0, q = 0; j < n; j++)
    for (let i = 0; i < n; i++, q++) {
      const k = j * cols + i;
      const [a, b, c, d] = [h[k], h[k + 1], h[k + cols + 1], h[k + cols]];
      const one = (b - a) * (b - a) + (c - b) * (c - b);
      const other = (c - d) * (c - d) + (d - a) * (d - a);
      out[q] = Math.sqrt(Math.max(one, other)) / cell;
    }
  return out;
}

/** How deep in trees each square lies: the shade of every crown that is over it or near it, to one at the most. */
function shadeOf(island: Island): Float32Array {
  const { terrain, trees, treeCount } = island;
  const n = terrain.cols - 1;
  const out = new Float32Array(n * n);
  const reach = 2;
  for (let t = 0; t < treeCount; t++) {
    const o = t * TREE_STRIDE;
    const ci = (trees[o + 1] - terrain.originX) / terrain.cell - 0.5,
      cj = (trees[o + 2] - terrain.originY) / terrain.cell - 0.5;
    for (let j = Math.max(0, Math.ceil(cj - reach)); j <= Math.min(n - 1, cj + reach); j++)
      for (let i = Math.max(0, Math.ceil(ci - reach)); i <= Math.min(n - 1, ci + reach); i++) {
        const k = 1 - Math.hypot(i - ci, j - cj) / reach;
        if (k > 0) out[j * n + i] = Math.min(1, out[j * n + i] + 0.7 * k);
      }
  }
  return out;
}

/** Where what comes off the cliffs comes to rest: every steep square lets some down the way the land falls, and most of it stops where the land is flat enough to hold it. */
function screeOf({ terrain }: Island, slopes: Float32Array): Float32Array {
  const { cols, heights: h } = terrain;
  const n = cols - 1;
  const out = new Float32Array(n * n);
  for (let q = 0; q < n * n; q++) {
    if (slopes[q] < 0.95) continue;
    let i = q % n,
      j = (q / n) | 0;
    for (let step = 0; step < 12; step++) {
      const k = j * cols + i;
      const gx = h[k + 1] + h[k + cols + 1] - h[k] - h[k + cols],
        gy = h[k + cols] + h[k + cols + 1] - h[k] - h[k + 1];
      if (Math.abs(gx) > Math.abs(gy) * 0.4) i -= Math.sign(gx);
      if (Math.abs(gy) > Math.abs(gx) * 0.4) j -= Math.sign(gy);
      if (i < 0 || j < 0 || i >= n || j >= n) break;
      const at = j * n + i;
      const s = slopes[at];
      if (s < 0.8) {
        out[at] += s < 0.35 ? 0.3 : 0.2;
        if (s < 0.3) break;
      }
    }
  }
  for (let q = 0; q < n * n; q++) out[q] = Math.min(1, out[q]);
  return out;
}

/** The ground's own colour a square, and how much of it is a wood's floor, read from the pictures it is drawn with, so that nothing on it is another green and no dead leaves lie on a lawn. */
function picturedOf(island: Island, { layers, span }: GroundMap): { colours: Float32Array; floor: Float32Array } {
  const { terrain, bounds } = island;
  const n = terrain.cols - 1;
  const { side } = GROUND_MAP;
  const colours = new Float32Array(n * n * 3);
  const floor = new Float32Array(n * n);
  const midX = (bounds.minX + bounds.maxX) / 2,
    midY = (bounds.minY + bounds.maxY) / 2;
  const texel = (w: number) => Math.floor((w / span - Math.floor(w / span)) * side) & (side - 1);
  for (let j = 0, q = 0; j < n; j++) {
    const y = terrain.originY + (j + 0.5) * terrain.cell;
    const rows = [texel(y - 0.8) * side, texel(y + 0.8) * side];
    for (let i = 0; i < n; i++, q++) {
      const x = terrain.originX + (i + 0.5) * terrain.cell;
      const { data, albedo } = layers[(x >= midX ? 1 : 0) + (y >= midY ? 2 : 0)];
      const cols = [texel(x - 0.8), texel(x + 0.8)];
      for (let m = 0; m < 4; m++) {
        const mean =
          (data[4 * (rows[0] + cols[0]) + m] +
            data[4 * (rows[0] + cols[1]) + m] +
            data[4 * (rows[1] + cols[0]) + m] +
            data[4 * (rows[1] + cols[1]) + m]) /
          4;
        if (m < 3) colours[3 * q + m] = (mean / 255) * 2 * albedo[m];
        else floor[q] = (OPEN - mean) / SHUT;
      }
    }
  }
  return { colours, floor };
}
