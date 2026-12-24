/** What may know of the game's own content: the page, the game, what draws it and what a test reads it through, and nothing under them, which is handed what it needs. */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const src = join(import.meta.dirname, '../src');

it('is brought in by those alone: the shape of it, its types, by any', () => {
  const by = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts'))
    .filter((f) => /^import (?!type )[^;]*from '(\.\.?\/)+arena';/m.test(readFileSync(join(src, f), 'utf8')));
  expect(by.sort()).toEqual(['debug.ts', 'game.ts', 'main.ts', 'scene.ts']);
});
