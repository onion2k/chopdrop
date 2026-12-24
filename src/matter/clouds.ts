/**
 * The clouds: where they are, said once for everything they are seen in or shade, the sky, the land, the leaves, the grass and the water. They are read
 * off one broad noise, one picture of the ground's, and their floors are all at one height or near it, so that a cloud's shadow lies where the cloud over it is.
 */
import { LAYER } from '../detail';

/**
 * How high their floors are on the whole, in metres, and how much higher the tallest stand; how wide the picture of them is laid and how fast it drifts, in shares of
 * that a second; from what of it on there is a cloud, and over how much more it comes to be a whole one; and how much of the sun one takes:
 * less of a low one, which comes in under them and has a long way round.
 */
export const CLOUD = {
  floor: 850,
  tall: 900,
  wide: 5200,
  drift: [0.0014, 0.0005],
  from: 0.55,
  over: 0.07,
  takes: [0.3, 0.66],
} as const;

/** How big the picture of them is that is laid on the sky (`cloud-bank.ts`), whatever the screen's size, its long side the way the screen's is. */
export const CLOUD_PICTURE = { long: 1024, short: 576 } as const;
/** How they have drifted in a second, in the shader's words. */
export const DRIFT = `vec2f(${CLOUD.drift.join(', ')})`;

/** The words for them, where the ground's picture `picture` is read at `uv` and `level`. */
export const CLOUDS = (picture: string) => /* wgsl */ `
fn mtBroad(uv: vec2f, level: f32) -> vec4f { return ${picture}; }
/**
 * How much there is of a cloud over a place, 0 to about 1: they are where it is over ${CLOUD.from}. It is two readings of the noise laid across each other,
 * since one has rows to it, and comes round again within sight; \`soft\` is how much of its small detail is left out. Beside it, from what else the same two
 * readings hold, how far the floor there is over the rest or under them, about 0.
 */
fn mtTold(p: vec2f, t: f32, soft: f32) -> vec2f {
  let q = p / ${CLOUD.wide.toFixed(1)} + ${DRIFT} * t;
  let a = mtBroad(vec2f(0.829 * q.x - 0.559 * q.y, 0.559 * q.x + 0.829 * q.y) + 0.12, soft);
  let b = mtBroad(vec2f(0.485 * q.x + 0.875 * q.y, 0.485 * q.y - 0.875 * q.x) * 0.717 + 0.37, soft);
  return vec2f(0.5 + (a.r + b.g - 1.0) * 0.75, a.b + b.b - 1.0);
}
fn mtMuch(p: vec2f, t: f32, soft: f32) -> f32 { return mtTold(p, t, soft).x; }
fn mtCloud(p: vec2f, t: f32) -> f32 { return mtMuch(p, t, 2.0); }
/** How much of the sun gets through the clouds to a place. */
fn mtSun(w: vec3f, l: vec3f, t: f32) -> f32 {
  let p = w.xy + l.xy / max(l.z, 0.2) * (${CLOUD.floor.toFixed(1)} - w.z);
  return 1.0 - mix(${CLOUD.takes[0]}, ${CLOUD.takes[1]}, smoothstep(0.12, 0.5, l.z)) * smoothstep(${CLOUD.from}, ${(CLOUD.from + CLOUD.over).toFixed(3)}, mtCloud(p, t));
}
`;
export const GROUND_BINDINGS =
  '@group(0) @binding(10) var groundTexture: texture_2d_array<f32>;\n@group(0) @binding(11) var groundSampler: sampler;\n';
export const ON_THINGS = CLOUDS(`textureSampleLevel(groundTexture, groundSampler, uv, ${LAYER.broad}, level)`);
export const ON_SKY = CLOUDS('textureSampleLevel(skyNoise, skySampler, uv, level)');
