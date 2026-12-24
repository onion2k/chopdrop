/** What the helicopter is told of the ground under it: what colour it is, how high, and how much of its light is left. */
import { beforeAll, describe, expect, it } from 'vitest';
import { theIsland, STRUCTURES } from '../src/arena';
import { SOIL } from '../src/day';
import { groundMap } from '../src/ground-map';
import { BENEATH, HeliGround, LEFT, leftFrom } from '../src/heli-ground';
import { SURFACE } from '../src/island';
import { HUES } from '../src/props/coats';
import { NO_WATER, watersOf } from '../src/water';

const island = theIsland();
const waters = watersOf(island);
const lie = {
  heightAt: (x: number, y: number) => island.ground.heightAt(x, y),
  surfaceAt: (x: number, y: number) => waters.surfaceAt(x, y),
};
let ground: HeliGround;
beforeAll(() => {
  ground = new HeliGround(groundMap(island, waters), island.bounds, island.pads, STRUCTURES, lie);
});
const out = new Float32Array(BENEATH);
/** The colour it is told of under (x, y), `up` over what is there or at a height, and the level of that. */
const under = (x: number, y: number, z: number) => {
  ground.tell(out, 0, { x, y, z });
  const [r, g, b] = [0, 1, 2].map((k) => out[k] * SOIL[k]);
  return { r, g, b, level: out[3], bright: 0.2126 * r + 0.7152 * g + 0.0722 * b };
};
const floorAt = (x: number, y: number) => Math.max(lie.heightAt(x, y), lie.surfaceAt(x, y));

describe('what is under it', () => {
  it('is concrete on every pad, and lies as high as its top', () => {
    for (const p of island.pads) {
      const at = under(p.x, p.y, p.z);
      for (const [k, v] of [at.r, at.g, at.b].entries()) expect(v / HUES.concrete[k], p.site).toBeCloseTo(1, 2);
      expect(at.level, p.site).toBeCloseTo(p.z, 3);
    }
  });

  it('is the land’s own colour everywhere else: pale over a beach, darker and greener over a meadow, and blue over the deep', () => {
    /** The mean of it over all the ground of one kind, from low over it, well inside its own. */
    const { terrain, surface, seaLevel } = island;
    const n = terrain.cols - 1;
    const meanOf = (is: (q: number, z: number) => boolean, only?: (x: number, y: number) => boolean) => {
      const sum = [0, 0, 0, 0];
      for (let j = 6; j < n - 6; j += 3)
        for (let i = 6; i < n - 6; i += 3) {
          if (![0, -3, 3, -3 * n, 3 * n].every((o) => is(j * n + i + o, terrain.heights[(j + 1) * terrain.cols + i])))
            continue;
          const x = terrain.originX + (i + 0.5) * terrain.cell,
            y = terrain.originY + (j + 0.5) * terrain.cell;
          if (only && !only(x, y)) continue;
          const at = under(x, y, floorAt(x, y) + 3);
          [at.r, at.g, at.b, 1].forEach((v, k) => (sum[k] += v));
        }
      expect(sum[3]).toBeGreaterThan(20);
      return sum.map((v) => v / sum[3]);
    };
    const kind = (k: number) => (q: number, z: number) => surface[2 * q] === k && z > seaLevel + 0.5;
    const dry = (x: number, y: number) => waters.surfaceAt(x, y) === NO_WATER;
    const sand = meanOf(kind(SURFACE.sand), dry),
      meadow = meanOf(kind(SURFACE.meadow), dry),
      deep = meanOf((_, z) => z < seaLevel - 12);
    expect(sand[1]).toBeGreaterThan(meadow[1] * 1.6);
    expect(sand[0]).toBeGreaterThan(sand[1]);
    expect(meadow[1] / meadow[2]).toBeGreaterThan(1.3);
    expect(deep[2]).toBeGreaterThan(deep[0] * 1.5);
    // and past the edge of the map there is no land
    const far = under(island.bounds.maxX + 500, 0, 40);
    expect(far.b).toBeGreaterThan(far.r);
  });

  it('is the water’s top where there is water, and not its bed', () => {
    let found = 0;
    for (let x = island.bounds.minX + 10; x < island.bounds.maxX; x += 41)
      for (let y = island.bounds.minY + 10; y < island.bounds.maxY; y += 41) {
        const top = waters.surfaceAt(x, y);
        if (top === NO_WATER || top < lie.heightAt(x, y)) continue;
        found++;
        expect(under(x, y, top + 1.5).level).toBeCloseTo(top, 3);
      }
    expect(found).toBeGreaterThan(50);
  });

  it('is the top of a tower or a bridge that it stands on or hangs over, and never one over its head', () => {
    for (const b of STRUCTURES) {
      const top = b.z + b.height;
      if (STRUCTURES.some((o) => o !== b && o.z + o.height > top && Math.hypot(o.x - b.x, o.y - b.y) < 30)) continue;
      expect(under(b.x, b.y, top).level, b.name).toBeCloseTo(top, 3);
      if (b.kind === 'deck') expect(under(b.x, b.y, top - 8).level, `under ${b.name}`).toBeLessThan(top - 6);
    }
  });

  it('comes on by degrees as it is flown off a pad at full speed, at any height', () => {
    for (const p of island.pads)
      for (const up of [1, 3, 10, 30]) {
        let was = under(p.x, p.y, p.z + up);
        for (let d = 0.7; d < 60; d += 0.7) {
          const now = under(p.x + d, p.y, p.z + up);
          expect(Math.abs(now.bright - was.bright), `${p.site}, ${up} up`).toBeLessThan(0.06);
          was = now;
        }
      }
  });

  it('is told into its own four and nowhere else, the same each time', () => {
    const all = new Float32Array(12).fill(7);
    ground.tell(all, 4, { x: 100, y: 40, z: 60 });
    const once = [...all];
    ground.tell(all, 4, { x: -300, y: 90, z: 90 });
    ground.tell(all, 4, { x: 100, y: 40, z: 60 });
    expect([...all]).toEqual(once);
    expect([...all.slice(0, 4), ...all.slice(8)]).toEqual(Array(8).fill(7));
  });
});

describe('the light that comes up to it', () => {
  it('is mostly lost in its own shadow where it stands, and all there from a few metres up', () => {
    expect(leftFrom(0)).toBeCloseTo(LEFT.least, 6);
    // at the keel, on its skids
    expect(leftFrom(0.55)).toBeLessThan(0.36);
    expect(leftFrom(6)).toBe(1);
    expect(leftFrom(80)).toBe(1);
    let was = leftFrom(0);
    for (let up = 0; up < 8; up += 0.05) {
      const now = leftFrom(up);
      expect(now).toBeGreaterThanOrEqual(was);
      expect(now - was).toBeLessThan(0.02);
      was = now;
    }
  });
});
