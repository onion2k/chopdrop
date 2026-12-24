/** What grows where: each plant in the growth that is its own, nothing in the snow nor hung on a wall, thickets that are high at the heart, and the banks of the water in stretches. */
import { describe, expect, it } from 'vitest';
import { newSite } from '../src/cover-land';
import { PLANT_SHAPES, SHAPES, type CoverShape } from '../src/cover-meshes';
import { MOST, THING, TOLD, Things } from '../src/cover-store';
import { CELL, ROOM, fillCell, landmarks } from '../src/cover-things';
import { SURFACE } from '../src/island';
import { placed, theGround } from './cover-ground';

const { land, map, shapes } = theGround();
const { extents } = shapes;
const { squares: n, cell, originX, originY } = land;
const { growth } = map;
const { heights, cols } = land.island.terrain;
const across = Math.floor((n * cell) / CELL.side);
const marks = landmarks(land, extents);

interface Stood {
  shape: CoverShape;
  x: number;
  y: number;
  /** How far across it is, how high its top, and which square of the land it is in. */
  size: number;
  top: number;
  q: number;
}
const stood: Stood[] = [];
const small: Stood[] = [];
const read = (things: Things, k: number): Stood => {
  const [x, y, , size] = things.told.subarray(k * TOLD, k * TOLD + 4);
  const tall = (((things.words[k * THING + 5] >>> 16) & 255) / 255) * MOST.tall;
  const q = Math.floor((y - originY) / cell) * n + Math.floor((x - originX) / cell);
  return { shape: SHAPES[things.shapes[k]], x, y, size, top: size * tall * extents[things.shapes[k]].top, q };
};
for (let k = 0; k < marks.count; k++) stood.push(read(marks.things, k));
const room = new Things(ROOM);
for (let j = 0; j < across; j++)
  for (let i = j & 1; i < across; i += 2) {
    const many = fillCell(land, extents, i, j, room, 0);
    for (let k = 0; k < many; k++) small.push(read(room, k));
  }
const plants = [...stood, ...small].filter((t) => (PLANT_SHAPES as readonly string[]).includes(t.shape));
const of = (things: readonly Stood[], ...shapes: CoverShape[]) => things.filter((t) => shapes.includes(t.shape));
const heightOver = (q: number) => heights[Math.floor(q / n) * cols + (q % n)] - land.island.seaLevel;
/** The mean of a grid of the squares where some things stand, against that of all the open land. */
const mean = (grid: Float32Array, where: readonly { q: number }[]) =>
  where.reduce((sum, { q }) => sum + grid[q], 0) / Math.max(1, where.length);
const open: { q: number }[] = [];
for (let q = 0; q < n * n; q++) {
  const s = land.island.surface[2 * q];
  if ((s === SURFACE.grass || s === SURFACE.meadow) && land.shade[q] < 0.1 && heightOver(q) > 2) open.push({ q });
}

describe('each plant of the open country', () => {
  it('stands in the growth that is its own, and hardly at all in another', () => {
    const dry = of(stood, 'sward').filter(({ q }) => land.sea[q] > 24 && land.shade[q] < 0.1);
    for (const [things, grid] of [
      [dry, growth.of.straw],
      [of(stood, 'heather'), growth.of.heath],
      [of(stood, 'brake'), growth.of.bracken],
    ] as const) {
      expect(things.length).toBeGreaterThan(2000);
      const here = mean(grid, things);
      expect(here).toBeGreaterThan(0.6);
      expect(here).toBeGreaterThan(2 * mean(grid, open));
    }
  });

  it('is thicker in the heart of its bed than it is at the edge', () => {
    for (const [name, grid] of [
      ['brake', growth.of.bracken],
      ['heather', growth.of.heath],
      ['sward', growth.of.straw],
    ] as const) {
      const many = (from: number, to: number) => {
        const squares = new Set(open.filter(({ q }) => grid[q] >= from && grid[q] < to).map(({ q }) => q));
        return of(stood, name).filter(({ q }) => squares.has(q)).length / squares.size;
      };
      expect(many(0.85, 1.01), name).toBeGreaterThan(1.6 * many(0.2, 0.5));
    }
  });
});

describe('the thickets', () => {
  const shrubs = of(stood, 'shrub');

  it('are where the scrub is, and something between a blade of grass and a tree', () => {
    expect(shrubs.length).toBeGreaterThan(1500);
    expect(mean(growth.scrub, shrubs)).toBeGreaterThan(3 * mean(growth.scrub, open));
    const tops = shrubs.map((t) => t.top).sort((a, b) => a - b);
    expect(tops[Math.floor(tops.length / 2)]).toBeGreaterThan(1);
    expect(tops[Math.floor(tops.length * 0.98)]).toBeGreaterThan(2.3);
    expect(tops[tops.length - 1]).toBeLessThan(4.6);
  });

  it('are high at the heart and low at the edge', () => {
    const high = (from: number, to: number) => {
      const some = shrubs.filter(({ q }) => growth.scrub[q] >= from && growth.scrub[q] < to);
      expect(some.length).toBeGreaterThan(100);
      return some.reduce((sum, t) => sum + t.top, 0) / some.length;
    };
    expect(high(0.85, 1.01)).toBeGreaterThan(1.4 * high(0, 0.4));
  });

  it('leave room to see round every pad, package, person and start', () => {
    const spots = [
      ...placed.pads.map((p) => ({ ...p, round: p.radius + 9 })),
      ...[...placed.packages, ...placed.people].map((p) => ({ ...p, round: 9 })),
      ...placed.flags.map((p) => ({ ...p, round: 6 })),
    ];
    let near = 0;
    for (const t of of([...stood, ...small], 'shrub', 'brake', 'sapling', 'bush', 'bramble')) {
      if (t.top < 0.8) continue;
      for (const { x, y, round } of spots) {
        const off = Math.hypot(t.x - x, t.y - y) - t.size * 0.5;
        if (off < round + 12) near++;
        expect(off, `${t.shape} ${t.top.toFixed(1)} m high at ${t.x}, ${t.y}`).toBeGreaterThan(round);
      }
    }
    expect(near).toBeGreaterThan(20);
  });
});

describe('what the trees have let fall', () => {
  it('lies where the land is drawn as the floor of a wood, and never on the grass or the straw round a tree', () => {
    let some = 0;
    for (let j = 0; j < across; j++)
      for (let i = j & 1; i < across; i += 2) {
        const many = fillCell(land, extents, i, j, room, 0);
        for (let k = 0; k < many; k++) {
          // the runners that are all of them dead
          if (SHAPES[room.shapes[k]] !== 'creeper' || room.words[k * THING + 6] >>> 24 < 255) continue;
          some++;
          const { q, x, y } = read(room, k);
          expect(land.floor[q], `at ${x}, ${y}`).toBeGreaterThan(0.4);
        }
      }
    expect(some).toBeGreaterThan(2000);
  });
});

describe('the heights and the cliffs', () => {
  it('have nothing growing in the snow', () => {
    const s = newSite();
    for (const t of plants) {
      land.at(t.x, t.y, s);
      if (s.surface === SURFACE.snow) throw new Error(`a ${t.shape} in the snow at ${t.x}, ${t.y}`);
    }
  });

  it('have no fern nor anything with a broad leaf on the bare tops, and little there of any size', () => {
    let some = 0;
    for (const t of plants) {
      if (heightOver(t.q) < 78 || land.shade[t.q] > 0.05) continue;
      some++;
      expect(['heather', 'tussock', 'sward'], `at ${t.x}, ${t.y}`).toContain(t.shape);
      expect(t.top, t.shape).toBeLessThan(0.62);
    }
    expect(some).toBeGreaterThan(50);
  });

  it('have nothing hung on a wall: what stands on a steep place stands on a ledge of it', () => {
    const s = newSite();
    const { terrain } = land.island;
    let [ledges, walls] = [0, 0];
    for (const t of plants) {
      land.onto(t.x, t.y, s);
      if (s.slope <= 0.95) continue;
      const [gx, gy] = [
        terrain.heightAt(t.x + 3, t.y) - terrain.heightAt(t.x - 3, t.y),
        terrain.heightAt(t.x, t.y + 3) - terrain.heightAt(t.x, t.y - 3),
      ];
      if (s.slope < 1.5 && s.slope < 0.65 * (Math.hypot(gx, gy) / 6)) ledges++;
      else walls++;
    }
    expect(walls).toBe(0);
    expect(ledges).toBeLessThan(2000);
  });
});

describe('the banks of the rivers', () => {
  it('have their rushes in stands and their stones in bars, with neither for long stretches', () => {
    // the bank in stretches of a dozen metres, by how many of each there are on it
    const wide = 12;
    const key = (x: number, y: number) => Math.floor(x / wide) * 4096 + Math.floor(y / wide);
    const count = new Map<number, [number, number]>();
    for (let q = 0; q < n * n; q++)
      if (land.fresh[q] > 0 && land.fresh[q] <= cell && land.slopes[q] < 0.7)
        count.set(key(originX + ((q % n) + 0.5) * cell, originY + (Math.floor(q / n) + 0.5) * cell), [0, 0]);
    for (const t of [...stood, ...small]) {
      if (land.fresh[t.q] > 2 * cell) continue;
      const at = count.get(key(t.x, t.y));
      if (!at) continue;
      if (t.shape === 'rush') at[0]++;
      else if (t.shape.startsWith('stone') && t.size > 0.3) at[1]++;
    }
    for (const k of [0, 1] as const) {
      const many = [...count.values()].map((v) => v[k]).sort((a, b) => b - a);
      const all = many.reduce((a, b) => a + b, 0);
      expect(all).toBeGreaterThan(500);
      // most of them on a quarter of the bank, and a good part of it with none
      const quarter = many.slice(0, Math.ceil(many.length / 4)).reduce((a, b) => a + b, 0);
      expect(quarter / all).toBeGreaterThan(0.66);
      expect(many.filter((v) => v < 2).length / many.length).toBeGreaterThan(0.3);
    }
  });
});

describe('what stands in deep shade', () => {
  it('is told that it sees less of the sky, so that nothing pale is bright there', () => {
    const told = (k: number) => ((marks.things.words[k * THING + 7] >>> 8) & 255) / 255;
    let [shut, clear] = [0, 0];
    for (let k = 0; k < marks.count; k++) {
      const { q, x, y, shape } = read(marks.things, k);
      if (!(PLANT_SHAPES as readonly string[]).includes(shape)) continue;
      // where it stands is kept rounded, so one on the very line between two squares may be read in the other of them
      const line = (at: number) => Math.abs(at / cell - Math.round(at / cell)) < 1e-4;
      if (line(x - originX) || line(y - originY)) continue;
      if (land.shade[q] > 0.45) {
        shut++;
        expect(told(k)).toBeLessThan(0.85);
      } else if (land.shade[q] === 0) {
        clear++;
        expect(told(k)).toBe(1);
      }
    }
    expect(shut).toBeGreaterThan(50);
    expect(clear).toBeGreaterThan(1000);
  });
});
