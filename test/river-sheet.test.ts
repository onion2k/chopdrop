/** The rivers as they are drawn, and the banks of the lakes: every bed under water from bank to bank, no edge to be seen, and nothing hanging in the air. */
import { describe, expect, it } from 'vitest';
import { theIsland } from '../src/arena';
import { CLEAR } from '../src/clear-water';
import { SEA } from '../src/island';
import { RIVER_BED, riverSheet, sheetAt } from '../src/river-sheet';

const island = theIsland();
const { rivers, lakes, sea, seaLevel, terrain } = island;
const { cols, cell, originX, originY, heights } = terrain;
const n = cols - 1;
const lift = CLEAR.waves.reduce((sum, w) => sum + w.amplitude, 0);
const sheet = riverSheet(island, lift);
const { positions, indices } = sheet;

/** The corner of the grid each corner of the sheet is, and the sheet's height there. */
const cornerOf = (k: number) =>
  Math.round((positions[3 * k + 1] - originY) / cell) * cols + Math.round((positions[3 * k] - originX) / cell);
const drawn = new Map<number, number>();
for (let k = 0; k < positions.length / 3; k++) drawn.set(cornerOf(k), positions[3 * k + 2]);
const squares = new Set<number>();
for (let t = 0; t < indices.length; t += 6) {
  const v = cornerOf(indices[t]);
  squares.add(Math.floor(v / cols) * n + (v % cols));
}
const cornersOf = (sq: number) => {
  const v = Math.floor(sq / n) * cols + (sq % n);
  return [v, v + 1, v + cols + 1, v + cols];
};
/** The lake or the sea each square lies under. */
const lying = new Map<number, number>();
for (const l of lakes) for (const sq of l.squares) lying.set(sq, l.level);
sea.forEach((s, sq) => s !== SEA.dry && lying.set(sq, seaLevel));

const runs = rivers.map(({ points: p }) =>
  Array.from({ length: p.length / 4 }, (_, k) => ({
    x: p[4 * k],
    y: p[4 * k + 1],
    z: p[4 * k + 2],
    half: p[4 * k + 3],
  })),
);
const points = runs.flat();
/** The square a place is in, and how high the sheet is there. */
const squareAt = (x: number, y: number) => Math.floor((y - originY) / cell) * n + Math.floor((x - originX) / cell);
const heightAt = (x: number, y: number) => {
  const [a, b, c, d] = cornersOf(squareAt(x, y)).map((v) => drawn.get(v)!);
  const [u, w] = [((x - originX) / cell) % 1, ((y - originY) / cell) % 1];
  return u >= w ? a + (b - a) * u + (c - b) * w : a + (c - d) * u + (d - a) * w;
};

describe('the rivers’ sheet', () => {
  it('is a sheet over the grid, a corner each and no more, and faces up all over', () => {
    expect(drawn.size).toBe(positions.length / 3);
    expect(squares.size).toBe(indices.length / 6);
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]].map((k) => [
        positions[3 * k],
        positions[3 * k + 1],
      ]);
      expect((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])).toBeGreaterThan(1);
    }
    // about as much of it as there is river
    expect(squares.size).toBeGreaterThan(3000);
    expect(squares.size).toBeLessThan(15000);
  });

  it('has its bed under water wherever a run goes, however it bends and doubles back: there are no dry notches in it', () => {
    let [dry, places] = [0, 0];
    for (const { x, y, z, half } of points)
      for (let a = 0; a < 2 * Math.PI; a += Math.PI / 4)
        for (const out of [0, 0.4, 0.8]) {
          const [px, py] = [x + out * half * Math.cos(a), y + out * half * Math.sin(a)];
          const ground = terrain.heightAt(px, py);
          if (ground > z - 0.4) continue;
          places++;
          const sq = squareAt(px, py);
          if (!(squares.has(sq) && heightAt(px, py) > ground) && !(lying.get(sq)! > ground)) dry++;
        }
    expect(places).toBeGreaterThan(20000);
    expect(dry / places).toBeLessThan(0.001);
  });

  it('is at the level of its water along the middle, but where it falls', () => {
    let [far, level] = [0, 0];
    for (const run of runs)
      for (let k = 1; k < run.length - 1; k++) {
        const { x, y, z } = run[k];
        if (!squares.has(squareAt(x, y))) continue;
        level++;
        if (Math.abs(heightAt(x, y) - z) > 0.6) far++;
      }
    expect(level).toBeGreaterThan(3000);
    expect(far / level).toBeLessThan(0.05);
  });

  it('lies flat over a pool, however deep: where a run is level, all its water is', () => {
    // the pond at the head of the west fall was folded down into its own bed by near four metres
    let still = 0;
    for (const run of runs)
      for (let k = 1; k < run.length; k++) {
        const [p, q] = [run[k - 1], run[k]];
        if (p.z !== q.z) continue;
        const [i, j] = [Math.round((q.x - originX) / cell), Math.round((q.y - originY) / cell)];
        const v = j * cols + i;
        const off = Math.hypot(originX + i * cell - q.x, originY + j * cell - q.y);
        if (off > q.half * 0.6 || heights[v] >= q.z || !drawn.has(v)) continue;
        // but where another run is nearer, or a lake or the sea has it
        if (
          points.some(
            (o) => o.z < q.z - 0.02 && Math.hypot(originX + i * cell - o.x, originY + j * cell - o.y) < off + 1,
          )
        )
          continue;
        still++;
        expect(drawn.get(v)!, `${q.x}, ${q.y}`).toBeGreaterThan(q.z - 0.05);
      }
    expect(still).toBeGreaterThan(20);
  });

  it('hangs over nothing: it is nowhere higher over the ground than a river is deep, but over a pool', () => {
    // it was ten metres over a stream it falls to, and five over a shelf of the cliffs, in sheets of blue glass
    const widest = Math.max(...points.map((p) => p.half));
    let most = 0;
    for (const [v, z] of drawn) most = Math.max(most, z - heights[v]);
    expect(most).toBeLessThanOrEqual(RIVER_BED.deep * widest + RIVER_BED.pool + RIVER_BED.step);
    // and by its half-width there, for the narrow ones that run along the cliffs
    for (const run of runs)
      for (const { x, y, half } of run) {
        const sq = squareAt(x, y);
        if (half > 5 || !squares.has(sq) || lying.has(sq)) continue;
        for (const v of cornersOf(sq)) expect(drawn.get(v)! - heights[v], `${x}, ${y}`).toBeLessThan(5.5);
      }
  });

  it('ends inside the hill where a pool stands over lower ground, further in than the swell can carry it, or it comes out through the wall in torn triangles', () => {
    // a rim is a corner at the pool's level that is under land. The swell carries water sideways as far as it lifts it, which on a wall is up or down it by
    // several times that, so a hand's breadth behind the face of one is not behind it
    const levels = [
      ...lakes.map((l) => l.level),
      ...runs.flat().flatMap((p, k, all) => (k > 0 && all[k - 1].z === p.z ? [p.z] : [])),
    ];
    const pools = new Set(levels.map((z) => Math.fround(z)));
    const fine = 6;
    let [walls, out] = [0, 0];
    for (const sq of squares) {
      const corners = cornersOf(sq);
      if (corners.some((v) => drawn.get(v)! > heights[v])) continue;
      // but beside water that falls, whose own edge it is
      if (
        corners.some(
          (v) =>
            drawn.get(v)! < heights[v] - 1 &&
            [v - 1, v + 1, v - cols, v + cols].some((u) => drawn.get(u)! > heights[u]),
        )
      )
        continue;
      const rim = Math.max(...corners.filter((v) => pools.has(drawn.get(v)!)).map((v) => drawn.get(v)!));
      const foot = Math.min(...corners.map((v) => heights[v]));
      if (!(rim - foot > 2)) continue;
      walls++;
      const steep = (rim - foot) / cell;
      for (let j = 0; j < fine; j++)
        for (let i = 0; i < fine; i++) {
          const [x, y] = [
            originX + ((sq % n) + (i + 0.5) / fine) * cell,
            originY + (Math.floor(sq / n) + (j + 0.5) / fine) * cell,
          ];
          const ground = terrain.heightAt(x, y);
          // but for the very top of it, where the water is
          if (rim - ground > 1.2 && ground - heightAt(x, y) < lift * (1 + steep)) out++;
        }
    }
    expect(walls).toBeGreaterThan(5);
    expect(out).toBe(0);
  });

  it('faces up all round the rim of a pool, since what is told by the way it faces is that it falls, and the rim is ruled round in white', () => {
    const levels = new Set(
      [
        ...lakes.map((l) => l.level),
        ...runs.flat().flatMap((p, k, all) => (k > 0 && all[k - 1].z === p.z ? [p.z] : [])),
      ].map((z) => Math.fround(z)),
    );
    let rims = 0;
    for (let k = 0; k < positions.length / 3; k++) {
      const v = cornerOf(k);
      const z = positions[3 * k + 2];
      const round = [-1, 0, 1].flatMap((j) => [-1, 0, 1].map((i) => v + j * cols + i));
      // at the level of still water and under land, with lower ground beside it and no water going down there
      if (!levels.has(z) || z > heights[v] || !round.some((u) => heights[u] < z - 3 && drawn.get(u)! < z - 3)) continue;
      if (round.some((u) => drawn.get(u)! < z - 0.3 && drawn.get(u)! > heights[u])) continue;
      rims++;
      expect(sheet.normals[3 * k + 2], `${positions[3 * k]}, ${positions[3 * k + 1]}`).toBeGreaterThan(0.99);
    }
    expect(rims).toBeGreaterThan(3);
  });

  it('is let down no further beside a fall than the water that goes down there, or the fall is pinched in the middle where its edge runs uphill', () => {
    const pools = new Set(
      runs.flat().flatMap((p, k, all) => (k > 0 && all[k - 1].z === p.z ? [Math.fround(p.z)] : [])),
    );
    let beside = 0;
    for (const [v, z] of drawn) {
      const round = [-1, 0, 1].flatMap((j) => [-1, 0, 1].map((i) => v + j * cols + i));
      if (z > heights[v] || !round.some((u) => pools.has(drawn.get(u)!) && drawn.get(u)! - heights[v] > 2)) continue;
      const falling = [v - 1, v + 1, v - cols, v + cols].filter(
        (u) => drawn.get(u)! > heights[u] && !pools.has(drawn.get(u)!),
      );
      if (!falling.length) continue;
      beside++;
      const lowest = Math.min(...falling.map((u) => drawn.get(u)!));
      // or than the river has it there, where that is lower
      const [x, y] = [originX + (v % cols) * cell, originY + Math.floor(v / cols) * cell];
      const off = (p: { x: number; y: number }) => Math.hypot(p.x - x, p.y - y);
      const level = points.reduce((a, b) => (off(b) < off(a) ? b : a)).z;
      expect(z, `${x}, ${y}`).toBeGreaterThanOrEqual(Math.min(lowest, level, heights[v] - 2 * lift) - 0.1);
    }
    expect(beside).toBeGreaterThan(0);
  });

  it('has its edge under land, by more than the swell lifts it, or at a lake or the sea that takes it on', () => {
    let [edges, seen] = [0, 0];
    for (const sq of squares) {
      const [a, b, c, d] = cornersOf(sq);
      for (const [next, side] of [
        [sq - n, [a, b]],
        [sq + 1, [b, c]],
        [sq + n, [c, d]],
        [sq - 1, [d, a]],
      ] as const) {
        if (squares.has(next)) continue;
        edges++;
        const under = side.every((v) => drawn.get(v)! <= heights[v] - lift + 1e-3);
        const met =
          lying.has(next) && side.every((v) => drawn.get(v)! <= Math.max(lying.get(next)! + 1e-3, heights[v]));
        if (!under && !met) seen++;
      }
    }
    expect(edges).toBeGreaterThan(1000);
    expect(seen).toBe(0);
  });

  it('takes a lake on past every side of it that is not well under land, so no edge of a lake is seen', () => {
    // a lake's sheet stopped at its own squares, or at the first whose bank was a centimetre too low, in a row of teeth
    let [banks, seen] = [0, 0];
    for (const l of lakes) {
      const own = new Set(l.squares);
      for (const sq of own) {
        const [a, b, c, d] = cornersOf(sq);
        for (const [next, side] of [
          [sq - n, [a, b]],
          [sq + 1, [b, c]],
          [sq + n, [c, d]],
          [sq - 1, [d, a]],
        ] as const) {
          if (own.has(next)) continue;
          banks++;
          if (side.some((v) => heights[v] < l.level + lift) && !squares.has(next)) seen++;
        }
      }
    }
    expect(banks).toBeGreaterThan(200);
    expect(seen).toBe(0);
  });

  it('leaves no crack at a lake: every corner the two share is at the lake’s own level', () => {
    let shared = 0;
    for (const l of lakes)
      for (const v of new Set(Array.from(l.squares).flatMap(cornersOf))) {
        const z = drawn.get(v);
        if (z === undefined) continue;
        shared++;
        expect(z).toBeCloseTo(l.level, 3);
      }
    expect(shared).toBeGreaterThan(100);
  });

  it('says how high it is drawn at a place, and that there is none where it is not', () => {
    let places = 0;
    for (const { x, y } of points) {
      if (!squares.has(squareAt(x, y))) continue;
      places++;
      expect(sheetAt(sheet, terrain, x, y)).toBeCloseTo(heightAt(x, y), 4);
    }
    expect(places).toBeGreaterThan(3000);
    // over the middle of a lake, on a hill, and off the grid
    const sq = lakes[0].squares[lakes[0].squares.length >> 1];
    expect(squares.has(sq)).toBe(false);
    expect(
      sheetAt(sheet, terrain, originX + ((sq % n) + 0.5) * cell, originY + (Math.floor(sq / n) + 0.5) * cell),
    ).toBe(-Infinity);
    expect(sheetAt(sheet, terrain, originX - 5, 0)).toBe(-Infinity);
    expect(sheetAt(sheet, terrain, 0, originY + n * cell + 5)).toBe(-Infinity);
  });

  it('is not drawn twice over a lake or the sea at their own level, where the two would flicker', () => {
    let over = 0;
    for (const sq of squares)
      if (lying.has(sq) && cornersOf(sq).every((v) => Math.abs(drawn.get(v)! - lying.get(sq)!) < 0.05)) over++;
    expect(over).toBe(0);
  });
});
