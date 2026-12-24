/** The reliefs, which are painted at every boot, so there is one for every number worn and none that nothing wears. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as reliefs from '../src/reliefs';

const { HULL, makeReliefs } = reliefs;
const src = join(import.meta.dirname, '../src');
const sources = readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.ts') && f !== 'reliefs.ts')
  .map((f) => readFileSync(join(src, f), 'utf8'));
const numbered = Object.entries(reliefs).filter(([, v]) => typeof v === 'number') as [string, number][];

describe('the reliefs', () => {
  const made = makeReliefs();

  it('are numbered from one with none left out, and the hull’s paint follows the last', () => {
    expect(numbered.map(([, v]) => v).sort((a, b) => a - b)).toEqual(numbered.map((_, k) => k + 1));
    expect(made).toHaveLength(HULL - 1);
  });

  it('are each worn by something', () => {
    for (const [name] of numbered)
      expect(
        sources.some((s) => new RegExp(`(relief: |, )${name}\\b|\\b${name} \\+|\\b${name}\\)`).test(s)),
        name,
      ).toBe(true);
  });

  it('meet themselves at their edges, no more steeply than they step inside', () => {
    for (const [k, relief] of made.entries()) {
      const { side, data } = relief;
      const at = (x: number, y: number) => data[4 * (y * side + x) + 2];
      let [inside, over] = [0, 0];
      for (let j = 0; j < side; j++)
        for (let i = 0; i < side; i++) {
          const step = Math.max(Math.abs(at(i, j) - at((i + 1) % side, j)), Math.abs(at(i, j) - at(i, (j + 1) % side)));
          if (i === side - 1 || j === side - 1) over = Math.max(over, step);
          else inside = Math.max(inside, step);
        }
      expect(inside, `${k + 1}`).toBeGreaterThan(0);
      expect(over, `${k + 1}`).toBeLessThanOrEqual(inside);
    }
  });
});
