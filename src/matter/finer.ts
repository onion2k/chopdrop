/**
 * A frame is drawn with fewer pixels than the screen has, and the picture made whole over several of them (`settled.ts`). A shader
 * judges how fine to read a picture, and how softly to draw an edge, by how far apart its own pixels are, which would give the whole picture the
 * leaves and the lettering of the smaller one. So wherever one of the scene's asks that, it is told how far apart the screen's are.
 *
 * It is done to the text of the shader, last of all, whoever's lines are in it: nobody who writes one has to know of it.
 */
import { OURS, oursWGSL } from '../ours';

/** `code` with every call of one of `names` made what `by` makes of its name and of what it is handed. */
function calls(code: string, names: RegExp, by: (name: string, given: string) => string): string {
  let out = '';
  for (;;) {
    const found = names.exec(code);
    if (!found) return out + code;
    const open = found.index + found[0].length;
    let end = open;
    for (let deep = 1; deep > 0; end++) {
      if (end >= code.length) throw new Error(`the shader’s ${found[1]} is never closed`);
      if (code[end] === '(') deep++;
      else if (code[end] === ')') deep--;
    }
    // one may be handed what another gave
    out += code.slice(0, found.index) + by(found[1], calls(code.slice(open, end - 1), names, by));
    code = code.slice(end);
  }
}

/** The shader with all it judges by its pixels judged by the screen's. */
export function finer(code: string): string {
  code = calls(code, /\b(dpdx|dpdy|fwidth|textureSample)\(/, (name, given) =>
    name === 'textureSample' ? `textureSampleBias(${given}, ours.finer)` : `(${name}(${given}) * ours.fine)`,
  );
  if (!code.includes('ours.fine') || code.includes('struct Ours')) return code;
  // the words to the browser come before all else
  const told = /^(?:\s*(?:diagnostic|enable|requires)\b[^;]*;)*/.exec(code)![0].length;
  return code.slice(0, told) + oursWGSL(OURS.scene) + code.slice(told);
}
