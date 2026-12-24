/**
 * The ground's close detail, painted by the GPU as the page loads: a tile each of grass, a wood's litter, rock, gravel and sand, of turf as it
 * looks from the air, and of the waves and the broad noise that the water, the clouds and the land all read. They lie in the ground's own
 * texture after its four quarters, in the order of `LAYER`, and `matter/land.ts` lays them under the island's picture.
 *
 * A tile is first worked out as a height and a shade, and then a second pass takes its slopes from the heights beside, and darkens its shade in
 * whatever lies lower than what is round it. Working out each neighbour afresh cost five times the painting, and left the hollows as light as
 * the tops, which is most of why the stone looked like cloth.
 */
import { MipBlitter } from 'artshape-render/game/mips';

/** Which picture of the ground's texture is what, counting from nought as a shader does: the island's four quarters are before these. */
export const LAYER = {
  grass: 4,
  litter: 5,
  /**
   * Beds of unlike hardness lying nearly level, split by joints into blocks, all of it weathered. The blocks are broken into faces, each a plane of its own
   * height and lean with its edges struck off, the highest showing, so that they meet in steps and not in grooves.
   */
  rock: 6,
  /** What comes off a cliff and lies on a slope: earth and grit, with broken stone of every size in it, thick in some places and next to none in others. */
  gravel: 7,
  /** Ripples that fork and fade, and a grain. */
  sand: 8,
  /**
   * The water's: its slope, how white a froth on it is, and the sun gathered by it on what is under, all from the same few dozen waves; and the broad noise that
   * is the clouds as well, four heaps of it, each its own, three broad and one fine. Other shaders read these two by these numbers.
   */
  waves: 9,
  broad: 10,
  /**
   * Hill grass from the air, where no stem of it can be told: tussocks a stride across, some gone to straw, with the dark between them; rushes in wetter hollows;
   * and the sward between them grazed short, which each tussock lies in and is not laid on. What the shade says is how far from dark rush it is to dead grass.
   */
  turf: 11,
  /** What each place is of, as `ground-map.ts` paints it. */
  kinds: 12,
  /**
   * A cliff as a whole, a hundred metres of it and more, upright as it stands: buttresses with chimneys between them that fork and pinch out, through
   * eleven beds of stone no two alike in thickness, some in clean slabs, paler, and some broken to blocks. What sets a mountain's size is that the rough and
   * the smooth of it lie side by side.
   */
  face: 13,
} as const;
/** How many pictures there are past the quarters. */
export const DETAILS = Object.keys(LAYER).length;

/** What each tile is, is said of its `LAYER`, and not in here: this goes to the player as it stands. */
const WGSL = /* wgsl */ `
struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@group(0) @binding(0) var<uniform> which: vec4f;
@vertex fn vsMain(@builtin(vertex_index) v: u32) -> Out {
  let p = vec2f(f32((v << 1u) & 2u), f32(v & 2u));
  var o: Out; o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(p.x, 1.0 - p.y); return o;
}
fn hash3(p: vec2f, s: f32) -> vec3f {
  var q = fract(vec3f(p.xyx + s * 17.31) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}
fn wrap2(c: vec2f, n: vec2f) -> vec2f { return c - floor(c / n) * n; }
fn wrap(c: vec2f, n: f32) -> vec2f { return wrap2(c, vec2f(n)); }
/** Value noise that comes round every n cells. */
fn vnoise(p: vec2f, n: f32, s: f32) -> f32 { return vnoise2(p, vec2f(n), s); }
fn vnoise2(p: vec2f, n: vec2f, s: f32) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = hash3(wrap2(i, n), s).x; let b = hash3(wrap2(i + vec2f(1.0, 0.0), n), s).x;
  let c = hash3(wrap2(i + vec2f(0.0, 1.0), n), s).x; let d = hash3(wrap2(i + vec2f(1.0, 1.0), n), s).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn fbm(uv: vec2f, n: f32, oct: i32, s: f32) -> f32 {
  var sum = 0.0; var amp = 0.5; var m = n; var tot = 0.0;
  for (var o = 0; o < oct; o++) { sum += amp * vnoise(uv * m, m, s + f32(o) * 3.7); tot += amp; amp *= 0.52; m *= 2.0; }
  return sum / tot;
}
fn ridged(uv: vec2f, n: f32, oct: i32, s: f32) -> f32 { return ridged2(uv, vec2f(n), oct, s); }
fn ridged2(uv: vec2f, n: vec2f, oct: i32, s: f32) -> f32 {
  var sum = 0.0; var amp = 0.5; var m = n; var tot = 0.0; var carry = 1.0;
  for (var o = 0; o < oct; o++) {
    var r = 1.0 - abs(vnoise2(uv * m, m, s + f32(o) * 5.1) * 2.0 - 1.0); r = r * r;
    sum += amp * r * carry; tot += amp; carry = clamp(r * 1.6, 0.0, 1.0); amp *= 0.55; m *= 2.0;
  }
  return sum / tot;
}
/** The nearest and second nearest of one jittered point a cell: distances, and the nearest's own number. */
fn cells(uv: vec2f, n: f32, jitter: f32, s: f32) -> vec4f {
  let p = uv * n; let i = floor(p); let f = fract(p);
  var d1 = 9.0; var d2 = 9.0; var id = vec2f(0.0);
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let g = vec2f(f32(x), f32(y)); let h = hash3(wrap(i + g, n), s);
    let r = g + 0.5 + (h.xy - 0.5) * jitter - f; let d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = vec2f(h.z, h.x); } else if (d < d2) { d2 = d; }
  } }
  return vec4f(sqrt(d1), sqrt(d2), id);
}
/** One thing a cell: the height there, and the number of the thing on top. kind 0 is a blade, 1 a leaf, 2 a stone. */
fn strewn(uv: vec2f, n: f32, long: f32, wide: f32, kind: i32, s: f32, turn: f32, swing: f32) -> vec3f {
  let p = uv * n; let i = floor(p); let f = fract(p);
  var top = -1.0; var id = 0.0; var along = 0.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let g = vec2f(f32(x), f32(y)); let c = wrap(i + g, n);
    let h = hash3(c, s); let k = hash3(c, s + 9.1);
    let a = turn + (h.z - 0.5) * swing; let dir = vec2f(cos(a), sin(a));
    let r = f - (g + 0.5 + (h.xy - 0.5) * 0.95);
    let l = long * (0.6 + 0.8 * k.x); let w = wide * (0.7 + 0.6 * k.y);
    let u = dot(r, dir) / l; let bend = (k.z - 0.5) * 0.7 * u * u * l;
    let v = (dot(r, vec2f(-dir.y, dir.x)) + bend) / w;
    var z = -1.0;
    if (kind == 0) { let t = clamp(u + 0.5, 0.0, 1.0); let half = 1.0 - t * 0.85; if (abs(u) < 0.5 && abs(v) < half) { z = 0.25 + 0.55 * t + 0.2 * (1.0 - abs(v) / half); } }
    if (kind == 1) { let half = sqrt(max(0.0, 1.0 - 4.0 * u * u)) * (1.0 - 0.5 * (u + 0.5)); if (abs(u) < 0.5 && abs(v) < half) { z = 0.55 + 0.25 * abs(v) / max(half, 0.05) - 0.12 * step(abs(v), 0.08) + 0.2 * u; } }
    if (kind == 2) { let q = u * u * 4.0 + v * v; if (q < 1.0) { z = 0.3 + 0.7 * sqrt(1.0 - q); } }
    z = select(z, z * 0.75 + 0.25 * k.y, z > 0.0);
    if (z > top) { top = z; id = k.x; along = u + 0.5; }
  } }
  return vec3f(max(top, 0.0), id, along);
}
/** The height in x, the shade in y. */
fn grass(uv: vec2f) -> vec2f {
  let clump = fbm(uv, 5.0, 4, 1.0); let way = (fbm(uv, 3.0, 2, 7.0) - 0.5) * 9.0;
  let a = strewn(uv, 46.0, 1.9, 0.13, 0, 2.0, way, 4.4);
  let b = strewn(uv + 0.37, 64.0, 1.8, 0.14, 0, 3.0, way + 1.3, 6.28);
  let c = strewn(uv + 0.71, 30.0, 1.7, 0.09, 0, 4.0, way + 0.6, 3.6);
  let bed = 0.16 * fbm(uv, 24.0, 4, 11.0);
  var h = bed; var id = 0.25;
  if (b.x > 0.0 && b.x * 0.62 > h) { h = b.x * 0.62; id = 0.2 + 0.5 * b.y; }
  if (a.x > 0.0 && a.x * 0.85 > h) { h = a.x * 0.85; id = 0.3 + 0.6 * a.y; }
  if (c.x > 0.0 && c.x > h) { h = c.x; id = 0.45 + 0.55 * c.y; }
  h = h * (0.55 + 0.7 * clump);
  return vec2f(h, clamp(0.18 + 0.75 * h * (0.45 + id) + 0.25 * (clump - 0.5), 0.0, 1.0));
}
fn litter(uv: vec2f) -> vec2f {
  let a = strewn(uv, 40.0, 1.25, 0.34, 1, 21.0, 0.0, 6.28);
  let b = strewn(uv + 0.43, 58.0, 1.2, 0.36, 1, 22.0, 0.0, 6.28);
  let t = strewn(uv + 0.13, 9.0, 1.9, 0.035, 0, 23.0, 0.0, 6.28);
  let t2 = strewn(uv + 0.63, 14.0, 1.8, 0.03, 0, 24.0, 0.0, 6.28);
  let s = strewn(uv + 0.27, 17.0, 0.42, 0.18, 2, 25.0, 0.0, 6.28);
  let mould = fbm(uv, 20.0, 5, 26.0); let lie = fbm(uv, 6.0, 3, 27.0);
  var h = 0.3 * mould; var shade = 0.22 + 0.35 * mould;
  if (b.x > 0.0 && lie > 0.4) { h = max(h, 0.2 + 0.32 * b.x); shade = mix(shade, 0.25 + 0.55 * b.y, 0.85); }
  if (a.x > 0.0 && lie > 0.46) { h = max(h, 0.3 + 0.35 * a.x); shade = mix(shade, 0.3 + 0.7 * a.y, 0.9); }
  if (s.x > 0.0 && s.y > 0.55) { h = max(h, 0.7 * s.x); shade = 0.55 + 0.25 * s.y; }
  if (t2.x > 0.0) { h = max(h, 0.62); shade = 0.3; }
  if (t.x > 0.0) { h = max(h, 0.8); shade = 0.42; }
  return vec2f(h, shade);
}
fn facets(uv: vec2f, n: vec2f, s: f32, tilt: f32) -> vec2f {
  let p = uv * n; let i = floor(p); let f = fract(p);
  var top = -9.0; var id = 0.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let g = vec2f(f32(x), f32(y)); let c = i + g; let w = c - floor(c / n) * n;
    let h = hash3(w, s); let k = hash3(w, s + 4.7);
    let r = f - (g + 0.5 + (h.xy - 0.5) * 0.9);
    let a = h.z * 3.14159; let q = abs(vec2f(r.x * cos(a) + r.y * sin(a), r.y * cos(a) - r.x * sin(a)));
    let out = max(q.x, q.y * (0.7 + 0.6 * k.x)) + 0.25 * min(q.x, q.y);
    let z = k.x * 0.85 + dot(r, (k.yz - 0.5) * tilt) - 1.25 * max(out - 0.3, 0.0) - 0.16 * dot(r, r);
    if (z > top) { top = z; id = h.z; }
  } }
  return vec2f(top, id);
}
fn rock(uv0: vec2f) -> vec2f {
  let w1 = vec2f(fbm(uv0, 3.0, 4, 31.0), fbm(uv0, 3.0, 4, 32.0)) - 0.5;
  let w2 = vec2f(fbm(uv0, 11.0, 4, 51.0), fbm(uv0, 11.0, 4, 52.0)) - 0.5;
  let uv = uv0 + w1 * vec2f(0.16, 0.2) + w2 * 0.045;
  // the beds
  let s = uv.y * 7.0; let bed = floor(s); let f = fract(s);
  let b0 = hash3(vec2f(bed - floor(bed / 7.0) * 7.0, 3.0), 53.0); let up = bed + 1.0; let b1 = hash3(vec2f(up - floor(up / 7.0) * 7.0, 3.0), 53.0);
  let ledge = mix(b0.x, b1.x, smoothstep(0.8, 1.0, f)) + 0.14 * (1.0 - f) * smoothstep(0.0, 0.07, f);
  // blocks in a bed, wider than they are high, and the smaller faces on them
  let big = facets(uv, vec2f(5.0, 7.0), 54.0, 1.1);
  let mid = facets(uv + w2 * 0.03, vec2f(13.0, 19.0), 55.0, 1.3);
  let small = facets(uv0 + w2 * 0.05, vec2f(37.0, 47.0), 56.0, 1.4);
  let chip = facets(uv0 + w2 * 0.02, vec2f(83.0, 101.0), 59.0, 1.4);
  let worn = fbm(uv0, 4.0, 5, 57.0); let broken = smoothstep(0.36, 0.62, worn);
  let rough = fbm(uv0, 30.0, 5, 36.0); let rg = ridged(uv + w2 * 0.05, 6.0, 6, 37.0);
  var h = 0.28 * ledge + 0.3 * big.x + mix(0.08, 0.24, broken) * mid.x + mix(0.02, 0.085, broken) * small.x + mix(0.006, 0.026, broken) * chip.x + 0.13 * rg + 0.1 * (rough - 0.5) + 0.09;
  // splits, that come and go
  let split = ridged(uv0 + w1 * vec2f(0.5, 0.12), 3.0, 3, 58.0);
  h -= 0.16 * smoothstep(0.83, 0.95, split) * broken;
  // one colour near enough: paler where a face has come away lately, and stained in small
  let stain = fbm(uv0, 9.0, 6, 38.0); let grain = fbm(uv0, 180.0, 2, 39.0);
  let shade = 0.52 + 0.34 * (stain - 0.5) + 0.24 * (rough - 0.5) + 0.3 * (grain - 0.5) + 0.1 * (b0.y - 0.5) * smoothstep(0.0, 0.1, f) + 0.1 * (small.y - 0.5) * broken + 0.1 * (mid.y - 0.5) * broken;
  return vec2f(clamp(h, 0.0, 1.0), clamp(shade, 0.0, 1.0));
}
fn face(uv0: vec2f) -> vec2f {
  let w1 = vec2f(fbm(uv0, 4.0, 4, 141.0), fbm(uv0, 4.0, 4, 142.0)) - 0.5;
  let w2 = vec2f(fbm(uv0, 19.0, 4, 143.0), fbm(uv0, 19.0, 4, 144.0)) - 0.5;
  let uv = uv0 + w1 * vec2f(0.12, 0.08) + w2 * 0.028;
  let great = facets(uv, vec2f(5.0, 2.0), 147.0, 0.9);
  let mid = facets(uv + w2 * 0.03, vec2f(12.0, 5.0), 148.0, 1.1);
  // the bed it is in, and how far from the edge of that
  let up = uv.y * 11.0 + 0.55 * (mid.y - 0.5) + 0.3 * (w2.x + w2.y); var d1 = 9.0; var d2 = 9.0; var own = vec3f(0.0);
  for (var k = -2; k <= 2; k++) {
    let c = floor(up) + f32(k); let b = hash3(vec2f(c - floor(c / 11.0) * 11.0, 5.0), 145.0);
    let d = abs(up - (c + 0.5 + (b.x - 0.5) * 1.1));
    if (d < d1) { d2 = d1; d1 = d; own = b.zxy; } else if (d < d2) { d2 = d; }
  }
  let bedded = smoothstep(0.0, 0.3, d2 - d1 - 0.1 * w2.y);
  let broken = smoothstep(0.36, 0.64, (own.x - 0.5) * 0.6 * bedded + 0.5 + 1.5 * (fbm(uv0, 5.0, 4, 146.0) - 0.5));
  let block = facets(uv + w2 * 0.03, vec2f(29.0, 23.0), 150.0, 1.3);
  let small = facets(uv0 + w2 * 0.05, vec2f(67.0, 61.0), 151.0, 1.4);
  let chip = facets(uv0 + w2 * 0.02, vec2f(149.0, 163.0), 152.0, 1.4);
  let rough = fbm(uv0, 45.0, 5, 153.0);
  let chimney = ridged2(uv + w2 * 0.02, vec2f(5.0, 1.0), 3, 154.0);
  var h = 0.12 + 0.36 * great.x + 0.2 * mid.x + 0.09 * (own.y - 0.5) * bedded;
  h += mix(0.03, 0.085, broken) * block.x + mix(0.008, 0.036, broken) * small.x + mix(0.002, 0.012, broken) * chip.x + 0.05 * (rough - 0.5);
  h -= 0.2 * smoothstep(0.62, 0.95, chimney);
  let stain = fbm(uv0, 9.0, 6, 155.0);
  let grain = fbm(uv0, 200.0, 2, 157.0);
  var shade = 0.5 + 0.2 * (own.z - 0.5) * bedded + 0.4 * (stain - 0.5) + 0.3 * (rough - 0.5) + 0.2 * (grain - 0.5);
  shade += (0.1 * (block.y - 0.5) + 0.1 * (small.y - 0.5)) * broken + 0.08 * (mid.y - 0.5) - 0.22 * smoothstep(0.6, 0.9, chimney);
  return vec2f(clamp(h, 0.0, 1.0), clamp(shade, 0.0, 1.0));
}
/** One a cell at most, for those whose own number is under \`share\`. */
fn stones(uv: vec2f, n: f32, size: f32, share: f32, s: f32, ragged: vec2f) -> vec2f {
  let p = uv * n; let i = floor(p); let f = fract(p);
  var top = 0.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2f(f32(x), f32(y)); let c = wrap(i + g, n); let h = hash3(c, s); let k = hash3(c, s + 9.1);
    if (k.z > share) { continue; }
    let big = 0.45 + 0.75 * k.x * k.x;
    let r = (f - (g + 0.5 + (h.xy - 0.5) * 0.9) + ragged) / (size * big) * vec2f(1.0, 0.85 + 0.5 * fract(k.z * 13.7));
    // the furthest out of six sides, each turned and set off by its own amount
    var out = 0.0;
    for (var e = 0; e < 6; e++) {
      let o = hash3(vec2f(f32(e), k.y * 91.0), s + k.x);
      let a = (f32(e) + 0.75 * o.x) * 1.0472 + h.z * 6.28;
      out = max(out, dot(r, vec2f(cos(a), sin(a))) * (0.9 + 0.75 * o.y));
    }
    if (out < 1.0) {
      let t = (min(1.0 - out, 0.3) * 2.3 + 0.28 + dot(r, k.xy - 0.5) * 0.7) * big;
      if (t > top) { top = t; id = h.z; }
    }
  } }
  return vec2f(top, id);
}
fn gravel(uv: vec2f) -> vec2f {
  let bed = fbm(uv, 9.0, 6, 41.0); let grit = fbm(uv, 110.0, 3, 42.0); let lie = smoothstep(0.3, 0.72, fbm(uv, 4.0, 5, 46.0));
  let w = vec2f(fbm(uv, 48.0, 3, 48.0), fbm(uv, 48.0, 3, 49.0)) - 0.5;
  let a = stones(uv, 11.0, 0.42, 0.06 + 0.4 * lie, 43.0, w * 0.16); let b = stones(uv, 27.0, 0.46, 0.15 + 0.6 * lie, 44.0, w * 0.26);
  let c = stones(uv, 61.0, 0.5, 0.25 + 0.65 * lie, 45.0, w * 0.5); let d = stones(uv + 0.31, 127.0, 0.52, 0.4 + 0.5 * lie, 47.0, vec2f(0.0));
  let earth = 0.2 * bed + 0.07 * grit;
  var h = earth; var shade = 0.36 + 0.34 * (bed - 0.5) + 0.34 * (grit - 0.5);
  if (d.x * 0.09 + 0.08 > h) { h = d.x * 0.09 + 0.08; shade = 0.38 + 0.3 * d.y; }
  if (c.x > 0.0 && c.x * 0.2 + 0.06 > h) { h = c.x * 0.2 + 0.06; shade = 0.4 + 0.34 * c.y; }
  if (b.x > 0.0 && b.x * 0.42 + 0.03 > h) { h = b.x * 0.42 + 0.03; shade = 0.42 + 0.34 * b.y + 0.2 * (grit - 0.5); }
  if (a.x > 0.0 && a.x * 0.85 > h) { h = a.x * 0.85; shade = 0.46 + 0.28 * a.y + 0.3 * (grit - 0.5); }
  return vec2f(clamp(h, 0.0, 1.0), clamp(shade, 0.0, 1.0));
}
fn tufts(uv: vec2f, n: f32, size: f32, share: f32, s: f32, ragged: f32) -> vec2f {
  let p = uv * n; let i = floor(p); let f = fract(p);
  var top = 0.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let g = vec2f(f32(x), f32(y)); let c = wrap(i + g, n); let h = hash3(c, s);
    if (h.z > share) { continue; }
    let k = hash3(c, s + 9.1);
    let r = (f - (g + 0.5 + (h.xy - 0.5) * 0.9)) * vec2f(1.0, 0.75 + 0.5 * k.z); let d = length(r) / (size * (0.55 + 0.7 * k.x)) + ragged;
    let z = (1.0 - d * d) * (0.55 + 0.45 * k.x);
    if (z > top) { top = z; id = k.y; }
  } }
  return vec2f(top, id);
}
fn turf(uv: vec2f) -> vec2f {
  let lie = fbm(uv, 7.0, 5, 121.0); let grain = fbm(uv, 90.0, 4, 122.0); let nap = fbm(uv, 31.0, 4, 131.0);
  let ragged = (fbm(uv, 70.0, 4, 129.0) - 0.5) * 2.2;
  let wild = smoothstep(0.4, 0.62, fbm(uv, 5.0, 4, 128.0)); let wet = smoothstep(0.52, 0.68, fbm(uv, 4.0, 5, 127.0));
  let warp = (vec2f(fbm(uv, 23.0, 3, 123.0), fbm(uv, 23.0, 3, 124.0)) - 0.5) * 0.05;
  let t = tufts(uv + warp, 41.0, 0.56, 0.1 + 0.6 * wild, 125.0, ragged * 0.6);
  let u = tufts(uv + warp, 97.0, 0.6, 0.15 + 0.6 * wild, 126.0, ragged);
  let r = tufts(uv + warp * 1.5, 31.0, 0.55, wet * 0.8, 130.0, ragged * 0.7);
  var h = 0.2 * lie + 0.2 * nap + 0.16 * grain;
  var shade = 0.47 + 0.34 * (lie - 0.5) + 0.5 * (nap - 0.5) + 0.85 * (grain - 0.5);
  h += 0.1 * u.x; shade += smoothstep(0.0, 0.7, u.x) * (0.34 * u.y - 0.13);
  h += 0.24 * t.x; shade += smoothstep(0.0, 0.7, t.x) * (0.5 * t.y * t.y - 0.12);
  h += 0.34 * r.x; shade = mix(shade, 0.2 + 0.7 * (grain - 0.5) + 0.12 * r.y, smoothstep(0.0, 0.4, r.x) * 0.85);
  return vec2f(clamp(h, 0.0, 1.0), clamp(shade, 0.0, 1.0));
}
fn sand(uv: vec2f) -> vec2f {
  let w = fbm(uv, 4.0, 4, 61.0); let w2 = fbm(uv, 9.0, 3, 62.0); let lie = smoothstep(0.35, 0.65, fbm(uv, 3.0, 3, 63.0));
  let r = 0.5 + 0.5 * sin((uv.x * 26.0 + uv.y * 8.0 + (w - 0.5) * 9.0 + (w2 - 0.5) * 3.0) * 6.2831853);
  let grain = fbm(uv, 160.0, 2, 64.0); let lump = fbm(uv, 14.0, 5, 65.0);
  let bits = strewn(uv + 0.2, 34.0, 0.3, 0.12, 2, 66.0, 0.0, 6.28);
  var h = 0.3 + 0.3 * lump + 0.16 * r * lie + 0.05 * grain; var shade = 0.45 + 0.3 * (lump - 0.5) + 0.25 * (grain - 0.5) + 0.08 * (r - 0.5) * lie;
  if (bits.x > 0.0 && bits.y > 0.86) { h += 0.12 * bits.x; shade = 0.2 + 0.5 * fract(bits.y * 40.0); }
  return vec2f(clamp(h, 0.0, 1.0), clamp(shade, 0.0, 1.0));
}
fn water(uv: vec2f) -> vec4f {
  var g = vec2f(0.0); var xx = 0.0; var yy = 0.0; var xy = 0.0;
  for (var i = 0; i < 64; i++) {
    let r = hash3(vec2f(f32(i), 1.0), 71.0);
    let size = 2.5 + 21.0 * pow(f32(i) / 63.0, 1.2); let a = f32(i) * 2.39996 + r.x * 0.9;
    let k = round(vec2f(cos(a), sin(a)) * size); let l = max(length(k), 1.0);
    let ph = dot(k, uv) * 6.2831853 + r.y * 6.2831853; let amp = 1.0 / pow(l, 1.25) * (0.6 + 0.8 * r.z) * (0.45 + 0.55 * abs(cos(a - 0.6)));
    let c = cos(ph); let sn = sin(ph);
    g += k * amp * c; xx -= k.x * k.x * amp * sn; yy -= k.y * k.y * amp * sn; xy -= k.x * k.y * amp * sn;
  }
  let d = 0.0135; let det = (1.0 + d * xx) * (1.0 + d * yy) - d * d * xy * xy;
  let light = clamp(0.26 / (abs(det) + 0.12) - 0.2, 0.0, 1.0);
  let q = uv + (vec2f(fbm(uv, 6.0, 3, 72.0), fbm(uv, 6.0, 3, 73.0)) - 0.5) * 0.09;
  let c1 = cells(q, 11.0, 0.95, 74.0); let c2 = cells(q + 0.13, 27.0, 0.95, 75.0); let c3 = cells(q, 61.0, 0.95, 76.0);
  let lace = 0.42 * (1.0 - smoothstep(0.0, 0.42, c1.y - c1.x)) + 0.33 * (1.0 - smoothstep(0.0, 0.5, c2.y - c2.x)) + 0.25 * (1.0 - smoothstep(0.0, 0.6, c3.y - c3.x));
  let froth = clamp(0.62 * lace + 0.62 * fbm(uv, 7.0, 5, 77.0) - 0.08, 0.0, 1.0);
  return vec4f(clamp(g * 0.075, vec2f(-1.0), vec2f(1.0)) * 0.5 + 0.5, froth, light);
}
fn broad(uv: vec2f) -> vec4f { return vec4f(fbm(uv, 8.0, 7, 81.0), fbm(uv, 8.0, 7, 91.0), fbm(uv, 8.0, 7, 101.0), fbm(uv, 32.0, 5, 111.0)); }
/** The layers that are a height and a shade. */
@fragment fn heights(in: Out) -> @location(0) vec4f {
  var o = vec2f(0.0);
  switch i32(which.x + 0.5) {
    case 4: { o = grass(in.uv); }
    case 5: { o = litter(in.uv); }
    case 6: { o = rock(in.uv); }
    case 7: { o = gravel(in.uv); }
    case 8: { o = sand(in.uv); }
    case 13: { o = face(in.uv); }
    default: { o = turf(in.uv); }
  }
  return vec4f(o, 0.0, 1.0);
}
/** And those that are four numbers of their own. */
@fragment fn whole(in: Out) -> @location(0) vec4f {
  if (which.x > 9.5) { return broad(in.uv); }
  return water(in.uv);
}
`;

const SLOPES = /* wgsl */ `
@group(0) @binding(0) var<uniform> which: vec4f;
@group(0) @binding(1) var heights: texture_2d<f32>;
@vertex fn vsMain(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
fn at(p: vec2i) -> vec2f { return textureLoad(heights, p & vec2i(i32(which.y) - 1), 0).xy; }
@fragment fn slopes(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let c = at(p);
  let r = at(p + vec2i(1, 0)).x - at(p - vec2i(1, 0)).x;
  let u = at(p + vec2i(0, 1)).x - at(p - vec2i(0, 1)).x;
  let g = vec2f(-r, -u) * which.y * 0.5 * which.z;
  // how much lower it lies than what is round it, near and farther off, in the tile's own depth
  var low = 0.0;
  for (var k = 0; k < 24; k++) {
    let a = f32(k) * 2.39996; let far = 1.5 + 0.055 * f32(k * k);
    low += clamp((at(p + vec2i(round(vec2f(cos(a), sin(a)) * far))).x - c.x) * which.z * which.y / far, -0.7, 1.6);
  }
  return vec4f(g / sqrt(dot(g, g) + 1.0) * 0.5 + 0.5, c.x, clamp(c.y * (1.0 - which.w * clamp(low / 24.0, -0.35, 0.75)), 0.0, 1.0));
}
`;

/** How tall each layer's highest stands against the width of its tile, and how much its hollows are darkened. Those with neither are four numbers of their own. */
const BAKED: readonly (readonly [layer: number, depth: number, dark: number])[] = [
  [LAYER.grass, 0.016, 0.5],
  [LAYER.litter, 0.016, 0.7],
  [LAYER.rock, 0.1, 1.1],
  [LAYER.gravel, 0.024, 0.9],
  [LAYER.sand, 0.014, 0.5],
  [LAYER.waves, 0, 0],
  [LAYER.broad, 0, 0],
  [LAYER.turf, 0.02, 0.5],
  [LAYER.face, 0.17, 1],
];

export class Details {
  /** When all it paints with is compiled, which it is while the island is built. */
  readonly ready: Promise<this>;
  private pipelines: GPURenderPipeline[] = [];

  constructor(private readonly device: GPUDevice) {
    const painted = device.createShaderModule({ label: 'ground detail', code: WGSL });
    const sloped = device.createShaderModule({ label: 'ground slopes', code: SLOPES });
    const made = (module: GPUShaderModule, entryPoint: string, format: GPUTextureFormat) =>
      device.createRenderPipelineAsync({
        label: `ground ${entryPoint}`,
        layout: 'auto',
        vertex: { module, entryPoint: 'vsMain' },
        fragment: { module, entryPoint, targets: [{ format }] },
      });
    this.ready = Promise.all([
      made(painted, 'heights', 'rg16float'),
      made(painted, 'whole', 'rgba8unorm'),
      made(sloped, 'slopes', 'rgba8unorm'),
    ]).then((all) => {
      this.pipelines = all;
      return this;
    });
  }

  /**
   * All of them painted into the ground's `texture`, which has its quarters already, and `kinds`, four bytes a texel, laid beside them. The sky has no
   * hold on the ground's pictures, so the broad noise is copied to `sky`, a texture of its own.
   */
  bake(texture: GPUTexture, kinds?: Uint8ClampedArray<ArrayBuffer>, sky?: GPUTexture): void {
    const { device } = this;
    const [heights, whole, slopes] = this.pipelines;
    const side = texture.width;
    const room = device.createTexture({
      label: 'ground heights',
      size: [side, side],
      format: 'rg16float',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    const roomView = room.createView();
    const apart = device.limits.minUniformBufferOffsetAlignment;
    const numbers = device.createBuffer({
      label: 'ground detail',
      size: apart * BAKED.length,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const encoder = device.createCommandEncoder({ label: 'ground detail' });
    BAKED.forEach(([layer, depth, dark], k) => {
      device.queue.writeBuffer(numbers, apart * k, new Float32Array([layer, side, depth, dark]));
      const pass = (pipeline: GPURenderPipeline, view: GPUTextureView, reads: boolean) => {
        const drawn = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] });
        const entries: GPUBindGroupEntry[] = [
          { binding: 0, resource: { buffer: numbers, offset: apart * k, size: 16 } },
        ];
        if (reads) entries.push({ binding: 1, resource: roomView });
        drawn.setPipeline(pipeline);
        drawn.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries }));
        drawn.draw(3);
        drawn.end();
      };
      const into = texture.createView({
        dimension: '2d',
        baseMipLevel: 0,
        mipLevelCount: 1,
        baseArrayLayer: layer,
        arrayLayerCount: 1,
      });
      if (!depth) return pass(whole, into, false);
      pass(heights, roomView, false);
      pass(slopes, into, true);
    });
    device.queue.submit([encoder.finish()]);
    if (kinds)
      device.queue.writeTexture({ texture, origin: [0, 0, LAYER.kinds] }, kinds, { bytesPerRow: 4 * side }, [
        side,
        side,
      ]);
    new MipBlitter(device).generate(texture, texture.depthOrArrayLayers, texture.mipLevelCount);
    if (sky) {
      const copy = device.createCommandEncoder();
      for (let level = 0; level < sky.mipLevelCount; level++)
        copy.copyTextureToTexture(
          { texture, origin: [0, 0, LAYER.broad], mipLevel: level },
          { texture: sky, mipLevel: level },
          [side >> level, side >> level],
        );
      device.queue.submit([copy.finish()]);
    }
    room.destroy();
    numbers.destroy();
  }
}
