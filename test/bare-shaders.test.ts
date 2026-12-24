/** What the build leaves out of the shaders: their comments and nothing else, wherever they are written. */
import { parseAst } from 'vite';
import { describe, expect, it } from 'vitest';
import { bare, bareTemplates } from '../scripts/bare-shaders';

describe('the shaders as they are sent to a player', () => {
  it('have no comments: neither a line of one, nor one after some code, nor one over several lines', () => {
    expect(bare('  let a = 1.0;\n  // what a is\n  // and why\n  let b = a;\n')).toBe('  let a = 1.0;\n  let b = a;\n');
    expect(bare('  let a = 1.0; // what a is\n  let b = a;\n')).toBe('  let a = 1.0;\n  let b = a;\n');
    expect(bare('/** What\n * it is. */\nfn a() {}\n  /* and this */\nfn b() {}\n')).toBe('fn a() {}\nfn b() {}\n');
    expect(bare('// at the top\nfn a() {}')).toBe('fn a() {}');
  });

  it('are otherwise as they were written, to the space', () => {
    for (const as of [
      'let a = b / c;\n    let d = 4.0 / /* half */ 2.0;\n',
      'https://example.test/a b\n',
      'a /b/ c\n\n\nd',
    ])
      expect(bare(as)).toBe(as);
  });

  it('keep a comment that a value is put into, and the end of the line that one is put before', () => {
    expect(bare('  // so many: ')).toBe('  // so many: ');
    expect(bare(' of them /* and\n')).toBe(' of them /* and\n');
    expect(bare('// after a value\nlet b = 1.0;\n', false)).toBe('\nlet b = 1.0;\n');
  });

  it('are found in a module by its templates, and nothing outside of them is touched', () => {
    const code = "const n = 2; // two\nconst s = `a\n// b\n${n}// c\nd ${`e\n  // f\ng`}`;\nconst t = '\\n// h\\n';\n";
    const tree = parseAst(code);
    expect(bareTemplates(code, tree)).toBe(
      "const n = 2; // two\nconst s = `a\n${n}\nd ${`e\ng`}`;\nconst t = '\\n// h\\n';\n",
    );
    expect(bareTemplates('const a = `b`;', parseAst('const a = `b`;'))).toBe(undefined);
  });
});
