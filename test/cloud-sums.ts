/**
 * The clouds worked out headless: the shader's own lines (`cloud-bank.ts`, `matter/clouds.ts`) run as they stand, so that a rule about where a cloud is and what it is shaped like is
 * asked of what is drawn, and not of a copy of it. Only the pictures they read are made here, the broad noise by the same sum as `detail.ts` and the lumps handed in.
 */
import { runInNewContext } from 'node:vm';
import { CLOUDS_WGSL } from '../src/cloud-bank';
import { CLOUD, CLOUDS } from '../src/matter/clouds';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const fract = (x: number) => x - Math.floor(x);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const WORDS = {
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  floor: Math.floor,
  length: (v: { x: number; y: number }) => Math.hypot(v.x, v.y),
  select: (no: number, yes: number, which: boolean) => (which ? yes : no),
  clamp,
  mix,
  smoothstep: (a: number, b: number, x: number) => {
    const k = clamp((x - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  },
};

/** What stands in `code` after `from` and up to `to`. */
function between(code: string, from: string, to: string): string {
  const a = code.indexOf(from);
  const b = code.indexOf(to, a + from.length);
  if (a < 0 || b < 0) throw new Error(`the clouds' shader no longer says “${from.trim()}”`);
  return code.slice(a + from.length, b);
}
/** Lines of the shader that are sums of plain numbers, as a function of what `given` names. */
export function worked(lines: string, given: string): (...of: unknown[]) => never {
  const says = [...CLOUDS_WGSL.matchAll(/^const (\w+): f32 = ([-\d.]+);/gm)].map((m) => `const ${m[1]} = ${m[2]};`);
  return runInNewContext(`${says.join('')} (${given}) => { ${lines} }`, { ...WORDS }) as never;
}
export const wordsOf = (from: string, to: string): string => between(CLOUDS_WGSL, from, to);

/** How high and how low the shader looks for them, and how far one floor is from the next, in shares of the tallest. */
export const [FOOT, SAG] = ['FOOT', 'SAG'].map((name) => (worked(`return ${name};`, '') as () => number)());

const deepIn = worked(
  wordsOf('fn skCloud(p: vec3f, t: f32, fine: f32) -> f32 {', '\n}')
    // what is no plain number: where in the pictures it looks, and what it finds there
    .replace(/^.*let told = .*$/m, '')
    .replace(/^.*let [qr] = .*$/gm, '')
    .replace(/textureSampleLevel\([^)]*\)\.r/g, 'lump')
    .replace(/p\.xy/g, 'p'),
  'p, told, lump, fine',
) as unknown as (p: object, told: object, lump: number, fine: number) => number;

/** How deep in a cloud a place is that is `up` metres over the middling floor, over where there is so `much` of one, with its floor so far `off`, and in a lump or between two. */
export const deepAt = (up: number, much: number, off: number, lump: number, at = { x: 0, y: 0 }): number =>
  deepIn({ ...at, z: CLOUD.floor + up }, { x: much, y: off }, lump, 0);

// ---- the broad noise ----

function hash(x: number, y: number, s: number): number {
  let a = fract((x + s * 17.31) * 0.1031);
  let b = fract((y + s * 17.31) * 0.103);
  let c = fract((x + s * 17.31) * 0.0973);
  const d = a * (b + 33.33) + b * (a + 33.33) + c * (c + 33.33);
  a += d;
  b += d;
  c += d;
  return fract((a + b) * c);
}
function value(x: number, y: number, n: number, s: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const ease = (f: number) => f * f * f * (f * (f * 6 - 15) + 10);
  const [u, v] = [ease(x - i), ease(y - j)];
  const wrap = (k: number) => ((k % n) + n) % n;
  const at = (di: number, dj: number) => hash(wrap(i + di), wrap(j + dj), s);
  return mix(mix(at(0, 0), at(1, 0), u), mix(at(0, 1), at(1, 1), u), v);
}
/** A heap of it with its small detail left out, as a picture read so `soft` has it: the finest of the seven lose half of themselves at a time. */
function heap(x: number, y: number, s: number, soft: number): number {
  let sum = 0;
  let all = 0;
  for (let o = 0, share = 0.5, n = 8; o < 7; o++, share *= 0.52, n *= 2) {
    // a cell of it is so many texels wide of what is read, and is gone when it is less than two
    const kept = clamp((1024 / n) * 2 ** -soft - 1, 0, 1);
    sum += share * (kept ? mix(0.5, value(x * n, y * n, n, s + o * 3.7), kept) : 0.5);
    all += share;
  }
  return sum / all;
}
const lines = CLOUDS('PICTURE').replace(/\s+/g, ' ');
const turns = [...lines.matchAll(/mtBroad\(vec2f\(([^,]+), ([^)]+)\)( \* [\d.]+)? \+ ([\d.]+), soft\)/g)].map(
  (m) =>
    runInNewContext(`(q) => [(${m[1]})${m[3] || ''} + ${m[4]}, (${m[2]})${m[3] || ''} + ${m[4]}]`) as (
      q: object,
    ) => [number, number],
);
const told = runInNewContext(
  `(a, b) => [${/return vec2f\((.*?)\); }/.exec(lines)?.[1] ?? 'the clouds are told otherwise'}]`,
) as (a: object, b: object) => [number, number];
/** How much there is of a cloud over a place, and how far its floor is from the next, as the shader tells it. */
export function toldAt(x: number, y: number, soft: number): [number, number] {
  const q = { x: x / CLOUD.wide, y: y / CLOUD.wide };
  const [a, b] = turns.map((turn) => {
    const [u, v] = turn(q);
    return { r: heap(u, v, 81, soft), g: heap(u, v, 91, soft), b: heap(u, v, 101, soft) };
  });
  return told(a, b);
}
