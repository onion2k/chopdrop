/**
 * What a corner of a leaf's card says of itself, in the three numbers the renderer gives a corner for its normal, which a leaf has no use for as
 * they are: which way the crown faces there, how far the corner is from the point its card grows and shrinks about, and in the third what
 * order the card goes in, how open the corner is to the sky and how light the card is. Each number is a whole one under two to the twenty-fourth, which
 * a single float holds to the last bit. `leaf-matter.ts` reads them with the lines here.
 */
export type V3 = [number, number, number];

/** How finely a corner is placed from its card's middle, in metres, and how far from it that lets it be. */
export const OFFSET_STEP = 0.02;
export const OFFSET_MOST = 127 * OFFSET_STEP;
const RANKS = 1023;

const whole = (share: number, most: number): number => Math.max(0, Math.min(most, Math.round(share * most)));

/** A way, a unit long, in 12 bits each of the two ways across a square folded out of the eight sides of a ball. */
export function packWay([x, y, z]: Readonly<V3>): number {
  const k = 1 / (Math.abs(x) + Math.abs(y) + Math.abs(z) || 1);
  let [u, v] = [x * k, y * k];
  if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)];
  return whole(u * 0.5 + 0.5, 4095) + 4096 * whole(v * 0.5 + 0.5, 4095);
}

/** An offset as it will be read again: what a corner is built from, so that a card grown from nothing begins at one point and not at four near it. */
export const stepped = (o: Readonly<V3>): V3 =>
  o.map((c) => Math.max(-127, Math.min(127, Math.round(c / OFFSET_STEP))) * OFFSET_STEP) as V3;

export function packOffset(o: Readonly<V3>): number {
  const [x, y, z] = o.map((c) => Math.max(0, Math.min(254, Math.round(c / OFFSET_STEP) + 127)));
  return x + 256 * y + 65536 * z;
}

/** The order a card goes in as a tree draws away, nought never and the most first; how open a corner is, how light its card, a half being as painted, each 0 to 1; and whether it may be let go when it is round the back. */
export const packSelf = (rank: number, open: number, light: number, backed: boolean): number =>
  whole(rank, RANKS) + 1024 * whole(open, 255) + 262144 * whole(light, 31) + (backed ? 8388608 : 0);

export const UNPACK = /* wgsl */ `
fn trWay(told: f32) -> vec3f {
  let i = u32(told);
  let p = vec2f(f32(i & 4095u), f32(i >> 12u)) / 2047.5 - 1.0;
  let z = 1.0 - abs(p.x) - abs(p.y);
  let fold = max(-z, 0.0);
  return normalize(vec3f(p.x + select(fold, -fold, p.x >= 0.0), p.y + select(fold, -fold, p.y >= 0.0), z));
}
fn trOffset(told: f32) -> vec3f {
  let i = u32(told);
  return (vec3f(f32(i & 255u), f32((i >> 8u) & 255u), f32(i >> 16u)) - 127.0) * ${OFFSET_STEP};
}
/** What order the card goes in, how open the corner is, how light the card, and whether it may be let go round the back. */
fn trSelf(told: f32) -> vec4f {
  let i = u32(told);
  return vec4f(f32(i & 1023u) / ${RANKS}.0, f32((i >> 10u) & 255u) / 255.0, f32((i >> 18u) & 31u) / 31.0, f32(i >> 23u));
}
`;
