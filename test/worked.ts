/**
 * A function of a shader worked out headless: its own lines, read as they are written, so that a rule can be held of what the card will do and not of
 * a copy of it. It knows sums, comparisons, vectors and their parts and the calls listed here, over a body of `let`s and a `return`, and says so
 * where it is given anything else.
 */
type Value = number | number[];

const each = (a: Value, b: Value, by: (x: number, y: number) => number): Value =>
  Array.isArray(a)
    ? a.map((v, k) => by(v, Array.isArray(b) ? b[k] : b))
    : Array.isArray(b)
      ? b.map((v) => by(a, v))
      : by(a, b);
const plain = (v: Value): number => {
  if (Array.isArray(v)) throw new Error('a vector where the shader has a number');
  return v;
};
const dot = (a: Value, b: Value) => (each(a, b, (x, y) => x * y) as number[]).reduce((n, v) => n + v, 0);
const hold = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));

const CALLS: Readonly<Record<string, (...given: Value[]) => Value>> = {
  dot,
  length: (a) => Math.sqrt(dot(a, a)),
  distance: (a, b) => {
    const to = each(a, b, (x, y) => x - y);
    return Math.sqrt(dot(to, to));
  },
  min: (a, b) => each(a, b, Math.min),
  max: (a, b) => each(a, b, Math.max),
  clamp: (x, a, b) => hold(plain(x), plain(a), plain(b)),
  abs: (a) => Math.abs(plain(a)),
  sqrt: (a) => Math.sqrt(plain(a)),
  exp: (a) => Math.exp(plain(a)),
  mix: (a, b, k) =>
    each(
      a,
      each(
        each(b, a, (x, y) => x - y),
        k,
        (x, y) => x * y,
      ),
      (x, y) => x + y,
    ),
  smoothstep: (a, b, x) => {
    const k = hold((plain(x) - plain(a)) / (plain(b) - plain(a)), 0, 1);
    return k * k * (3 - 2 * k);
  },
  select: (no, yes, which) => (plain(which) ? yes : no),
  vec2f: (...parts) => parts.flat(),
  vec3f: (...parts) => parts.flat(),
  vec4f: (...parts) => parts.flat(),
};

/** A sum of the shader's worked out, by the names in it. */
export function sum(text: string, names: Readonly<Record<string, Value>>): Value {
  const words = text.match(/\d[\d.]*(?:e-?\d+)?|\w+|[-+*/(),<>.]/g) ?? [];
  let at = 0;
  const first = (): Value => {
    const word = words[at++];
    if (word === '(') return closed()[0];
    if (word === '-') return each(0, one(), (x, y) => x - y);
    if (/^\d/.test(word)) return Number(word);
    if (words[at] !== '(') {
      if (!(word in names)) throw new Error(`the shader has a “${word}” there`);
      return names[word];
    }
    at++;
    if (!(word in CALLS)) throw new Error(`the shader calls “${word}” there`);
    return CALLS[word](...closed());
  };
  const one = (): Value => {
    let v = first();
    while (words[at] === '.') {
      const parts = [...words[at + 1]].map((c) => (v as number[])['xyzw'.indexOf(c)]);
      v = parts.length > 1 ? parts : parts[0];
      at += 2;
    }
    return v;
  };
  const times = (): Value => {
    let v = one();
    while (words[at] === '*' || words[at] === '/')
      v = words[at++] === '*' ? each(v, one(), (x, y) => x * y) : each(v, one(), (x, y) => x / y);
    return v;
  };
  const plus = (): Value => {
    let v = times();
    while (words[at] === '+' || words[at] === '-')
      v = words[at++] === '+' ? each(v, times(), (x, y) => x + y) : each(v, times(), (x, y) => x - y);
    if (words[at] !== '<' && words[at] !== '>') return v;
    return (words[at++] === '<' ? plain(v) < plain(plus()) : plain(v) > plain(plus())) ? 1 : 0;
  };
  const closed = (): Value[] => {
    const out = [plus()];
    while (words[at++] === ',') out.push(plus());
    return out;
  };
  const all = plus();
  if (at < words.length) throw new Error(`the shader has “${words.slice(at).join(' ')}” left over`);
  return all;
}

/** `fn name` in `code`, as something to call: what it is given goes by the names it has there. */
export function worked(code: string, name: string): (...given: Value[]) => Value {
  const found = new RegExp(`fn ${name}\\(([^)]*)\\)[^{]*\\{([^}]*)\\}`).exec(code);
  if (!found) throw new Error(`the shader has no function “${name}”`);
  const [, takes, body] = found;
  const called = takes.split(',').map((one) => one.split(':')[0].trim());
  const lines = body
    .replace(/\/\/.*$/gm, '')
    .split(';')
    .map((line) => line.trim())
    .filter(Boolean);
  return (...given) => {
    const names: Record<string, Value> = Object.fromEntries(called.map((word, k) => [word, given[k]]));
    for (const line of lines) {
      const lets = /^let (\w+)(?:: \w+)? = ([^]*)$/.exec(line);
      if (lets) names[lets[1]] = sum(lets[2], names);
      else if (line.startsWith('return ')) return sum(line.slice(7), names);
      else throw new Error(`the shader does “${line}” there`);
    }
    throw new Error(`“${name}” gives nothing back`);
  };
}
