/**
 * The rain in the air about the camera, the water the rotor lifts off what is wet, and the lightning. None of it is kept: each drop is worked out from its own number and the
 * game's time in a box of air that goes with the eye, so that what leaves one side of it comes in at the other, and what is seen is drops that stand in the world and are
 * flown through. Each is drawn as long as it goes by while a shutter is open, by how it falls and how the camera flies together: still, rain comes down, and at speed it comes
 * at the glass. How far it has been carried is all the wind there has been, added up (`blownBy`), and never the wind there is times the clock.
 *
 * It is laid on the picture after that has been settled over its frames (`settled.ts`), as the rotor is, since no drop is in the same place twice. What stands before
 * a drop hides it, by the scene's own depth. And the rotor's air takes it: drawn in from over the disc, driven down under it, and out along the ground.
 */
import { onFilm } from './matter/film';
import { lot, type Stroke } from './weather';
import { allOf } from './weather-builds';
import { blownBy, windAt, type Wind } from './wind';

/** The drops near by, and those further off, each drawn as a few: how many there are at the most, how wide the box of them is, in metres, and how wide one is. */
const NEAR = { count: 14000, box: 26, wide: 0.006 } as const;
const FAR = { count: 22000, box: 90, wide: 0.03 } as const;
/** How fast one falls, in metres a second, what share of the wind it goes with, how long the shutter is open, and how much of it is seen. */
const DROP = { speed: 9.5, takes: 0.75, open: 1 / 26, alpha: 0.62 } as const;
/** They fall at so many paces, or they would be one pattern coming down. */
const CLASSES = 4;
const paceOf = (class_: number) => 0.86 + 0.09 * class_;
/** The boxes there are, in the order the shader has them: the near ones at each pace, and the far. */
export const DROPS: readonly { readonly box: number; readonly pace: number }[] = [NEAR, FAR].flatMap(({ box }) =>
  Array.from({ length: CLASSES }, (_, k) => ({ box, pace: paceOf(k) })),
);
/** How many of them there are at the hardest it rains, on a machine that keeps up. */
export const MOST_DROPS = NEAR.count + FAR.count;
/** How many puffs of water the rotor has up at once. */
const PUFFS = 420;
/** How low over the ground its hub has to be to lift any, in metres. */
const LIFTS = 18;
const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : v.toFixed(5));

/** Where each thing is among the floats the shader is told. */
const AT = { matrix: 0, eye: 16, fall: 20, going: 24, hub: 28, lit: 32, beam: 36, toward: 40, lamp: 44, screen: 48, off: 52 } as const; // prettier-ignore
const DEPTHS = AT.off + DROPS.length * 4;
const FLOATS = DEPTHS + 4;

const carried: Wind = { x: 0, y: 0 };
/**
 * How far those of each box have fallen and been carried by game time `t`, by so much of a `slant`, and the `eye` has gone against them: as a share of the box, four floats a box from `at`
 * in `out`. In whole numbers of boxes nothing changes, so only what is over them is told, and it is worked out here, in numbers fine enough not to shake after hours of it.
 */
export function fallenBy(
  out: Float32Array,
  at: number,
  t: number,
  slant: number,
  eye: ArrayLike<number>,
): Float32Array {
  blownBy(t, carried);
  const takes = DROP.takes * slant;
  for (let n = 0; n < DROPS.length; n++) {
    const { box, pace } = DROPS[n];
    for (let k = 0; k < 3; k++) {
      const gone = k === 0 ? carried.x * takes : k === 1 ? carried.y * takes : -DROP.speed * t;
      const v = (gone * pace - eye[k]) / box;
      out[at + n * 4 + k] = v - Math.floor(v);
    }
  }
  return out;
}

/** Where its shader is told each thing, how much it is told in all, and where a depth's part of that is: for the test, which holds them against what the shader says. */
export const TOLD = { at: AT, depths: DEPTHS, floats: FLOATS } as const;
export const FALLING_WGSL = /* wgsl */ `
struct Fall {
  viewProj: mat4x4f,
  // how it falls, and how the eye goes; how dark the hour is; and where the ground is under the hub
  eye: vec3f, wet: f32,
  fall: vec3f, spare: f32,
  going: vec3f, dark: f32,
  hub: vec3f, thrust: f32,
  lit: vec3f, ground: f32,
  beam: vec3f, outer: f32,
  toward: vec3f, inner: f32,
  lamp: vec3f, reach: f32,
  // how many pixels there are, how many a metre is a metre off, and the time
  size: vec2f, focal: f32, time: f32,
  off: array<vec4f, ${DROPS.length}>,
  // how a depth in the picture is a distance
  near_: vec4f,
};
@group(0) @binding(0) var<uniform> s: Fall;
@group(0) @binding(1) var depth: texture_depth_2d;
struct Seen { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) @interpolate(flat) light: vec4f, @location(2) @interpolate(flat) z: f32 };
fn filmOf(c: vec3f, dark: f32) -> vec3f {
    var m = c;
${onFilm('dark')}    return m;
}
// five figures to each, and not four: ten thousand on, four came round to where they began, and a quarter of the drops fell on top of another
fn chance(n: f32) -> vec4f {
  var q = fract(vec4f(n) * vec4f(0.10313, 0.10297, 0.09731, 0.10991)); q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
/** The rotor's air at a place from the hub: in from over it, down under it, and out along the ground. */
fn blownAt(d: vec3f) -> vec3f {
  let r = length(d.xy); let out = d.xy / max(r, 0.1); let over = s.hub.z + d.z - s.ground;
  let core = exp(-pow(r / 4.2, 4.0)); let low = exp(-max(over, 0.0) / 1.6);
  let above = smoothstep(7.0, 0.0, d.z) * step(0.0, d.z); let under = step(d.z, 0.0) * exp(d.z / 16.0);
  let down = core * (above * 0.7 + under) * (1.0 - low * 0.9);
  let inward = above * exp(-pow(r / 6.5, 4.0)) * 0.35;
  let near = smoothstep(26.0, 6.0, s.hub.z - s.ground);
  let round = low * near * smoothstep(0.4, 4.0, r) * exp(-max(r - 4.0, 0.0) / 9.0);
  return s.thrust * (vec3f(out * (round * 15.0 - inward * 9.0), -13.0 * down + round * 1.6));
}
@vertex fn vsMain(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Seen {
  var o: Seen; o.pos = vec4f(0.0, 0.0, -2.0, 1.0);
  let far = i >= ${NEAR.count}u; let box = select(${f(NEAR.box)}, ${f(FAR.box)}, far);
  let h = chance(f32(i) + 1.0); let g = chance(f32(i) + 7919.5);
  let class_ = i % ${CLASSES}u;
  var p = (fract(h.xyz + s.off[select(0u, ${CLASSES}u, far) + class_].xyz) - 0.5) * box;
  // none under the sea, which is looked into
  if (s.eye.z + p.z < 0.0) { return o; }
  let edge = length(p) / (box * 0.5);
  var a = 1.0 - smoothstep(0.7, 1.0, edge);
  // the nearer ones have the middle of the further ones' box
  if (far) { a *= smoothstep(${f(NEAR.box * 0.25)}, ${f(NEAR.box * 0.5)}, length(p)); }
  var goes = s.fall * (${paceOf(0).toFixed(2)} + ${(paceOf(1) - paceOf(0)).toFixed(2)} * f32(class_));
  let blown = blownAt(s.eye + p - s.hub); let hard = length(blown);
  if (hard > 0.4) {
    // taken a little way along it and let go, over and over, each at its own moment
    let turn = fract(s.time * 2.6 + g.z * 9.0);
    p += blown * ((turn - 0.5) * 0.38); goes += blown; a *= mix(1.0, sin(3.1416 * turn) * 1.5, min(hard / 4.0, 1.0));
  }
  let behind = p - (goes - s.going) * ${f(DROP.open)};
  let head = s.viewProj * vec4f(s.eye + p, 1.0); let tail = s.viewProj * vec4f(s.eye + behind, 1.0);
  if (head.w < 0.35 || tail.w < 0.35 || a <= 0.0) { return o; }
  let one = head.xy / head.w * 0.5 * s.size; let two = tail.xy / tail.w * 0.5 * s.size;
  let long = length(one - two); let along = select(vec2f(0.0, 1.0), (one - two) / max(long, 1e-4), long > 0.05); let across = vec2f(-along.y, along.x);
  let wide = select(${f(NEAR.wide)}, ${f(FAR.wide)}, far) * mix(0.6, 1.4, g.x);
  let is = 0.5 * wide * s.focal / head.w; let drawn = clamp(is, 0.75, 14.0);
  // the wider it is drawn the less there is of it: one by the glass was a pale bar with ruled edges across half the screen
  a *= min(is / drawn, 1.0) * min(0.002 * s.size.y / drawn, 1.0) * smoothstep(0.5, 2.2, head.w) * ${f(DROP.alpha)};
  if (far) { a *= 0.5; }
  let corner = vec2f(select(-1.0, 1.0, (v & 1u) == 1u), select(-1.0, 1.0, v == 2u || v >= 4u));
  let at = mix(two, one, corner.y * 0.5 + 0.5) + across * (corner.x * drawn) + along * (corner.y * drawn);
  o.pos = vec4f(at / (0.5 * s.size), 0.0, 1.0); o.at = corner; o.z = head.z / head.w;
  var light = s.lit;
  let to = s.eye + p - s.beam; let off = max(length(to), 0.5);
  let cone = smoothstep(s.outer, s.inner, dot(to / off, s.toward));
  light += s.lamp * cone / (1.0 + off * off / 60.0) * max(1.0 - off / s.reach, 0.0);
  o.light = vec4f(pow(filmOf(light, s.dark), vec3f(1.0 / 2.2)), a);
  return o;
}
@fragment fn fsMain(in: Seen) -> @location(0) vec4f {
  let whole = vec2f(textureDimensions(depth));
  if (textureLoad(depth, vec2i(in.pos.xy / s.size * whole), 0) < in.z) { discard; }
  let round = max(1.0 - in.at.x * in.at.x, 0.0);
  let end = 1.0 - pow(abs(in.at.y), 3.0);
  let a = clamp(in.light.a * round * max(end, 0.0), 0.0, 1.0);
  return vec4f(in.light.rgb * a, a);
}

struct Puff { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) @interpolate(flat) light: vec4f, @location(2) @interpolate(flat) deep: vec3f, @location(3) @interpolate(flat) turn: vec2f };
/** The water blown up off what is wet: a puff of it, born under the disc, run out along the ground, curled up at the front of it and let go. */
@vertex fn vsPuff(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Puff {
  var o: Puff; o.pos = vec4f(0.0, 0.0, -2.0, 1.0);
  let over = s.hub.z - s.ground; let hard = s.thrust * smoothstep(17.0, 4.0, over);
  if (hard < 0.02) { return o; }
  let h = chance(f32(i) + 40001.0); let life = 0.9 * (0.75 + 0.5 * h.x);
  let turn = s.time / life + h.y * 5.0; let age = fract(turn); let g = chance(f32(i) * 1.7 + floor(turn) * 3.1 + 0.5);
  if (g.w > hard * 1.15) { return o; }
  let a = (g.x + 0.03 * sin(s.time * 1.7 + g.y * 9.0)) * 6.2831853; let out = vec2f(cos(a), sin(a));
  let r = 1.6 + 2.6 * g.y + 9.0 * (1.0 - pow(1.0 - age, 1.8)) * (0.6 + 0.6 * g.z) * (0.55 + 0.45 * hard);
  // it hugs the ground and rolls up at its front
  let up = 0.12 + 1.1 * age * age * (0.4 + g.y) * hard;
  let at = vec3f(s.hub.xy + out * r + s.fall.xy * age * life * 0.35, s.ground + up);
  let size = 0.5 + 1.4 * pow(age, 0.7) * (0.6 + 0.7 * h.z);
  let c = s.viewProj * vec4f(at, 1.0);
  if (c.w < 1.0) { return o; }
  let corner = vec2f(select(-1.0, 1.0, (v & 1u) == 1u), select(-1.0, 1.0, v == 2u || v >= 4u));
  let wide = size * s.focal / c.w;
  o.pos = vec4f(c.xy / c.w + corner * vec2f(1.0, 0.72) * wide / (0.5 * s.size), 0.0, 1.0);
  o.at = corner; o.deep = vec3f(c.z / c.w, c.w, size); o.turn = vec2f(cos(h.w * 6.28 + age * 1.4), sin(h.w * 6.28 + age * 1.4));
  var light = s.lit * 0.9;
  let to = at - s.beam; let off = max(length(to), 0.5);
  light += s.lamp * smoothstep(s.outer, s.inner, dot(to / off, s.toward)) / (1.0 + off * off / 60.0) * max(1.0 - off / s.reach, 0.0) * 0.5;
  // thinner toward the eye, or there is no landing by it
  let side = dot(normalize(s.eye.xy - s.hub.xy + vec2f(1e-3)), out);
  o.light = vec4f(pow(filmOf(light, s.dark), vec3f(1.0 / 2.2)), 0.2 * s.wet * smoothstep(0.0, 0.12, age) * pow(1.0 - age, 1.3) * mix(1.0, 0.45, max(side, 0.0)));
  return o;
}
@group(0) @binding(2) var shapes: texture_2d<f32>;
@group(0) @binding(3) var smooth_: sampler;
@fragment fn fsPuff(in: Puff) -> @location(0) vec4f {
  let r = length(in.at); if (r > 1.0) { discard; }
  let whole = vec2f(textureDimensions(depth));
  let d = textureLoad(depth, vec2i(in.pos.xy / s.size * whole), 0);
  // how far what is behind it is, for it to go softly into that
  let behind = s.near_.y / max(s.near_.x - d, 1e-7);
  let soft = clamp((behind - in.deep.y) / (0.35 * in.deep.z) + 0.35, 0.0, 1.0);
  if (soft <= 0.0) { discard; }
  let q = vec2f(in.at.x * in.turn.x - in.at.y * in.turn.y, in.at.x * in.turn.y + in.at.y * in.turn.x);
  let n = textureSampleLevel(shapes, smooth_, q * 0.09 + in.turn * 0.4, 2.0);
  let body = smoothstep(1.0, 0.15, r + (0.5 - n.r) * 1.3) * (0.55 + 0.9 * n.g);
  let a = clamp(in.light.a * body * soft, 0.0, 1.0);
  // lit from over it, and in its own shade under
  return vec4f(in.light.rgb * clamp(0.8 + 0.24 * n.b + 0.12 * in.at.y, 0.0, 1.0) * a, a);
}

struct Bolt { @builtin(position) pos: vec4f, @location(0) at: f32, @location(1) @interpolate(flat) much: f32, @location(2) @interpolate(flat) z: f32 };
/** A length of the lightning, from one place to the next, and how thick it is there. */
@vertex fn vsBolt(@builtin(vertex_index) v: u32, @location(0) from_: vec4f, @location(1) to: vec4f) -> Bolt {
  var o: Bolt; o.pos = vec4f(0.0, 0.0, -2.0, 1.0);
  let a = s.viewProj * vec4f(from_.xyz, 1.0); let b = s.viewProj * vec4f(to.xyz, 1.0);
  if (a.w < 1.0 || b.w < 1.0) { return o; }
  let one = a.xy / a.w * 0.5 * s.size; let two = b.xy / b.w * 0.5 * s.size;
  let along = normalize(two - one + vec2f(1e-3, 0.0)); let across = vec2f(-along.y, along.x);
  let corner = vec2f(select(-1.0, 1.0, (v & 1u) == 1u), select(-1.0, 1.0, v == 2u || v >= 4u));
  let wide = 11.0 * s.size.y / 1500.0;
  o.pos = vec4f((mix(one, two, corner.y * 0.5 + 0.5) + across * (corner.x * wide)) / (0.5 * s.size), 0.0, 1.0);
  o.at = corner.x; o.much = from_.w; o.z = a.z / a.w;
  return o;
}
@fragment fn fsBolt(in: Bolt) -> @location(0) vec4f {
  let whole = vec2f(textureDimensions(depth));
  if (textureLoad(depth, vec2i(in.pos.xy / s.size * whole), 0) < min(in.z, 0.99999)) { discard; }
  let off = abs(in.at);
  let core = (1.0 - smoothstep(0.07, 0.2, off)) * min(in.much * 1.6, 1.0);
  let glare = pow(1.0 - off, 3.0) * 0.4;
  return vec4f((vec3f(1.0, 0.98, 1.0) * core + vec3f(0.55, 0.6, 1.0) * glare) * in.much, 0.0);
}
`;

/** The most lengths a bolt has: its trunk's, and its branches'. */
const TRUNK = 48;
const BRANCHES = 5;
const TWIGS = 14;
export const LENGTHS = TRUNK + BRANCHES * TWIGS;
/** How high the cloud is that it comes out of, in metres, and how far off the middle of the island it comes down. */
const CLOUD_AT = 640;
const COMES_DOWN = { least: 900, over: 1900 } as const;

/** A stroke's way through the air: each of its lengths from one place to the next, eight floats with the fourth left for how bright it is; how thick each is; and where it comes down from. */
export interface Struck {
  lengths: Float32Array;
  thick: Float32Array;
  x: number;
  y: number;
}

/** The way the `n`th stroke goes, from the cloud to the sea or the land, into `out`: its trunk first, and then what branches from it and does not get there. */
export function strokeOf(n: number, out: Struck): Struck {
  const { lengths, thick } = out;
  const round = lot(n + 0.17) * Math.PI * 2;
  const off = COMES_DOWN.least + COMES_DOWN.over * lot(n + 0.41);
  out.x = Math.cos(round) * off;
  out.y = Math.sin(round) * off;
  let seed = n * 97;
  /** So many `steps` on from where the length `from` begins, down `to` a height, going `sx` and `sy` aside in all. */
  const run = (at: number, steps: number, x: number, y: number, z: number, to: number, sx: number, sy: number) => {
    let [dx, dy] = [0, 0];
    for (let k = 0; k < steps; k++) {
      // it goes on some way as it was going, and turns off
      dx = dx * 0.35 + (lot(seed++) - 0.5) * 34 + sx / steps;
      dy = dy * 0.35 + (lot(seed++) - 0.5) * 34 + sy / steps;
      const o = (at + k) * 8;
      lengths[o] = x;
      lengths[o + 1] = y;
      lengths[o + 2] = z;
      x += dx;
      y += dy;
      z += (to - z) / (steps - k) - (k < steps - 1 ? (lot(seed++) - 0.5) * 6 : 0);
      lengths[o + 4] = x;
      lengths[o + 5] = y;
      lengths[o + 6] = z;
      thick[at + k] = at === 0 ? 1 : 0.4 * (1 - k / steps);
    }
  };
  run(0, TRUNK, out.x, out.y, CLOUD_AT, 0, (lot(n + 0.7) - 0.5) * 260, (lot(n + 0.8) - 0.5) * 260);
  for (let b = 0; b < BRANCHES; b++) {
    const from = Math.floor(4 + lot(seed++) * (TRUNK * 0.7)) * 8;
    const way = lot(seed++) * Math.PI * 2;
    const z = lengths[from + 2];
    const to = Math.max(30, z - 120 - 160 * lot(seed++));
    run(TRUNK + b * TWIGS, TWIGS, lengths[from], lengths[from + 1], z, to, Math.cos(way) * 170, Math.sin(way) * 170);
  }
  return out;
}

/** The camera, as far as this goes. */
interface Lens {
  readonly position: ArrayLike<number>;
  readonly projection: ArrayLike<number>;
  readonly viewProjection: ArrayLike<number>;
}
/** The helicopter, for its air. */
interface Blowing {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly thrust: number;
  readonly rotorSpeed: number;
}
/** A lamp. */
interface Lamp {
  readonly position: ArrayLike<number>;
  readonly direction?: ArrayLike<number>;
  readonly cone?: readonly [number, number];
  readonly colour: ArrayLike<number>;
  readonly intensity: number;
  readonly radius: number;
}

/** What is told of a frame, by whoever keeps it and writes it over. */
export interface Falls {
  /** How hard it rains, how wet everything is, and by how much the wind carries the drops the further for the weather. */
  rain: number;
  wet: number;
  slant: number;
  /** The game's time, in seconds. */
  time: number;
  /** How many pixels the screen has. */
  width: number;
  height: number;
  /** How high the ground is under the helicopter, or the water over it, and how high its hub is over its skids. */
  ground: number;
  mast: number;
  /** The light there is in the air, and how dark the hour is. */
  lit: ArrayLike<number>;
  dark: number;
  /** The lamps that shine, the first `count` of them, the one under the nose the first of all. */
  lamps: readonly Lamp[];
  count: number;
}

/** Less of a flash than this is none. */
const FAINT = 0.004;

export class Falling {
  /** How many of the drops there might be are drawn, 0 to 1: a rung's to say (`quality.ts`). */
  share = 1;
  /** How many were drawn at the last frame, and how many of the lengths of a bolt, for the test API. */
  readonly drawn = { drops: 0, bolt: 0 };
  private readonly data = new Float32Array(FLOATS);
  private readonly buffer: GPUBuffer;
  private readonly bolt: GPUBuffer;
  private readonly layout: GPUBindGroupLayout;
  private readonly sampler: GPUSampler;
  private readonly struck: Struck = {
    lengths: new Float32Array(LENGTHS * 8),
    thick: new Float32Array(LENGTHS),
    x: 0,
    y: 0,
  };
  private pipes: { fall: GPURenderPipeline; puff: GPURenderPipeline; bolt: GPURenderPipeline } | null = null;
  private group: GPUBindGroup | null = null;
  private seen: GPUTexture | null = null;
  /** Which stroke is in `struck`. */
  private which = NaN;
  private readonly was = [0, 0, 0];
  private readonly going = [0, 0, 0];
  private readonly wind: Wind = { x: 0, y: 0 };
  private at = NaN;
  private much = 0;
  private lifts = false;
  private flash = 0;

  constructor(
    private readonly device: GPUDevice,
    private readonly format: GPUTextureFormat,
  ) {
    this.buffer = device.createBuffer({
      label: 'falling',
      size: FLOATS * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.bolt = device.createBuffer({
      label: 'bolt',
      size: this.struck.lengths.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    const { VERTEX: V, FRAGMENT: F } = GPUShaderStage;
    this.layout = device.createBindGroupLayout({
      label: 'falling',
      entries: [
        { binding: 0, visibility: V | F, buffer: { type: 'uniform' } },
        { binding: 1, visibility: F, texture: { sampleType: 'depth' } },
        { binding: 2, visibility: F, texture: {} },
        { binding: 3, visibility: F, sampler: {} },
      ],
    });
    this.sampler = device.createSampler({
      label: 'falling',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
    });
  }

  /** Its shaders compiled: not until it is asked for, since a first visit has no rain in it. Until they are, none of it is drawn. */
  async prepare(): Promise<void> {
    if (this.pipes) return;
    const { device, format } = this;
    const layout = device.createPipelineLayout({ label: 'falling', bindGroupLayouts: [this.layout] });
    const module = device.createShaderModule({ label: 'falling', code: FALLING_WGSL });
    const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } as const;
    const more = { srcFactor: 'one', dstFactor: 'one' } as const;
    const pipe = (label: string, vs: string, fs: string, blend: GPUBlendComponent, buffers: GPUVertexBufferLayout[]) =>
      device.createRenderPipelineAsync({
        label,
        layout,
        vertex: { module, entryPoint: vs, buffers },
        fragment: { module, entryPoint: fs, targets: [{ format, blend: { color: blend, alpha: blend } }] },
      });
    const made = [
      pipe('falling', 'vsMain', 'fsMain', over, []),
      pipe('thrown', 'vsPuff', 'fsPuff', over, []),
      pipe('bolt', 'vsBolt', 'fsBolt', more, [
        {
          arrayStride: 32,
          stepMode: 'instance',
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x4' },
            { shaderLocation: 1, offset: 16, format: 'float32x4' },
          ],
        },
      ]),
    ];
    // every one of them waited for, though another is refused
    await allOf(made);
    const [fall, puff, bolt] = await Promise.all(made);
    this.pipes = { fall, puff, bolt };
  }

  /** The way toward the stroke there is, from where `h` is, into `out`. */
  toward(out: number[], { n }: Readonly<Stroke>, h: Readonly<{ x: number; y: number; z: number }>): void {
    this.strike(n);
    const [dx, dy, dz] = [this.struck.x - h.x, this.struck.y - h.y, CLOUD_AT - h.z];
    const far = Math.hypot(dx, dy, dz);
    out[0] = dx / far;
    out[1] = dy / far;
    out[2] = dz / far;
  }

  private strike(n: number): void {
    if (this.which === n) return;
    this.which = n;
    strokeOf(n, this.struck);
  }

  private put(at: number, x: number, y: number, z: number, one: number): void {
    const { data } = this;
    data[at] = x;
    data[at + 1] = y;
    data[at + 2] = z;
    data[at + 3] = one;
  }

  /** What there is to be drawn of a frame, as the `lens` sees it round the helicopter `h`, with what there is of a `stroke`. */
  tell(o: Readonly<Falls>, lens: Lens, h: Blowing, stroke: Readonly<Stroke>): void {
    this.much = o.rain;
    this.flash = stroke.bolt;
    if (this.flash > FAINT) this.light(stroke);
    const { data, was, going, wind } = this;
    const p = lens.position;
    // how the eye goes, for how long a drop is drawn: not at all, over a jump
    const dt = o.time - this.at;
    const on = dt > 0 && dt < 0.1;
    if (on || dt !== 0) for (let k = 0; k < 3; k++) going[k] = on ? (p[k] - was[k]) / dt : 0;
    if (Math.hypot(going[0], going[1], going[2]) > 90) going.fill(0);
    for (let k = 0; k < 3; k++) was[k] = p[k];
    this.at = o.time;
    data.set(lens.viewProjection, AT.matrix);
    windAt(o.time, wind, DROP.takes * o.slant);
    const blows = h.rotorSpeed > 5;
    this.put(AT.eye, p[0], p[1], p[2], o.wet);
    this.put(AT.fall, wind.x, wind.y, -DROP.speed, 0);
    this.put(AT.going, going[0], going[1], going[2], o.dark);
    this.put(AT.hub, h.x, h.y, h.z + o.mast, blows ? 0.25 + 0.75 * h.thrust : 0);
    this.put(AT.lit, o.lit[0], o.lit[1], o.lit[2], o.ground);
    this.lamps(o, h);
    this.put(AT.screen, o.width, o.height, lens.projection[5] * o.height * 0.5, o.time);
    fallenBy(data, AT.off, o.time, o.slant, p);
    // z = a + b / w, from the lens
    data[DEPTHS] = -lens.projection[10];
    data[DEPTHS + 1] = -lens.projection[14];
    this.lifts = blows && o.wet > 0 && h.z - o.ground < LIFTS;
  }

  /** What the lamps throw on the rain: the one under the nose in its own cone, and all the rest reckoned at the one place under the helicopter, for all of it. */
  private lamps({ lamps, count, dark }: Readonly<Falls>, h: Blowing): void {
    const { data } = this;
    for (let k = 1; k < count; k++) {
      const { position: q, radius, colour, intensity } = lamps[k];
      const d2 = (q[0] - h.x) ** 2 + (q[1] - h.y) ** 2 + (q[2] - h.z + 1) ** 2;
      if (d2 > radius * radius) continue;
      const much = (intensity * 0.05 * (1 - d2 / (radius * radius)) ** 2) / (1 + d2 / 60);
      for (let c = 0; c < 3; c++) data[AT.lit + c] += colour[c] * much;
    }
    const beam = dark > 0.02 && count > 0 ? lamps[0] : null;
    if (!beam?.direction || !beam.cone) {
      this.put(AT.beam, 0, 0, -1e4, 2);
      this.put(AT.toward, 0, 0, 1, 3);
      this.put(AT.lamp, 0, 0, 0, 1);
      return;
    }
    const { position: q, direction: to, cone, colour, intensity, radius } = beam;
    const much = intensity * 0.05;
    this.put(AT.beam, q[0], q[1], q[2], Math.cos((cone[1] * Math.PI) / 180));
    this.put(AT.toward, to[0], to[1], to[2], Math.cos((cone[0] * Math.PI) / 180));
    this.put(AT.lamp, colour[0] * much, colour[1] * much, colour[2] * much, radius);
  }

  /** The bolt as bright as it is. */
  private light({ n, bolt }: Readonly<Stroke>): void {
    this.strike(n);
    const { lengths, thick } = this.struck;
    for (let k = 0; k < LENGTHS; k++) lengths[k * 8 + 3] = thick[k] * bolt;
    this.device.queue.writeBuffer(this.bolt, 0, lengths as Float32Array<ArrayBuffer>);
  }

  /** Laid on `target`, behind whatever stands before it in `depth`; `noise` is the broad one the clouds are of, by which a puff has its shape. */
  draw(target: GPUTextureView, depth: GPUTexture, noise: GPUTexture): void {
    this.drawn.drops = this.drawn.bolt = 0;
    const flashes = this.flash > FAINT;
    if (!this.pipes || (this.much <= 0 && !flashes && !this.lifts)) return;
    const { device } = this;
    if (this.seen !== depth) {
      this.seen = depth;
      this.group = device.createBindGroup({
        label: 'falling',
        layout: this.layout,
        entries: [
          { binding: 0, resource: { buffer: this.buffer } },
          { binding: 1, resource: depth.createView({ aspect: 'depth-only' }) },
          { binding: 2, resource: noise.createView() },
          { binding: 3, resource: this.sampler },
        ],
      });
    }
    device.queue.writeBuffer(this.buffer, 0, this.data);
    const encoder = device.createCommandEncoder({ label: 'falling' });
    const pass = encoder.beginRenderPass({
      label: 'falling',
      colorAttachments: [{ view: target, loadOp: 'load', storeOp: 'store' }],
    });
    pass.setBindGroup(0, this.group);
    if (flashes) {
      pass.setPipeline(this.pipes.bolt);
      pass.setVertexBuffer(0, this.bolt);
      pass.draw(6, LENGTHS);
      this.drawn.bolt = LENGTHS;
    }
    if (this.lifts) {
      pass.setPipeline(this.pipes.puff);
      pass.draw(6, PUFFS);
    }
    const much = Math.min(1, this.much) * this.share;
    const near = Math.round(NEAR.count * much);
    const far = Math.round(FAR.count * much);
    // the first and the last of a shower come to less than one of the near ones
    if (near > 0 && far > 0) {
      pass.setPipeline(this.pipes.fall);
      pass.draw(6, near);
      pass.draw(6, far, 0, NEAR.count);
      this.drawn.drops = near + far;
    }
    pass.end();
    device.queue.submit([encoder.finish()]);
  }
}
