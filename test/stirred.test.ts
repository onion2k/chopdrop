/** How what moves by itself says which way it went, in the one number there is to say it in. */
import { describe, expect, it } from 'vitest';
import { STIRRED, STIRS, packStir, unpackStir } from '../src/stirred';

describe('the way a thing went across the picture', () => {
  it('comes back out of the number it is put in, nearest where it is least', () => {
    for (let x = -1; x <= 1; x += 0.05)
      for (let y = -1; y <= 1; y += 0.05) {
        const way = [x * STIRRED.most, y * STIRRED.most];
        unpackStir(packStir(way[0], way[1])).forEach((v, k) => {
          // within half a step, which is as long as twice the root of how far it went
          const step = (2 * Math.sqrt(Math.abs(way[k]) / STIRRED.most) + 1 / STIRRED.steps) / STIRRED.steps;
          expect(Math.abs(v - way[k])).toBeLessThanOrEqual(step * STIRRED.most * 0.51);
        });
      }
  });

  it('is nothing for what stands still, and for all that never says', () => {
    expect(unpackStir(packStir(0, 0))).toEqual([0, 0]);
    for (const kept of [0, 0.3, 1]) expect(unpackStir(kept)).toEqual([0, 0]);
  });

  it('is a whole number, and one of no more than there are numbers in the picture less than nought, however far it went', () => {
    // from the least that is not cut short to the most that is a number at all
    expect(STIRS).toBeLessThanOrEqual(30 * 1024);
    for (const [x, y] of [
      [9, 9],
      [-9, 9],
      [9, -9],
      [-9, -9],
      [0.01, 0],
    ]) {
      const kept = packStir(x, y);
      expect(Number.isInteger(kept)).toBe(true);
      expect(kept).toBeGreaterThanOrEqual(2);
      expect(kept).toBeLessThan(2 + STIRS);
      expect(unpackStir(kept)[0]).toBeCloseTo(Math.max(-STIRRED.most, Math.min(STIRRED.most, x)), 2);
    }
  });
});
