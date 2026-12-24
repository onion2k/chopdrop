/**
 * The rivers as they are drawn: one sheet over the squares of the land's own grid, at the level of the water nearest each corner.
 *
 * A run of a river is a line and a width, and was a ribbon along that line. But the runs double back on themselves in places, and turn
 * more tightly than they are wide, and there no ribbon covers its bed: it left dry notches in it. Laid level from bank to bank, it also hung ten
 * metres in the air where a bank falls away, which clear water shows as sheets of blue glass. So a corner here is no higher over the
 * ground than a river of its width is deep, and the water goes down with the ground; and the sheet goes on until it is under
 * land, by more than the swell lifts it, so its edge is never seen.
 *
 * The banks of the lakes are in it too. A lake is drawn flat over its own squares and no further, and most of its shore is not at their
 * edge: what is past them, a rim the swell can lift it over or the river it runs out by, is this sheet's, which has the lake's own
 * level at every corner the two share, so that there is no crack between them and no teeth along the shore.
 */
import { SEA, type Island } from './island';

/**
 * A river is as deep as `deep` of its half-width and `slack` more, or `pool` more where a bank beyond comes up to it; with no bank it thins out
 * from `from` to `to` of its half-width. A bank is looked for as far out as `reach` half-widths. Where a run goes along with less than
 * `still` of a fall it is a pool, and lies flat however deep it is. A river that comes to the sea within `step` over its level is brought to
 * it, and one that is under it by up to `lip`. Where the land outside a pool or a lake falls away by more than `wall` in a square, the sheet goes down inside
 * the hill by `behind` of that and not a hand's breadth under the face of it: the swell carries water sideways too, and would bring it out through a steep one in torn triangles.
 */
export const RIVER_BED = {
  deep: 0.35,
  slack: 0.5,
  pool: 1.5,
  from: 0.8,
  to: 1.3,
  reach: 2,
  still: 0.02,
  step: 0.6,
  lip: 3,
  wall: 1,
  behind: 0.6,
} as const;

/** A sheet of water: its corners, three numbers each, and its triangles, face up. */
export interface Sheet {
  positions: Float32Array;
  indices: Uint32Array;
  /** Which way it faces at each corner, eased over the triangles round it, so that it goes over the lip of a fall and does not break there. */
  normals: Float32Array;
  /** How high it is at each corner of the land's grid, and `-Infinity` at one that is no corner of it. */
  drawn: Float32Array;
}

/**
 * How high the sheet is drawn at (x, y), or `-Infinity` where it is not. Where a river falls this is under the level the game flies by, which is
 * the upper end's for a whole square: what is seen to touch the water is put by this. Makes nothing.
 */
export function sheetAt(
  { drawn }: Pick<Sheet, 'drawn'>,
  { cols, rows, cell, originX, originY }: Pick<Island['terrain'], 'cols' | 'rows' | 'cell' | 'originX' | 'originY'>,
  x: number,
  y: number,
): number {
  const [u, w] = [(x - originX) / cell, (y - originY) / cell];
  const i = Math.floor(u);
  const j = Math.floor(w);
  if (!(i >= 0 && j >= 0 && i < cols - 1 && j < rows - 1)) return -Infinity;
  const v = j * cols + i;
  const a = drawn[v];
  const c = drawn[v + cols + 1];
  // the two triangles of a square, split as the land's are
  const [along, up] = [u - i, w - j];
  const height =
    along >= up
      ? a + (drawn[v + 1] - a) * along + (c - drawn[v + 1]) * up
      : a + (c - drawn[v + cols]) * along + (drawn[v + cols] - a) * up;
  return height > -Infinity ? height : -Infinity;
}

/** The sheet of every river of an island and of its lakes' banks, its edges under land by more than `lift`. */
export function riverSheet(
  { rivers, lakes, sea, seaLevel, terrain }: Pick<Island, 'rivers' | 'lakes' | 'sea' | 'seaLevel' | 'terrain'>,
  lift: number,
): Sheet {
  const { cols, rows, cell, originX, originY, heights } = terrain;
  const n = cols - 1;
  const count = cols * rows;
  /** For each corner the place on a run that is nearest: how far off, where, how high its water is and half its width. */
  const off = new Float32Array(count).fill(Infinity);
  const [nearX, nearY] = [new Float32Array(count), new Float32Array(count)];
  const [level, half] = [new Float32Array(count), new Float32Array(count)];
  /** Whether it is a pool there. */
  const still = new Uint8Array(count);
  for (const { points: p } of rivers)
    for (let k = 4; k < p.length; k += 4) {
      const [x0, y0, z0, w0] = [p[k - 4], p[k - 3], p[k - 2], p[k - 1]];
      const [dx, dy, dz, dw] = [p[k] - x0, p[k + 1] - y0, p[k + 2] - z0, p[k + 3] - w0];
      const long = dx * dx + dy * dy;
      const reach = RIVER_BED.reach * Math.max(w0, w0 + dw) + 2 * cell;
      const i0 = Math.max(0, Math.ceil((Math.min(x0, x0 + dx) - reach - originX) / cell));
      const i1 = Math.min(cols - 1, Math.floor((Math.max(x0, x0 + dx) + reach - originX) / cell));
      const j0 = Math.max(0, Math.ceil((Math.min(y0, y0 + dy) - reach - originY) / cell));
      const j1 = Math.min(rows - 1, Math.floor((Math.max(y0, y0 + dy) + reach - originY) / cell));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const [x, y] = [originX + i * cell - x0, originY + j * cell - y0];
          const t = long > 0 ? Math.min(1, Math.max(0, (x * dx + y * dy) / long)) : 0;
          const d = Math.hypot(x - dx * t, y - dy * t);
          const v = j * cols + i;
          if (d > reach || d >= off[v]) continue;
          off[v] = d;
          nearX[v] = x0 + dx * t;
          nearY[v] = y0 + dy * t;
          level[v] = z0 + dz * t;
          half[v] = w0 + dw * t;
          still[v] = +(Math.abs(dz) <= RIVER_BED.still * Math.sqrt(long));
        }
    }

  /** Whether the ground comes up to the water of corner `v` somewhere from `a` to `b` off the run, on the way out through it. */
  const bank = (v: number, a: number, b: number): boolean => {
    const [x, y, d] = [originX + (v % cols) * cell, originY + Math.floor(v / cols) * cell, off[v]];
    const [ux, uy] = d > 0 ? [(x - nearX[v]) / d, (y - nearY[v]) / d] : [0, 0];
    for (let out = a; out <= b; out += cell / 2)
      if (terrain.heightAt(nearX[v] + ux * out, nearY[v] + uy * out) >= level[v]) return true;
    return false;
  };
  const z = new Float32Array(count).fill(-Infinity);
  for (let v = 0; v < count; v++) {
    if (off[v] === Infinity) continue;
    z[v] = level[v];
    // what is well under land is left where it is, and a pool is flat
    if (heights[v] >= level[v] + lift || (still[v] && off[v] <= half[v])) continue;
    const { deep, slack, pool, from, to, reach } = RIVER_BED;
    const most = reach * half[v];
    let room = deep * half[v] + pool;
    if (off[v] > most || bank(v, half[v] / 2, off[v] - cell)) {
      // lower ground past the bank, or past anything a river of this width comes to, has none of its water
      room = -2 * lift;
    } else if (!bank(v, off[v], most)) {
      const share = Math.min(1, Math.max(0, (off[v] / half[v] - from) / (to - from)));
      room = (deep * half[v] + slack) * (1 - share) - 2 * lift * share;
    }
    z[v] = Math.min(level[v], heights[v] + room);
  }

  // where it meets the sea it is brought to the level of that, or there is a crack between them, and a lake has every corner of its own
  // squares; what lies on either is not drawn
  const lying = new Float32Array(n * n).fill(-Infinity);
  for (let sq = 0; sq < sea.length; sq++) if (sea[sq] !== SEA.dry) lying[sq] = seaLevel;
  for (const lake of lakes) for (const sq of lake.squares) lying[sq] = lake.level;
  const cornersOf = (sq: number): readonly [number, number, number, number] => {
    const v = Math.floor(sq / n) * cols + (sq % n);
    return [v, v + 1, v + cols + 1, v + cols];
  };
  for (let sq = 0; sq < sea.length; sq++) {
    if (sea[sq] === SEA.dry) continue;
    for (const v of cornersOf(sq)) {
      // the sea goes on under its banks, so a corner under land has no crack to close
      if (heights[v] >= seaLevel) continue;
      const over = z[v] - seaLevel;
      if ((over <= RIVER_BED.step || off[v] > half[v]) && over >= -RIVER_BED.lip) z[v] = seaLevel;
    }
  }
  // 1 for the corners that lie at the level of a still water, a pool of a river or a lake, and 2 for those so far inside the hill that what falls away to them
  // is no water
  const held = new Uint8Array(count);
  for (let v = 0; v < count; v++) if (still[v] && z[v] === level[v]) held[v] = 1;
  for (const lake of lakes)
    for (const sq of lake.squares)
      for (const v of cornersOf(sq)) {
        z[v] = lake.level;
        held[v] = 1;
      }

  // every square round a corner that is not well under land is drawn, but where a lake or the sea has it
  const squares: number[] = [];
  for (let sq = 0; sq < lying.length; sq++) {
    const corners = cornersOf(sq);
    if (corners.every((v) => z[v] <= heights[v] - lift || z[v] <= lying[sq] + 1e-3)) continue;
    squares.push(sq);
    // and a corner no water comes to is put under the land there, which ends the sheet
    const most = Math.max(...corners.map((v) => z[v]));
    for (const v of corners) if (z[v] === -Infinity) z[v] = Math.min(most, heights[v] - 2 * lift);
  }
  for (const sq of squares) {
    const corners = cornersOf(sq);
    // its rim, where that is under land
    const rim = Math.max(...corners.map((v) => (held[v] && z[v] <= heights[v] ? z[v] : -Infinity)));
    for (const v of corners) {
      if (held[v] || z[v] > heights[v] || rim - heights[v] <= RIVER_BED.wall) continue;
      // but beside a fall no lower than the water of it, or that would run uphill from it
      const beside = Math.min(
        ...[v - 1, v + 1, v - cols, v + cols].map((u) => (z[u] > heights[u] && !held[u] ? z[u] : Infinity)),
      );
      const down = heights[v] - 2 * lift - RIVER_BED.behind * (rim - heights[v]);
      if (beside === Infinity) held[v] = 2;
      z[v] = Math.min(z[v], down > beside || held[v] ? down : beside);
    }
  }
  const place = new Int32Array(count).fill(-1);
  const positions: number[] = [];
  /** Of each corner of the sheet, whether water is over the land there, and less than any two of those can make up for where it is far inside the hill. */
  const wets: number[] = [];
  const indices = new Uint32Array(squares.length * 6);
  squares.forEach((sq, s) => {
    const [a, b, c, d] = cornersOf(sq).map((v) => {
      if (place[v] < 0) {
        place[v] = positions.length / 3;
        positions.push(originX + (v % cols) * cell, originY + Math.floor(v / cols) * cell, z[v]);
        wets.push(held[v] > 1 ? -2 : +(z[v] > heights[v]));
      }
      return place[v];
    });
    indices.set([a, b, c, a, c, d], 6 * s);
  });
  const drawn = new Float32Array(count).fill(-Infinity);
  for (let v = 0; v < count; v++) if (place[v] >= 0) drawn[v] = z[v];
  return { positions: new Float32Array(positions), indices, normals: facing(positions, indices, wets), drawn };
}

/**
 * Which way a sheet faces at each of its corners: the way of the triangles that meet there, the larger counting for more. Only those count that there is
 * water on, by what `wets` says of their corners, and where there is none of them it faces up.
 */
function facing(p: readonly number[], indices: Uint32Array, wets: readonly number[]): Float32Array {
  const normals = new Float32Array(p.length);
  for (let t = 0; t < indices.length; t += 3) {
    if (wets[indices[t]] + wets[indices[t + 1]] + wets[indices[t + 2]] <= 0) continue;
    const [a, b, c] = [3 * indices[t], 3 * indices[t + 1], 3 * indices[t + 2]];
    const [ux, uy, uz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const [vx, vy, vz] = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const corner of [a, b, c]) for (let m = 0; m < 3; m++) normals[corner + m] += n[m];
  }
  for (let v = 0; v < normals.length; v += 3) {
    const long = Math.hypot(normals[v], normals[v + 1], normals[v + 2]);
    if (long === 0) {
      normals[v + 2] = 1;
      continue;
    }
    for (let m = 0; m < 3; m++) normals[v + m] /= long;
  }
  return normals;
}
