/**
 * The shaders sent without their comments. They are written in templates, which a minifier leaves as they are, so that what is said beside them for
 * whoever reads the code was a fourteenth of all that a player's browser fetched. It is done as the game is built, to every module that goes into it, the
 * renderer's too, since our lines are found a place in its shaders by the words round them. While working on the game nothing is taken out.
 */
import type { Plugin } from 'vite';

/** A template's text without the comments in it, each of which has to end in it; `begins` where the text is what its template begins with. */
export function bare(text: string, begins = true): string {
  let out = text;
  if (begins) out = out.replace(/^(?:[ \t]*\/\/[^\n]*\n)+/, '').replace(/^[ \t]*\/\*(?:(?!\*\/)[^])*\*\/[ \t]*\n/, '');
  return (
    out
      // over whole lines, one or several
      .replace(/\n[ \t]*\/\*(?:(?!\*\/)[^])*\*\/[ \t]*(?=\n)/g, '')
      .replace(/(?:\n[ \t]*\/\/[^\n]*)+(?=\n)/g, '')
      // and after some code, or a value
      .replace(/(^|[ \t]+)\/\/ [^\n]*(?=\n)/g, '')
  );
}

interface Node {
  type: string;
  start: number;
  end: number;
  quasis?: Node[];
}
/** Every template under `node`, whatever it is in. */
export function* templates(node: unknown): Generator<Node> {
  if (node === null || typeof node !== 'object') return;
  if (!Array.isArray(node) && (node as Node).type === 'TemplateLiteral') yield node as Node;
  for (const child of Object.values(node)) yield* templates(child);
}

/** A module's code with its templates bare, read as `tree`; nothing where there was no comment in them. */
export function bareTemplates(code: string, tree: unknown): string | undefined {
  const cuts: { start: number; end: number; text: string }[] = [];
  for (const t of templates(tree))
    t.quasis!.forEach(({ start, end }, k) => {
      const was = code.slice(start, end);
      const text = bare(was, k === 0);
      if (text !== was) cuts.push({ start, end, text });
    });
  if (cuts.length === 0) return undefined;
  // from the end, so that where the rest of them are does not move
  cuts.sort((a, b) => b.start - a.start);
  return cuts.reduce((all, { start, end, text }) => all.slice(0, start) + text + all.slice(end), code);
}

export const bareShaders = (): Plugin => ({
  name: 'bare shaders',
  apply: 'build',
  enforce: 'post',
  transform(code) {
    if (!code.includes('`')) return;
    const text = bareTemplates(code, this.parse(code));
    return text === undefined ? undefined : { code: text, map: null };
  },
});
