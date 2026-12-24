/** What grows where on the island: that it is one whole, that no one growth has the island to itself, and that each is where it would be. */
import { describe, expect, it } from 'vitest';
import { theIsland } from '../src/arena';
import { groundMap } from '../src/ground-map';
import { GROWTHS } from '../src/growth';
import { SURFACE } from '../src/island';
import { watersOf } from '../src/water';

const island = theIsland();
const { growth } = groundMap(island, watersOf(island));
const { cols, cell, heights } = island.terrain;
const n = cols - 1;
/** The squares that are open green land, with how high each is. */
const open: { q: number; z: number; slope: number }[] = [];
for (let j = 0, q = 0; j < n; j++)
  for (let i = 0; i < n; i++, q++) {
    const k = j * cols + i;
    const z = heights[k] - island.seaLevel;
    const s = island.surface[2 * q];
    if (z > 2 && (s === SURFACE.grass || s === SURFACE.meadow))
      open.push({ q, z, slope: Math.hypot(heights[k + 1] - heights[k], heights[k + cols] - heights[k]) / cell });
  }
const mean = (of: Float32Array, squares: readonly { q: number }[]) =>
  squares.reduce((sum, { q }) => sum + of[q], 0) / squares.length;

describe('what grows on the island', () => {
  it('is one whole on every square', () => {
    let worst = 0;
    for (let q = 0; q < n * n; q++) {
      const all = GROWTHS.reduce((sum, g) => sum + growth.of[g][q], 0);
      worst = Math.max(worst, Math.abs(all - 1));
    }
    expect(worst).toBeLessThan(1e-5);
  });

  it('is of four kinds, no one of them most of the open land, nor any too little to be seen', () => {
    for (const g of GROWTHS) {
      expect(mean(growth.of[g], open), g).toBeGreaterThan(0.1);
      expect(mean(growth.of[g], open), g).toBeLessThan(0.5);
    }
  });

  it('lies in beds with an edge to them: most squares are nearly all of one', () => {
    const sure = open.filter(({ q }) => GROWTHS.some((g) => growth.of[g][q] > 0.8));
    expect(sure.length / open.length).toBeGreaterThan(0.5);
  });

  it('is heath on the heights and never bracken there', () => {
    const [low, high] = [open.filter((s) => s.z < 25), open.filter((s) => s.z > 60)];
    expect(high.length).toBeGreaterThan(200);
    expect(mean(growth.of.heath, high)).toBeGreaterThan(2 * mean(growth.of.heath, low));
    expect(mean(growth.of.bracken, high)).toBeLessThan(0.05);
  });

  it('has scrub on a part of it, and none where it would slide off', () => {
    expect(mean(growth.scrub, open)).toBeGreaterThan(0.08);
    expect(mean(growth.scrub, open)).toBeLessThan(0.3);
    expect(Math.max(...open.filter((s) => s.slope > 1.2).map(({ q }) => growth.scrub[q]), 0)).toBeLessThan(0.2);
  });
});
