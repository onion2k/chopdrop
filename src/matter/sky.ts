/**
 * The sky: its colour by the way one looks, the stars, the moon and the sun in it, and the clouds before them all (`cloud-bank.ts`). And the haze over the land, which is
 * the same air (`air.ts`).
 */
import { OURS, oursWGSL } from '../ours';
import { swapBetween } from '../splices';
import { AIR, HAZE, OPTICAL } from './air';

/** How big the sun and the moon are drawn, as half their width in radians: twice what they are, since at that they are lost on a screen. */
const FACE = { sun: 0.0085, moon: 0.0105 };
/** The glare about the sun, over whatever cloud is there, by how much of it is to be seen: as so much of its own light close in, and further out. */
const GLARE = { near: 0.05, wide: 0.011 };

/**
 * `skAt` is where on the screen a way before the eye is, 0 to 1, and `skSeen` how much of the sun is not behind a cloud. What there is of it to be seen lights the air before the
 * clouds as well, and shines on some way through the edge of one: cut to the shape of the cloud alone the sun is a hole in the sky.
 */
const SKY = /* wgsl */ `
@group(0) @binding(1) var skyNoise: texture_2d<f32>;
@group(0) @binding(2) var skySampler: sampler;
@group(0) @binding(4) var skyClouds: texture_2d<f32>;
${oursWGSL(OURS.sky)}${AIR}
/** The stars: one to a cell of a grid laid through the sky, few of them bright. \`px\` is how much of the sky a pixel is. */
fn skStars(dir: vec3f, cells: f32, px: f32) -> f32 {
  let cell = floor(dir * cells);
  var h = fract(cell * vec3f(0.1031, 0.1030, 0.0973)); h += dot(h, h.yxz + 33.33);
  let a = fract((h.xxy + h.yzz) * h.zyx); let b = fract((h.xyz + h.zxy) * h.yzx + a.z);
  let star = normalize(cell + 0.2 + 0.6 * a);
  let off = distance(star, dir) / px;
  let twinkle = 0.85 + 0.15 * sin(ours.time * (2.0 + 5.0 * b.y) + b.z * 40.0);
  return exp(-off * off * 1.6) * (0.05 + 3.0 * pow(b.x, 9.0)) * twinkle;
}
fn skAt(way: vec3f) -> vec2f {
  let o = sky.inverse * vec4f(0.0, 0.0, 1.0, 1.0); let a = sky.inverse * vec4f(1.0, 0.0, 1.0, 1.0); let b = sky.inverse * vec4f(0.0, 1.0, 1.0, 1.0);
  let mid = o.xyz / o.w - sky.eye; let x = a.xyz / a.w - o.xyz / o.w; let y = b.xyz / b.w - o.xyz / o.w;
  return vec2f(0.5) + vec2f(0.5, -0.5) * vec2f(dot(way, cross(y, mid)), dot(way, cross(mid, x))) / dot(way, cross(x, y));
}
/** Where on the picture of the clouds a place on the screen is, both 0 to 1: it lies on its side on a screen that was turned after it was made. */
fn skLaid(uv: vec2f, whole: vec2f) -> vec2f { return select(uv, uv.yx, (sky.size.y > sky.size.x) != (whole.y > whole.x)); }
fn skSeen(whole: vec2f, texel: f32) -> f32 {
  let at = skLaid(skAt(ours.sun), whole); let out = vec2f(${FACE.sun} * 0.7 / texel) / whole;
  var sum = textureSampleLevel(skyClouds, skySampler, at, 0.0).a;
  for (var k = 0; k < 4; k++) { sum += textureSampleLevel(skyClouds, skySampler, at + out * vec2f(f32(k & 1) * 2.0 - 1.0, f32(k >> 1) * 2.0 - 1.0), 0.0).a; }
  return sum / 5.0;
}
/** The moon's face, its seas in it, lit from where the sun is. */
fn skMoon(dir: vec3f) -> vec3f {
  let across = normalize(vec3f(ours.moon.y, -ours.moon.x, 0.0)); let over = cross(across, ours.moon);
  let at = vec2f(dot(dir, across), dot(dir, over)) / ${FACE.moon};
  let r2 = dot(at, at);
  if (r2 > 1.2) { return vec3f(0.0); }
  let n = across * at.x + over * at.y - ours.moon * sqrt(max(1.0 - r2, 0.0));
  let seas = smoothstep(0.4, 0.62, textureSampleLevel(skyNoise, skySampler, at * 0.09 + vec2f(0.31, 0.74), 1.0).r);
  let day = smoothstep(-0.05, 0.35, dot(n, ours.sun));
  return vec3f(1.5, 1.55, 1.62) * ((1.0 - 0.5 * seas) * day * (1.0 - smoothstep(0.92, 1.08, sqrt(r2))));
}
`;

/** The sky's shader with all of it in, and none of the renderer's own. */
export function clouded(code: string): string {
  code = swapBetween(
    code,
    '  var colour: vec3f;\n',
    '  return vec4f(finite(colour), 1.0);',
    /* wgsl */ `  let px = length(dpdx(dir)) + 1e-6;
  colour = select(airLow(dir) + airLane(dir), airSky(dir), dir.z > 0.0015);
  if (dir.z > 0.0) {
    let whole = vec2f(textureDimensions(skyClouds));
    let clouds = textureSampleLevel(skyClouds, skySampler, clamp(skLaid(pos.xy / sky.size, whole) * whole, vec2f(0.5), whole - 0.5) / whole, 0.0);
    var beyond = colour;
    if (clouds.a > 0.01) {
      if (ours.stars > 0.0) {
        // low ones are lost in the haze
        let clear = ours.stars * smoothstep(0.0, 0.14, dir.z);
        beyond += vec3f(0.86, 0.93, 1.0) * (skStars(dir, 60.0, px) + skStars(dir.yzx, 34.0, px)) * clear;
      }
      let by = dot(dir, ours.moon);
      if (by > 0.98) {
        // it is there by day as well, a pale one, since it only adds to the sky before it
        beyond += (skMoon(dir) + vec3f(0.5, 0.6, 0.78) * (0.05 * pow(by, 900.0) * ours.dark)) * smoothstep(0.0, 0.002, dir.z);
      }
    }
    colour = beyond * clouds.a + clouds.rgb;
    let by = dot(dir, ours.sun);
    if (by > 0.94) {
      let seen = skSeen(whole, px * sky.size.x / skLaid(whole, whole).x);
      let face = acos(clamp(by, -1.0, 1.0));
      let disc = (1.0 - smoothstep(${FACE.sun} * 0.8, ${FACE.sun} + px, face)) * mix(clouds.a, seen, 0.5);
      colour += ours.disc * ((disc + seen * (${GLARE.near} * pow(by, 3000.0) + ${GLARE.wide} * pow(by, 400.0))) * smoothstep(0.0, 0.002, dir.z));
    }
  }
`,
  );
  const at = code.indexOf('@vertex fn vsMain');
  return code.slice(0, at) + SKY + code.slice(at);
}

/**
 * The haze's shader. It is the air's own sum and not a march of so many steps, since nothing in our haze is lit but by the sky: the sun's shadow in it was
 * looked for at every step, for a light that was a thousandth part of it. The sky has the air in it already. It is laid on that again where it is lowest
 * and the two are one colour, since the haze is drawn at half the size of the picture and by its edges the last of the sea had none.
 */
export function misted(code: string): string {
  code = swapBetween(
    code,
    '  let end = min(surface, far);\n',
    '  return vec4f(finite(scattered), through);',
    /* wgsl */ `  var before = airBefore(dir, end * span);
  if (z >= 1.0) { before = mix(vec4f(0.0, 0.0, 0.0, 1.0), vec4f(select(airLow(dir) + airLane(dir), airSky(dir), dir.z > 0.0015), 0.0), 1.0 - smoothstep(0.0, 0.03, dir.z)); }
  let scattered = before.rgb;
  let through = before.a;
`,
  );
  const at = code.indexOf('@fragment fn fsMain');
  return code.slice(0, at) + oursWGSL(OURS.haze) + AIR + OPTICAL + HAZE + code.slice(at);
}
