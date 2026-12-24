/**
 * Where grass is looked for each frame: the ground in view cut into tiles of eight places by eight, each place `GRASS.apart` from the next near the
 * eye and twice as far each time the distance doubles, found by halving, so that nearly every place looked at has a blade that is drawn.
 * What grows in each is worked out on the GPU (`cover-grass-pass.ts`), which is handed these.
 */
import { boxInFrustum, frustumPlanes } from 'artshape-render/game/frustum';
import { BAND } from 'artshape-render/game/grass';
import type { CoverLand } from './cover-land';

/**
 * How thick the grass is and how far it goes. `apart` is how far one place is from the next at its thickest, in metres; within
 * `near` of the eye every one of them has a blade; past `mid` a blade is one triangle; there are none by `far`. `capacity` is
 * the most blades there is room for, and `tiles` the most tiles. A screen `wide` across, in radians, is the widest it is as thick as this
 * on: a wider one sees more ground, and is thinned by as much, or the furthest of it would be left out in rows.
 */
export const GRASS = { apart: 0.125, near: 16, mid: 20, far: 110, capacity: 81920, tiles: 6144, wide: 1.75 };

/** Places a side a tile has, and how many times over it may be doubled in size. */
export const SIDE = 8;
const LEVELS = 4;
/** The side of the largest tile, in metres. */
const BLOCK = GRASS.apart * SIDE * 2 ** (LEVELS - 1);

/** The share of all there is room for that is drawn on a screen that sees this far round, in radians. */
export const thinnedFor = (across: number): number => Math.min(1, GRASS.wide / Math.max(across, 0.1));

export class CoverTiles {
  /** Four numbers a tile: where it is, in places of the finest lattice, and how many times over it is doubled. */
  readonly tiles = new Int32Array(GRASS.tiles * 4);
  count = 0;
  /** How many there was no room for: none, or the list is too short. */
  over = 0;
  readonly planes = new Float32Array(24);
  /** Every block of the land's lowest and highest ground, where anything grows in it. */
  private readonly across: number;
  private readonly low: Float32Array;
  private readonly high: Float32Array;

  constructor(
    private readonly land: CoverLand,
    field: Uint8Array,
  ) {
    this.across = Math.round((land.squares * land.cell) / BLOCK);
    this.low = new Float32Array(this.across ** 2).fill(Infinity);
    this.high = new Float32Array(this.across ** 2).fill(-Infinity);
    this.measure(field);
  }

  /** The lowest and the highest ground of every block with anything growing in it, and none for the rest. */
  private measure(field: Uint8Array): void {
    const { squares: n, cell, island } = this.land;
    const { cols, heights: h } = island.terrain;
    for (let j = 0, q = 0; j < n; j++)
      for (let i = 0; i < n; i++, q++) {
        if (!field[q]) continue;
        const k = j * cols + i;
        const lowest = Math.min(h[k], h[k + 1], h[k + cols], h[k + cols + 1]),
          highest = Math.max(h[k], h[k + 1], h[k + cols], h[k + cols + 1]);
        // a square is on one block, or over the edge of two; and a blade strays into the square beside its own
        const [i0, i1] = [Math.floor(((i - 1) * cell) / BLOCK), Math.floor(((i + 2) * cell) / BLOCK)];
        const [j0, j1] = [Math.floor(((j - 1) * cell) / BLOCK), Math.floor(((j + 2) * cell) / BLOCK)];
        for (let b = Math.max(0, j0); b <= Math.min(this.across - 1, j1); b++)
          for (let a = Math.max(0, i0); a <= Math.min(this.across - 1, i1); a++) {
            const o = b * this.across + a;
            if (lowest < this.low[o]) this.low[o] = lowest;
            if (highest > this.high[o]) this.high[o] = highest;
          }
      }
  }

  /** The tile at (a, b), in places of the finest lattice, cut in four for as long as it is near enough to be. */
  private cut(a: number, b: number, level: number, low: number, high: number, eye: ArrayLike<number>): void {
    const size = GRASS.apart * SIDE * 2 ** level;
    const x = this.land.originX + a * GRASS.apart,
      y = this.land.originY + b * GRASS.apart;
    const dx = Math.max(x - eye[0], 0, eye[0] - x - size),
      dy = Math.max(y - eye[1], 0, eye[1] - y - size),
      dz = Math.max(low - eye[2], 0, eye[2] - high);
    const d = dx * dx + dy * dy + dz * dz;
    if (
      d > GRASS.far * GRASS.far ||
      !boxInFrustum(this.planes, x - 0.3, y - 0.3, low, x + size + 0.3, y + size + 0.3, high)
    )
      return;
    // the share kept is a quarter at twice as far as all are, a sixteenth at four times: past that only one place in four is looked at
    const finer = GRASS.near * 2 ** level * Math.sqrt(1 + BAND);
    if (level > 0 && d < finer * finer) {
      const half = (SIDE * 2 ** level) / 2;
      this.cut(a, b, level - 1, low, high, eye);
      this.cut(a + half, b, level - 1, low, high, eye);
      this.cut(a, b + half, level - 1, low, high, eye);
      this.cut(a + half, b + half, level - 1, low, high, eye);
      return;
    }
    if (this.count >= GRASS.tiles) {
      this.over++;
      return;
    }
    const o = 4 * this.count++;
    this.tiles[o] = a;
    this.tiles[o + 1] = b;
    this.tiles[o + 2] = level;
  }

  /** The tiles in view of `eye` by its view-projection, `through`. */
  lay(eye: ArrayLike<number>, through: Float32Array): void {
    const { land, across, low, high } = this;
    frustumPlanes(through, this.planes);
    this.count = this.over = 0;
    const x = eye[0] - land.originX,
      y = eye[1] - land.originY;
    const i0 = Math.max(0, Math.floor((x - GRASS.far) / BLOCK)),
      i1 = Math.min(across - 1, Math.floor((x + GRASS.far) / BLOCK)),
      j0 = Math.max(0, Math.floor((y - GRASS.far) / BLOCK)),
      j1 = Math.min(across - 1, Math.floor((y + GRASS.far) / BLOCK));
    const places = SIDE * 2 ** (LEVELS - 1);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const o = j * across + i;
        if (low[o] <= high[o]) this.cut(i * places, j * places, LEVELS - 1, low[o] - 0.5, high[o] + 2.4, eye);
      }
  }
}
