/** What the build makes of the code: a page that can be put anywhere, and shaders that say what they said. */
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { parseAst, transformWithEsbuild } from 'vite';
import { describe, expect, it } from 'vitest';
import { bareTemplates, templates } from '../scripts/bare-shaders';
import config from '../vite.config';

const root = join(import.meta.dirname, '..');
const renderer = join(dirname(createRequire(import.meta.url).resolve('artshape-render/package.json')), 'src');
const modules = [join(root, 'src'), renderer].flatMap((dir) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts') && !f.endsWith('.test.ts'))
    .map((f) => join(dir, f)),
);

/** A template's text as a compiler of shaders reads it: no comment, one space wherever there was any, and a mark where a value is put in. */
function read(code: string, quasis: readonly { start: number; end: number }[]): string {
  const text = quasis.map(({ start, end }) => code.slice(start, end)).join('\u0000');
  let out = '';
  for (let i = 0; i < text.length;) {
    if (text.startsWith('//', i)) {
      const end = text.indexOf('\n', i);
      i = end < 0 ? text.length : end;
      out += ' ';
    } else if (text.startsWith('/*', i)) {
      // they lie one in another
      let deep = 1;
      for (i += 2; i < text.length && deep > 0;) {
        const [opens, closes] = [text.startsWith('/*', i), text.startsWith('*/', i)];
        deep += opens ? 1 : closes ? -1 : 0;
        i += opens || closes ? 2 : 1;
      }
      out += ' ';
    } else out += text[i++];
  }
  return out.replace(/\s+/g, ' ').trim();
}

describe('the build', () => {
  it('asks for everything by where it is from the page, so that the game can be put in a folder of a site', () => {
    expect(config.base).toBe('./');
  });

  it('sends every shader there is, ours and the renderer’s, saying what it said', async () => {
    let bared = 0;
    for (const file of modules) {
      const source = readFileSync(file, 'utf8');
      if (!source.includes('`')) continue;
      const { code } = await transformWithEsbuild(source, file, { target: 'esnext', sourcemap: false });
      const sent = bareTemplates(code, parseAst(code));
      if (sent === undefined) continue;
      bared++;
      const all = (of: string) => [...templates(parseAst(of))].map((t) => read(of, t.quasis!));
      expect(all(sent), file).toEqual(all(code));
    }
    expect(bared).toBeGreaterThan(20);
  });
});
