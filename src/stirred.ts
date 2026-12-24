/**
 * How what moves by itself says which way it went. The picture is settled by looking for each place where it was a frame ago (`settled.ts`),
 * which goes by where the camera was: a tree bowed by the rotor was looked for where it is now, and laid over itself in strokes. So a leaf
 * leaves with its colour, in the fourth number of the scene's own picture, which nothing else has a use for, how far it has gone across that
 * picture since the last. Anything that moves only as the camera does leaves the one that is always there; and so does grass, whose blades
 * are too thin and too many to be found again one by one, and are better for being laid over one another.
 */
export const STIRRED = {
  /** The furthest it can say each way, of the picture from its middle to its edge, and in how many steps: small ones for a little, and larger as it is more. */
  most: 0.1,
  steps: 86,
} as const;
const ACROSS = 2 * STIRRED.steps + 1;

/** A way gone as one whole number, two or more, and one for none. The shader says it over again. */
export function packStir(x: number, y: number): number {
  const step = (v: number) =>
    Math.sign(v) * Math.round(Math.sqrt(Math.min(1, Math.abs(v) / STIRRED.most)) * STIRRED.steps);
  return 2 + step(x) + STIRRED.steps + ACROSS * (step(y) + STIRRED.steps);
}
export function unpackStir(told: number): [number, number] {
  if (told < 1.5) return [0, 0];
  const n = Math.round(told) - 2;
  const way = (q: number) => (q * Math.abs(q) * STIRRED.most) / STIRRED.steps ** 2;
  return [way((n % ACROSS) - STIRRED.steps), way(Math.floor(n / ACROSS) - STIRRED.steps)];
}
/**
 * The most of those there are. The picture's numbers are of sixteen bits, and hold no whole one over 2048 for certain; but there are thirty
 * thousand of them less than nought, and which of those one is, counted from the least, it holds exactly.
 */
export const STIRS = ACROSS * ACROSS;
/** The first sixteen bits of a number less than nought that is not too small to be sure of. */
const FROM = 0x8400;

/**
 * `stirred(now, was)`: that number for a place that is at `now` as the lens has it, and would be at `was` if it stood where it did a frame ago; and
 * `stirKept(told)`: what is left of it in the picture.
 */
export const STIRRED_WGSL = /* wgsl */ `
fn stirred(now: vec4f, was: vec4f) -> f32 {
  let gone = now.xy / max(now.w, 1e-3) - was.xy / max(was.w, 1e-3);
  let q = sign(gone) * round(sqrt(min(abs(gone) / ${STIRRED.most}, vec2f(1.0))) * ${STIRRED.steps}.0) + ${STIRRED.steps}.0;
  return 2.0 + q.x + ${ACROSS}.0 * q.y;
}
fn stirKept(told: f32) -> f32 {
  if (told < 1.5) { return 1.0; }
  return unpack2x16float(${FROM}u + u32(told - 1.5)).x;
}
`;

/** `stirOf(kept)`: the way that says. */
export const STIR_OF_WGSL = /* wgsl */ `
fn stirOf(kept: f32) -> vec2f {
  if (kept >= 0.0) { return vec2f(0.0); }
  let n = f32(clamp(pack2x16float(vec2f(kept, 0.0)) & 0xffffu, ${FROM}u, ${FROM + STIRS - 1}u) - ${FROM}u);
  let y = floor(n / ${ACROSS}.0);
  let q = vec2f(n - y * ${ACROSS}.0, y) - ${STIRRED.steps}.0;
  return q * abs(q) * ${STIRRED.most / STIRRED.steps ** 2};
}
`;
