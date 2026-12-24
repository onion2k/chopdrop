/** What is taken from inside the renderer is there: read in its own words, since it cannot be made without a GPU. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { WITHIN, WITHIN_LATER, within } from '../src/within';

const source = readFileSync(
  createRequire(import.meta.url)
    .resolve('artshape-render/package.json')
    .replace('package.json', 'src/game/renderer.ts'),
  'utf8',
);

it.each([...WITHIN, ...WITHIN_LATER])('finds “%s” among what the renderer keeps', (name) => {
  expect(source).toMatch(new RegExp(`^  private (?:readonly )?${name}\\b`, 'm'));
});

it('says which it was that has gone', () => {
  const renderer = Object.fromEntries(WITHIN.filter((n) => n !== 'depth').map((n) => [n, null]));
  expect(() => within(renderer as never)).toThrow('“depth”');
});
