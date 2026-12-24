/**
 * Which of the plants and stones are drawn this frame, how finely, and which throw a shadow into it: worked out from the eye, and written
 * into one list, a run for each shape.
 *
 * The small things are kept a cell at a time in a square of cells that goes with the eye: as it moves, the cells it leaves
 * behind are filled again with what is ahead, the nearest first, each in the place its column and row give
 * it, so that nothing is ever moved and nothing made. The square is wider than any of them is seen from, and each comes up
 * from nothing at the end of its own reach, so what is still to be filled is never seen to be. What is seen from further off is all
 * there from the start, and is kept behind the cells.
 *
 * It knows nothing of the device: `cover-things-pass.ts` hands over what it writes, and draws by it.
 */
import { boxInFrustum, frustumPlanes } from 'artshape-render/game/frustum';
import type { CoverLand } from './cover-land';
import { HEART, PLANT_SHAPES, SHAPES, type CoverShapes } from './cover-meshes';
import { THING, TOLD, Things } from './cover-store';
import { CELL, FURTHEST, REACH, ROOM, fillCell, landmarks, type Landmarks } from './cover-things';
import type { View } from './view';

/**
 * Cells a side of the square kept; the most things there are in the picture and in the sun's map at once, which is half as many again as
 * the thickest wood on the island has on the widest screen, by a test; and how far off a thing's shadow is drawn, for its size.
 */
export const KEPT = { across: 27, drawn: 18000, cast: 10800, shade: 70 };
/** A shape is drawn in one of three ways, by how far off it is for its size: this far, and so much more for each metre of it, the finest is, and the next. */
const FINE = { plants: [11, 12, 34, 34], solids: [9, 15, 24, 46] } as const;
const FINES = 3;
export const RUNS = SHAPES.length * FINES;
const PLANTS = PLANT_SHAPES.length;

/** Things of one shape after another in the list: how many of each run there are, and where each starts. */
class Runs {
  readonly many: Uint32Array;
  readonly starts: Uint32Array;
  private readonly put: Uint32Array;
  /** Which things, in the order they were come to, and the run each is in. */
  private readonly which: Uint32Array;
  private readonly run: Uint8Array;
  total = 0;
  /** How many there was no room for: none, or the list is too short. */
  over = 0;

  constructor(
    runs: number,
    readonly room: number,
  ) {
    this.many = new Uint32Array(runs);
    this.starts = new Uint32Array(runs);
    this.put = new Uint32Array(runs);
    this.which = new Uint32Array(room);
    this.run = new Uint8Array(room);
  }

  clear(): void {
    this.many.fill(0);
    this.total = this.over = 0;
  }

  add(thing: number, run: number): void {
    if (this.total >= this.room) {
      this.over++;
      return;
    }
    this.which[this.total] = thing;
    this.run[this.total++] = run;
    this.many[run]++;
  }

  /** All of them written into `list` from `at`, a run after another; where the next may start. */
  write(list: Uint32Array, at: number): number {
    const { many, starts, put, which, run, total } = this;
    for (let k = 0; k < many.length; k++) {
      starts[k] = put[k] = at;
      at += many[k];
    }
    for (let i = 0; i < total; i++) list[put[run[i]]++] = which[i];
    return at;
  }
}

export class CoverChoice {
  /** Every thing there is: a cell's after another, and then those seen from far off. */
  readonly things: Things;
  readonly marks: Landmarks;
  /** What is in the picture, by shape and by how finely it is drawn; and what is in the sun's map, by shape. */
  readonly seen = new Runs(RUNS, KEPT.drawn);
  readonly cast = new Runs(SHAPES.length, KEPT.cast);
  /** The places of all of these among the things, the picture's first, and how many. */
  readonly list = new Uint32Array(KEPT.drawn + KEPT.cast);
  total = 0;
  /** The cells filled again at the last `fill`, and how many. */
  readonly filled = new Uint16Array(KEPT.across * KEPT.across);
  fills = 0;

  private readonly counts = new Uint8Array(KEPT.across * KEPT.across);
  private readonly low = new Float32Array(KEPT.across * KEPT.across);
  private readonly high = new Float32Array(KEPT.across * KEPT.across);
  /** Which cell of the island each of the square's holds, or one there is none of. */
  private readonly holds = new Int32Array(KEPT.across * KEPT.across * 2).fill(-9999);
  /** The square's cells from its middle out: how far across and up each is. */
  private readonly order: Int16Array;
  /** How many of those can have anything in them that is seen. */
  private readonly inReach: number;
  private readonly planes = new Float32Array(24);
  private readonly casts: Uint8Array;
  /** The ball each shape is held by, for a metre of its size. */
  private readonly balls: Float32Array;
  private lastX = Infinity;
  private lastY = Infinity;
  /** Whether there may be cells still to fill, and the share of the last frame's that was not a whole one. */
  private behind = true;
  private owed = 0;

  constructor(
    private readonly land: CoverLand,
    private readonly shapes: Pick<CoverShapes, 'extents' | 'shade'>,
  ) {
    this.casts = Uint8Array.from(shapes.shade, (s) => (s.count > 0 ? 1 : 0));
    this.balls = Float32Array.from(shapes.extents, (e) => e.ball);
    this.marks = landmarks(land, shapes.extents, KEPT.across * KEPT.across * ROOM);
    this.things = this.marks.things;
    const half = (KEPT.across - 1) / 2;
    const order: [number, number][] = [];
    for (let j = -half; j <= half; j++) for (let i = -half; i <= half; i++) order.push([i, j]);
    order.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2 || a[1] - b[1] || a[0] - b[0]);
    this.order = new Int16Array(order.flat());
    // wherever in its own cell the eye is
    const near = ([i, j]: [number, number]) =>
      Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * CELL.side <= REACH;
    this.inReach = order.map(near).lastIndexOf(true) + 1;
  }

  /** The words of all of them that a cell's `ROOM` start at. */
  static wordsOf(slot: number): number {
    return slot * ROOM * THING;
  }
  manyIn(slot: number): number {
    return this.counts[slot];
  }

  /** Whether there is a thing in the k-th place, which there is not in what a cell has over: for the tests. */
  holdsThing(k: number): boolean {
    const cells = this.counts.length * ROOM;
    return k >= cells || k % ROOM < this.counts[Math.floor(k / ROOM)];
  }

  /**
   * The square's cells round (x, y) that are not what they should be filled, the nearest first: as many as it has come far enough to
   * want, and a few more, or every one that can be seen where it has been put down somewhere else.
   */
  fill(x: number, y: number): void {
    const moved = Math.max(Math.abs(x - this.lastX), Math.abs(y - this.lastY));
    this.lastX = x;
    this.lastY = y;
    this.fills = 0;
    if (moved === 0 && !this.behind) return;
    // all that can be seen from there, and the rest of the square a few at a time after it
    let most = this.inReach;
    if (moved > CELL.side * 2) this.owed = 0;
    else {
      // a row and a column of them for each cell's width it goes, and half as many again, so that they are in before the next is wanted
      this.owed += (moved / CELL.side) * 3 * KEPT.across + 4;
      most = Math.floor(this.owed);
      this.owed -= most;
    }
    const { land, holds, order, counts, low, high, things } = this;
    const { told } = things;
    const n = KEPT.across;
    const mx = Math.floor((x - land.originX) / CELL.side),
      my = Math.floor((y - land.originY) / CELL.side);
    for (let k = 0; k < order.length && most > 0; k += 2) {
      const cx = mx + order[k],
        cy = my + order[k + 1];
      const slot = (((cy % n) + n) % n) * n + (((cx % n) + n) % n);
      if (holds[2 * slot] === cx && holds[2 * slot + 1] === cy) continue;
      holds[2 * slot] = cx;
      holds[2 * slot + 1] = cy;
      const many = (counts[slot] = fillCell(land, this.shapes.extents, cx, cy, things, slot * ROOM));
      let least = Infinity,
        top = -Infinity;
      for (let i = 0, o = slot * ROOM * TOLD + 2; i < many; i++, o += TOLD) {
        if (told[o] < least) least = told[o];
        if (told[o] > top) top = told[o];
      }
      low[slot] = least;
      high[slot] = top;
      this.filled[this.fills++] = slot;
      most--;
    }
    this.behind = most === 0;
  }

  /** The nearest cell to the eye that is not yet what it should be, in metres, or `Infinity`: for the tests. */
  unfilled(): number {
    const { land, holds, order, lastX, lastY } = this;
    const n = KEPT.across;
    const mx = Math.floor((lastX - land.originX) / CELL.side),
      my = Math.floor((lastY - land.originY) / CELL.side);
    let least = Infinity;
    for (let k = 0; k < order.length; k += 2) {
      const cx = mx + order[k],
        cy = my + order[k + 1];
      const slot = (((cy % n) + n) % n) * n + (((cx % n) + n) % n);
      if (holds[2 * slot] === cx && holds[2 * slot + 1] === cy) continue;
      const x = land.originX + cx * CELL.side,
        y = land.originY + cy * CELL.side;
      const dx = Math.max(x - lastX, 0, lastX - x - CELL.side),
        dy = Math.max(y - lastY, 0, lastY - y - CELL.side);
      least = Math.min(least, Math.hypot(dx, dy));
    }
    return least;
  }

  /** This frame's, by the eye and what its `through` has in it: the share `density` of all there are, and with `shades` what throws a shadow into the view. */
  choose(eye: ArrayLike<number>, through: Float32Array, density: number, shades: Pick<View, 'shades'> | null): void {
    const { land, holds, counts, low, high, planes, seen, cast, marks } = this;
    frustumPlanes(through, planes);
    seen.clear();
    cast.clear();
    const ex = eye[0],
      ey = eye[1],
      ez = eye[2];
    for (let slot = 0; slot < counts.length; slot++) {
      if (!counts[slot]) continue;
      const x = land.originX + holds[2 * slot] * CELL.side,
        y = land.originY + holds[2 * slot + 1] * CELL.side;
      const dx = Math.max(x - ex, 0, ex - x - CELL.side),
        dy = Math.max(y - ey, 0, ey - y - CELL.side),
        dz = Math.max(low[slot] - ez, 0, ez - high[slot]);
      if (dx * dx + dy * dy + dz * dz > REACH * REACH) continue;
      if (!boxInFrustum(planes, x - 5, y - 5, low[slot] - 5, x + CELL.side + 5, y + CELL.side + 5, high[slot] + 5))
        continue;
      this.among(slot * ROOM, counts[slot], ex, ey, ez, density, shades);
    }
    const { side, across, first } = marks;
    const from = counts.length * ROOM;
    const i0 = Math.max(0, Math.floor((ex - land.originX - FURTHEST) / side)),
      i1 = Math.min(across - 1, Math.floor((ex - land.originX + FURTHEST) / side)),
      j0 = Math.max(0, Math.floor((ey - land.originY - FURTHEST) / side)),
      j1 = Math.min(across - 1, Math.floor((ey - land.originY + FURTHEST) / side));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const q = j * across + i;
        const many = first[q + 1] - first[q];
        if (!many) continue;
        const x = land.originX + i * side,
          y = land.originY + j * side;
        // with room round it for the largest there is, and for the shadow of what stands just out of the picture
        if (!boxInFrustum(planes, x - 8, y - 8, marks.low[q] - 8, x + side + 8, y + side + 8, marks.high[q] + 8))
          continue;
        this.among(from + first[q], many, ex, ey, ez, density, shades);
      }
    this.total = cast.write(this.list, seen.write(this.list, 0));
  }

  /** Those of `many` things from the `from`-th that are near enough and in view, put in the runs they are drawn in. */
  private among(
    from: number,
    many: number,
    ex: number,
    ey: number,
    ez: number,
    density: number,
    shades: Pick<View, 'shades'> | null,
  ): void {
    const { things, planes: p, seen, cast, casts, balls } = this;
    const { told, shapes } = things;
    for (let k = from, o = from * TOLD; k < from + many; k++, o += TOLD) {
      if (told[o + 5] >= density) continue;
      const x = told[o],
        y = told[o + 1],
        z = told[o + 2],
        reach = told[o + 4];
      const d2 = (x - ex) * (x - ex) + (y - ey) * (y - ey) + (z - ez) * (z - ez);
      if (d2 >= reach * reach) continue;
      const size = told[o + 3];
      const shape = shapes[k];
      const mid = z + size * HEART;
      const ball = size * balls[shape];
      let inside = true;
      for (let i = 0; i < 24; i += 4)
        if (p[i] * x + p[i + 1] * y + p[i + 2] * mid + p[i + 3] < -ball) {
          inside = false;
          break;
        }
      const d = Math.sqrt(d2);
      if (inside) {
        const by = shape < PLANTS ? FINE.plants : FINE.solids;
        const fine = d < by[0] + by[1] * size ? 0 : d < by[2] + by[3] * size ? 1 : 2;
        seen.add(k, shape * FINES + fine);
      }
      if (shades && casts[shape] && d < KEPT.shade * size && (inside || shades.shades(x, y, mid, size, size + 1)))
        cast.add(k, shape);
    }
  }
}
