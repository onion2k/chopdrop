/** Which picture of the ground's texture is what, which several shaders read by number and must all mean the same by. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DETAILS, LAYER } from '../src/detail';
import { groundMap } from '../src/ground-map';
import { theIsland } from '../src/arena';
import { watersOf } from '../src/water';

const source = (file: string) => readFileSync(join(import.meta.dirname, '../src', file), 'utf8');

describe('the ground’s close detail', () => {
  it('follows the island’s quarters in the one texture, a layer each and none left empty', () => {
    const island = theIsland();
    const quarters = groundMap(island, watersOf(island)).layers.length;
    expect(Object.values(LAYER).sort((a, b) => a - b)).toEqual(Array.from({ length: DETAILS }, (_, k) => quarters + k));
  });

  it('is where the shaders that read it by its number look for it', () => {
    /** The layer each of these reads, which is written there as a bare number. */
    const read = (file: string, what: RegExp) => [...source(file).matchAll(what)].map((m) => +m[1]);
    for (const [file, what, layer] of [['matter/water.ts', /const WAVES[^=]*= (\d+)/g, LAYER.waves]] as const) {
      const found = read(file, what);
      expect(found.length, file).toBeGreaterThan(0);
      for (const n of found) expect(n, file).toBe(layer);
    }
  });
});
