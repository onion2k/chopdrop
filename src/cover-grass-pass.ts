/**
 * The grass, grown and drawn on the GPU, near enough as the renderer's own pass has it, and in that pass's place.
 *
 * As there, no blade is kept: each is worked out every frame from a hash of its place, thinned with distance, and what is
 * left is widened, so a million of them cost no memory and a field to the horizon costs what its near part does. The
 * renderer's stands them on one flat height a square, colours them alike and mows them; and it grows a chunk of twenty-four
 * metres and one kind at a time, which on ground of eight kinds, as thick as this has to be, took 3.5 ms. So here:
 *  - places are looked at a tile at a time (`cover-tiles.ts`), and nearly every one is a blade that is drawn;
 *  - a blade stands on the very triangle that is drawn, and is lit by its slope and coloured by the ground's own picture at
 *    its root, so there is no line where the grass leaves off;
 *  - all there is to know of a blade that takes noise, the tussock it is in, how the wind and the rotor bend it, how much
 *    straw it is, what the clouds let by, is worked out once for it here and not once a corner.
 * An entry is drawn as three blades, one of them bent and two beside it straight, or a stalk with seed or a flower at its head.
 */
import { BAND, GRASS_HASH_WGSL, GROUND_NOISE_WGSL, MAX_BEND } from 'artshape-render/game/grass';
import type { Camera } from 'artshape-render/gpu/camera';
import { AIR_WGSL } from './cover-air';
import { KINDS, REED, grassField, type GrassKind } from './cover-grass';
import { FINE, type CoverLand } from './cover-land';
import { POINT_WGSL, coverSource, lampsWGSL } from './cover-light';
import { LAYER } from './detail';
import type { CoverFrame } from './cover-things-pass';
import { CoverTiles, GRASS, SIDE, thinnedFor } from './cover-tiles';
import type { GroundMap } from './ground-map';
import { CLOUDS } from './matter/clouds';

const UNIFORM = 68;
const ENTRY = 48;
/** Corners an entry has near and far, the far ones numbered on from the near, by which the one shader knows them. */
const CORNERS = [15, 9] as const;
/** Numbers a kind is, and the land after them. */
export const KIND = 20,
  LAND = 24;

const COMMON = /* wgsl */ `
struct Grass {
  eye: vec3f, near: f32,
  mid: f32, far: f32, pixel: f32, density: f32,
  wind: vec4f,
  // how far the gusts are carried and the time, and how far off a lamp is half of what it was
  gust: vec3f, half: f32,
  rotor: vec4f,
  sun: vec3f, lamps: f32,
  planes: array<vec4f, 6>,
  through: mat4x4f,
  shadows: f32,
};
struct Kind {
  root: vec3f, height: f32,
  tip: vec3f, spread: f32,
  width: f32, own: f32, share: f32, gaps: f32,
  tussock: f32, stalks: f32, flowers: f32, straw: f32,
  lean: f32, give: f32, _a: f32, _b: f32,
};
/** The kinds, and what the land is: where it begins and its middle, by which its picture is in quarters, the sides of its squares and of the finer grid's, how many there are, how wide its picture is, and what each quarter is a share of. */
struct Land { kinds: array<Kind, 8>, origin: vec2f, middle: vec2f, cell: f32, fine: f32, squares: f32, span: f32, albedo: array<vec4f, 4> };
const BAND: f32 = ${BAND};
const MAX_BEND: f32 = ${MAX_BEND};
const CAPACITY: u32 = ${GRASS.capacity}u;
${GRASS_HASH_WGSL}${GROUND_NOISE_WGSL}`;

/** The growth: `tally` marks which places of each tile have a blade, `scan` says where each tile's go in the list, `grow` writes them there, in the tiles' order, so that the same picture is drawn the same. */
const GROWTH =
  COMMON +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> grass: Grass;
@group(0) @binding(1) var<uniform> land: Land;
@group(0) @binding(2) var<storage, read> tiles: array<vec4i>;
@group(0) @binding(3) var field: texture_2d<u32>;
@group(0) @binding(4) var bare: texture_2d<u32>;
@group(0) @binding(5) var heights: texture_2d<f32>;
@group(0) @binding(6) var ground: texture_2d_array<f32>;
@group(0) @binding(7) var tiled: sampler;
@group(0) @binding(8) var<storage, read_write> blades: array<vec4u>;
@group(0) @binding(9) var<storage, read_write> counts: array<atomic<u32>, 12>;
// two a tile: which places have a blade and which of those are near, a bit each; and where its near and its far start
@group(0) @binding(10) var<storage, read_write> marked: array<vec4u>;
${POINT_WGSL}
@group(0) @binding(11) var<storage, read> lamps: array<Point>;

const APART: f32 = ${GRASS.apart};
${AIR_WGSL}${CLOUDS(`textureSampleLevel(ground, tiled, uv, ${LAYER.broad}, level)`)}${lampsWGSL('lamps', 'grass.lamps', 'grass.half')}
/** The share of the blades kept at a distance. */
fn keepAt(d: f32) -> f32 {
  return min(1.0, (grass.near / d) * (grass.near / d)) * (1.0 - smoothstep(grass.far * 0.7, grass.far, d)) * grass.density;
}
/** How thick the tussocks are at a place, 0 to 1, for tussocks this far across. */
fn tussockAt(p: vec2f, across: f32) -> f32 {
  return clamp((groundNoise(p / across + 17.3) * 0.68 + groundNoise(p / (across * 0.37) + 4.1) * 0.32 - 0.5) * 1.5 + 0.5, 0.0, 1.0);
}
struct Place { side: u32, kind: u32, id: u32, thick: f32, root: vec3f, kept: f32, slope: vec2f, grown: f32, d: f32 };

/** What grows at the t-th place of a tile, if anything: a side of 0 for nothing, 1 near, 2 far. */
fn placeAt(tile: vec4i, t: u32) -> Place {
  var o: Place;
  let level = u32(tile.z);
  let at = tile.xy + vec2i(i32((t % ${SIDE}u) << level), i32((t / ${SIDE}u) << level));
  let key = grassHash(grassHash(bitcast<u32>(at.x) + 11u) + bitcast<u32>(at.y));
  // the coarser the lattice this place is on, the further off it is kept, and the further it may stray
  let both = u32(at.x | at.y);
  let step = select(select(select(1u, 2u, (both & 1u) == 0u), 4u, (both & 3u) == 0u), 8u, (both & 7u) == 0u);
  let most = 1.0 / f32(step * step);
  let rank = mix(select(most * 0.25, 0.0, step == 8u), most, grassUnit(grassHash(key + 1u)));
  let p = land.origin + (vec2f(at) + vec2f(f32(key & 255u), f32((key >> 8u) & 255u)) / 256.0 * f32(step)) * APART;
  let first = keepAt(distance(p, grass.eye.xy)) * (1.0 + BAND);
  if (rank >= first) { return o; }
  // which kind grows is asked a square or so away, by the blade, so that two kinds run into each other
  let g = (p - land.origin) / land.cell;
  let stray = vec2f(grassUnit(grassHash(key + 11u)), grassUnit(grassHash(key + 12u))) * 1.6 - 0.8;
  let last = vec2i(i32(land.squares) - 1);
  let square = vec2i(floor(g));
  if (any(square < vec2i(0)) || any(square > last)) { return o; }
  let grows = textureLoad(field, clamp(vec2i(floor(g + stray)), vec2i(0), last), 0).r;
  let stood = textureLoad(bare, vec2i(floor(g * land.cell / land.fine)), 0).r;
  if (grows == 0u || (stood & 1u) == 1u || (stood == 2u && grows != ${REED}u)) { return o; }
  let kind = grows - 1u;
  let k = land.kinds[kind];
  // bare between the tussocks
  let thick = tussockAt(p, k.tussock);
  if (thick + 0.12 * (grassUnit(grassHash(key + 9u)) - 0.5) < k.gaps) { return o; }
  // the height and the slope of the triangle it stands on
  let into = g - vec2f(square);
  let h00 = textureLoad(heights, square, 0).r;
  let h11 = textureLoad(heights, square + 1, 0).r;
  var rise: vec2f;
  if (into.x >= into.y) { let h10 = textureLoad(heights, square + vec2i(1, 0), 0).r; rise = vec2f(h10 - h00, h11 - h10); }
  else { let h01 = textureLoad(heights, square + vec2i(0, 1), 0).r; rise = vec2f(h11 - h01, h01 - h00); }
  o.root = vec3f(p, h00 + dot(rise, into));
  o.d = max(distance(o.root, grass.eye), 1e-3);
  o.kept = keepAt(o.d) * k.share;
  if (rank >= o.kept * (1.0 + BAND)) { return o; }
  let tall = k.height * (1.0 + k.spread) * 1.6;
  for (var q = 0; q < 6; q++) {
    if (dot(grass.planes[q].xyz, o.root + vec3f(0.0, 0.0, tall * 0.5)) + grass.planes[q].w < -tall) { return o; }
  }
  o.kind = kind;
  o.id = key;
  o.thick = thick;
  o.slope = rise / land.cell;
  o.grown = clamp((o.kept * (1.0 + BAND) - rank) / (BAND * o.kept + 1e-4), 0.0, 1.0);
  o.side = select(1u, 2u, o.d > grass.mid * (0.85 + 0.3 * grassUnit(grassHash(key + 5u))));
  return o;
}

var<workgroup> bits: array<atomic<u32>, 4>;

@compute @workgroup_size(64) fn tally(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) t: u32) {
  let side = placeAt(tiles[wg.x], t).side;
  let bit = 1u << (t & 31u);
  if (side > 0u) { atomicOr(&bits[t >> 5u], bit); }
  if (side == 1u) { atomicOr(&bits[2u + (t >> 5u)], bit); }
  workgroupBarrier();
  if (t == 0u) { marked[2u * wg.x] = vec4u(atomicLoad(&bits[0]), atomicLoad(&bits[1]), atomicLoad(&bits[2]), atomicLoad(&bits[3])); }
}

var<workgroup> sums: array<vec2u, 256>;
fn inTile(g: u32) -> vec2u {
  let m = marked[2u * g];
  let near = countOneBits(m.z) + countOneBits(m.w);
  return vec2u(near, countOneBits(m.x) + countOneBits(m.y) - near);
}

@compute @workgroup_size(256) fn scan(@builtin(local_invocation_index) t: u32) {
  // each thread a run of the tiles, summed, then the runs' sums scanned across the workgroup
  let n = atomicLoad(&counts[9]);
  let per = (n + 255u) / 256u;
  let start = min(t * per, n);
  let end = min(start + per, n);
  var own = vec2u(0u);
  for (var g = start; g < end; g++) { own += inTile(g); }
  sums[t] = own;
  workgroupBarrier();
  for (var o = 1u; o < 256u; o *= 2u) {
    var v = sums[t];
    if (t >= o) { v += sums[t - o]; }
    workgroupBarrier();
    sums[t] = v;
    workgroupBarrier();
  }
  var base = vec2u(0u);
  if (t > 0u) { base = sums[t - 1u]; }
  for (var g = start; g < end; g++) {
    marked[2u * g + 1u] = vec4u(base, 0u, 0u);
    base += inTile(g);
  }
  if (t == 255u) {
    // the near first, and then as many far as there is room for
    let near = min(sums[255].x, CAPACITY);
    atomicStore(&counts[1], near);
    atomicStore(&counts[5], min(sums[255].y, CAPACITY - near));
  }
}

/** The land's own picture there, as it is drawn with it. */
fn groundUnder(p: vec2f) -> vec3f {
  let quarter = select(0, 1, p.x >= land.middle.x) + select(0, 2, p.y >= land.middle.y);
  return land.albedo[quarter].rgb * 2.0 * textureSampleLevel(ground, tiled, p / land.span, quarter, 1.0).rgb;
}

@compute @workgroup_size(64) fn grow(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) t: u32) {
  let m = marked[2u * wg.x];
  let word = t >> 5u;
  let bit = 1u << (t & 31u);
  if ((m[word] & bit) == 0u) { return; }
  let below = vec2u(select(bit - 1u, 0xffffffffu, word == 1u), select(0u, bit - 1u, word == 1u));
  let start = marked[2u * wg.x + 1u].xy;
  let nearBelow = countOneBits(m.z & below.x) + countOneBits(m.w & below.y);
  var slot = start.x + nearBelow;
  if ((m[word + 2u] & bit) == 0u) {
    let far = start.y + countOneBits(m.x & below.x) + countOneBits(m.y & below.y) - nearBelow;
    if (far >= atomicLoad(&counts[5])) { return; }
    slot = CAPACITY - 1u - far;
  } else if (slot >= atomicLoad(&counts[1])) { return; }

  let b = placeAt(tiles[wg.x], t);
  let k = land.kinds[b.kind];
  let xy = b.root.xy;
  // each tussock is combed its own way, and every blade falls out from its middle a little
  let yaw = grassUnit(grassHash(b.id + 3u)) * 6.2831853;
  let comb = groundNoise(xy / (k.tussock * 2.3) + 3.7) * 12.566;
  var lean = normalize(vec2f(-sin(yaw), cos(yaw)) + vec2f(cos(comb), sin(comb)) * 0.9 + 1e-4) * k.lean * (0.5 + 1.5 * grassUnit(grassHash(b.id + 8u)));
  lean += b.slope * 0.12 + airBend(b.root, k.give, grassUnit(grassHash(b.id + 6u)), grass.wind, grass.gust, grass.rotor);
  let patchy = groundNoise(xy / 6.5) * 0.65 + groundNoise(xy / 1.9) * 0.35;
  // where it has been let grow: longer, and more of it gone to straw
  let rough = smoothstep(0.35, 0.75, groundNoise(xy / 13.0 + 51.0) * 0.7 + groundNoise(xy / 4.7 + 13.0) * 0.3);
  // a stalk stands over the rest, with seed at its head, or a flower where they grow
  let chance = grassUnit(grassHash(b.id + 7u));
  let seeded = k.stalks * 2.0 * groundNoise(xy / 9.0 + 31.0);
  let blooms = k.flowers * 1.1 * smoothstep(0.55, 0.8, groundNoise(xy / 7.0 + 71.0));
  let stalk = select(select(0u, 2u, chance < seeded + blooms), 1u, chance < seeded) * select(0u, 1u, b.side == 1u);
  var tall = k.height * (1.0 + k.spread * (grassUnit(grassHash(b.id + 2u)) * 2.0 - 1.0)) * mix(0.42, 1.38, smoothstep(k.gaps, min(k.gaps + 0.55, 1.0), b.thick)) * mix(0.62, 1.4, rough) * b.grown;
  tall *= array<f32, 3>(1.0, 1.35, 1.0)[stalk];
  let width = max(k.width * min(3.2, inverseSqrt(max(b.kept, 0.09))), b.d * grass.pixel);
  let dry = smoothstep(0.0, 0.25, k.straw * (0.3 + 0.9 * patchy + 1.1 * rough) - grassUnit(grassHash(b.id + 5u)));
  let tone = (0.8 + 0.4 * grassUnit(grassHash(b.id + 4u))) * mix(0.82, 1.2, patchy);
  let under = mix(groundUnder(xy), vec3f(1.0), k.own);
  let low = vec4f(b.root, bitcast<f32>(pack2x16float(vec2f(tall, width))));
  let shone = coverLamps(normalize(vec3f(-b.slope, 1.0)), b.root + vec3f(0.0, 0.0, tall * 0.6));
  blades[3u * slot] = bitcast<vec4u>(low);
  blades[3u * slot + 2u] = vec4u(pack2x16float(shone.rg), pack2x16float(vec2f(shone.b, 0.0)), 0u, 0u);
  blades[3u * slot + 1u] = vec4u(
    pack2x16float(lean),
    pack4x8unorm(vec4f(b.slope / 3.0 + 0.5, mtSun(b.root, grass.sun, grass.gust.z), dry)),
    pack4x8unorm(vec4f(sqrt(under), tone * 0.6)),
    (b.id & ~31u) | (stalk << 3u) | b.kind);
}
`;

/** One entry drawn: near, a blade of three triangles and two beside it of one, or a stalk with its head and one beside it; far, three of one. */
const STAGE =
  COMMON +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> grass: Grass;
@group(1) @binding(1) var<uniform> land: Land;
@group(1) @binding(2) var<storage, read> blades: array<vec4u>;

// how far up its blade each corner is and how far across it, and which of the entry's blades it is of
const LEAF_U = array<f32, 15>(0.0, 0.0, 0.55, 0.0, 0.55, 0.55, 0.55, 0.55, 1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 1.0);
const LEAF_A = array<f32, 15>(-0.5, 0.5, 0.4, -0.5, 0.4, -0.4, -0.4, 0.4, 0.0, -0.5, 0.5, 0.0, -0.5, 0.5, 0.0);
const LEAF_S = array<u32, 15>(0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 1u, 1u, 1u, 2u, 2u, 2u);
const STALK_U = array<f32, 15>(0.0, 0.0, 0.76, 0.0, 0.76, 0.76, 0.72, 0.85, 0.85, 0.85, 0.85, 1.0, 0.0, 0.0, 1.0);
const STALK_A = array<f32, 15>(-0.2, 0.2, 0.16, -0.2, 0.16, -0.16, 0.0, 1.0, -1.0, -1.0, 1.0, 0.0, -0.5, 0.5, 0.0);
const STALK_S = array<u32, 15>(0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 2u, 2u, 2u);

@vertex fn vsMain(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VsOut {
  // the far ones are numbered on from the near, and kept from the other end of the list
  let far = vi >= ${CORNERS[0]}u;
  let slot = select(ii, CAPACITY - 1u - ii, far);
  let low = bitcast<vec4f>(blades[3u * slot]);
  let e = blades[3u * slot + 1u];
  let shone = blades[3u * slot + 2u].xy;
  var root = low.xyz;
  let size = unpack2x16float(bitcast<u32>(low.w));
  let some = unpack4x8unorm(e.y);
  let own = unpack4x8unorm(e.z);
  let slope = (some.xy - 0.5) * 3.0;
  let k = land.kinds[e.w & 7u];
  let stalk = (e.w >> 3u) & 3u;
  var id = e.w & ~31u;
  var u: f32; var across: f32; var which: u32;
  if (far) { let c = vi - ${CORNERS[0]}u; u = LEAF_U[9u + c % 3u]; across = LEAF_A[9u + c % 3u]; which = c / 3u; }
  else if (stalk > 0u) { u = STALK_U[vi]; across = STALK_A[vi]; which = STALK_S[vi]; }
  else { u = LEAF_U[vi]; across = LEAF_A[vi]; which = LEAF_S[vi]; }
  var height = size.x;
  var width = size.y;
  var lean = unpack2x16float(e.x);
  if (which > 0u) {
    // its neighbours, a hand's breadth off, as far as the next place is
    id = grassHash(id + which * 977u);
    let off = (vec2f(f32(id & 255u), f32((id >> 8u) & 255u)) / 255.0 - 0.5) * (0.12 + width * 6.0);
    root += vec3f(off, dot(slope, off));
    height *= 0.55 + 0.45 * f32((id >> 16u) & 255u) / 255.0;
    lean += off * 2.0;
  }
  let head = stalk > 0u && vi > 5u && vi < 12u;
  if (stalk > 0u && vi < 12u) {
    // a flower is as large on a tall stalk as on a short one, and so is a reed's head; a grass has seed down a quarter of it
    let long = min(0.28, select(select(0.28 * height, 0.2, k.own > 0.5), 0.035, stalk == 2u) / max(height, 0.05));
    u = select(u / 0.76 * (1.0 - 0.86 * long), 1.0 - (1.0 - u) / 0.28 * long, head);
  }
  let theta = clamp(length(lean), 1e-3, MAX_BEND);
  let dir = lean / max(length(lean), 1e-6);
  let yaw = f32(id >> 20u) * 0.0061;
  // seen side on as often as not, whichever way it falls
  let side = normalize(vec2f(cos(yaw), sin(yaw)) + vec2f(-dir.y, dir.x) * 0.8 + 1e-4);
  let up = sin(theta * u) / theta * height;
  let reach = (1.0 - cos(theta * u)) / theta * height;
  if (head) { width = max(width * 0.9, select(0.011, 0.018, stalk == 2u)); }
  let world = root + vec3f(dir * reach + side * across * width, up - 0.02);
  let tangent = vec3f(dir * sin(theta * u), cos(theta * u));
  var n = normalize(cross(vec3f(side, 0.0), tangent));
  if (dot(n, grass.eye - world) < 0.0) { n = -n; }
  n = normalize(mix(n, normalize(vec3f(-slope, 1.0)), 0.72));

  var colour = mix(k.root, k.tip, pow(u, 0.75)) * own.a / 0.6;
  // straw: some of every tussock, and most of some
  let pale = max(k.tip.g, k.tip.r);
  colour = mix(colour, vec3f(1.62, 1.3, 0.86) * pale * mix(0.5, 1.05, u), some.w * 0.75);
  if (head) { colour = mix(vec3f(1.45, 1.12, 0.74) * pale, vec3f(0.075, 0.04, 0.02), k.own); }
  colour *= own.rgb * own.rgb;
  // dry, it has lost the green of the ground it stands on, and is paper and not brass
  colour = mix(colour, dot(colour, vec3f(0.35, 0.55, 0.1)) * vec3f(1.2, 1.0, 0.52), max(some.w * 0.7, f32(head) * 0.6) * (1.0 - k.own));
  if (head && stalk == 2u) { colour = array<vec3f, 4>(vec3f(0.42, 0.4, 0.34), vec3f(0.42, 0.29, 0.04), vec3f(0.2, 0.1, 0.24), vec3f(0.36, 0.33, 0.24))[u32(groundNoise(root.xy / 23.0 + 9.0) * 6.0) & 3u]; }
  var o: VsOut;
  o.pos = grass.through * vec4f(world, 1.0);
  o.world = world;
  o.normal = n;
  o.albedo = colour;
  o.roughness = 0.95;
  o.local = vec3f(u);
  o.pattern = vec4f(unpack2x16float(shone.x), unpack2x16float(shone.y).x, 0.0);
  // how much of the sun the clouds let by, and how much of it comes through the blade
  o.second = vec3f(some.z, pow(clamp(0.5 - 0.5 * dot(normalize(grass.eye - root), grass.sun), 0.0, 1.0), 4.0) * 0.9, 0.0);
  return o;
}
`;

const LIT = /* wgsl */ `
@fragment fn fsMain(in: VsOut) -> @location(0) vec4f {
  SHADOWS = grass.shadows > 0.5;
  let through = vec3f(1.17, 1.03, 0.45) * in.second.y * in.local.x;
  return coverShown(coverLit(in.albedo, normalize(in.normal), in.world, in.second.x, 0.0, through, 1.0, false, in.pattern.xyz), 1.0);
}
`;

/** The shader the blades are drawn by, and its name. */
export const BLADES = { label: 'cover grass', code: coverSource(STAGE, LIT) };

/** The builds the grass is grown and drawn by, which want the renderer and nothing of the island. */
export interface GrassBuilds {
  growLayout: GPUBindGroupLayout;
  drawLayout: GPUBindGroupLayout;
  tally: GPUComputePipeline;
  scan: GPUComputePipeline;
  grow: GPUComputePipeline;
  draw: GPURenderPipeline;
}

/** Asks for all of them, for the group `scene` lays out. */
export async function grassBuilds(device: GPUDevice, scene: GPUBindGroupLayout): Promise<GrassBuilds> {
  const { COMPUTE, VERTEX, FRAGMENT } = GPUShaderStage;
  const grows: Omit<GPUBindGroupLayoutEntry, 'binding' | 'visibility'>[] = [
    { buffer: { type: 'uniform' } },
    { buffer: { type: 'uniform' } },
    { buffer: { type: 'read-only-storage' } },
    { texture: { sampleType: 'uint' } },
    { texture: { sampleType: 'uint' } },
    { texture: { sampleType: 'unfilterable-float' } },
    { texture: { viewDimension: '2d-array' } },
    { sampler: {} },
    { buffer: { type: 'storage' } },
    { buffer: { type: 'storage' } },
    { buffer: { type: 'storage' } },
    { buffer: { type: 'read-only-storage' } },
  ];
  const growLayout = device.createBindGroupLayout({
    label: 'cover grass grow',
    entries: grows.map((w, binding) => ({ binding, visibility: COMPUTE, ...w })),
  });
  const drawLayout = device.createBindGroupLayout({
    label: 'cover grass draw',
    entries: [
      { binding: 0, visibility: VERTEX | FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: VERTEX, buffer: { type: 'uniform' } },
      { binding: 2, visibility: VERTEX, buffer: { type: 'read-only-storage' } },
    ],
  });
  const module = device.createShaderModule({ label: 'cover grass grow', code: GROWTH });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [growLayout] });
  const step = (entryPoint: string) =>
    device.createComputePipelineAsync({
      label: `cover grass ${entryPoint}`,
      layout,
      compute: { module, entryPoint },
    });
  const blades = device.createShaderModule(BLADES);
  const [tally, scan, grow, draw] = await Promise.all([
    step('tally'),
    step('scan'),
    step('grow'),
    device.createRenderPipelineAsync({
      label: 'cover grass',
      layout: device.createPipelineLayout({ bindGroupLayouts: [scene, drawLayout] }),
      vertex: { module: blades, entryPoint: 'vsMain' },
      fragment: { module: blades, entryPoint: 'fsMain', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    }),
  ]);
  return { growLayout, drawLayout, tally, scan, grow, draw };
}

/** The kinds and the land as the shaders have them, `KIND` numbers a kind and `LAND` after. */
export function landNumbers(
  kinds: readonly GrassKind[],
  { squares, island }: Pick<CoverLand, 'squares' | 'island'>,
  { layers, span }: GroundMap,
): Float32Array<ArrayBuffer> {
  const { terrain, bounds } = island;
  const out = new Float32Array(kinds.length * KIND + LAND);
  kinds.forEach((k, i) =>
    out.set(
      [
        ...[...k.root, k.height, ...k.tip, k.spread, k.width, k.own, k.share, k.gaps],
        ...[k.tussock, k.stalks, k.flowers, k.straw, k.lean, k.give, 0, 0],
      ],
      i * KIND,
    ),
  );
  out.set(
    [
      ...[terrain.originX, terrain.originY, (bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2],
      ...[terrain.cell, FINE, squares, span],
      ...layers.flatMap((l) => [...l.albedo, 0]),
    ],
    kinds.length * KIND,
  );
  return out;
}

export class GrassPass {
  private readonly uniform = new Float32Array(UNIFORM);
  /** The counts as a frame begins with them: the corners of each draw, none of either yet, the far one's first corner, and how many tiles. */
  private readonly reset = new Uint32Array([CORNERS[0], 0, 0, 0, CORNERS[1], 0, CORNERS[0], 0, 0, 0, 0, 0]);
  private readonly tiles: CoverTiles;
  private readonly buffers: Record<'uniform' | 'land' | 'tiles' | 'counts' | 'blades' | 'marked', GPUBuffer>;
  private readonly textures: GPUTexture[] = [];
  private readonly growing: GPUBindGroup;
  private readonly drawing: GPUBindGroup;
  private readonly pass: GPUComputePassDescriptor = { label: 'grass grow' };

  constructor(
    private readonly device: GPUDevice,
    private readonly builds: GrassBuilds,
    land: CoverLand,
    map: GroundMap,
    ground: GPUTexture,
    lamps: GPUBuffer,
  ) {
    const { terrain } = land.island;
    const field = grassField(land);
    this.tiles = new CoverTiles(land, field);
    const buffer = (label: string, size: number, usage: number) =>
      device.createBuffer({ label: `cover grass ${label}`, size, usage: usage | GPUBufferUsage.COPY_DST });
    const texture = (
      label: string,
      side: number,
      format: GPUTextureFormat,
      data: Uint8Array<ArrayBuffer> | Float32Array<ArrayBuffer>,
    ) => {
      const t = device.createTexture({
        label: `cover grass ${label}`,
        size: [side, side],
        format,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      device.queue.writeTexture({ texture: t }, data, { bytesPerRow: side * data.BYTES_PER_ELEMENT }, [side, side]);
      this.textures.push(t);
      return t.createView();
    };
    const numbers = landNumbers(KINDS, land, map);
    this.buffers = {
      uniform: buffer('uniform', UNIFORM * 4, GPUBufferUsage.UNIFORM),
      land: buffer('land', numbers.byteLength, GPUBufferUsage.UNIFORM),
      tiles: buffer('tiles', this.tiles.tiles.byteLength, GPUBufferUsage.STORAGE),
      counts: buffer('counts', this.reset.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT),
      blades: buffer('blades', GRASS.capacity * ENTRY, GPUBufferUsage.STORAGE),
      marked: buffer('marks', GRASS.tiles * 32, GPUBufferUsage.STORAGE),
    };
    device.queue.writeBuffer(this.buffers.land, 0, numbers);
    const { buffers } = this;
    const given: GPUBindingResource[] = [
      { buffer: buffers.uniform },
      { buffer: buffers.land },
      { buffer: buffers.tiles },
      texture('field', land.squares, 'r8uint', field),
      texture('bare', land.fine, 'r8uint', land.bare),
      texture('heights', terrain.cols, 'r32float', terrain.heights as Float32Array<ArrayBuffer>),
      ground.createView({ dimension: '2d-array' }),
      device.createSampler({
        label: 'cover grass',
        addressModeU: 'repeat',
        addressModeV: 'repeat',
        magFilter: 'linear',
        minFilter: 'linear',
      }),
      { buffer: buffers.blades },
      { buffer: buffers.counts },
      { buffer: buffers.marked },
      { buffer: lamps },
    ];
    this.growing = device.createBindGroup({
      label: 'cover grass grow',
      layout: builds.growLayout,
      entries: given.map((resource, binding) => ({ binding, resource })),
    });
    this.drawing = device.createBindGroup({
      label: 'cover grass draw',
      layout: builds.drawLayout,
      entries: [buffers.uniform, buffers.land, buffers.blades].map((b, binding) => ({
        binding,
        resource: { buffer: b },
      })),
    });
  }

  /** This frame's blades grown into the list, a share `density` of them, for a picture `height` pixels high. Whether there are any to draw. */
  grow(
    encoder: GPUCommandEncoder,
    camera: Camera,
    height: number,
    density: number,
    frame: Readonly<CoverFrame>,
  ): boolean {
    if (density <= 0) return false;
    const { uniform: u, tiles, builds, buffers } = this;
    const { queue } = this.device;
    const eye = camera.position;
    tiles.lay(eye, camera.viewProjection);
    if (!tiles.count) return false;
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    u.set(eye, 0);
    u[3] = GRASS.near;
    u[4] = GRASS.mid;
    u[5] = GRASS.far;
    u[6] = (2 * tan) / Math.max(1, height);
    u[7] = density * thinnedFor(2 * Math.atan(tan * camera.aspect));
    u.set(frame.wind, 8);
    u.set(frame.gust, 12);
    u[15] = frame.half;
    u.set(frame.rotor, 16);
    u.set(frame.sun, 20);
    u[23] = frame.lamps;
    u.set(tiles.planes, 24);
    u.set(camera.viewProjection, 48);
    u[64] = frame.shadows ? 1 : 0;
    queue.writeBuffer(buffers.uniform, 0, u);
    this.reset[9] = tiles.count;
    queue.writeBuffer(buffers.counts, 0, this.reset);
    queue.writeBuffer(buffers.tiles, 0, tiles.tiles, 0, tiles.count * 4);
    const pass = encoder.beginComputePass(this.pass);
    pass.setBindGroup(0, this.growing);
    pass.setPipeline(builds.tally);
    pass.dispatchWorkgroups(tiles.count);
    pass.setPipeline(builds.scan);
    pass.dispatchWorkgroups(1);
    pass.setPipeline(builds.grow);
    pass.dispatchWorkgroups(tiles.count);
    pass.end();
    return true;
  }

  /** The grown blades into the scene, lit through `scene`: the near, and then the far. */
  draw(pass: GPURenderPassEncoder, scene: GPUBindGroup): void {
    pass.setBindGroup(0, scene);
    pass.setBindGroup(1, this.drawing);
    pass.setPipeline(this.builds.draw);
    pass.drawIndirect(this.buffers.counts, 0);
    pass.drawIndirect(this.buffers.counts, 16);
  }

  dispose(): void {
    for (const b of Object.values(this.buffers)) b.destroy();
    for (const t of this.textures) t.destroy();
  }
}
