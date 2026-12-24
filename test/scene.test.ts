/** The island as drawn: the land, the water, the lamps and the sky, and the box the shadows are drawn in. */
import { FLOW_CLEAR } from 'artshape-render/game/flow';
import { describe, expect, it } from 'vitest';
import { STRUCTURES } from '../src/arena';
import { CLEAR, SEA_SHEET } from '../src/clear-water';
import { HELICOPTER } from '../src/helicopter';
import { SEA, SURFACE } from '../src/island';
import { lightAt, makeLight } from '../src/day';
import { BED, quarterOf } from '../src/ground-map';
import { lit } from '../src/lamps';
import { LEAST } from '../src/props/bulbs';
import { Scene, firstOfEach } from '../src/scene';
import { freshAt, mouthsOf } from '../src/mouths';
import { boilAt, evened, landedOf, rapidAt, rapidsOf } from '../src/falls';
import { riverSheet, sheetAt } from '../src/river-sheet';
import { watersOf } from '../src/water';
import {
  LAND,
  bulbs,
  ground,
  group,
  groups,
  island,
  movers,
  n,
  pose,
  scene,
  sea,
  seaLevel,
  surface,
  terrain,
  triangles,
} from './scene-drawn';

describe('shadowBox', () => {
  it('reaches from under the sea to over the helicopter at its ceiling', () => {
    const { min, max } = new Scene().shadowBox;
    expect(min[2]).toBeLessThan(0);
    expect(max[2]).toBeGreaterThan(HELICOPTER.ceiling + HELICOPTER.size.height);
  });

  it('is the one box, written in place as the helicopter moves, so the renderer which holds it follows', () => {
    const scene = new Scene();
    scene.dynamic();
    const box = scene.shadowBox;
    const { min, max } = box;
    scene.write(pose({ x: 500, y: -300 }));
    expect(scene.shadowBox).toBe(box);
    expect(box.min).toBe(min);
    expect(box.max).toBe(max);
    // it is the same size wherever it is, and the helicopter is well inside it
    expect(max[0] - min[0]).toBe(max[1] - min[1]);
    expect(min[0]).toBeLessThan(500 - 100);
    expect(max[0]).toBeGreaterThan(500 + 100);
    expect(min[1]).toBeLessThan(-300 - 100);
    expect(max[1]).toBeGreaterThan(-300 + 100);
  });

  it('is held to a grid of eight, so a small move leaves it where it was and its shadow does not crawl', () => {
    const scene = new Scene();
    scene.dynamic();
    scene.write(pose({ x: 96, y: 96 }));
    const before = [...scene.shadowBox.min, ...scene.shadowBox.max];
    scene.write(pose({ x: 99, y: 93 }));
    expect([...scene.shadowBox.min, ...scene.shadowBox.max]).toEqual(before);
    scene.write(pose({ x: 105, y: 96 }));
    const { min, max } = scene.shadowBox;
    expect(min[0] - before[0]).toBe(8);
    expect(max[0] - before[3]).toBe(8);
    expect(min[1]).toBe(before[1]);
    expect((min[0] / 8) % 1).toBeCloseTo(0, 6);
  });

  it('keeps its height whatever the helicopter does', () => {
    const scene = new Scene();
    scene.dynamic();
    const { min, max } = scene.shadowBox;
    const [lo, hi] = [min[2], max[2]];
    scene.write(pose({ z: 200 }));
    expect([min[2], max[2]]).toEqual([lo, hi]);
  });
});

describe('static', () => {
  it('gives every group a name, and every mesh whole triangles over vertices which have normals', () => {
    expect(scene.names).toHaveLength(groups.length);
    expect(new Set(scene.names).size).toBe(groups.length);
    for (const g of groups) {
      const { positions, normals, indices } = g.mesh;
      expect(indices.length % 3).toBe(0);
      expect(positions.length).toBe(normals.length);
      expect(positions.length % 3).toBe(0);
      let top = 0;
      for (let k = 0; k < indices.length; k++) top = Math.max(top, indices[k]);
      expect(top).toBeLessThan(positions.length / 3);
      expect(g.matrices.length % 16).toBe(0);
      expect(g.count ?? g.matrices.length / 16).toBeGreaterThan(0);
    }
  });

  it('draws it again as the same groups, and names them afresh and not twice over', () => {
    const again = new Scene();
    expect(again.static(island, ground, STRUCTURES)).toHaveLength(groups.length);
    expect(again.names).toEqual(scene.names);
    again.static(island, ground, STRUCTURES);
    expect(again.names).toEqual(scene.names);
  });

  it('builds the whole island in well under a second', () => {
    const t = performance.now();
    new Scene().static(island, ground, STRUCTURES);
    expect(performance.now() - t).toBeLessThan(1000);
  });
});

describe('the land', () => {
  it('is four groups, a quarter of the island each, every one wearing its own picture of the ground', () => {
    expect(scene.names.slice(0, 4)).toEqual(LAND);
    LAND.forEach((name, quarter) => {
      const g = group(name);
      expect(g.albedo).toEqual(ground.layers[quarter].albedo);
      const [layer, repeat, albedo, shade] = g.texture!;
      expect(layer).toBe(quarter + 1);
      expect(repeat).toBeCloseTo(1 / ground.span, 9);
      expect(albedo).toBe(1);
      // the fourth channel says how shut in a place is, and is no light and shade for the renderer to lay on
      expect(shade).toBe(0);
      // each triangle in the quarter whose picture it wears, by its middle
      const { positions: p, indices } = g.mesh;
      let strayed = 0;
      for (let t = 0; t < indices.length; t += 3) {
        const mid = [0, 1].map((k) => [0, 1, 2].reduce((s, c) => s + p[3 * indices[t + c] + k], 0) / 3);
        if (quarterOf(island.bounds, mid[0], mid[1]) !== quarter) strayed++;
      }
      expect(strayed).toBe(0);
    });
  });

  it('draws the triangles the heightfield splits its squares into, and only those that have a surface or are the sea’s bed', () => {
    const { cols, cell, originX, originY, heights } = terrain;
    // checked by counting what is wrong and not by an assertion each, since there are hundreds of thousands
    let offGrid = 0,
      wrongHeight = 0,
      wrongSplit = 0,
      wrongSurface = 0;
    for (const name of LAND) {
      const { positions, indices } = group(name).mesh;
      const cornerOf = (v: number) => {
        const i = Math.round((positions[3 * v] - originX) / cell),
          j = Math.round((positions[3 * v + 1] - originY) / cell);
        if (positions[3 * v] !== originX + i * cell || positions[3 * v + 1] !== originY + j * cell) offGrid++;
        if (positions[3 * v + 2] !== heights[j * cols + i]) wrongHeight++;
        return j * cols + i;
      };
      for (let t = 0; t < indices.length; t += 3) {
        const [p, q, r] = [cornerOf(indices[t]), cornerOf(indices[t + 1]), cornerOf(indices[t + 2])].sort(
          (a, b) => a - b,
        );
        // one of a square's two triangles: [00, 10, 11] or [00, 11, 01], split along 00-11
        const lower = q === p + 1 && r === p + cols + 1;
        const upper = q === p + cols && r === p + cols + 1;
        if (!lower && !upper) wrongSplit++;
        const j = Math.floor(p / cols);
        const sq = j * n + (p - j * cols);
        if (surface[2 * sq + (lower ? 0 : 1)] === SURFACE.none && sea[sq] === SEA.dry) wrongSurface++;
      }
    }
    expect({ offGrid, wrongHeight, wrongSplit, wrongSurface }).toEqual({
      offGrid: 0,
      wrongHeight: 0,
      wrongSplit: 0,
      wrongSurface: 0,
    });
  });

  it('draws the bed as far down as the water is seen into, and leaves out what lies deeper', () => {
    let triangleCount = 0;
    for (const name of LAND) triangleCount += triangles(name);
    const { cols, heights } = terrain;
    const floor = seaLevel - BED.depth;
    let [wanted, bed, deeper] = [0, 0, 0];
    for (let sq = 0; sq < n * n; sq++) {
      const j = Math.floor(sq / n),
        k = j * cols + (sq - j * n);
      const corners = [
        [k, k + 1, k + cols + 1],
        [k, k + cols + 1, k + cols],
      ];
      for (let half = 0; half < 2; half++) {
        const under = corners[half].every((v) => heights[v] <= seaLevel) && sea[sq] !== SEA.dry;
        if (under && corners[half].every((v) => heights[v] <= floor)) deeper++;
        else if (under) bed++;
        else if (surface[2 * sq + half] !== SURFACE.none) wanted++;
      }
    }
    expect(triangleCount).toBe(wanted + bed);
    // the bed is a good deal of it, and what is left out more: the deep is most of the grid
    expect(bed).toBeGreaterThan(20_000);
    expect(deeper).toBeGreaterThan(bed);
  });

  it("shades it with the land's own normals, unit and facing up", () => {
    let bad = 0;
    for (const name of LAND) {
      const { normals } = group(name).mesh;
      for (let v = 0; v < normals.length; v += 3) {
        if (Math.abs(Math.hypot(normals[v], normals[v + 1], normals[v + 2]) - 1) > 1e-4 || normals[v + 2] <= 0) bad++;
      }
    }
    expect(bad).toBe(0);
  });

  it('shares its vertices within a group, so a group is a vertex or so a triangle and not three', () => {
    for (const name of LAND) {
      const { positions, indices } = group(name).mesh;
      expect(positions.length / 3).toBeLessThan(indices.length * 0.8);
    }
  });

  it('is matte, since nothing on it shines but the water', () => {
    for (const name of LAND) expect(group(name).roughness).toBe(1);
  });
});

describe('the water', () => {
  const zs = (name: string) => {
    const { positions } = group(name).mesh;
    const out = new Set<number>();
    for (let v = 2; v < positions.length; v += 3) out.add(positions[v]);
    return [...out];
  };
  /** How far out a group's mesh goes. */
  const outTo = (name: string) => group(name).mesh.positions.reduce((most, v) => Math.max(most, Math.abs(v)), 0);

  /** The kind of pattern a group has, which is what makes it clear water to the renderer. */
  const kindOf = (name: string) => group(name).patterns?.[0];

  it('is clear, all of it and nothing else, and has a first speck of it for the renderer to build its shaders by', () => {
    for (const name of ['sea', 'lakes', 'rivers']) expect(kindOf(name), name).toBe(FLOW_CLEAR);
    expect(groups.filter((g) => g.patterns?.[0] === FLOW_CLEAR)).toHaveLength(3);
    expect(movers.filter((g) => g.patterns?.[0] === FLOW_CLEAR)).toHaveLength(0);
    expect(firstOfEach()[1].patterns?.[0]).toBe(FLOW_CLEAR);
  });

  it('has a dark floor where the bed is no longer drawn, out to the horizon, of the colour the bed has come to there', () => {
    expect(zs('sea floor')).toEqual([seaLevel - BED.depth]);
    expect(outTo('sea floor')).toBeGreaterThanOrEqual(5000);
    expect(group('sea floor').albedo).toEqual(BED.sea);
  });

  it('has a sea at sea level in one sheet out to the horizon, over every square the sea covers', () => {
    expect(zs('sea')).toEqual([seaLevel]);
    const { positions, indices } = group('sea').mesh;
    // which squares of the grid a square of the sheet lies over, by the box round its two triangles, and how much of it lies beyond
    const over = new Uint8Array(n * n);
    let [widest, beyond] = [0, 0];
    const reach = { x0: 0, x1: 0, y0: 0, y1: 0 };
    // how far past the grid the swell can be made out from over the shore, whatever the sheet is cut to
    const far = 200;
    for (let t = 0; t < indices.length; t += 6) {
      const xs: number[] = [],
        ys: number[] = [];
      for (let k = 0; k < 6; k++) {
        xs.push(positions[3 * indices[t + k]]);
        ys.push(positions[3 * indices[t + k] + 1]);
      }
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const from = (v: number, o: number) => Math.max(0, Math.ceil((v - o) / terrain.cell - 1e-6));
      const to = (v: number, o: number) => Math.min(n, Math.floor((v - o) / terrain.cell + 1e-6));
      const [i0, i1, j0, j1] = [
        from(x0, terrain.originX),
        to(x1, terrain.originX),
        from(y0, terrain.originY),
        to(y1, terrain.originY),
      ];
      if (i1 <= i0 || j1 <= j0) beyond += (x1 - x0) * (y1 - y0);
      const { minX, minY, maxX, maxY } = island.bounds;
      if (x0 > minX - far && y0 > minY - far && x1 < maxX + far && y1 < maxY + far)
        widest = Math.max(widest, x1 - x0, y1 - y0);
      [reach.x0, reach.y0] = [Math.min(reach.x0, x0), Math.min(reach.y0, y0)];
      [reach.x1, reach.y1] = [Math.max(reach.x1, x1), Math.max(reach.y1, y1)];
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) over[j * n + i]++;
    }
    let [bare, twice, inland] = [0, 0, 0];
    for (let sq = 0; sq < n * n; sq++) {
      if (over[sq] > 1) twice++;
      if (sea[sq] !== SEA.dry && !over[sq]) bare++;
      if (sea[sq] === SEA.dry && !over[sq]) inland++;
    }
    expect({ bare, twice }).toEqual({ bare: 0, twice: 0 });
    // out to the horizon on every side, and none of it missing on the way
    for (const out of [-reach.x0, reach.x1, -reach.y0, reach.y1]) expect(out).toBeGreaterThanOrEqual(5000);
    const whole = (reach.x1 - reach.x0) * (reach.y1 - reach.y0) - (n * terrain.cell) ** 2;
    expect(beyond / whole).toBeCloseTo(1, 6);
    // fine enough over the whole grid and round it to carry the swell, and not drawn under the land where it is never seen
    expect(widest).toBeLessThanOrEqual(Math.min(...CLEAR.waves.map((w) => w.wavelength)) / 3);
    expect(inland).toBeGreaterThan((n * n) / 8);
  });

  it('runs on under the edge of the land, past where the swell can carry it, so no bed shows dry between them', () => {
    const { positions, indices } = group('sea').mesh;
    const seen = new Set<string>();
    const at = (v: number, origin: number) => Math.round((v - origin) / SEA_SHEET.cell);
    for (let t = 0; t < indices.length; t += 6) {
      const corner = 3 * indices[t];
      seen.add(`${at(positions[corner], terrain.originX)},${at(positions[corner + 1], terrain.originY)}`);
    }
    // every place at the edge of the sheet over the grid has land well over the water for a swell's reach round it
    const lift = CLEAR.waves.reduce((sum, w) => sum + w.amplitude, 0);
    let edges = 0;
    const across = Math.round((n * terrain.cell) / SEA_SHEET.cell);
    for (let j = 2; j < across - 2; j++)
      for (let i = 2; i < across - 2; i++) {
        if (seen.has(`${i},${j}`)) continue;
        // the middle of the side it shares with each of the four round it that is drawn
        for (const [di, dj] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          if (!seen.has(`${i + di},${j + dj}`)) continue;
          edges++;
          const px = terrain.originX + (i + 0.5 + di / 2) * SEA_SHEET.cell;
          const py = terrain.originY + (j + 0.5 + dj / 2) * SEA_SHEET.cell;
          for (const [dx, dy] of [
            [0, 0],
            [-2, 0],
            [2, 0],
            [0, 2],
            [0, -2],
          ])
            expect(terrain.heightAt(px + dx, py + dy), `${px}, ${py}`).toBeGreaterThan(seaLevel + lift);
        }
      }
    expect(edges).toBeGreaterThan(200);
  });

  it('fills each lake to its level over its own squares, and leaves its banks to the rivers’ sheet', () => {
    expect(island.lakes.length).toBeGreaterThan(0);
    const { positions, indices } = group('lakes').mesh;
    const { cell, originX, originY } = terrain;
    const level = new Map<number, number>();
    for (let t = 0; t < indices.length; t += 6) {
      const o = 3 * indices[t];
      const sq = Math.round((positions[o + 1] - originY) / cell) * n + Math.round((positions[o] - originX) / cell);
      expect(level.has(sq)).toBe(false);
      level.set(sq, positions[o + 2]);
    }
    expect(level.size).toBe(island.lakes.reduce((sum, l) => sum + l.squares.length, 0));
    for (const lake of island.lakes) for (const sq of lake.squares) expect(level.get(sq)).toBe(lake.level);
  });

  it('says how high the water is drawn, for the spray and the rings: a river’s own height where it falls, and else what it is told', () => {
    const waters = watersOf(island);
    const { drawn } = riverSheet(
      island,
      CLEAR.waves.reduce((sum, w) => sum + w.amplitude, 0),
    );
    let falls = 0;
    for (const { points: p } of island.rivers)
      for (let k = 0; k < p.length; k += 4) {
        const [x, y] = [p[k], p[k + 1]];
        const told = waters.levelAt(x, y);
        const at = scene.waterAt(x, y, told);
        const there = sheetAt({ drawn }, terrain, x, y);
        expect(at).toBe(there === -Infinity ? told : Math.min(told, there));
        if (told - at > 1) falls++;
      }
    expect(falls).toBeGreaterThan(10);
    // and told the level the helicopter flies by, it is the river's own everywhere, and never far under it
    let drawnOn = 0;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const [x, y] = [terrain.originX + (i + 0.4) * terrain.cell, terrain.originY + (j + 0.6) * terrain.cell];
        const there = sheetAt({ drawn }, terrain, x, y);
        const flown = waters.flownAt(x, y);
        if (flown === -Infinity || there < terrain.heightAt(x, y)) continue;
        const at = scene.waterAt(x, y, flown);
        expect(at, `${x}, ${y}`).toBeCloseTo(there, 5);
        expect(flown - at, `${x}, ${y}`).toBeLessThan(0.75);
        drawnOn++;
      }
    expect(drawnOn).toBeGreaterThan(800);
    const [lake] = island.lakes;
    const sq = lake.squares[lake.squares.length >> 1];
    const [i, j] = [sq % n, Math.floor(sq / n)];
    const [x, y] = [terrain.originX + (i + 0.5) * terrain.cell, terrain.originY + (j + 0.5) * terrain.cell];
    expect(scene.waterAt(x, y, lake.level)).toBe(lake.level);
    expect(scene.waterAt(x, y, -Infinity)).toBe(-Infinity);
    expect(new Scene().waterAt(x, y, 3)).toBe(3);
  });

  it('has the rivers and the lakes’ banks in the one sheet that covers them, its edges further under land than the swell can lift it', () => {
    const { positions, normals, indices } = group('rivers').mesh;
    const sheet = riverSheet(
      island,
      CLEAR.waves.reduce((sum, w) => sum + w.amplitude, 0),
    );
    evened(sheet);
    expect(positions).toEqual(sheet.positions);
    expect(indices).toEqual(sheet.indices);
    // it is told which way it lies, and, by how much longer than one that is, how white it is where a fall lands
    const { falls } = scene;
    expect(falls.length).toBeGreaterThan(5);
    const rapids = rapidsOf(island, (x, y, level) => scene.waterAt(x, y, level));
    const mouths = mouthsOf(island);
    const landed = landedOf(sheet);
    let white = 0;
    let mixed = 0;
    for (let v = 0; v < normals.length; v += 3) {
      const long = Math.hypot(normals[v], normals[v + 1], normals[v + 2]);
      const [x, y, z] = [positions[v], positions[v + 1], positions[v + 2]];
      const boils = Math.max(boilAt(falls, x, y, z), rapidAt(rapids, x, y, z), landed[v / 3]);
      if (boils > 0) white++;
      // or, where it is not white, by how much shorter, how much of it a river has brought down to the sea
      const brought = boils > 0 ? 0 : freshAt(mouths, x, y);
      if (brought > 0) mixed++;
      expect(long).toBeCloseTo(1 + boils - brought / 2, 4);
      for (let c = 0; c < 3; c++) expect(normals[v + c] / long).toBeCloseTo(sheet.normals[v + c], 4);
    }
    expect(white).toBeGreaterThan(50);
    expect(white).toBeLessThan(0.25 * (normals.length / 3));
    expect(mixed).toBeGreaterThan(50);
  });

  it('has every fall where its water is drawn landing, at the foot of what is seen to fall', () => {
    for (const f of scene.falls) {
      expect(Math.abs(scene.waterAt(f.x, f.y, f.z + f.drop) - f.z)).toBeLessThan(0.3);
      // the water is higher behind it, within a few metres of the way it came
      const behind = [2, 3, 4, 5, 6, 8].map((d) => scene.waterAt(f.x - f.alongX * d, f.y - f.alongY * d, f.z + f.drop));
      expect(Math.max(...behind), `${f.x}, ${f.y}`).toBeGreaterThan(f.z + 0.3);
    }
  });
});

describe('the lamps and the sky', () => {
  const night = (hour: number) => ({ light: lightAt(hour, makeLight()), eye: [5, 6, 70] as [number, number, number] });
  const made = () => {
    const s = new Scene();
    s.dynamic(island, undefined, bulbs);
    return s;
  };
  const pool = (s: Scene, name: string) => s.pools[s.movers.indexOf(name)];
  const moved = (s: Scene, name: string) => s.changed[s.movers.indexOf(name)] === 1;
  const drawnOf = (m: Float32Array) =>
    Array.from({ length: m.length / 16 }, (_, k) => k).filter((k) => Math.hypot(m[16 * k], m[16 * k + 1]) > 0);

  it('draws a bulb for every lamp by night, where it stands and its size, and none by day', () => {
    const s = made();
    s.write(pose(), undefined, undefined, undefined, undefined, undefined, night(13));
    const NAMES = { 'pad lamps': 'pad', lamps: 'lantern', 'red lamps': 'warning' };
    for (const name of Object.keys(NAMES)) expect(drawnOf(pool(s, name)), name).toHaveLength(0);
    s.write(pose(), undefined, undefined, undefined, undefined, undefined, night(0.5));
    for (const [name, kind] of Object.entries(NAMES)) {
      const of = bulbs.filter((b) => b.kind === kind);
      const m = pool(s, name);
      expect(drawnOf(m)).toHaveLength(of.length);
      of.forEach((b, k) => {
        // as big as it is, or as big as a point of light is from where the eye is
        const far = Math.hypot(b.x - 5, b.y - 6, b.z - 70);
        expect(m[16 * k]).toBeCloseTo(Math.max(b.size, far * LEAST), 4);
        expect(m[16 * k + 12]).toBeCloseTo(b.x, 3);
        expect(m[16 * k + 14]).toBeCloseTo(b.z, 3);
      });
    }
  });

  it('writes the bulbs while any is on, and once as the last goes off, and not by day', () => {
    const s = made();
    const at = (hour: number) => {
      s.write(pose(), undefined, undefined, undefined, undefined, undefined, night(hour));
      return moved(s, 'lamps');
    };
    expect(at(0.5)).toBe(true);
    expect(at(0.5)).toBe(true);
    expect(at(12)).toBe(true);
    expect(at(12)).toBe(false);
    expect(at(12.1)).toBe(false);
    const dusk = Array.from({ length: 200 }, (_, k) => 20 + k * 0.02).find((h) => {
      const { dark } = lightAt(h, makeLight());
      return bulbs.some((b) => lit(b.on, dark) > 0 && lit(b.on, dark) < 1);
    })!;
    expect(at(dusk)).toBe(true);
    expect(at(dusk + 0.02)).toBe(true);
  });

  it('has nothing in the sky, which has its own sun, moon and stars behind its clouds', () => {
    const s = made();
    for (const name of ['stars', 'sun', 'moon', 'moon seas']) expect(s.movers).not.toContain(name);
  });

  it('is written not at all without the light, and draws no lamp where it is given none', () => {
    const bare = new Scene();
    bare.dynamic(island);
    expect(bare.movers).not.toContain('lamps');
    const s = made();
    // the first time every group is handed over as it stands, which for a lamp is at no size
    const dark = () => s.write(pose(), undefined, undefined, undefined, undefined, undefined, {});
    dark();
    dark();
    expect(moved(s, 'lamps')).toBe(false);
    s.write(pose(), undefined, undefined, undefined, undefined, undefined, night(0.5));
    expect(moved(s, 'lamps')).toBe(true);
  });
});

describe('what the renderer is handed before there is an island', () => {
  it('is one thing with a ground texture on it, as the land has, and it covers nothing', () => {
    const speck = firstOfEach()[0];
    expect(speck.texture).toBeDefined();
    expect(speck.patterns).toBeUndefined();
    expect([...speck.matrices].every((v) => v === 0)).toBe(true);
  });
});
