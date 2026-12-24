/** The land out past the edge: that there is some and that it is far, low and cheap, and that none of it lies where home looks. */
import { describe, expect, it } from 'vitest';
import { theIsland } from '../src/arena';
import { CHASE } from '../src/chase';
import { FAR_LAND, farLand } from '../src/far-land';

const island = theIsland();
const { bounds, seaLevel } = island;
const land = farLand(seaLevel);
const { positions, normals, indices } = land;
const points = Array.from({ length: positions.length / 3 }, (_, k) => [positions[3 * k], positions[3 * k + 1], positions[3 * k + 2]] as const); // prettier-ignore

describe('the far land', () => {
  it('lies out where the haze has nearly all of it, and short of where nothing is drawn, from anywhere the helicopter goes', () => {
    const corner = Math.hypot(bounds.maxX, bounds.maxY);
    for (const [x, y] of points) {
      const out = Math.hypot(x, y);
      expect(out - corner).toBeGreaterThan(2500);
      expect(out + corner).toBeLessThan(CHASE.far);
    }
  });

  it('is low islands and one long coast, over a quarter of the way round and no more than a third', () => {
    const round = new Set(
      points.filter(([, , z]) => z > seaLevel + 5).map(([x, y]) => Math.floor((Math.atan2(y, x) * 180) / Math.PI)),
    );
    expect(round.size).toBeGreaterThan(75);
    expect(round.size).toBeLessThan(120);
    expect(FAR_LAND.length).toBeGreaterThanOrEqual(6);
    for (const [k, { high }] of FAR_LAND.entries()) {
      const own = points.slice(...land.parts[k]).map(([, , z]) => z - seaLevel);
      expect(Math.max(...own)).toBeGreaterThan(0.6 * high);
      expect(Math.max(...own)).toBeLessThanOrEqual(350);
      // and it stands in the sea all round
      expect(Math.min(...own)).toBeLessThan(-1);
    }
  });

  it('leaves the open sea to the south, where home looks', () => {
    for (const [x, y] of points) {
      const off = Math.abs(Math.atan2(y, x) + Math.PI / 2);
      expect(Math.min(off, 2 * Math.PI - off)).toBeGreaterThan(Math.PI / 5);
    }
  });

  it('is of few triangles, all facing up or this way, with their normals whole', () => {
    expect(indices.length / 3).toBeLessThanOrEqual(2000);
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]].map((k) => points[k]);
      const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      expect(up).toBeGreaterThan(0);
    }
    for (let k = 0; k < normals.length; k += 3)
      expect(Math.hypot(normals[k], normals[k + 1], normals[k + 2])).toBeCloseTo(1, 4);
  });

  it('is the same each time', () => {
    expect(farLand(seaLevel).positions).toEqual(positions);
  });
});
