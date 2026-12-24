/**
 * The renderer's shaders with lines of ours in them, changed as they are handed to the browser.
 *
 * What the land, the leaves, the water and the sky are made of is more than the renderer has options for, and it is worked out in the
 * renderer's own light, haze and shadows, so it is written into its shaders and not drawn beside them. A renderer that has moved a line is a
 * renderer to be read again: every line is looked for, and one that is not there stops the game and says which it was, before the first
 * frame. Each change has a name and says by the shader's label which it is for, so that one which no shader ever answered to is known too.
 */

/** `code` with the first `from` in it made `to`; there has to be one. */
export function swap(code: string, from: string, to: string): string {
  if (!code.includes(from)) throw new Error(`the shader has no line “${from.trim().slice(0, 120)}”`);
  return code.replace(from, () => to);
}

/** `code` with every `from` in it made `to`, of which there have to be `times`. */
export function swapAll(code: string, from: string, to: string, times: number): string {
  const parts = code.split(from);
  if (parts.length - 1 !== times)
    throw new Error(`the shader has “${from.trim().slice(0, 120)}” ${parts.length - 1} times and not ${times}`);
  return parts.join(to);
}

/** `code` with what stands between the first `from` and the next `to` after it made `by`, both of them left. */
export function swapBetween(code: string, from: string, to: string, by: string): string {
  const a = code.indexOf(from);
  const b = code.indexOf(to, a + from.length);
  if (a < 0 || b < 0)
    throw new Error(`the shader has nothing from “${from.trim().slice(0, 80)}” to “${to.trim().slice(0, 80)}”`);
  return code.slice(0, a + from.length) + by + code.slice(b);
}

/** One change: what it is called, the labels of the shaders it is for, and the change. */
export interface Splice {
  readonly name: string;
  readonly on: RegExp;
  readonly cut: (code: string, label: string) => string;
}

export class Splices {
  /** The names of those that have met a shader. */
  private readonly met = new Set<string>();

  constructor(private readonly list: readonly Splice[]) {
    const names = new Set(list.map((s) => s.name));
    if (names.size < list.length) throw new Error('two splices have one name');
  }

  /** The shader called `label` with every change for it made, in the order of the list. */
  through(code: string, label: string): string {
    for (const { name, on, cut } of this.list) {
      if (!on.test(label)) continue;
      try {
        code = cut(code, label);
      } catch (err) {
        throw new Error(`${name}, in ${label}: ${err instanceof Error ? err.message : String(err)}`);
      }
      this.met.add(name);
    }
    return code;
  }

  /** The names of those no shader has answered to yet: none, once the renderer has asked for all it draws with. */
  get missed(): string[] {
    return this.list.filter((s) => !this.met.has(s.name)).map((s) => s.name);
  }
}
