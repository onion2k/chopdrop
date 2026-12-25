/**
 * The picture, settled over several frames. Each frame is drawn with one sample a pixel, the lens moved by a part of one, and
 * laid over what the last few showed of the same places, so that an edge, a leaf or a blade of grass comes to be drawn with
 * eight samples or more for the price of one. Four samples a pixel cost twice the frame with leaves and grass in it, whose
 * every edge is drawn again for each, and still left what is finer than a pixel to flicker.
 *
 * And since every frame falls somewhere else, fewer pixels need be drawn than the screen has: what is kept is kept at the screen's
 * own size, and each of the drawn counts in it by how near to the middle of the screen's pixel it fell. A frame drawn at seven tenths each
 * way is half the pixels, and after some ten of them the picture is the one all of the pixels would have given.
 *
 * What the last picture showed of a place is found by where the place was in it: by the depth of each pixel and by where the
 * camera was, and, on the helicopter, which flies along with the camera, by where that was too. A tree that is blown about
 * says itself how far it went (`stirred.ts`). What else moves, grass, the water or a flame, is told by the colours round about: the past is kept only as far as it is like the present there. With each
 * pixel is kept how much has been laid on it, so that ground just come out from behind something is not one raw dot of the frame but as
 * much of an average as there is, and whether it was the helicopter's, so that none of it is left on the ground it has passed over.
 *
 * While nothing at all changes, a game held behind its panel or stopped by a test, the past is of no more use: the frames are counted
 * up by themselves into the one true mean of so many, which takes the picture's place as it comes to be the better of the two, and then
 * nothing more is drawn. So a still picture is the finest there is, costs next to nothing, and is the same whatever went before it.
 *
 * What must not be averaged, the rotor turning, is laid over the picture as it is shown and is never kept (`Over`).
 */
import { STIR_OF_WGSL } from './stirred';
import { HELICOPTER } from './helicopter';
import { times, undo, wide, type Wide } from './wide';

/** The renderer, as far as this has to do with it. Its depth is its own, and is read here because the frame is over when it is wanted. */
export interface Drawn {
  readonly camera: Lens;
}
/** The camera, whose lens is moved by a part of a pixel for each frame and put back. */
export interface Lens {
  shift: [number, number];
  position: ArrayLike<number>;
  readonly view: Float32Array;
  readonly projection: Float32Array;
  readonly viewProjection: Float32Array;
  update(): void;
}

/**
 * What is laid over the picture as it is shown, and never kept in it. Its words are a struct `Over` of `floats` numbers, in fours, and a function
 * `laidOver(seen: vec3f, at: vec2f, over: Over) -> vec3f` of a place on the screen, −1 to 1 each way, that may ask `openTo(at, z)`: how much
 * of the pixel there is seen past the depth z, 0 to 1.
 */
export interface Over {
  readonly wgsl: string;
  readonly floats: number;
  /** Its numbers for this frame, seen through `lens`, on the helicopter whose own frame is `craft`. */
  write(into: Float32Array, at: number, lens: Lens, craft: ArrayLike<number>): void;
}

/** How the picture is settled. */
export const SETTLE = {
  /** How many frames with nothing changed are counted into the still picture, each at a place of its own in the pixel, and then no more are drawn. */
  rest: 32,
  /** How much is kept of what was laid down before, in samples: on the helicopter, whose glass is a scatter of whole pixels that takes so many to even out; where the picture stands; and where it goes by at `fast` pixels a frame or more, where the past is less sure. */
  carried: 32,
  still: 14,
  moving: 6,
  fast: 24,
  /** How sharply a sample counts by how far from the pixel's middle it fell, in the screen's pixels; and how, in the drawn ones, where there is nothing yet to lay it on. */
  tight: 3.2,
  loose: 1.1,
  /** How unlike the colours round it a past one may be, in their own spread, and how much of the way back to that it is taken each frame where the picture stands. */
  like: 1.1,
  pulled: 0.4,
  /**
   * How much of its edge is put back to the picture as shown, the most it may be changed by, and how far past the lightest and the darkest of
   * those next to it, against how far apart they are: where it stands, and where it goes by at the second of `goes` pixels a frame or more, since
   * less is kept there and it has been read from between its pixels more often, and flown fast the whole island was soft and sharpened as it stopped.
   */
  crisp: [0.55, 1.3],
  /** And how much of that where the past has just been let go of, and nothing is lost by being laid down: it is one frame's own steps that were brought out there. */
  once: 0.15,
  most: [0.08, 0.2],
  over: [0.12, 0.4],
  goes: [2, 16],
  /**
   * How far apart, in pixels a frame, what stands next to each other goes by where the past is let go of: the leaves of a tree flown over, each found
   * a little out, were laid over one another in strokes; and how far a thing goes by itself where it is, which is said only so nearly. The nearer of
   * the two has its past, which nothing came out from behind of: it is let go of only where what is drawn is `behind` by so much, as a share of how far off
   * the nearer is, or every post and rail that went by had a saw's teeth.
   */
  apart: [0.5, 2],
  behind: [0.02, 0.1],
  stirs: [2, 8],
  /** The picture is drawn afresh where the camera has gone this far in a frame, in metres: it has been put somewhere else. */
  cut: 12,
} as const;

/** The box the helicopter is in, in its own frame: whatever is drawn there moves with it. Its foot is `footAt`. */
const CRAFT = { min: [-7.2, -1.9], max: [2.6, 1.9, 3.5] } as const;

/**
 * And where in that frame its rotor is, whose blades are seen while it idles, and turn: within so far of the mast, and between so much under its
 * hub, the lower the further out by `droop`, as a blade at rest hangs, and so much over. What stands still round the mast is all lower.
 */
export const SPUN = { reach: 4.5, under: 0.135, droop: 0.044, over: 0.2 } as const;

/**
 * Where the foot of the helicopter's box is, `height` metres off the ground: under its skids once there is room, or their edges crawl, and over
 * them as it stands, or the ground would be thought to fly.
 */
export const footAt = (height: number): number => Math.max(-0.05, 0.12 - Math.max(0, height - 0.02));

/** How far to each side of its middle what hangs under the helicopter may be, in metres: a bucket's rim, or a crate's corner. */
const HUNG = 1.3;

/** Where what hangs under the helicopter would go with nothing swinging, from that one's own frame, `craft`: with it, and turned as it is, but straight down however it leans. */
export function level(out: Wide, craft: ArrayLike<number>): void {
  const along = Math.hypot(craft[0], craft[1]) || 1;
  out.fill(0);
  out[0] = out[5] = craft[0] / along;
  out[1] = craft[1] / along;
  out[4] = -out[1];
  out[10] = out[15] = 1;
  for (let k = 12; k < 15; k++) out[k] = craft[k];
}

/** The n-th number of a run that fills nought to one evenly, by the powers of `base`. */
function evenly(n: number, base: number): number {
  let at = 0;
  for (let share = 1 / base, k = n; k > 0; k = Math.floor(k / base), share /= base) at += (k % base) * share;
  return at;
}
const placeX = (n: number): number => evenly(n + 1, 2) - 0.5;
const placeY = (n: number): number => evenly(n + 1, 3) - 0.5;
/** Where in a pixel the n-th frame of a run is drawn, from its middle, in pixels as they are drawn. */
export const placeAt = (n: number): [number, number] => [placeX(n), placeY(n)];

/** How much a sample counts whose distance from the pixel's middle, in the screen's pixels, is the root of `d2`. The shader says it over again. */
export const weightAt = (d2: number): number => Math.exp(-SETTLE.tight * d2);

/**
 * How much a drawn pixel counts, along one side, in the range of the colours round a place that is `d` of them from its middle. The three that are
 * within reach change by one as the place goes from over one to over the next, and the one let go counts for nothing by then: or the
 * range jumps there, and what goes by fast is drawn in blocks as big as the drawn pixels. The shader says it over again.
 */
export const aboutAt = (d: number): number => Math.max(0, 1 - (d * d) / 2.25);

/** How much further off a place at the depth `z` is than one at `near`, as a share: what the shader goes by to tell which side of an edge it is on. */
export const furtherAt = (z: number, near: number): number => (1 - near) / Math.max(1 - z, 1e-7) - 1;

/**
 * A number for what the first `count` of `held` hold, by which a list written over with what it held already is told from one that has changed.
 */
export function sumOf(held: ArrayLike<number>, count: number): number {
  let sum = 1;
  // kept small, so that the least of what each adds is not lost off the end of it
  for (let k = 0; k < count; k++) sum = (sum * 1.6180339887 + held[k]) % 1048573;
  return sum;
}

/** Where in its run a frame is, by which the lens is moved and all that is drawn as a scatter is scattered: so that the same steps give the same picture. */
export class Run {
  /** The frames drawn with something moving since the last cut, and those with nothing changed since the last of them. */
  private moved = 0;
  still = 0;
  /** Whether this one has no past. */
  fresh = true;
  private wanted = true;

  /** The next frame is not the last one moved a little. */
  cut(): void {
    this.wanted = true;
    this.still = 0;
  }

  /** The next frame, with something moved or changed since the last, or nothing. The first after a cut is drawn as if something had. */
  next(changed: boolean): void {
    this.fresh = this.wanted;
    if (this.wanted) this.moved = 0;
    this.wanted = false;
    if (changed || this.fresh) {
      this.moved++;
      this.still = 0;
    } else this.still = Math.min(this.still + 1, SETTLE.rest + 1);
  }

  /** Which place in the pixel it is drawn at. */
  get at(): number {
    return this.still > 0 ? Math.min(this.still, SETTLE.rest) - 1 : (this.moved - 1) % SETTLE.rest;
  }
  /** And where in a run of its own its scatter is, 0 to 1. */
  get phase(): number {
    return ((this.still > 0 ? this.still : this.moved) * 0.618033988749895) % 1;
  }
  /** Whether it is the last of those the still picture is made of, and whether that is made and there is nothing to draw. */
  get last(): boolean {
    return this.still === SETTLE.rest;
  }
  get resting(): boolean {
    return this.still > SETTLE.rest;
  }
}

const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);

const WGSL = (over: Over) => /* wgsl */ `
${over.wgsl}
struct Settle {
  // from a pixel's place and depth in this frame: to its place in it as if the lens had not been moved; to its place in the last; to the
  // helicopter's own frame; and from there to its place in the last frame
  now: mat4x4f, last: mat4x4f, craft: mat4x4f, carried: mat4x4f,
  // the same two of what hangs under it, along the line it hangs by
  hung: mat4x4f, hungLast: mat4x4f,
  low: vec4f, high: vec4f,
  // how far the rotor has turned since, as its cosine and its sine; how high its hub is; and how far down whatever hangs under its skids reaches
  spun: vec4f,
  // how many pixels are drawn, and how many are shown; and where in a pixel this frame was drawn
  drawn: vec2f, shown: vec2f, at: vec2f,
  // one if there is a past at all
  told: f32,
  // the still picture as far as it has got: how many frames it is the mean of, none while it is not being made or once it is whole; and how
  // much what went before it still counts
  frames: f32, before: f32,
  over: Over,
};
@group(0) @binding(0) var<uniform> s: Settle;
@group(0) @binding(1) var fresh: texture_2d<f32>;
@group(0) @binding(2) var depth: texture_depth_2d;
@group(0) @binding(3) var past: texture_2d<f32>;
@group(0) @binding(4) var resting: texture_2d<f32>;
@group(0) @binding(5) var smooth1: sampler;
@group(0) @binding(6) var nearer: sampler_comparison;
// the frame as light, of which only the fourth number is read: how far what is there went by itself
@group(0) @binding(7) var light: texture_2d<f32>;

@vertex fn vsMain(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
${STIR_OF_WGSL}
fn split(c: vec3f) -> vec3f { return vec3f(dot(c, vec3f(0.25, 0.5, 0.25)), dot(c, vec3f(0.5, 0.0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25))); }
fn joined(c: vec3f) -> vec3f { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }

/** The nearest thing drawn about a place, whose edge goes with it and not with what is behind: where it is in the frame, how deep the furthest there is, whether it is the helicopter, or hangs under that, and where on it it was in the last frame, how much further off the furthest there is, as a share, and how far it went by itself; and how much further off than it what is drawn at the place itself is, as a share. */
struct Thing { here: vec4f, deep: f32, on: bool, hung: bool, body: vec3f, past: f32, went: vec2f, over: f32 };
fn thingAt(p: vec2f) -> Thing {
  let q = vec2i(floor(p - s.at)); let most = vec2i(s.drawn) - 1;
  var near = clamp(q, vec2i(0), most); let own = textureLoad(depth, near, 0); var z = own; var deep = own;
  for (var k = 0; k < 4; k++) {
    let o = clamp(q + vec2i(select(-1, 1, (k & 1) == 1), select(-1, 1, k > 1)), vec2i(0), most); let d = textureLoad(depth, o, 0);
    if (d < z) { z = d; near = o; }
    deep = max(deep, d);
  }
  let uv = (vec2f(near) + 0.5) / s.drawn;
  var o: Thing;
  o.here = vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, z, 1.0);
  o.deep = deep;
  o.past = (1.0 - z) / max(1.0 - deep, 1e-7) - 1.0;
  o.over = (1.0 - z) / max(1.0 - own, 1e-7) - 1.0;
  let c = s.craft * o.here; let body = c.xyz / c.w;
  o.on = z < 1.0 && all(body > s.low.xyz) && all(body < s.high.xyz);
  o.body = body;
  let h = s.hung * o.here; let under = h.xyz / h.w;
  if (!o.on && z < 1.0 && under.z < 0.0 && under.z > -s.spun.w && max(abs(under.x), abs(under.y)) < ${f(HUNG)}) { o.on = true; o.hung = true; o.body = under; }
  // a blade is looked for as far back as the rotor has turned, or it was found nowhere and drawn anew each frame, in one raw sample a pixel
  let out = length(body.xy); let up = body.z - s.spun.z;
  if (z < 1.0 && out < ${f(SPUN.reach)} && up > -${f(SPUN.under)} - out * ${f(SPUN.droop)} && up < ${f(SPUN.over)}) {
    o.on = true;
    o.body = vec3f(body.x * s.spun.x + body.y * s.spun.y, body.y * s.spun.x - body.x * s.spun.y, body.z);
  }
  o.went = select(stirOf(textureLoad(light, near, 0).a), vec2f(0.0), o.on);
  return o;
}

/** The colours drawn about a place: this place's own, each counted by how near to it it was drawn, and by how much in all; an easier average of them; and their middle and their spread. */
struct Round { own: vec3f, weight: f32, easy: vec3f, middle: vec3f, spread: vec3f };
fn roundAt(p: vec2f) -> Round {
  let q = floor(p - s.at); let most = vec2i(s.drawn) - 1; let off = q + 0.5 + s.at - p;
  // how sharply a sample counts by where it fell, for each of the drawn pixels it is off by, squared
  let k = s.shown / s.drawn; let sharp = ${f(SETTLE.tight)} * k * k;
  var o: Round; var square = vec3f(0.0); var easy = 0.0; var about = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = split(textureLoad(fresh, clamp(vec2i(q) + vec2i(x, y), vec2i(0), most), 0).rgb);
    let d = off + vec2f(f32(x), f32(y)); let m = max(1.0 - d * d / 2.25, vec2f(0.0)); let near = m.x * m.y;
    o.middle += c * near; square += c * c * near; about += near;
    let w = exp(-dot(d * d, sharp)); o.own += c * w; o.weight += w;
    let e = exp(-dot(d, d) * ${f(SETTLE.loose)}); o.easy += c * e; easy += e;
  } }
  o.own /= o.weight; o.easy /= easy;
  o.middle /= about;
  o.spread = sqrt(max(square / about - o.middle * o.middle, vec3f(0.0)));
  return o;
}

/**
 * How far a place is behind the helicopter's glass, which is drawn as a scatter of whole pixels, near and far side by side. Too few frames fall near
 * the middle of any one of the screen's to even that out, but any nine together have as many of each as there should be: so there it is
 * the easier average that is laid down, and nowhere else, or the lines and the rivets of its skin would go.
 */
fn paneAt(thing: Thing) -> f32 { return select(0.0, smoothstep(0.01, 0.03, thing.past), thing.on); }

/** The past at a place between its pixels, by the four either side each way, so that it is not blurred a little more each frame. */
fn sharply(uv: vec2f) -> vec3f {
  let p = uv * s.shown; let c = floor(p - 0.5) + 0.5; let f = p - c;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f); let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2; let t0 = (c - 1.0) / s.shown; let t3 = (c + 2.0) / s.shown; let t12 = (c + w2 / w12) / s.shown;
  var sum = textureSampleLevel(past, smooth1, t12, 0.0).rgb * w12.x * w12.y; var all = w12.x * w12.y;
  sum += textureSampleLevel(past, smooth1, vec2f(t12.x, t0.y), 0.0).rgb * w12.x * w0.y; all += w12.x * w0.y;
  sum += textureSampleLevel(past, smooth1, vec2f(t0.x, t12.y), 0.0).rgb * w0.x * w12.y; all += w0.x * w12.y;
  sum += textureSampleLevel(past, smooth1, vec2f(t3.x, t12.y), 0.0).rgb * w3.x * w12.y; all += w3.x * w12.y;
  sum += textureSampleLevel(past, smooth1, vec2f(t12.x, t3.y), 0.0).rgb * w12.x * w3.y; all += w12.x * w3.y;
  return max(sum / all, vec3f(0.0));
}

/**
 * How many samples a place is the mean of, to an eighth of one, and how fast it goes by, in seven steps, which is what is left over
 * of that: as one number that sixteen bits hold to the last.
 */
fn told(n: f32, by: f32) -> f32 {
  return floor(min(n, 31.5) * 8.0 + 0.5) / 8.0 + floor(smoothstep(${f(SETTLE.goes[0])}, ${f(SETTLE.goes[1])}, by) * 7.0 + 0.5) / 64.0;
}

/** This frame laid over the past. With the colour is kept what told() says of it, under nought on the helicopter. */
@fragment fn lay(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = pos.xy * s.drawn / s.shown;
  let thing = thingAt(p);
  let a = s.now * thing.here;
  var b = s.last * thing.here; if (thing.on) { b = s.carried * vec4f(thing.body, 1.0); if (thing.hung) { b = s.hungLast * vec4f(thing.body, 1.0); } }
  let went = (b.xy / b.w - a.xy / a.w - thing.went) * vec2f(0.5, -0.5);
  let was = pos.xy / s.shown + went;
  let by = length(went * s.shown);
  let most = mix(select(${f(SETTLE.still)}, ${f(SETTLE.carried)}, thing.on), ${f(SETTLE.moving)}, smoothstep(0.0, ${f(SETTLE.fast)}, by));
  // what is behind it goes by at another rate, and where that is by much there is little there of what was a frame ago
  let c = s.last * vec4f(thing.here.xy, thing.deep, 1.0);
  let apart = select(length((c.xy / c.w - b.xy / b.w) * 0.5 * s.shown), 0.0, thing.on);
  let gone = max(smoothstep(${f(SETTLE.stirs[0])}, ${f(SETTLE.stirs[1])}, length(thing.went * 0.5 * s.shown)), smoothstep(${f(SETTLE.apart[0])}, ${f(SETTLE.apart[1])}, apart) * smoothstep(${f(SETTLE.behind[0])}, ${f(SETTLE.behind[1])}, thing.over));
  var n = 0.0;
  if (s.told > 0.5 && b.w > 0.0 && all(was > vec2f(0.0)) && all(was < vec2f(1.0))) {
    let kept = textureLoad(past, vec2i(was * s.shown), 0).a;
    n = min(abs(kept), most) * (1.0 - gone);
    // what was behind the helicopter was not seen, and what is the helicopter now may not have been
    if ((kept < 0.0) != thing.on) { n = min(n, 1.5); }
  }
  let now = roundAt(p);
  if (n <= 0.0) { return vec4f(joined(now.easy), select(1.0, -1.0, thing.on) * max(told(now.weight * 0.5, by), 0.125)); }
  var before = split(sharply(was));
  let off = abs(before - now.middle) / (now.spread * ${f(SETTLE.like)} + 0.004);
  let far = max(off.x, max(off.y, off.z));
  // a little unlike, where the picture stands, may be no more than how the samples fell; far off, or in a picture going by, it is something else
  if (far > 1.0) {
    let sure = max(smoothstep(0.3, 3.0, by), smoothstep(1.5, 3.0, far));
    before = mix(before, now.middle + (before - now.middle) / far, mix(${f(SETTLE.pulled)}, 1.0, sure));
    n = mix(n, min(n, 2.0), smoothstep(1.2, 3.0, far));
  }
  let all = told(min(n + now.weight, most), by);
  // where there is little to lay it on it is an average of what is round it, and not one raw sample
  var own = mix(now.easy, now.own, smoothstep(2.0, 7.0, n));
  own = mix(own, now.easy, paneAt(thing));
  return vec4f(joined(mix(before, own, now.weight / (n + now.weight))), select(all, -all, thing.on));
}

/** This frame by itself, as much of it as fell here, for the mean of so many. */
@fragment fn count(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = pos.xy * s.drawn / s.shown; let now = roundAt(p);
  return vec4f(joined(mix(now.own, now.easy, paneAt(thingAt(p)))) * now.weight, now.weight);
}
/** The still picture, once it is whole, as the past for whatever comes next. */
@fragment fn whole(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let sum = textureLoad(resting, vec2i(pos.xy), 0);
  return vec4f(sum.rgb / sum.a, select(1.0, -1.0, thingAt(pos.xy * s.drawn / s.shown).on) * ${f(SETTLE.still)});
}

/** The picture as it stands: what is kept, and as much of the still one as there is; and of how many samples, under nought on the helicopter. */
fn keptAt(q: vec2i) -> vec4f {
  let p = clamp(q, vec2i(0), vec2i(s.shown) - 1);
  let old = textureLoad(past, p, 0);
  if (s.frames < 0.5) { return old; }
  let sum = textureLoad(resting, p, 0) * s.frames; let n = abs(old.a) * s.before;
  return vec4f((sum.rgb + old.rgb * n) / (sum.a + n), select(1.0, -1.0, old.a < 0.0) * (sum.a + n));
}
fn openTo(at: vec2f, z: f32) -> f32 {
  let p = (at * vec2f(0.5, -0.5) + 0.5) * s.drawn - s.at;
  var open = 0.0;
  for (var k = 0; k < 4; k++) { open += textureSampleCompareLevel(depth, nearer, (p + vec2f(select(-0.4, 0.4, (k & 1) == 1), select(-0.4, 0.4, k > 1))) / s.drawn, z); }
  return open * 0.25;
}
@fragment fn show(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let q = vec2i(pos.xy);
  let own = keptAt(q);
  // what is lost of its edge by being laid down so many times is put back, by as much as it stands out from what is kept round it: from what is
  // kept and not from the frame, whose own dots it would put back with it
  let a = keptAt(q + vec2i(1, 0)).rgb; let b = keptAt(q - vec2i(1, 0)).rgb; let c = keptAt(q + vec2i(0, 1)).rgb; let d = keptAt(q - vec2i(0, 1)).rgb;
  let edge = own.rgb - (a + b + c + d) * 0.25;
  // the faster it goes by the more, and as it comes to rest no more than where it stands
  let goes = fract(abs(textureLoad(past, q, 0).a) * 8.0) * 8.0 / 7.0 * s.before;
  let least = min(min(a, b), min(c, d)); let greatest = max(max(a, b), max(c, d)); let give = (greatest - least) * mix(${f(SETTLE.over[0])}, ${f(SETTLE.over[1])}, goes);
  let crisp = mix(${f(SETTLE.crisp[0])}, ${f(SETTLE.crisp[1])}, goes) * max(smoothstep(0.5, 4.0, abs(own.a)), goes * ${f(SETTLE.once)}); let most = vec3f(mix(${f(SETTLE.most[0])}, ${f(SETTLE.most[1])}, goes));
  // but no further than the lightest and the darkest there: a dot is not made more of one, nor an edge given a rim
  var seen = clamp(own.rgb + clamp(edge * crisp, -most, most), min(least - give, own.rgb), max(greatest + give, own.rgb));
  seen = laidOver(max(seen, vec3f(0.0)), pos.xy / s.shown * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), s.over);
  // the picture has fewer colours than the past is kept in, and a dusk sky would be drawn in bands
  let grain = fract(52.9829189 * fract(dot(pos.xy, vec2f(0.06711056, 0.00583715)))) - 0.5;
  return vec4f(seen + grain / 255.0, 1.0);
}
`;

/** Where in the numbers handed over each lies, and how many there are before those of what is laid over. */
const AT = {
  now: 0,
  last: 16,
  craft: 32,
  carried: 48,
  hung: 64,
  hungLast: 80,
  low: 96,
  high: 100,
  spun: 104,
  drawn: 108,
  shown: 110,
  at: 112,
  told: 114,
};
const FLOATS = 120;
const KEPT: GPUTextureFormat = 'rgba16float';
const NAMED = { label: 'settled' };

/** What a pass is told, made once and pointed at another texture for each frame. */
interface Onto extends GPURenderPassDescriptor {
  colorAttachments: [GPURenderPassColorAttachment];
}
const onto = (label: string): Onto => ({
  label,
  colorAttachments: [{ view: null as unknown as GPUTextureView, loadOp: 'clear', storeOp: 'store' }],
});

export class Settled {
  /** Every shader of it in. */
  readonly ready: Promise<void>;
  readonly run = new Run();
  private pipes: Record<'lay' | 'count' | 'whole' | 'show', GPURenderPipeline> | null = null;
  private readonly layout: GPUBindGroupLayout;
  private readonly buffer: GPUBuffer;
  private readonly sampler: GPUSampler;
  private readonly nearer: GPUSampler;
  private readonly data: Float32Array<ArrayBuffer>;
  private readonly passes = { lay: onto('settled lay'), count: onto('settled count'), whole: onto('settled whole'), show: onto('settled show') }; // prettier-ignore
  private readonly mixed = { r: 1, g: 1, b: 1, a: 1 };
  private readonly done: GPUCommandBuffer[] = [];
  /** The frame as drawn, and the two the picture is kept in by turns, each with the group that reads it as the past, and the other as the still picture where that is wanted. */
  private fresh: GPUTexture | null = null;
  private freshView: GPUTextureView | null = null;
  private kept: GPUTexture[] = [];
  private views: GPUTextureView[] = [];
  private alone: GPUBindGroup[] = [];
  private both: GPUBindGroup[] = [];
  private depth: GPUTexture | null = null;
  private light: GPUTexture | null = null;
  /** Which of the two was written last. */
  private into = 0;
  private width = 0;
  private height = 0;
  private readonly moved = wide();
  private readonly now = wide();
  private readonly last = wide();
  private readonly craftWas = wide();
  private rotorWas = 0;
  private readonly hung = wide();
  private readonly hungWas = wide();
  private readonly back = wide();
  private readonly some = wide();
  private readonly more = wide();
  private readonly eye = [0, 0, 0];

  constructor(
    private readonly device: GPUDevice,
    private readonly format: GPUTextureFormat,
    private readonly over: Over,
  ) {
    this.data = new Float32Array(FLOATS + over.floats);
    const F = GPUShaderStage.FRAGMENT;
    const picture = (binding: number, sampleType: GPUTextureSampleType) => ({ binding, visibility: F, texture: { sampleType } }); // prettier-ignore
    this.layout = device.createBindGroupLayout({
      label: 'settled',
      entries: [
        { binding: 0, visibility: F, buffer: { type: 'uniform' } },
        picture(1, 'float'),
        picture(2, 'depth'),
        picture(3, 'float'),
        picture(4, 'float'),
        { binding: 5, visibility: F, sampler: {} },
        { binding: 6, visibility: F, sampler: { type: 'comparison' } },
        picture(7, 'unfilterable-float'),
      ],
    });
    this.buffer = device.createBuffer({
      label: 'settled',
      size: this.data.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.sampler = device.createSampler({ label: 'settled', magFilter: 'linear', minFilter: 'linear' });
    this.nearer = device.createSampler({ label: 'settled depth', magFilter: 'linear', minFilter: 'linear', compare: 'less-equal' }); // prettier-ignore
    const module = device.createShaderModule({ label: 'settled', code: WGSL(over) });
    const layout = device.createPipelineLayout({ label: 'settled', bindGroupLayouts: [this.layout] });
    const pipe = (entryPoint: string, to: GPUColorTargetState) =>
      device.createRenderPipelineAsync({
        label: `settled ${entryPoint}`,
        layout,
        vertex: { module, entryPoint: 'vsMain' },
        fragment: { module, entryPoint, targets: [to] },
      });
    // each still frame is laid on by its share of them all
    const mean: GPUBlendComponent = { operation: 'add', srcFactor: 'constant', dstFactor: 'one-minus-constant' };
    this.ready = Promise.all([
      pipe('lay', { format: KEPT }),
      pipe('count', { format: KEPT, blend: { color: mean, alpha: mean } }),
      pipe('whole', { format: KEPT }),
      pipe('show', { format }),
    ]).then(([lay, count, whole, show]) => {
      this.pipes = { lay, count, whole, show };
    });
  }

  /** The past forgotten: what is drawn next is not what was drawn last moved a little. */
  forget(): void {
    this.run.cut();
  }

  /** The textures for a frame as large as `light` and its `depth`, shown `width` by `height`, made again only when any of that is another. */
  private fit(light: GPUTexture, depth: GPUTexture, width: number, height: number): void {
    if (light === this.light && depth === this.depth && width === this.width && height === this.height) return;
    this.light = light;
    this.depth = depth;
    this.width = width;
    this.height = height;
    this.fresh?.destroy();
    for (const t of this.kept) t.destroy();
    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    const { device } = this;
    this.fresh = device.createTexture({ label: 'settled fresh', size: [depth.width, depth.height], format: this.format, usage }); // prettier-ignore
    const fresh = (this.freshView = this.fresh.createView());
    const deep = depth.createView();
    const lit = light.createView();
    this.kept = [0, 1].map(() => device.createTexture({ label: 'settled past', size: [width, height], format: KEPT, usage })); // prettier-ignore
    const views = (this.views = this.kept.map((t) => t.createView()));
    const group = (past: GPUTextureView, resting: GPUTextureView) =>
      device.createBindGroup({
        label: 'settled',
        layout: this.layout,
        entries: [
          { binding: 0, resource: { buffer: this.buffer } },
          { binding: 1, resource: fresh },
          { binding: 2, resource: deep },
          { binding: 3, resource: past },
          { binding: 4, resource: resting },
          { binding: 5, resource: this.sampler },
          { binding: 6, resource: this.nearer },
          { binding: 7, resource: lit },
        ],
      });
    this.alone = views.map((view) => group(view, view));
    this.both = views.map((view, k) => group(view, views[1 - k]));
    this.run.cut();
  }

  /**
   * Which frame of its run the next is, told before anything is written for it: whether anything has `changed` that it is drawn from. Whether the
   * camera, seen through `lens`, and the helicopter, whose own frame is `craft`, have moved is found here; `light` and `depth` are the
   * renderer's, as large as it draws now, and `width` and `height` the screen's.
   */
  next(
    changed: boolean,
    lens: Lens,
    craft: ArrayLike<number>,
    light: GPUTexture,
    depth: GPUTexture,
    width: number,
    height: number,
  ): void {
    // prettier-ignore
    this.fit(light, depth, width, height);
    const { now, last, eye, run } = this;
    const { position: p } = lens;
    times(now, lens.projection, lens.view);
    if (Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]) > SETTLE.cut) run.cut();
    let same = !changed;
    for (let k = 0; k < 16 && same; k++) same = now[k] === last[k] && craft[k] === this.craftWas[k];
    run.next(!same);
  }

  /**
   * The frame `next` was told of, drawn by `draw` and settled into `target`; or, with the picture at rest, that shown again and nothing drawn. `foot` is where the helicopter's box ends (`footAt`), `hangs` how far under its skids what hangs from it reaches, along the up of the frame `by`, and `rotor` the
   * angle its rotor is at.
   */
  frame(
    target: GPUTextureView,
    lens: Lens,
    craft: ArrayLike<number>,
    foot: number,
    hangs: number,
    by: ArrayLike<number> | undefined,
    rotor: number,
    draw: (to: GPUTextureView) => boolean,
  ): boolean {
    const { pipes, run, depth, data, passes, device } = this;
    if (!pipes || !depth) return false;
    const { still } = run;
    if (!run.resting) {
      const x = placeX(run.at);
      const y = placeY(run.at);
      lens.shift[0] = x / depth.width;
      lens.shift[1] = y / depth.height;
      const drawn = draw(this.freshView!);
      times(this.moved, lens.projection, lens.view);
      lens.shift[0] = lens.shift[1] = 0;
      lens.update();
      if (!drawn) {
        run.cut();
        return false;
      }
      this.tell(lens, craft, foot, hangs, by, rotor, x, y);
    }
    this.over.write(data, FLOATS, lens, craft);
    device.queue.writeBuffer(this.buffer, 0, data);
    const encoder = device.createCommandEncoder(NAMED);
    if (still === 0) {
      this.into = 1 - this.into;
      this.pass(encoder, passes.lay, pipes.lay, this.views[this.into], this.alone[1 - this.into]);
    } else if (!run.resting) {
      // counted up in the other of the two, which nothing reads while the picture stands
      const other = 1 - this.into;
      this.mixed.r = this.mixed.g = this.mixed.b = this.mixed.a = 1 / still;
      passes.count.colorAttachments[0].loadOp = still === 1 ? 'clear' : 'load';
      this.pass(encoder, passes.count, pipes.count, this.views[other], this.alone[this.into], this.mixed);
      if (run.last) this.pass(encoder, passes.whole, pipes.whole, this.views[this.into], this.alone[other]);
    }
    this.pass(encoder, passes.show, pipes.show, target, this.both[this.into]);
    this.done[0] = encoder.finish();
    device.queue.submit(this.done);
    return true;
  }

  private pass(
    encoder: GPUCommandEncoder,
    told: Onto,
    pipe: GPURenderPipeline,
    view: GPUTextureView,
    group: GPUBindGroup,
    mixed?: GPUColorDict,
  ): void {
    told.colorAttachments[0].view = view;
    const pass = encoder.beginRenderPass(told);
    pass.setPipeline(pipe);
    pass.setBindGroup(0, group);
    if (mixed) pass.setBlendConstant(mixed);
    pass.draw(3);
    pass.end();
  }

  /** What the shaders are told of a frame just drawn, the lens moved by (`x`, `y`) of a pixel for it; and where all was, for the next. */
  private tell(
    lens: Lens,
    craft: ArrayLike<number>,
    foot: number,
    hangs: number,
    by: ArrayLike<number> | undefined,
    rotor: number,
    x: number,
    y: number,
  ): void {
    const { data, run, moved, now, last, craftWas, back, some, more, eye } = this;
    const found = undo(back, moved);
    times(some, now, back);
    data.set(some, AT.now);
    times(some, last, back);
    data.set(some, AT.last);
    // to the helicopter's own frame, and from there to where that was
    undo(more, craft);
    times(some, more, back);
    data.set(some, AT.craft);
    times(some, last, craftWas);
    data.set(some, AT.carried);
    if (hangs > 0 && by) this.hung.set(by);
    else level(this.hung, craft);
    undo(more, this.hung);
    times(some, more, back);
    data.set(some, AT.hung);
    times(some, last, this.hungWas);
    data.set(some, AT.hungLast);
    this.hungWas.set(this.hung);
    data.set(CRAFT.min, AT.low);
    data[AT.low + 2] = foot;
    data.set(CRAFT.max, AT.high);
    data[AT.spun] = Math.cos(rotor - this.rotorWas);
    data[AT.spun + 1] = Math.sin(rotor - this.rotorWas);
    data[AT.spun + 2] = HELICOPTER.size.mastTop;
    data[AT.spun + 3] = hangs;
    this.rotorWas = rotor;
    data[AT.drawn] = this.depth!.width;
    data[AT.drawn + 1] = this.depth!.height;
    data[AT.shown] = this.width;
    data[AT.shown + 1] = this.height;
    data[AT.at] = x;
    data[AT.at + 1] = -y;
    data[AT.told] = found && !run.fresh ? 1 : 0;
    const counted = run.still > 0 && !run.last ? run.still : 0;
    data[AT.told + 1] = counted;
    data[AT.told + 2] = (1 - counted / SETTLE.rest) ** 2;
    last.set(now);
    for (let k = 0; k < 16; k++) craftWas[k] = craft[k];
    for (let k = 0; k < 3; k++) eye[k] = lens.position[k];
  }
}
