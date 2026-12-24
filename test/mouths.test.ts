/** The rivers' mouths: which rivers have one, how a river's own water thins out into the sea, and that it is told where no white is. */
import { describe, expect, it } from 'vitest';
import { theIsland } from '../src/arena';
import { MOUTH, freshAt, freshen, mouthsOf } from '../src/mouths';

/** A river going east, coming down to the sea at x = 40 and running on a little under it. */
const river = (half = 4, down = (x: number) => 4 - x / 10) => ({
  seaLevel: 0,
  rivers: [{ points: Float32Array.from(Array.from({ length: 46 }, (_, x) => [x, 0, down(x), half]).flat()) }],
});

describe('the mouths', () => {
  it('are where a river has come down to the sea, going the way it goes', () => {
    const [mouth, ...rest] = mouthsOf(river());
    expect(rest).toHaveLength(0);
    expect(mouth.x).toBeCloseTo(39, 0);
    expect([mouth.alongX, mouth.alongY]).toEqual([1, 0]);
    expect(mouth.half).toBe(4);
  });

  it('are none for a river that ends in a lake or in another', () => {
    expect(mouthsOf(river(4, (x) => 30 - x / 10))).toHaveLength(0);
  });

  it('are several on the island, each at the sea', () => {
    const island = theIsland();
    const mouths = mouthsOf(island);
    expect(mouths.length).toBeGreaterThan(4);
    expect(mouths.length).toBeLessThan(island.rivers.length);
    for (const m of mouths) {
      expect(Math.hypot(m.alongX, m.alongY)).toBeCloseTo(1, 5);
      expect(island.terrain.heightAt(m.x, m.y)).toBeLessThan(island.seaLevel + 0.5);
    }
  });
});

describe('a river’s own water', () => {
  const mouths = mouthsOf(river());
  const { x } = mouths[0];

  it('is all of what is between its banks, down to the mouth', () => {
    for (let up = 0; up < 15; up++) expect(freshAt(mouths, x - up, 0)).toBe(1);
  });

  it('thins as it goes out and spreads as it thins, and is gone at the end of it', () => {
    const far = MOUTH.out + MOUTH.each * 4;
    let last = 1;
    for (let out = 8; out < far; out += 2) {
      const here = freshAt(mouths, x + out, 0);
      expect(here).toBeLessThanOrEqual(last);
      last = here;
    }
    expect(freshAt(mouths, x + far + 1, 0)).toBe(0);
    // a place well off its line has none of it near the mouth and has some farther out
    expect(freshAt(mouths, x + 1, 12)).toBe(0);
    expect(freshAt(mouths, x + 18, 12)).toBeGreaterThan(0.1);
  });

  it('has no step in it: nowhere does it change by more than the sheet’s squares can carry', () => {
    for (let a = 0; a < 60; a++)
      for (let out = 0; out < 60; out += 1.5) {
        const [px, py] = [x + out * Math.cos(a), out * Math.sin(a)];
        expect(Math.abs(freshAt(mouths, px + 0.5, py) - freshAt(mouths, px, py))).toBeLessThan(0.2);
      }
  });
});

describe('the sheets', () => {
  it('are told it by how short their ways up are, never shorter than half, and where one is white it is left', () => {
    const mouths = mouthsOf(river());
    const sheet = {
      positions: [mouths[0].x, 0, 0, mouths[0].x + 500, 0, 0, mouths[0].x, 0, 0],
      normals: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1.7),
    };
    freshen(sheet, mouths);
    expect(sheet.normals[2]).toBeCloseTo(0.5, 6);
    expect(sheet.normals[5]).toBe(1);
    expect(sheet.normals[8]).toBeCloseTo(1.7, 6);
  });
});
