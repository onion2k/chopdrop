/**
 * What the trees ask of the renderer's shaders, spliced into them after the rest of `matter` has had its turn: of the card build, which draws leaves and
 * fronds, and of the patterned one, which draws their wood, solid, with the bark on it. Both do all of a tree's work in lines of their own and
 * are done with it before the renderer's begin, and what is not a tree goes by them as it was.
 *
 * A group of leaves says what it is in its pattern's eight floats: nothing, which is where the renderer looks for a kind of its own; how high the middle of its crown is; one,
 * for a tree; and `LEAF` or `SHADOW`, with the least share of its leaves it is ever drawn with after the point; then the colour of its wood, and how far a crown is drawn in as its
 * leaves grow. A group of wood says its colour and `WOOD_MARK`; then which layer its bark is in and where in it. A tree has no roughness, and tells in its place the one or two lamps it is lit by, `LAMP_BITS` of them to a lamp,
 * and over those how far a fire beside it has singed it, 0 to `SINGES`.
 * Its colour is told in whole numbers, `TOLD.colour` to one, and what is over in each is how fast its top is going that way, by which a leaf says how far it went (`stirred.ts`).
 *
 * In the vertex stage a tree gives to the wind and its leaves shiver, harder in the rotor's wash, which leans the placement's up; each card is as big as
 * `distances.ts` has it for how far off the tree is; and what is only for its shadow is put away. In the fragment stage it is lit by a shorter sum than the rest of the world: its
 * shadow is one compared tap, and the cloud over it is its whole tree's.
 */
import { swap } from '../splices';
import { STIRRED_WGSL } from '../stirred';
import { SHARES } from './distances';
import { UNPACK } from './packed';

/** Where the renderer places a vertex. */
const PLACED = '  let world = model * vec4f(position, 1.0);\n  var out: VsOut;\n  out.pos = frame.viewProj * world;\n';
/** What a group of a tree's says it is, which no pattern of the renderer's own does. */
export const WOOD_MARK = 77;
export const LEAF = 2;
export const SHADOW = 4;
/** How many bits a lamp's place is told in, counted from one, and so how many lamps a tree can be told of. */
export const LAMP_BITS = 6;
export const LAMPS = 2 ** LAMP_BITS - 1;
/** How many steps there are from a tree no fire has been by to one singed right through, and what one is told as, over its two lamps. */
export const SINGES = 15;
export const SINGE = 2 ** (2 * LAMP_BITS);
/** How a tree's colour is told, and how fast at the most it is said to lean, in metres a second a metre up it. */
export const TOLD = { colour: 4096, fastest: 6 };
/** How far off one leaf can be told from the next, in metres, and is seen to shiver. */
const SHIVERS_TO = 120;

/** The wind in a whole tree, which its wood and its leaves have to give to alike. */
const GUST = /* wgsl */ `
fn trWind(root: vec2f, up: f32, t: f32) -> vec3f {
  let gust = 0.5 + 0.5 * sin(t * 0.9 + dot(root, vec2f(0.021, 0.013)));
  let give = 0.00055 * up * up * gust;
  return vec3f(give * (0.7 + sin(t * 1.9 + root.x)), give * (0.4 + sin(t * 2.3 + root.y)), gust);
}
`;

/** How much of a lamp's light a leaf lets through to its other side, and what of it. */
const THROUGH = 'vec3f(0.42, 0.34, 0.13)';

/** The light on a tree at `w`, faced `n`: the sun wrapped a little way round it and through `lit` of the clouds, the sky, and what lamps there are, some of which comes through what is `thin`. */
const LIGHT = /* wgsl */ `
fn trLamp(w: vec3f, n: vec3f, which: u32, thin: f32) -> vec3f {
  let p = points[which];
  let to = p.position - w;
  let d2 = max(dot(to, to), 1e-8);
  let pl = to * inverseSqrt(d2);
  let cone = smoothstep(p.cosOuter, p.cosInner, dot(-pl, p.direction));
  let reach = clamp(1.0 - d2 / (p.radius * p.radius), 0.0, 1.0);
  let half = max(frame.falloffHalf, 1e-6);
  let facing = dot(n, pl);
  let gets = max((facing + 0.12) / 1.12, 0.0) + thin * max(-facing, 0.0) * ${THROUGH};
  return p.colour * gets * (DIFFUSE * p.intensity * cone * reach * reach / (1.0 + d2 / (half * half)));
}
/** How much of the sun gets to a place past what stands before it. */
fn trSun(w: vec3f) -> f32 {
  if (SHADOWS && shadows.sunParams.z > 0.5) {
    let sp = shadows.sun * vec4f(w, 1.0);
    let uv = vec2f(sp.x, -sp.y) * 0.5 + 0.5;
    let edge = max(abs(uv.x * 2.0 - 1.0), abs(uv.y * 2.0 - 1.0));
    if (edge < 1.0 && sp.z >= 0.0 && sp.z <= 1.0) {
      let shade = textureSampleCompareLevel(sunShadow, cmp, uv, sp.z - shLift() * 13.0);
      return mix(shade, 1.0, smoothstep(1.0 - max(shadows.sunParams.w, 1e-3), 1.0, edge));
    }
  }
  return 1.0;
}
fn trLight(w: vec3f, n: vec3f, f0: vec3f, sun: vec3f, lamps: f32, thin: f32) -> vec3f {
  var colour = f0 * sun * DIFFUSE * frame.sunColour;
  let sky = textureSampleLevel(envSpecular, samp, n, frame.maxLod).rgb;
  colour += f0 * sky * frame.ambient;
  // the one or two lamps this tree was told it is lit by, and no more: the rest of them do not reach it
  if (POINT_LIGHTS && lamps > 0.5) {
    let which = u32(lamps);
    // a leaf close by a lamp is bleached by it
    let pale = mix(vec3f(dot(f0, vec3f(0.3, 0.5, 0.2))), f0, 0.55) * 0.85;
    colour += pale * trLamp(w, n, (which & ${LAMPS}u) - 1u, thin);
    if (which > ${LAMPS}u) { colour += pale * trLamp(w, n, (which >> ${LAMP_BITS}u) - 1u, thin); }
  }
  return colour;
}
`;

/** The bark on a piece of wood, laid on from whichever side it most faces. Red is how light it is, and green and blue how it is turned along that side's two ways. */
const BARK = /* wgsl */ `
@group(0) @binding(12) var cardImages: texture_2d_array<f32>;
@group(0) @binding(13) var cardSampler: sampler;
struct Bark { light: f32, tilt: vec3f };
fn trBark(at: vec3f, cell: vec3f) -> Bark {
  let p = at / vec3f(0.8, 0.8, 1.6);
  let dx = dpdx(p); let dy = dpdy(p);
  let lod = clamp(0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-12)) + 7.0, 0.0, 5.0);
  let a = abs(cross(dx, dy));
  let side = select(select(vec2f(p.x, -p.y), vec2f(p.x, -p.z), a.y > a.z), vec2f(p.y, -p.z), a.x > max(a.y, a.z));
  let edge = 0.5 * exp2(lod) / 256.0;
  let uv = cell.yz + clamp(fract(side), vec2f(edge), vec2f(1.0 - edge)) * vec2f(0.24, select(0.49, 0.37, cell.x == 4.0));
  let t = textureSampleLevel(cardImages, cardSampler, uv, i32(cell.x) - 1, lod);
  let turn = (t.gb - 0.5) * 2.0;
  return Bark(t.r, select(select(vec3f(turn.x, -turn.y, 0.0), vec3f(turn.x, 0.0, -turn.y), a.y > a.z), vec3f(0.0, turn.x, -turn.y), a.x > max(a.y, a.z)));
}
`;

/** How fast a tree is leaning, by what is over in its colour. */
const GOING = /* wgsl */ `
fn trGoing(told: vec3f) -> vec3f { return (fract(told) - 0.5) * ${2 * TOLD.fastest}.0; }
/** How far a tree is singed, 0 to 1, and its lamps, a quarter over so that no rounding makes them others. */
fn trTold(told: f32) -> vec2f {
  let singed = floor(told / ${SINGE}.0);
  return vec2f(singed / ${SINGES}.0, told - singed * ${SINGE}.0 + 0.25);
}
/** The heat is under a tree, and goes as far up it as there was enough. */
fn trSinged(singed: f32, high: f32) -> f32 { return clamp(singed * 2.0 - high * 0.95, 0.0, 1.0) * step(0.01, singed); }
${STIRRED_WGSL}`;

const BEFORE = 'fn ggx(';
const quads = (code: string): string => `diagnostic(off, derivative_uniformity);\n${code}`;

/** The wood, in the patterned build. Its normal is as long as it is open to the sky. */
export function woodMatter(code: string): string {
  code = swap(quads(code), '@vertex fn vsMain(', `${GUST}${GOING}\n@vertex fn vsMain(`);
  code = swap(code, BEFORE, `${LIGHT}${BARK}\n${BEFORE}`);
  code = swap(
    code,
    PLACED,
    /* wgsl */ `  var world = model * vec4f(position, 1.0);
  var out: VsOut;
  var stir = 1.0;
  if (pattern.w == ${WOOD_MARK}.0) { world = vec4f(world.xy + trWind(m3.xy, position.z, frame.spare0).xy, world.zw); }
  out.pos = frame.viewProj * world;
  let going = trGoing(material.rgb);
  if (pattern.w == ${WOOD_MARK}.0 && dot(going, going) > 1e-4) { stir = stirred(out.pos, out.pos - frame.viewProj * vec4f(going * position.z * ours.since, 0.0)); }
`,
  );
  code = swap(
    code,
    '  out.pattern = pattern;\n',
    /* wgsl */ `  out.pattern = pattern;
  if (pattern.w == ${WOOD_MARK}.0) {
    let told = trTold(material.a);
    out.albedo = pattern.xyz * mix(1.0, 0.16, trSinged(told.x, position.z / 9.0));
    let trTo = normalize(frame.sunDir);
    out.pattern = vec4f(stir + min(length(normal), 1.0) * 0.4, mtSun(m3.xyz, trTo, frame.spare0) * mtCraft(world.xyz, trTo).x, told.y, pattern.w);
    out.local = (model * vec4f(position, 0.0)).xyz;
  }
`,
  );
  return swap(
    code,
    '  let n = normalize(in.normal);\n',
    /* wgsl */ `  if (in.pattern.w == ${WOOD_MARK}.0) {
    let bark = trBark(in.local, in.second);
    let barkN = normalize(normalize(in.normal) + bark.tilt * 0.9);
    let barkSun = max((dot(barkN, normalize(frame.sunDir)) + 0.2) / 1.2, 0.0) * trSun(in.world) * in.pattern.y;
    return vec4f(finite(trLight(in.world, barkN, in.albedo * bark.light * 5.0 * fract(in.pattern.x), vec3f(barkSun), in.pattern.z, 0.0) * frame.exposure), stirKept(floor(in.pattern.x)));
  }
  let n = normalize(in.normal);
`,
  );
}

/** A leaf, or a twig, at a pixel. The image's red is how light it is there, a half being the group's own colour, its green and blue the way it is turned in the card's own plane, and its alpha the cut. */
const LEAF_AT = /* wgsl */ `
/** A normal turned by a slope along the card's two ways, which are found by how the place and the picture change across the pixel. */
fn trTurned(n: vec3f, dp1: vec3f, dp2: vec3f, uv: vec2f, slope: vec2f) -> vec3f {
  let du1 = dpdx(uv); let du2 = dpdy(uv);
  let a = cross(dp2, n); let b = cross(n, dp1);
  let t = a * du1.x + b * du2.x; let s = a * du1.y + b * du2.y;
  return normalize(n + (t * slope.x + s * slope.y) * inverseSqrt(max(max(dot(t, t), dot(s, s)), 1e-12)));
}
fn trLeaf(in: VsOut, front: bool) -> vec4f {
  let texel = textureSampleBias(cardImages, cardSampler, in.uv, i32(in.card.x + 0.5) - 1, -0.8);
  if (texel.a < in.card.y) { discard; }
  let eye = frame.camPos - in.world;
  let v = normalize(eye);
  // a card seen by its edge is a streak, and goes before it is one: there are always others that are not
  let dx = dpdx(in.world); let dy = dpdy(in.world);
  let across = normalize(cross(dx, dy));
  if (grainAt(in.pos.xy) > smoothstep(0.06, 0.26, abs(dot(across, v)))) { discard; }
  let l = normalize(frame.sunDir);
  let leafy = in.local.y;
  // each leaf is turned its own way, and has an upper side and an under one, which is the paler and the darker for being under
  // past where one can be told from the next they are all turned alike, and what each gives back of the sun is lost among them
  let close = in.local.z > 0.0;
  var n = normalize(in.normal);
  if (close) { n = trTurned(n, dx, dy, in.uv, (texel.gb - 0.5) * 1.7); }
  let open = in.roughness * select(0.62, 1.0, front);
  let ink = max(0.05, 0.4 + (texel.r - 0.42) * 2.1) * 2.0;
  let f0 = in.albedo * ink * mix(0.22, 1.0, open);
  let lit = trSun(in.world) * in.local.x;
  let ndl = max((dot(n, l) + 0.25) / 1.25, 0.0);
  // the sun on a leaf's other side comes through it, green-gold, by its own turn and not the crown's, and on to those behind it for some way in from the edge
  let toward = clamp(dot(-v, l) * 0.5 + 0.5, 0.0, 1.0);
  var side = across * select(-1.0, 1.0, dot(across, v) > 0.0);
  if (close) { side = trTurned(side, dx, dy, in.uv, (texel.gb - 0.5) * 1.7); }
  var past = lit;
  if (close && toward > 0.55) { past = max(lit, trSun(in.world + l * 1.8) * in.local.x * smoothstep(0.55, 0.8, toward) * 0.8); }
  let through = max(-dot(side, l), 0.0) * (0.2 + 0.95 * toward * toward) * open * leafy * past;
  var colour = trLight(in.world, n, f0, vec3f(ndl * lit) + through * vec3f(1.45, 1.4, 0.4), in.pattern.x, leafy);
  // and a leaf is waxed, and gives back a little of the sun as it is
  if (close) {
    let gleam = pow(max(dot(n, normalize(l + v)), 0.0), 14.0) * leafy * open * texel.r;
    colour += frame.sunColour * (gleam * lit * 0.035);
  }
  return vec4f(finite(colour * frame.exposure), stirKept(in.pattern.y));
}
`;

/** The leaves, in the carded build. */
export function leafMatter(code: string): string {
  code = swap(quads(code), '@vertex fn vsMain(', `${GUST}${GOING}${UNPACK}${SHARES}\n@vertex fn vsMain(`);
  code = swap(code, BEFORE, `${LIGHT}\n${BEFORE}`);
  code = swap(code, '@fragment fn fsMain(', `${LEAF_AT}\n@fragment fn fsMain(`);
  code = swap(
    code,
    PLACED,
    /* wgsl */ `  var world = model * vec4f(position, 1.0);
  var out: VsOut;
  var own = vec4f(0.0);
  var close = 0.0;
  var stir = 1.0;
  var singed = 0.0;
  // what is only for the shadow it casts is in no picture, and is done with here
  if (pattern.z > 0.5 && pattern.w > ${SHADOW - 0.5}) { out.pos = vec4f(0.0, 0.0, -2.0, 1.0); return out; }
  if (pattern.z > 0.5) {
    let t = frame.spare0;
    let up = vec3f(0.0, 0.0, pattern.y);
    let middle = m3.xyz + m2.xyz * up.z;
    let eye = frame.camPos - middle;
    let far = length(eye);
    let offset = trOffset(normal.y);
    let pivot = position - offset;
    own = trSelf(normal.z);
    let share = trShare(far, fract(pattern.w));
    var size = trSize(own.x, share);
    // a card on the far side of a crown is behind it, and shrinks away before it is there
    if (own.w > 0.5) { size *= smoothstep(-0.7, -0.4, dot(normalize((model * vec4f(pivot - up, 0.0)).xyz), eye / far)); }
    // singed leaves shrink and are not cut off at a line, since a card's corners do not agree to the centimetre where its middle is, and one without some of them is a streak
    singed = trSinged(trTold(material.a).x, pivot.z / (1.7 * up.z));
    size *= smoothstep(0.0, 0.15, fract(own.x * 61.7) + 0.15 - singed * 0.6);
    // and what has gone altogether is no more work
    if (size <= 0.0) { out.pos = vec4f(0.0, 0.0, -2.0, 1.0); return out; }
    // as its leaves grow its crown is drawn in, or it would grow with them
    let at = up + (pivot - up) * trDrawnIn(share, second.w) + offset * size;
    world = model * vec4f(at, 1.0);
    let wind = trWind(m3.xy, at.z, t);
    world = vec4f(world.xy + wind.xy, world.zw);
    // a leaf shivers by a centimetre or two, which is not seen past here
    var going = trGoing(material.rgb) * at.z;
    let near = 1.0 - smoothstep(${SHIVERS_TO - 30}.0, ${SHIVERS_TO}.0, far);
    if (near > 0.0) {
      close = 1.0;
      let lean = length(m2.xy) / max(length(m2.xyz), 1e-4);
      let p = dot(world.xyz, vec3f(2.3, 1.7, 2.9));
      // slowly in the wind, and fast as well in the rotor's air: each at a rate of its own that never changes, since a rate
      // that went by the lean, over all the time there has been, threw every leaf to another place at each change of it
      let slow = near * (0.010 + 0.008 * wind.z);
      let quick = near * min(lean, 0.6) * 0.05;
      world += vec4f(slow * sin(vec3f(5.1, 4.3, 6.1) * t + p * vec3f(1.0, 1.31, 0.83)) * vec3f(1.0, 1.0, 0.7), 0.0);
      if (quick > 0.0) {
        let turn = vec3f(13.3, 11.2, 15.9) * t + p * vec3f(1.7, 2.1, 1.4);
        world += vec4f(quick * sin(turn) * vec3f(1.0, 1.0, 0.7), 0.0);
        going += quick * cos(turn) * vec3f(13.3, 11.2, 11.1);
      }
    }
    out.pos = frame.viewProj * world;
    if (dot(going, going) > 1e-4) { stir = stirred(out.pos, out.pos - frame.viewProj * vec4f(going * ours.since, 0.0)); }
  } else { out.pos = frame.viewProj * world; }
`,
  );
  code = swap(
    code,
    '  out.pattern = pattern;\n',
    /* wgsl */ `  out.pattern = pattern;
  if (pattern.z > 0.5) {
    let leafy = select(0.0, 1.0, uv.y < 16.0);
    let hue = clamp(floor(uv.y), 0.0, 15.0) / 15.0 - 0.5;
    out.normal = (model * vec4f(trWay(normal.x), 0.0)).xyz;
    out.albedo = select(second.rgb * select(vec3f(1.0), vec3f(1.5, 1.05, 0.5), uv.y >= 17.0), floor(material.rgb) / ${TOLD.colour}.0 * vec3f(1.0 + 0.35 * hue, 1.0 + 0.1 * hue, 1.0 - 0.2 * hue), leafy > 0.5) * mix(0.72, 1.28, own.z);
    out.albedo = mix(out.albedo, vec3f(0.125, 0.062, 0.026) * mix(0.35, 1.3, own.z), singed * 0.92);
    out.roughness = own.y;
    let trTo = normalize(frame.sunDir);
    out.local = vec3f(mtSun(m3.xyz, trTo, frame.spare0) * mtCraft(world.xyz, trTo).x, leafy, close);
    out.pattern = vec4f(trTold(material.a).y, stir, pattern.z, pattern.w);
  }
`,
  );
  return swap(
    code,
    '  let cardLayer = clamp(',
    '  if (in.pattern.z > 0.5) { return trLeaf(in, front); }\n  let cardLayer = clamp(',
  );
}
