/** Smoke, flame, spray, dust and sparks: what each kind of particle is drawn as, and the column's puffs, which are the same smoke. */
import { OURS } from '../ours';
import { BEHIND } from '../soft-edge';
import { swap, swapAll } from '../splices';

/**
 * What a particle is, told by what is added to how much it hides: the renderer has one alpha to a particle and no place for what it is made of.
 * Smoke billows and is lit by the sun; water is thrown, thin and drawn out along the way it goes, or where it does not fall hangs as a sheet of
 * mist; a flame stands up and tears; a spark is a streak of light; dust is a smoke that lies low and is torn; and a leaf turns over as it goes. The
 * first hides what is behind it, and a spark only adds to it.
 */
export const KINDS = { smoke: 0, water: 2, flame: 4, spark: 6, dust: 8, leaf: 10 } as const;

/**
 * How the smoke of a fire stands, for what is behind it: the renderer draws every column first and every particle after, near or far, so a fire beyond
 * another's smoke burnt on top of it, in the sky. A column is `puffs` sprites, and is taken for two lengths of a cone one on the other: from its first puff to the first height
 * it is told at `over` that, and on to the second, `round` it so far at its foot and at each. What is seen through it goes by how much of it is in the
 * way, a line through the middle being all of it, by the power `hides` of how thick the fire's is; and the upper length `thins` to that share of the lower,
 * its puffs dying as they climb. What is within `own` metres of a fire is that fire's own, and is not behind its smoke but in it.
 */
export const STANDS = {
  puffs: 48,
  over: [38, 103],
  round: [19, 23, 36],
  hides: 6,
  thins: 0.3,
  own: [55, 80],
} as const;

const NOISE = /* wgsl */ `
@group(0) @binding(2) var smokeNoise: texture_2d<f32>;
@group(0) @binding(3) var smokeSampler: sampler;
`;

/**
 * A puff, by its place on its quad: how thick it is there, how much of the sun it has and how much of the sky. It is a ball of billows, whose way
 * out is the ball's own and is broken by the heaps of a noise that turns with it: they are lit on the side the sun is on, so that many puffs are one
 * thing with one light on it. \`sun\` is the way to the sun by the quad's own right, up and toward the eye,
 * as long as there is of it: nothing as the sun passes to the moon, when that way turns right round and every column was seen to go dark at once.
 */
const PUFF =
  /* wgsl */ `
fn mtIs(told: f32, kind: f32) -> bool { return abs(told - kind) < 0.5; }
fn mtHeaps(at: vec2f) -> vec2f {
  let s = textureSampleLevel(smokeNoise, smokeSampler, at, 1.0);
  return vec2f(s.g, s.a * 0.32);
}
fn mtPuff(uv: vec2f, seed: f32, turn: f32, sun: vec3f) -> vec3f {
  let r2 = dot(uv, uv);
  if (r2 >= 1.0) { return vec3f(0.0); }
  let c = cos(turn); let s = sin(turn);
  let at = vec2f(c * uv.x - s * uv.y, s * uv.x + c * uv.y) * 0.085 + vec2f(fract(seed * 0.618034), fract(seed * 0.754878));
  let heaps = mtHeaps(at);
  let n = heaps.x * 0.48 + heaps.y + textureSampleLevel(smokeNoise, smokeSampler, at * 4.3 + 0.4, 0.0).g * 0.2;
  let thick = smoothstep(0.0, 0.55, (1.0 - sqrt(r2)) * 1.2 + (n - 0.56) * 2.6);
  if (thick <= 0.003) { return vec3f(0.0); }
  // how the heaps rise toward the sun, along the quad: a step that way and what it is less there
  let side = sun.xy + vec2f(0.0, 0.15);
  let less = mtHeaps(at + vec2f(c * side.x - s * side.y, s * side.x + c * side.y) * 0.013);
  let m = less.x * 0.68 + less.y;
  let round = vec3f(uv, sqrt(1.0 - r2));
  let lit = clamp(0.3 + 0.12 * length(sun) + 0.5 * dot(round, sun) + (n - m) * 5.0, 0.0, 1.0);
  let open = clamp(0.62 + 0.38 * uv.y + (n - 0.5) * 1.2, 0.2, 1.0);
  return vec3f(thick * (1.0 - r2 * r2), lit, open);
}
` +
  /** What the sun and the sky make of smoke that has so much of each: warm where the one is and blue where it is only the other. */
  `fn mtSmokeLit(puff: vec3f) -> vec3f { return mix(vec3f(0.5, 0.57, 0.69) * puff.z, vec3f(1.55, 1.42, 1.24), puff.y * puff.y); }
`;

/**
 * How much of a card is in front of what is behind it, 0 to 1. The card stands for a ball, \`fat\` metres through each way from its middle, and what it
 * meets takes so much of the ball away as is behind it: none of it stops at a line.
 * \`mtFoot\` is the same asked \`down\` pixels lower, for a flame: where a rise or a trunk begins behind its foot or in front of it, the flame was whole down to there and
 * then a half or none of itself, which cut it square. What is a long way in front is no part of the fire, or there was a dark rim round the helicopter. Off the bottom
 * of the picture there is no depth, which is read as nothing in front or as the edge's own.
 */
const EDGE = /* wgsl */ `
@group(1) @binding(${BEHIND}) var behind: texture_depth_2d;
fn mtBehind(at: vec2f) -> f32 { return fog.near / max(1.0 + textureLoad(behind, vec2i(at), 0) * (fog.near - fog.far) / fog.far, 1e-6); }
fn mtEdge(pos: vec4f, fat: f32) -> f32 { return smoothstep(-fat, fat, mtBehind(pos.xy) - 1.0 / pos.w); }
fn mtCut(nearer: f32, fat: f32) -> f32 { return max(smoothstep(fat, -fat, nearer), smoothstep(9.0, 14.0, nearer)); }
fn mtFoot(pos: vec4f, fat: f32, down: f32) -> f32 { return mtCut(1.0 / pos.w - mtBehind(pos.xy + vec2f(0.0, down)), fat); }
`;
/**
 * What of a place is seen through the smoke that stands between it and the eye, 0 to 1.
 * `mtPast` is how much of one length of a column the line of sight goes through before it gets there, as a share of what is through its middle: the ball of the column that comes
 * nearest to the line, thinner toward its edge, less what of it is beyond the place and what is so near the eye that no puff of it is drawn. `mtThrough` is that of them all, but for the fire
 * the place is of, whose number is `own` where that is known.
 */
const BEYOND = /* wgsl */ `
fn mtPast(eye: vec3f, at: vec3f, low: vec4f, high: vec4f, thins: f32) -> f32 {
  let way = at - eye; let far = length(way); let d = way / max(far, 0.001);
  let axis = high.xyz - low.xyz; let off = eye - low.xyz; let along = dot(axis, d);
  let up = clamp((dot(axis, off) - along * dot(d, off)) / max(dot(axis, axis) - along * along, 0.001), 0.0, 1.0);
  let to = low.xyz + axis * up - eye; let r = mix(low.w, high.w, up); let near = dot(to, d);
  let half = sqrt(max(r * r - dot(to, to) + near * near, 0.0));
  return max(min(near + half, far) - max(near - half, r * 1.3), 0.0) * half / (2.0 * r * r) * mix(1.0, thins, up * up);
}
fn mtThrough(at: vec3f, own: i32) -> f32 {
  var much = 0.0;
  for (var k = 0; k < ${OURS.smokes}; k++) {
    let foot = ours.smokes[k];
    if (foot.w <= 0.0 || k == own) { continue; }
    let mid = foot.xyz + vec3f(ours.lean.xy, ${STANDS.over[0]}.0); let top = foot.xyz + vec3f(ours.lean.zw, ${STANDS.over[1]}.0);
    let past = max(mtPast(fog.camPos, at, vec4f(foot.xyz, ${STANDS.round[0]}.0), vec4f(mid, ${STANDS.round[1]}.0), 1.0),
      mtPast(fog.camPos, at, vec4f(mid, ${STANDS.round[1]}.0), vec4f(top, ${STANDS.round[2]}.0), ${STANDS.thins}));
    much += past * foot.w * select(1.0, smoothstep(${STANDS.own[0]}.0, ${STANDS.own[1]}.0, distance(at.xy, foot.xy)), own < 0);
  }
  return exp(-${STANDS.hides}.0 * much);
}
`;
/** The build that is not hazed is drawn by nobody, and has no depth to ask and no fire to be behind. */
const NO_EDGE =
  'fn mtEdge(pos: vec4f, fat: f32) -> f32 { return 1.0; }\nfn mtFoot(pos: vec4f, fat: f32, down: f32) -> f32 { return 1.0; }\nfn mtThrough(at: vec3f, own: i32) -> f32 { return 1.0; }\n';

/** The rest of what a particle can be. */
const THROWN =
  /* wgsl */ `
` +
  /**
   * A tongue of flame, by its place on its quad and how much of its life is gone: broad at its root and thin there and torn, since what comes to a
   * round end is a drop, and drawn up into licks that waver, bend over with the wind the more the higher they are, and are torn off at their tips,
   * burning away from there down. `bend` is how far the tip goes over, in widths of it.
   */
  `fn mtTongue(uv: vec2f, seed: f32, age: f32, gone: f32, bend: f32) -> vec4f {
  let h = uv.y * 0.5 + 0.5;
  let off = vec2f(fract(seed * 0.618034), fract(seed * 0.754878));
  // it wavers as a whole by a slow noise that goes up it, and more the higher it is
  let sway = textureSampleLevel(smokeNoise, smokeSampler, off + vec2f(0.0, h * 0.035 - age * 0.1), 0.0).g - 0.5;
  let x = uv.x - (sway * 2.4 + bend * h) * h;
  let s = textureSampleLevel(smokeNoise, smokeSampler, off.yx + vec2f(x * 0.075, h * 0.05 - age * 0.16), 0.0);
  let n = s.g * 0.62 + s.a * 0.38;
  let wide = mix(0.66, 0.1, h * h);
  let left = 1.0 - abs(x) / wide + (n - 0.56) * (2.4 + 3.4 * h) - h * h * (0.25 + 1.3 * gone) - gone * gone * 0.8;
  let thick = smoothstep(0.0, 0.55, left) * smoothstep(1.0, 0.86, h) * smoothstep(0.02, 0.42, h + (n - 0.5) * 0.7) * smoothstep(0.0, 0.08, h);
  // yellow and nearly white where there is much of it, and a thin dark red where it ends
  let heat = clamp(left * 0.85 - 0.3 * h, 0.0, 1.0);
  let hot = mix(vec3f(1.0, 0.09, 0.008), mix(vec3f(2.6, 0.62, 0.06), vec3f(3.4, 1.7, 0.45), smoothstep(0.4, 0.95, heat)), smoothstep(0.02, 0.5, heat));
  // it hides a little of what is behind it, so that tongue over tongue is no brighter than one that is thick
  return vec4f(hot * thick, thick * 0.62);
}
` +
  /**
   * Water in the air: how thick it is there and how much of the sun it has. Fine, it is a sheet of mist with holes in it; falling, ropes of it drawn out
   * down the way it goes, and a drop by itself is a thread, too small to have anything in it: filled to its edges it was a grain of rice.
   */
  `fn mtDrop(uv: vec2f) -> f32 { let thin = 1.0 - abs(uv.x); return max(1.0 - dot(uv, uv), 0.0) * thin * thin * thin; }
fn mtWater(uv: vec2f, seed: f32, turn: f32, sun: vec3f, falls: bool, size: f32) -> vec2f {
  let r2 = dot(uv, uv);
  if (r2 >= 1.0) { return vec2f(0.0); }
  if (falls && size < 0.2) { return vec2f(mtDrop(uv), 0.5 + 0.5 * fract(seed * 3.7)); }
  let off = vec2f(fract(seed * 0.618034), fract(seed * 0.754878));
  if (falls) {
    let s = textureSampleLevel(smokeNoise, smokeSampler, vec2f(uv.x * 0.1, uv.y * 0.024) + off, 0.0);
    let n = s.g * 0.55 + s.a * 0.45;
    return vec2f((1.0 - r2) * smoothstep(0.4, 0.68, n + 0.1 * (1.0 - r2)), clamp(0.45 + 0.4 * uv.x * sun.x + (n - 0.5) * 2.0, 0.0, 1.0));
  }
  let c = cos(turn); let s = sin(turn);
  let at = vec2f(c * uv.x - s * uv.y, s * uv.x + c * uv.y) * 0.075 + off;
  let heaps = mtHeaps(at); let n = heaps.x * 0.6 + heaps.y * 1.25;
  let less = mtHeaps(at + vec2f(c * sun.x - s * sun.y, s * sun.x + c * sun.y) * 0.014);
  return vec2f((1.0 - r2) * smoothstep(0.36, 0.74, n + 0.14 * (1.0 - r2)),
    clamp(0.42 + 0.4 * dot(vec3f(uv, sqrt(1.0 - r2)), sun) + (n - less.x * 0.6 - less.y * 1.25) * 4.0, 0.0, 1.0));
}
` +
  /** Dust, which goes along the ground: how thick and how much of the sun it has, streaked down the way it is drawn out, and torn as it slows. */
  `fn mtDust(uv: vec2f, seed: f32, age: f32, sun: vec3f) -> vec2f {
  let r2 = dot(uv, uv);
  if (r2 >= 1.0) { return vec2f(0.0); }
  let at = vec2f(uv.x * 0.085, uv.y * 0.055 - age * 0.012) + vec2f(fract(seed * 0.618034), fract(seed * 0.754878));
  let broad = textureSampleLevel(smokeNoise, smokeSampler, at, 0.0);
  let fine = textureSampleLevel(smokeNoise, smokeSampler, at * 3.1 + 0.4, 0.0).g;
  let n = broad.g * 0.4 + broad.a * 0.26 + fine * 0.34; let whole = 1.0 - r2;
  return vec2f(smoothstep(0.0, 0.95, whole) * smoothstep(0.43 + 0.1 * age, 0.6 + 0.1 * age, n + 0.13 * whole), clamp(0.45 + 0.45 * dot(vec3f(uv, sqrt(whole)), sun) + (n - 0.5) * 2.4, 0.0, 1.0));
}
` +
  /** It is lit from under as well, by the bright ground it is over. */
  `fn mtDustLit(lit: f32) -> vec3f { return mix(vec3f(0.78, 0.76, 0.74), vec3f(1.5, 1.4, 1.25), lit * lit); }
` +
  /** What the light makes of it: blue grey where it has only the sky's, white in the sun, and brightest looked at toward the sun, which comes through it. */
  `fn mtWaterLit(lit: f32, sun: vec3f) -> vec3f {
  let through = max(-sun.z, 0.0);
  return mix(vec3f(0.5, 0.58, 0.68), vec3f(1.22, 1.18, 1.1), lit * lit) * (0.85 + 0.75 * through * through * through);
}
`;

/** How near a puff may be to the eye by its own size, before it is let go of: it would be the whole picture, and cost as much as one. */
const NEAR = { gone: 1, whole: 2.8 };

/** The particles' shader or the sprites', plain or fogged, with every disc in it what it is. */
export function smoky(code: string): string {
  // the way to the sun is in the haze's numbers, which only the build that hazes itself has; the plain one is never drawn, and is lit from over it
  const fogged = code.includes('fn fogAhead');
  const sun = `let toSun = ${fogged ? 'normalize(fog.sunDir) * ours.shine' : 'vec3f(0.0, 0.0, 1.0)'};
  let sun = vec3f(dot(toSun, frame.right), dot(toSun, frame.up), dot(toSun, cross(frame.right, frame.up)));\n`;
  const sprite = code.includes('struct Sprite {');
  code = swap(
    code,
    '@group(0) @binding(0) var<uniform> frame: Frame;',
    `@group(0) @binding(0) var<uniform> frame: Frame;\n${NOISE}${PUFF}${sprite ? '' : THROWN}`,
  );
  code = swap(
    code,
    '  @location(2) alpha: f32,\n',
    '  @location(2) alpha: f32,\n  @location(11) @interpolate(flat) seed: vec4f,\n  @location(12) @interpolate(flat) more: vec4f,\n',
  );
  code += fogged ? EDGE + BEYOND : NO_EDGE;
  /** The card brought forward to the front of its ball, by its depth alone, or what the ball has gone half into would hide it all. */
  const forward = fogged
    ? `  if (fat > 0.0) { out.pos.z = fog.far / (fog.far - fog.near) * (1.0 - fog.near / max(out.pos.w - fat, fog.near * 1.2)) * out.pos.w; }\n`
    : '';
  return sprite ? column(code, sun, forward) : particles(code, sun, forward);
}

/** Whether what the shader has as `told`, the half of what was added to its alpha, is a `kind`. */
export const isA = (told: string, kind: keyof typeof KINDS) => `mtIs(${told}, ${(KINDS[kind] / 2).toFixed(1)})`;

const letGo = (middle: string, size: string) =>
  `smoothstep(${NEAR.gone.toFixed(1)}, ${NEAR.whole.toFixed(1)}, dot(frame.viewProj * vec4f(${middle}, 1.0), vec4f(0.0, 0.0, 0.0, 1.0)) / max(${size}, 0.01))`;

function column(code: string, sun: string, forward: string): string {
  // one told as two more than its alpha is light and not smoke, and is as smooth as it was: see `props/shaft.ts`
  code = swap(
    code,
    '  out.alpha = s.alpha;\n',
    `  out.alpha = s.alpha;
  out.seed = vec4f(select(f32(i), -1.0, s.alpha > 1.5), f32(i) * 2.4 + s.size * 0.035, 0.0, 0.0);
  let fat = select(s.size * 0.45, 0.0, s.alpha > 1.5);
  out.more = vec4f(fat, 0.0, 0.0, 0.0);
  if (s.alpha >= 0.0 && s.alpha < 1.5) {
    out.alpha = s.alpha * ${letGo('s.pos', 's.size')};
    if (out.alpha <= 0.0) { out.pos = vec4f(2.0, 2.0, 2.0, 1.0); return out; }
    // by its corners, since one is as wide as what it is behind; and none of a column is behind its own
    out.alpha *= mtThrough(world, select(-1, i32(i) / ${STANDS.puffs}, i32(i) < ${STANDS.puffs * OURS.smokes}));
  }\n${forward}`,
  );
  code = swap(
    code,
    '  let soft = exp(-3.0 * r * r) * (1.0 - smoothstep(0.75, 1.0, r));\n',
    `  var soft = 0.0; var light = vec3f(1.0); var cover = 1.0;
  if (in.seed.x >= 0.0) {
    let edge = mtEdge(in.pos, in.more.x);
    if (r >= 1.0 || edge <= 0.0) { return vec4f(0.0); }
    ${sun}
    let puff = mtPuff(in.uv, in.seed.x, in.seed.y, sun);
    soft = puff.x * edge; light = mtSmokeLit(puff);
  } else { soft = exp(-3.0 * r * r) * (1.0 - smoothstep(0.75, 1.0, r)) * (in.alpha - 2.0) / max(in.alpha, 1.0);
    cover = mix(0.15, 1.0, smoothstep(0.35, 1.5, in.colour.r)); }\n`,
  );
  // light as faint as it is given by night is laid on what is behind it and hides little of that, or so many puffs of it one over another are a post
  return swapAll(code, 'finite(in.colour * a), a)', 'finite(in.colour * light * a), a * cover)', 1);
}

function particles(code: string, sun: string, forward: string): string {
  // what goes is drawn out along the way it is seen to go by how fast, a flame stands up and leans, what lies low is flat, and the rest faces the eye as it did
  code = swap(
    code,
    '  let world = p.pos + (frame.right * c.x + frame.up * c.y) * p.size;\n',
    `  let kind = floor(p.alpha * 0.5); let gone = p.age / p.life;
  var long = p.size; var wide = p.size; var up = frame.up; var middle = p.pos; var fat = p.size * 0.6; var bend = 0.0;
  let falls = p.gravity > 0.5;
  if (${isA('kind', 'dust')} || (${isA('kind', 'water')} && !falls)) {
    // a low heap, half as high as it is wide and drawn out along the ground the way it goes: what is seen of that from here, whichever way it is looked at
    let fast = length(p.vel.xy); let to = select(vec2f(1.0, 0.0), p.vel.xy / max(fast, 1e-4), fast > 0.01);
    let a = vec2f(dot(to, frame.right.xy), dot(to, frame.up.xy)) * (p.size + fast * 0.085);
    let b = vec2f(dot(vec2f(-to.y, to.x), frame.right.xy), dot(vec2f(-to.y, to.x), frame.up.xy)) * p.size;
    let h = vec2f(frame.right.z, frame.up.z) * p.size * 0.5;
    let xx = a.x * a.x + b.x * b.x + h.x * h.x; let yy = a.y * a.y + b.y * b.y + h.y * h.y; let xy = a.x * a.y + b.x * b.y + h.x * h.y;
    let mid = 0.5 * (xx + yy); let off = sqrt(0.25 * (xx - yy) * (xx - yy) + xy * xy);
    long = sqrt(mid + off); wide = sqrt(max(mid - off, 1e-6));
    let turned = 0.5 * atan2(2.0 * xy, xx - yy);
    up = frame.right * cos(turned) + frame.up * sin(turned);
  } else if (${isA('kind', 'leaf')}) {
    fat = 0.0;
  } else if (!${isA('kind', 'smoke')}) {
    let standing = ${isA('kind', 'flame')};
    let going = select(p.vel, vec3f(p.vel.xy * 0.05, 1.0), standing);
    let seen = vec2f(dot(going, frame.right), dot(going, frame.up)); let fast = length(seen);
    up = (frame.right * seen.x + frame.up * seen.y) / max(fast, 1e-4);
    if (fast < 1e-3) { up = frame.up; }
    if (standing) {
      // each as large as its own chance makes it: most of them low, and a few that stand up out of the rest
      let own = fract(p.phase * 7.31); let much = 0.55 + 1.5 * own * own * own;
      // broad at first and then drawn up thin; from over it, a tongue is seen from its end
      wide = p.size * much * 0.95; long = p.size * much * mix(0.7, 1.15 + 0.6 * gone, min(fast, 1.0));
      // it burns where it is, and is not carried off by the wind that bends it: what the air has moved it by is most of it taken back
      let slid = p.age / max(1.0 - exp(-2.4 * p.age), 1e-3) - 0.4167;
      middle += vec3f(p.vel.xy * -0.8 * slid, long * 0.85);
      bend = dot(p.vel.xy, frame.right.xy) * 0.11; fat = wide * 0.45;
    } else { long = p.size + fast * select(max(0.024, p.size * 0.12), 0.035, ${isA('kind', 'spark')}); fat = 0.0; }
  }
  var near = ${letGo('middle', 'max(long, wide)')};
  if (near > 0.0) { near = near * mtThrough(middle, -1); }
  let side = cross(up, cross(frame.right, frame.up));
  let world = middle + side * c.x * wide + up * c.y * long;
  if (near <= 0.015) { out.pos = vec4f(2.0, 2.0, 2.0, 1.0); return out; }
`,
  );
  // told by the chance it was born with and not by its place in the ring, which another has after it
  code = swap(
    code,
    '  out.alpha = p.alpha;\n',
    `  out.alpha = (p.alpha - 2.0 * kind) * near;\n  out.seed = vec4f(p.phase * 61.0, p.phase + p.age * (0.35 - 0.11 * p.phase), kind, p.age);
  out.more = vec4f(fat, select(p.size, bend, ${isA('kind', 'flame')}), select(0.0, 1.0, falls), gone);\n${forward}`,
  );
  code = swap(
    code,
    '  var soft = (1.0 - smoothstep(0.3, 1.0, r)) * in.fade;\n',
    `  if (${isA('in.seed.z', 'leaf')}) {
    // a leaf or a scrap of straw, whole until it is gone
    let a = (1.0 - smoothstep(-0.12, 0.12, sdLeaf(in.uv))) * smoothstep(1.0, 0.8, in.more.w) * in.alpha;
    return vec4f(finite(in.colour * (0.6 + 0.8 * fract(in.seed.x * 1.7)) * a), a);
  }
  if (${isA('in.seed.z', 'spark')}) {
    // a spark: a streak, and all of it light
    let line = (1.0 - smoothstep(0.15, 1.0, abs(in.uv.x))) * (1.0 - in.uv.y * in.uv.y);
    return vec4f(finite(in.colour * line * line * min(1.0, in.fade * 2.2) * in.alpha), 0.0);
  }
  // most of the corners of a card are none of it, nor is the first and the last of a puff, and there is no need to ask how far off what is behind them is
  if (r >= 1.0 && !${isA('in.seed.z', 'flame')}) { return vec4f(0.0); }
  var edge = 1.0;
  if (in.more.x > 0.0) { edge = mtEdge(in.pos, in.more.x); }
  if (edge <= 0.0) { return vec4f(0.0); }
  if (${isA('in.seed.z', 'flame')}) {
    let tongue = mtTongue(in.uv, in.seed.x, in.seed.w, in.more.w, in.more.y);
    if (tongue.a <= 0.0) { return vec4f(0.0); }
    if (in.uv.y < 0.1) {
      // torn, and not at a line: each place across it looks down by its own way
      let torn = textureSampleLevel(smokeNoise, smokeSampler, vec2f(in.uv.x * 0.11 + in.seed.x, in.uv.y * 0.04 - in.seed.w * 0.16), 0.0).g;
      let far = 6.0 + 30.0 * torn;
      edge = min(edge, (mtFoot(in.pos, in.more.x, far * 0.4) + mtFoot(in.pos, in.more.x, far)) * 0.5);
    }
    return finite4(tongue * vec4f(in.colour, 1.0) * in.alpha * edge * min(1.0, in.more.w * 7.0) * smoothstep(1.0, 0.85, in.more.w));
  }
  ${sun}
  if (${isA('in.seed.z', 'water')}) {
    let water = mtWater(in.uv, in.seed.x, in.seed.y, sun, in.more.z > 0.5, in.more.y);
    let lasts = select(in.fade, min(1.0, in.more.w * 9.0) * smoothstep(1.0, 0.7, in.more.w), in.more.z > 0.5);
    let a = water.x * lasts * in.alpha * edge;
    return vec4f(finite(in.colour * mtWaterLit(water.y, sun) * a), a);
  }
  if (${isA('in.seed.z', 'dust')}) {
    let dust = mtDust(in.uv, in.seed.x, in.seed.w, sun);
    let a = dust.x * in.fade * in.alpha * edge;
    return vec4f(finite(in.colour * mtDustLit(dust.y) * a), a);
  }
  // the last of a puff is the widest it is and the least to be seen, and is not worth lighting
  if (in.fade * in.alpha * edge < 0.012) { return vec4f(0.0); }
  let puff = mtPuff(in.uv, in.seed.x, in.seed.y, sun);
  var soft = puff.x * 1.25 * in.fade * edge;\n`,
  );
  code = swap(
    code,
    '@fragment fn fsMain(in: VsOut)',
    'fn finite4(c: vec4f) -> vec4f { return vec4f(finite(c.rgb), clamp(c.a, 0.0, 1.0)); }\n@fragment fn fsMain(in: VsOut)',
  );
  return swapAll(code, 'finite(in.colour * a), a);\n}', 'finite(in.colour * mtSmokeLit(puff) * a), a);\n}', 1);
}
