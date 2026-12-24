/** Where the grass is: which kind of it, a square of the land, and the tiles it is looked for in, which there is room for on every shape of screen. */
import { Camera } from 'artshape-render/gpu/camera';
import { describe, expect, it } from 'vitest';
import { theIsland } from '../src/arena';
import { CHASE, fovFor } from '../src/chase';
import { HEATH, KINDS, MEADOW, REED, TUFTS, TURF, WOOD, grassField } from '../src/cover-grass';
import { KIND, LAND, landNumbers } from '../src/cover-grass-pass';
import { CoverTiles, GRASS, SIDE, thinnedFor } from '../src/cover-tiles';
import { newSite } from '../src/cover-land';
import { SURFACE } from '../src/island';
import { spread, theGround } from './cover-ground';

const { land, map } = theGround();
const { terrain } = theIsland();
const field = grassField(land);
const tiles = new CoverTiles(land, field);

describe('the grass field', () => {
  it('has a kind that there is in every square, or none', () => {
    const many = new Array(KINDS.length + 1).fill(0);
    for (const k of field) many[k]++;
    expect(many).toHaveLength(KINDS.length + 1);
    for (const n of many) expect(n).toBeGreaterThan(100);
  });

  it('has none in the sea nor on a cliff, reeds only by fresh water, and what grows in shade only in shade', () => {
    const s = newSite();
    const { squares: n, cell, originX, originY } = land;
    for (let q = 0; q < field.length; q++) {
      if (!field[q]) continue;
      land.at(originX + ((q % n) + 0.5) * cell, originY + (Math.floor(q / n) + 0.5) * cell, s);
      expect(s.height).toBeGreaterThan(-0.2);
      expect(land.slopes[q]).toBeLessThanOrEqual(1.15);
      if (field[q] === REED) expect(land.fresh[q]).toBeLessThanOrEqual(6);
      if (field[q] === WOOD) expect(land.shade[q]).toBeGreaterThan(0.1);
    }
  });

  it('is what grows there: short in the green, long in the straw, wiry in the heath and in thin tufts under bracken', () => {
    const { surface } = land.island;
    const own = { green: TURF, straw: MEADOW, heath: HEATH, bracken: TUFTS };
    for (const [growth, kind] of Object.entries(own)) {
      const much = land.growth.of[growth as keyof typeof own];
      let [all, right] = [0, 0];
      for (let q = 0; q < field.length; q++) {
        // away from the water, the woods and the rocks, each of which has its own
        if (much[q] < 0.85 || !field[q]) continue;
        if (surface[2 * q] !== SURFACE.grass && surface[2 * q] !== SURFACE.meadow) continue;
        if (land.fresh[q] < 9 || land.sea[q] < 30 || land.shade[q] > 0.1 || land.slopes[q] > 0.4) continue;
        all++;
        if (field[q] === kind) right++;
      }
      expect(all, growth).toBeGreaterThan(300);
      expect(right / all, growth).toBeGreaterThan(0.85);
    }
  });

  it('has nothing standing in the snow, nor at the edge of it', () => {
    const { squares: n, island } = land;
    let snow = 0;
    for (let t = 0; t < island.surface.length; t++) {
      if (island.surface[t] !== SURFACE.snow) continue;
      snow++;
      const q = t >> 1;
      for (const by of [0, 1, -1, n, -n, n + 1, n - 1, 1 - n, -1 - n])
        expect(field[q + by], `square ${q + by}`).toBe(0);
    }
    expect(snow).toBeGreaterThan(50);
  });
});

describe('the tiles it is looked for in', () => {
  const lay = (x: number, y: number, up: number, yaw: number, down: number, aspect: number) => {
    const camera = new Camera();
    const z = terrain.heightAt(x, y) + up;
    camera.position = [x, y, z];
    camera.target = [x + Math.cos(yaw) * Math.cos(down), y + Math.sin(yaw) * Math.cos(down), z - Math.sin(down)];
    camera.fov = fovFor(aspect, CHASE.wide);
    camera.aspect = aspect;
    camera.update();
    tiles.lay(camera.position, camera.viewProjection);
    return 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * aspect);
  };

  it('are never too many, nor their blades more than there is room for, on any shape of screen', () => {
    let [most, blades] = [0, 0];
    for (let k = 0; k < 500; k++) {
      const [x, y] = [land.originX + 200 + 1136 * spread(k, 0), land.originY + 200 + 1136 * spread(k, 1)];
      const q = Math.floor((y - land.originY) / land.cell) * land.squares + Math.floor((x - land.originX) / land.cell);
      if (!field[q]) continue;
      for (const aspect of [0.46, 1, 1.6, 21 / 9, 32 / 9])
        for (const down of [0.1, 0.6]) {
          const across = lay(x, y, 1.5 + 6 * spread(k, 2), 6.28 * spread(k, 3), down, aspect);
          expect(tiles.over).toBe(0);
          most = Math.max(most, tiles.count);
          // the most there could be: every place of every tile, by the share that is kept as far off as it is
          let sum = 0;
          for (let t = 0; t < tiles.count; t++) {
            const [a, b, level] = tiles.tiles.subarray(4 * t, 4 * t + 3);
            const half = (SIDE * 2 ** level) / 2;
            const [mx, my] = [land.originX + (a + half) * GRASS.apart, land.originY + (b + half) * GRASS.apart];
            const kind =
              field[Math.floor((my - land.originY) / 3) * land.squares + Math.floor((mx - land.originX) / 3)];
            if (!kind) continue;
            const d = Math.max(
              GRASS.near,
              Math.hypot(mx - x, my - y, terrain.heightAt(mx, my) - terrain.heightAt(x, y)),
            );
            sum += SIDE * SIDE * Math.min(1, (GRASS.near / d) ** 2 * 4 ** level) * KINDS[kind - 1].share;
          }
          blades = Math.max(blades, sum * thinnedFor(across));
        }
    }
    expect(most).toBeGreaterThan(400);
    expect(most).toBeLessThan(GRASS.tiles * 0.9);
    expect(blades).toBeGreaterThan(GRASS.capacity / 8);
    expect(blades).toBeLessThan(GRASS.capacity);
  });

  it('cover the ground in view once, and none of it twice', () => {
    lay(-60, -170, 5, 0.3, 0.4, 1.6);
    const seen = new Set<string>();
    for (let t = 0; t < tiles.count; t++) {
      const [a, b, level] = tiles.tiles.subarray(4 * t, 4 * t + 3);
      for (let j = 0; j < 2 ** level; j++)
        for (let i = 0; i < 2 ** level; i++) {
          const key = `${a / SIDE + i} ${b / SIDE + j}`;
          expect(seen.has(key)).toBe(false);
          seen.add(key);
        }
    }
    expect(seen.size).toBeGreaterThan(1000);
  });
});

describe('what the shaders are told of the land', () => {
  it('is every kind of grass and then the land, in the places they are read from', () => {
    const out = landNumbers(KINDS, land, map);
    expect(out.length).toBe(KINDS.length * KIND + LAND);
    KINDS.forEach((k, i) => {
      expect(out[i * KIND + 3]).toBeCloseTo(k.height, 5);
      expect(out[i * KIND + 10]).toBeCloseTo(k.share, 5);
    });
    const at = KINDS.length * KIND;
    expect([...out.subarray(at, at + 2)]).toEqual([terrain.originX, terrain.originY]);
    expect([...out.subarray(at + 4, at + 8)]).toEqual([land.cell, 1.5, land.squares, Math.fround(map.span)]);
    expect(out.every(Number.isFinite)).toBe(true);
  });
});
