/**
 * The plants, the stones and the dead wood, drawn: all of them kept on the GPU, eight words each (`cover-store.ts`), and each frame
 * only the list of which are in view handed over (`cover-choice.ts`), a run for each shape.
 *
 * What is solid is drawn whole; a plant is cards, cut by their picture's alpha.
 * Into the sun's map a plant is put as a plain lump of about its size.
 */
import { CARD_LAYER } from './card-layers';
import { GRASS_HASH_WGSL, GROUND_NOISE_WGSL } from 'artshape-render/game/grass';
import type { Camera } from 'artshape-render/gpu/camera';
import { AIR_WGSL } from './cover-air';
import { CoverChoice, KEPT, RUNS } from './cover-choice';
import type { CoverLand } from './cover-land';
import { coverSource, lampsWGSL } from './cover-light';
import { LAYER } from './detail';
import { SHEAR, PLANT_SHAPES, SHAPES, VERTEX, coverShapes, type Shape } from './cover-meshes';
import { MOST, THING, THING_WGSL } from './cover-store';
import { COMES, ROOM } from './cover-things';
import { DOWNWASH } from './downwash';
import { STIRRED_WGSL } from './stirred';
import type { View } from './view';

/** What is told every shader of the cover each frame, and by both of its passes: written by `cover.ts`. */
export interface CoverFrame {
  /** The way the wind blows, how far it bends long grass, in radians, and how large its gusts are. */
  wind: Float32Array;
  /** How far those have been carried, and the game's time. */
  gust: Float32Array;
  /** The rotor's hub, and how hard its air blows. */
  rotor: Float32Array;
  /** The way to the light. */
  sun: Float32Array;
  /** How many lamps are lit, and how far off each is half what it was. */
  lamps: number;
  half: number;
  /** Whether there are shadows. */
  shadows: boolean;
}

const UNIFORM = 44;
/** How far off the air is last seen to move a plant, in metres: past it the sum is not made. */
const STIRS = 90;
const COMMON = /* wgsl */ `
struct Cover {
  through: mat4x4f,
  eye: vec3f, time: f32,
  wind: vec4f,
  gust: vec3f, half: f32,
  rotor: vec4f,
  sun: vec3f, lamps: f32,
  shadows: f32, before: f32,
  // the rotor as it was a frame ago, and the time then
  was: vec4f,
};
@group(1) @binding(0) var<uniform> cover: Cover;
${THING_WGSL}
@group(1) @binding(2) var<storage, read> things: array<Thing>;
struct Corner { @location(0) at: vec4f, @location(1) faces: vec4f, @location(2) sheet: vec4f, @location(3) which: u32 };
struct Placed { world: vec3f, normal: vec3f, size: f32, here: f32, dead: f32, own: f32, give: f32, high: f32, bent: vec3f };
${GRASS_HASH_WGSL}${GROUND_NOISE_WGSL}${AIR_WGSL}
/** How far the air throws what is \`high\` over the foot of a plant at \`foot\`, that gives by \`give\`. */
fn blown(foot: vec3f, give: f32, phase: f32, high: f32, gust: vec3f, rotor: vec4f) -> vec3f {
  let lean = airBend(foot, give, phase, cover.wind, gust, rotor) * (1.0 - smoothstep(${(STIRS * 0.7).toFixed(1)}, ${STIRS.toFixed(1)}, distance(foot, cover.eye)));
  let far = min(length(lean), 1.1);
  return vec3f(lean / max(length(lean), 1e-4) * sin(far), cos(far) - 1.0) * high;
}
/** A corner of a thing where it is: as much there as it has come by here, turned, stood as much with the ground as it does, and bent by the air. */
fn placed(c: Corner, t: Thing) -> Placed {
  var o: Placed;
  let sized = unpack2x16unorm(t.sized) * vec2f(${MOST.size.toFixed(1)}, ${MOST.reach.toFixed(1)});
  let slope = unpack2x16snorm(t.slope) * ${MOST.slope.toFixed(1)};
  let lies = unpack4x8unorm(t.lies);
  let away = distance(t.at, cover.eye);
  o.size = sized.x;
  // a plant is all of its size from the first and let in as a scatter; what is hard, and a plant's lump in the sun's map, grows
  let green = c.sheet.w < 0.5;
  o.here = 1.0 - smoothstep(select(sized.y * ${COMES.hard}, sized.y - max(${COMES.over.toFixed(1)}, sized.y * ${COMES.share}), green), sized.y, away);
  if (!green) { o.size *= o.here; }
  var size = o.size;
  if (c.sheet.w == 0.0) {
    // no two of a kind are the same plant: each of its strips is longer or shorter, or dead, or gone, by its own number and the plant's
    o.own = fract(c.sheet.z * 61.7 + lies.y * 13.3);
    size *= select(mix(0.68, 1.14, o.own), 0.0, o.own < 0.1);
    o.dead = select(0.0, 1.0, fract(c.sheet.z * 23.1 + lies.y * 7.7) < unpack4x8unorm(t.colour).w);
  } else { o.own = 0.4 + 0.6 * lies.y; }
  let turned = vec2f(cos(lies.x * 6.2831853), sin(lies.x * 6.2831853));
  let p = vec3f(c.at.x * turned.x - c.at.y * turned.y, c.at.x * turned.y + c.at.y * turned.x, c.at.z * lies.z * ${MOST.tall.toFixed(1)}) * size;
  let m = vec3f(c.faces.x * turned.x - c.faces.y * turned.y, c.faces.x * turned.y + c.faces.y * turned.x, c.faces.z);
  if (green) {
    // a plant grows straight up out of whatever slope it is on, each of its shoots from the ground under it
    let falls = slope * lies.w * min(1.0, ${SHEAR.toFixed(1)} / max(length(slope), 1e-3));
    o.world = t.at + p + vec3f(0.0, 0.0, dot(falls, p.xy));
    o.normal = m - vec3f(falls * 0.85, 0.0);
  } else {
    // and what has no root lies as the ground does
    let up = normalize(vec3f(-slope * lies.w, 1.0));
    let x = normalize(vec3f(up.z, 0.0, -up.x));
    let y = cross(up, x);
    o.world = t.at + x * p.x + y * p.y + up * p.z;
    o.normal = x * m.x + y * m.y + up * m.z;
  }
  o.give = f32(t.give & 255u) / 255.0 * c.at.w;
  o.high = p.z;
  if (o.give > 0.0 && size > 0.0 && away < ${STIRS.toFixed(1)}) {
    o.bent = blown(t.at, o.give, lies.y + c.sheet.z, p.z, cover.gust, cover.rotor);
    o.world += o.bent;
  }
  return o;
}
`;

const STAGE =
  COMMON +
  /* wgsl */ `
@group(1) @binding(1) var<storage, read> lamps: array<Point>;
${lampsWGSL('lamps', 'cover.lamps', 'cover.half')}
@vertex fn vsMain(c: Corner) -> VsOut {
  let t = things[c.which];
  let q = placed(c, t);
  let colour = unpack4x8unorm(t.colour);
  let chance = unpack4x8unorm(t.lies).y;
  var o: VsOut;
  o.pos = cover.through * vec4f(q.world, 1.0);
  o.world = q.world;
  o.normal = q.normal;
  o.albedo = colour.rgb * colour.rgb;
  o.roughness = c.faces.w * unpack4x8unorm(t.give).y;
  o.local = c.sheet.xyz;
  o.second = t.at;
  if (c.sheet.w < 0.5) {
    // the sun past the cloud over its foot, and the lamps, asked at its corners and not for every leaf
    o.pattern = vec4f(mtSun(t.at, cover.sun, cover.time), coverLamps(q.normal, q.world));
    // one strip yellower than the next, and the dead ones brown
    let hue = q.own - 0.55;
    // how far toward the sun its shadow is asked for: a plant is a lump in the sun's map, and in the midst of that it would be black, where light comes down through leaves
    let light = dot(o.albedo, vec3f(0.35, 0.55, 0.1));
    let own = mix(o.albedo * vec3f(1.0 + 0.3 * hue, 1.0 + 0.1 * hue, 1.0 - 0.15 * hue), light * vec3f(1.42, 1.1, 0.56), q.dead * 0.8);
    // that is one for the whole strip, and is told as one number, which leaves room for how far each corner went since the last frame: thrown about in the rotor's air, and looked for
    // where it is now, a frond was laid over itself until it was a blank leaf
    o.second = vec3f(min(0.42 * q.size, 1.4), f32(pack4x8unorm(vec4f(sqrt(own), 0.0))), q.here);
    o.albedo = vec3f(0.0);
    if (q.give > 0.0 && ours.since > 0.0 && max(cover.rotor.w, cover.was.w) > 0.0 && distance(t.at.xy, cover.rotor.xy) < ${DOWNWASH.reach.toFixed(1)}) {
      let was = o.pos - cover.through * vec4f(q.bent - blown(t.at, q.give, chance + c.sheet.z, q.high, vec3f(cover.gust.xy, cover.before), cover.was), 0.0);
      o.albedo = vec3f(o.pos.xy / max(o.pos.w, 1e-3) - was.xy / max(was.w, 1e-3), 0.0);
    }
  } else {
    // what it is of, how much moss is on it or how bleached it is, its own chance, and how large it is
    o.pattern = vec4f(c.sheet.w, colour.w, chance, q.size);
  }
  return o;
}
`;

const CARDS = /* wgsl */ `${STIRRED_WGSL}
@group(0) @binding(12) var cardImages: texture_2d_array<f32>;
@group(0) @binding(13) var cardSampler: sampler;
@fragment fn fsMain(in: VsOut) -> @location(0) vec4f {
  SHADOWS = cover.shadows > 0.5;
  // the leaf's own tilt, about the way the whole plant faces
  let dp1 = dpdx(in.world); let dp2 = dpdy(in.world); let du1 = dpdx(in.local.xy); let du2 = dpdy(in.local.xy);
  // a frond lies nearly flat and is seen aslant, some three times as far across a pixel one way as the other. It is read by how much of the sheet a pixel covers and not by the longer way, or
  // its leaflets are run together into one blank leaf; the other way is made up by the frames, which are each a little off the last
  let side = f32(textureDimensions(cardImages).x);
  let longest = max(length(du1), length(du2)) * side;
  let texels = max(sqrt(abs(du1.x * du2.y - du1.y * du2.x)) * side, longest * 0.25);
  let texel = textureSampleLevel(cardImages, cardSampler, in.local.xy, ${CARD_LAYER.undergrowth - 1}, log2(max(texels, 1e-3)) - 0.9);
  // its edge is as wide as a pixel, and where its leaves are less than one it is as much there as they cover; either is laid as a scatter that settles over the frames
  let edge = (texel.a - 0.5) / clamp(fwidth(texel.a), 0.12, 1.0) + 0.5;
  // and seen edge on it goes, or a bush is stuck through with straight lines
  let v = normalize(frame.camPos - in.world);
  let faces = smoothstep(0.06, 0.32, abs(dot(normalize(cross(dp1, dp2) + vec3f(0.0, 0.0, 1e-12)), v)));
  if (mix(edge, clamp((texel.a - 0.16) * 2.4, 0.0, 1.0), clamp(texels - 1.0, 0.0, 1.0)) * faces * in.second.z < 0.04 + 0.92 * grainAt(in.pos.xy)) { discard; }
  let round = normalize(in.normal);
  let a = cross(dp2, round); let b = cross(round, dp1);
  let t = a * du1.x + b * du2.x; let s = a * du1.y + b * du2.y;
  let k = inverseSqrt(max(max(dot(t, t), dot(s, s)), 1e-12));
  let tilt = (texel.gb - 0.5) * 1.5;
  let n = normalize(round + (t * tilt.x + s * tilt.y) * k);
  let open = in.roughness;
  let kept = unpack4x8unorm(u32(in.second.y)).rgb;
  // the foot of a fern's frond is brown with the last year's, or a plant of them lay on the ground as if it had been let fall there
  let foot = 0.5 * smoothstep(0.26, 0.47, in.local.y) * step(max(in.local.x, in.local.y), 0.5);
  let own = mix(kept * kept, dot(kept * kept, vec3f(0.35, 0.55, 0.1)) * vec3f(1.15, 0.86, 0.46), foot);
  let f0 = own * texel.r * 2.0 * mix(0.4, 1.08, open);
  let through = vec3f(1.3, 1.2, 0.5) * pow(clamp(0.5 - 0.5 * dot(v, frame.sunDir), 0.0, 1.0), 4.0) * 0.45 * open;
  // its own shade is in its colour already, and told whole to the light of the sky as well it left every tuft a dark fleck at dusk
  return coverShown(coverLit(f0, n, in.world + frame.sunDir * in.second.x, in.pattern.x, 0.35, through, mix(0.68, 1.0, open), false, in.pattern.yzw), stirKept(stirred(vec4f(in.albedo.xy, 0.0, 1.0), vec4f(0.0, 0.0, 0.0, 1.0))));
}
`;

/** Stone as the cliffs are of, close to: the land's own layer of it from three sides, with what grows on it and the ground it stands in; and wood, barked or bleached. */
const SOLIDS = /* wgsl */ `
fn rockFrom(p: vec2f) -> vec4f { return textureSample(groundTexture, groundSampler, p, ${LAYER.rock}); }
/** The two of the three ways that lie along the face, by how far each is what it looks along. */
fn faceOf(p: vec3f, by: vec3f) -> vec2f { return select(select(p.xy, p.xz, by.y > by.z), p.yz, by.x > max(by.y, by.z)); }
fn coverHeap(p: vec2f) -> f32 { return clamp(0.5 + (mtBroad(p / 8.0, 1.0).r - 0.5) * 1.9, 0.0, 1.0); }
fn hashNoise(p: vec3f) -> f32 { return mix(coverHeap(p.xy + floor(p.z) * 17.3), coverHeap(p.xy + (floor(p.z) + 1.0) * 17.3), smoothstep(0.0, 1.0, fract(p.z))); }
@fragment fn fsMain(in: VsOut) -> @location(0) vec4f {
  SHADOWS = cover.shadows > 0.5;
  let w = in.world;
  let round = normalize(in.normal);
  // stone breaks along flat faces, and its few triangles are those
  var broken = normalize(cross(dpdx(w), dpdy(w)));
  broken *= sign(dot(broken, round));
  let flat = normalize(mix(round, broken, select(0.0, 0.6, in.pattern.x < 1.5)));
  let size = in.pattern.w * in.local.z;
  let high = w.z - in.second.z;
  let cloud = mtSun(w, cover.sun, cover.time);
  // three looks at the one layer, large enough for the stone's size that it has a crack or two and not a tortoise's back
  let tile = clamp(size * 4.6, 1.3, 15.0);
  let q = (w - in.second) / tile + in.pattern.z * vec3f(3.1, 5.7, 7.9);
  let sx = rockFrom(q.yz); let sy = rockFrom(q.xz); let sz = rockFrom(q.xy);
  let wx = dpdx(w) * 1.35; let wy = dpdy(w) * 1.35;
  if (in.pattern.x > 1.5) {
    let ring = in.pattern.x > 2.5;
    let grain = coverHeap(vec2f(in.local.x * 9.0 + in.pattern.z * 31.0, in.local.y * 34.0)) * 0.6 + coverHeap(vec2f(in.local.x * 31.0, in.local.y * 71.0)) * 0.4;
    let pale = clamp(in.pattern.y, 0.0, 1.0);
    var bark = mix(vec3f(0.08, 0.06, 0.044), vec3f(0.23, 0.18, 0.135), grain);
    let bleached = mix(vec3f(0.17, 0.15, 0.125), vec3f(0.42, 0.39, 0.34), grain);
    if (ring) { bark = vec3f(0.24, 0.17, 0.1) * (0.7 + 0.5 * grain); }
    let mossy = (1.0 - pale) * smoothstep(0.35, 0.75, flat.z + (hashNoise(w * 3.0) - 0.5) * 0.9);
    let f0 = mix(mix(bark, bleached, pale), vec3f(0.05, 0.065, 0.018) * (0.7 + 0.7 * grain), mossy * 0.75);
    let n = normalize(flat + vec3f(0.0, 0.0, (grain - 0.5) * 0.7));
    return coverShown(coverLit(f0, n, w, cloud, 0.0, vec3f(0.0), in.roughness, true, coverLamps(n, w)), 1.0);
  }
  var by = abs(flat); by = by * by * by; by /= by.x + by.y + by.z;
  let s = sx * by.x + sy * by.y + sz * by.z;
  let push = vec3f(0.0, sx.xy - 0.5) * by.x + vec3f(sy.x - 0.5, 0.0, sy.y - 0.5) * by.y + vec3f(sz.xy - 0.5, 0.0) * by.z;
  // and one look more, close to, along the way it most faces: the grit of it
  let grit = textureSampleGrad(groundTexture, groundSampler, faceOf(w, by) * 1.35 + in.pattern.z * 5.0, ${LAYER.rock}, faceOf(wx, by), faceOf(wy, by));
  let rub = grit.xy - 0.5;
  let along = select(select(vec3f(rub, 0.0), vec3f(rub.x, 0.0, rub.y), by.y > by.z), vec3f(0.0, rub), by.x > max(by.y, by.z));
  var n = normalize(flat + push * 1.6 + along * 0.6);
  let grain = hashNoise(w * 9.0) * 0.6 + hashNoise(w * 23.0) * 0.4;
  var f0 = mix(vec3f(0.2, 0.178, 0.152), vec3f(0.5, 0.46, 0.405), s.w * 0.7 + grit.w * 0.3) * (0.78 + 0.34 * grain) * mix(vec3f(0.86, 0.9, 0.95), vec3f(1.12, 1.02, 0.88), in.pattern.z);
  // the smaller it is the more it is of the ground it lies on
  let luma = dot(in.albedo, vec3f(0.33));
  f0 = mix(f0, f0 * mix(vec3f(1.0), in.albedo / max(luma, 0.01), 0.5) * clamp(luma / 0.2, 0.42, 0.9), 1.0 - smoothstep(0.3, 1.4, size));
  // lichen in pale rounds with an orange one here and there, on what is long out in the weather and large enough to be seen
  if (size > 0.35) {
    let spots = hashNoise(w * 4.3 + 7.0) * 0.62 + hashNoise(w * 13.0) * 0.38;
    let lichen = smoothstep(0.6, 0.68, spots) * smoothstep(-0.1, 0.5, flat.z) * 0.6;
    f0 = mix(f0, mix(vec3f(0.36, 0.37, 0.29), vec3f(0.36, 0.2, 0.05), smoothstep(0.62, 0.75, hashNoise(w * 1.7 + 31.0))), lichen);
  }
  // moss, thickest on its top and in the hollows of it
  let moss = in.pattern.y * smoothstep(0.62 - 0.45 * in.pattern.y, 0.95 - 0.35 * in.pattern.y, flat.z * 0.8 + (hashNoise(w * 2.6 + 3.0) - 0.5) * 0.9 + (0.5 - s.z) * 0.5);
  f0 = mix(f0, mix(vec3f(0.05, 0.066, 0.017), vec3f(0.14, 0.165, 0.045), grain), moss * 0.9);
  n = normalize(mix(n, flat, moss * 0.6));
  // its foot is in the ground: dark there, and some of the soil on it
  let soil = 1.0 - smoothstep(0.0, 0.1 + 0.12 * size, high + (grain - 0.5) * 0.16);
  f0 = mix(f0, in.albedo * 0.75, soil * 0.75);
  let open = mix(0.5, 1.0, smoothstep(-0.05, 0.08 + 0.14 * size, high)) * mix(0.72, 1.0, smoothstep(0.15, 0.55, s.z)) * mix(0.65, 1.0, smoothstep(-0.7, 0.4, flat.z));
  return coverShown(coverLit(f0, n, w, cloud, 0.0, vec3f(0.0), open, true, coverLamps(n, w)), 1.0);
}
`;

const SHADE = /* wgsl */ `
@group(0) @binding(0) var<uniform> through: mat4x4f;
${COMMON}
@vertex fn vsMain(c: Corner) -> @builtin(position) vec4f { return through * vec4f(placed(c, things[c.which]).world, 1.0); }
`;

/** The shaders they are drawn by, each with its name: what is solid, and what is cards. */
export const THINGS = [
  { label: 'cover solids', code: coverSource(STAGE, SOLIDS) },
  { label: 'cover cards', code: coverSource(STAGE, CARDS) },
];

/** The builds the things are drawn by, which want the renderer and nothing of the island. */
export interface ThingsBuilds {
  layout: GPUBindGroupLayout;
  sunLayout: GPUBindGroupLayout;
  solids: GPURenderPipeline;
  cards: GPURenderPipeline;
  sun: GPURenderPipeline;
}

/** Asks for all of them, for the group `scene` lays out. */
export async function thingsBuilds(device: GPUDevice, scene: GPUBindGroupLayout): Promise<ThingsBuilds> {
  const { VERTEX: V, FRAGMENT: F } = GPUShaderStage;
  const layout = device.createBindGroupLayout({
    label: 'cover',
    entries: [
      { binding: 0, visibility: V | F, buffer: { type: 'uniform' } },
      { binding: 1, visibility: V | F, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: V, buffer: { type: 'read-only-storage' } },
    ],
  });
  const sunLayout = device.createBindGroupLayout({
    label: 'cover sun',
    entries: [{ binding: 0, visibility: V, buffer: { type: 'uniform' } }],
  });
  const buffers: GPUVertexBufferLayout[] = [
    {
      arrayStride: VERTEX * 4,
      attributes: [0, 1, 2].map((k) => ({ shaderLocation: k, offset: k * 16, format: 'float32x4' as const })),
    },
    { arrayStride: 4, stepMode: 'instance', attributes: [{ shaderLocation: 3, offset: 0, format: 'uint32' }] },
  ];
  const pipes = device.createPipelineLayout({ bindGroupLayouts: [scene, layout] });
  const build = ({ label, code }: (typeof THINGS)[number], cullMode: GPUCullMode) => {
    const module = device.createShaderModule({ label, code });
    return device.createRenderPipelineAsync({
      label,
      layout: pipes,
      vertex: { module, entryPoint: 'vsMain', buffers },
      fragment: { module, entryPoint: 'fsMain', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list', cullMode },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });
  };
  const shade = device.createShaderModule({ label: 'cover sun', code: SHADE });
  const [solids, cards, sun] = await Promise.all([
    build(THINGS[0], 'back'),
    build(THINGS[1], 'none'),
    device.createRenderPipelineAsync({
      label: 'cover sun',
      layout: device.createPipelineLayout({ bindGroupLayouts: [sunLayout, layout] }),
      vertex: { module: shade, entryPoint: 'vsMain', buffers },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: {
        format: 'depth32float',
        depthWriteEnabled: true,
        depthCompare: 'less',
        depthBias: 2,
        depthBiasSlopeScale: 2,
      },
    }),
  ]);
  return { layout, sunLayout, solids, cards, sun };
}

/** How many cells have to have been filled again for all of them to be handed over in one piece. */
const AT_ONCE = 60;

export class ThingsPass {
  readonly choice: CoverChoice;
  private readonly uniform = new Float32Array(UNIFORM);
  /** Every run's shape, and every shape's in the sun's map. */
  private readonly runs: readonly Shape[];
  private readonly shade: readonly Shape[];
  private readonly buffers: Record<'uniform' | 'things' | 'list' | 'vertices' | 'indices', GPUBuffer>;
  private readonly bound: GPUBindGroup;
  private readonly shaded: GPUBindGroup;

  constructor(
    private readonly device: GPUDevice,
    private readonly builds: ThingsBuilds,
    land: CoverLand,
    sunPass: GPUBuffer,
    lamps: GPUBuffer,
  ) {
    const made = coverShapes();
    this.runs = made.fine.flat();
    this.shade = made.shade;
    this.choice = new CoverChoice(land, made);
    const buffer = (
      label: string,
      size: number,
      usage: number,
      data?: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>,
    ) => {
      const b = device.createBuffer({ label: `cover ${label}`, size, usage: usage | GPUBufferUsage.COPY_DST });
      if (data) device.queue.writeBuffer(b, 0, data);
      return b;
    };
    const { words } = this.choice.things;
    this.buffers = {
      uniform: buffer('uniform', UNIFORM * 4, GPUBufferUsage.UNIFORM),
      things: buffer('things', words.byteLength, GPUBufferUsage.STORAGE, words),
      list: buffer('list', this.choice.list.byteLength, GPUBufferUsage.VERTEX),
      vertices: buffer('vertices', made.vertices.byteLength, GPUBufferUsage.VERTEX, made.vertices),
      indices: buffer('indices', made.indices.byteLength, GPUBufferUsage.INDEX, made.indices),
    };
    this.bound = device.createBindGroup({
      label: 'cover',
      layout: builds.layout,
      entries: [this.buffers.uniform, lamps, this.buffers.things].map((buffer, binding) => ({
        binding,
        resource: { buffer },
      })),
    });
    this.shaded = device.createBindGroup({
      label: 'cover sun',
      layout: builds.sunLayout,
      entries: [{ binding: 0, resource: { buffer: sunPass, size: 64 } }],
    });
  }

  /** The cells round (x, y) that want filling filled, and handed over. */
  fill(x: number, y: number): void {
    const { choice, device, buffers } = this;
    choice.fill(x, y);
    const { fills, filled, things } = choice;
    if (!fills) return;
    if (fills > AT_ONCE) {
      device.queue.writeBuffer(buffers.things, 0, things.words, 0, KEPT.across * KEPT.across * ROOM * THING);
      return;
    }
    for (let k = 0; k < fills; k++) {
      const at = CoverChoice.wordsOf(filled[k]);
      const many = choice.manyIn(filled[k]) * THING;
      if (many) device.queue.writeBuffer(buffers.things, at * 4, things.words, at, many);
    }
  }

  /** This frame's things chosen, a share `density` of them, and written out; those that only throw a shadow into it told by `view`. */
  grow(camera: Camera, frame: Readonly<CoverFrame>, density: number, view: Pick<View, 'shades'>): void {
    const { choice, uniform: u } = this;
    const eye = camera.position;
    this.fill(eye[0], eye[1]);
    choice.choose(eye, camera.viewProjection, density, frame.shadows ? view : null);
    // what the last frame was told of the air, by which a plant says how far it went
    u[37] = u[19];
    u.copyWithin(40, 28, 32);
    u.set(camera.viewProjection, 0);
    u.set(eye, 16);
    u[19] = frame.gust[2];
    u.set(frame.wind, 20);
    u.set(frame.gust, 24);
    u[27] = frame.half;
    u.set(frame.rotor, 28);
    u.set(frame.sun, 32);
    u[35] = frame.lamps;
    u[36] = frame.shadows ? 1 : 0;
    const { queue } = this.device;
    queue.writeBuffer(this.buffers.uniform, 0, u);
    if (choice.total) queue.writeBuffer(this.buffers.list, 0, choice.list, 0, choice.total);
  }

  private geometry(pass: GPURenderPassEncoder): void {
    pass.setBindGroup(1, this.bound);
    pass.setVertexBuffer(0, this.buffers.vertices);
    pass.setVertexBuffer(1, this.buffers.list);
    pass.setIndexBuffer(this.buffers.indices, 'uint32');
  }

  draw(pass: GPURenderPassEncoder, scene: GPUBindGroup): void {
    const { runs, choice, builds } = this;
    const { many, starts } = choice.seen;
    const plants = PLANT_SHAPES.length * (RUNS / SHAPES.length);
    pass.setBindGroup(0, scene);
    this.geometry(pass);
    // the stones first, which hide what is behind them
    pass.setPipeline(builds.solids);
    for (let k = plants; k < RUNS; k++)
      if (many[k]) pass.drawIndexed(runs[k].count, many[k], runs[k].first, 0, starts[k]);
    pass.setPipeline(builds.cards);
    for (let k = 0; k < plants; k++) if (many[k]) pass.drawIndexed(runs[k].count, many[k], runs[k].first, 0, starts[k]);
  }

  /** What throws a shadow into the view, into the sun's map: the plants as lumps, and what is solid as it is. */
  drawShadow(pass: GPURenderPassEncoder): void {
    const { shade, choice, builds } = this;
    const { many, starts } = choice.cast;
    pass.setPipeline(builds.sun);
    pass.setBindGroup(0, this.shaded);
    this.geometry(pass);
    for (let k = 0; k < shade.length; k++)
      if (many[k]) pass.drawIndexed(shade[k].count, many[k], shade[k].first, 0, starts[k]);
  }

  dispose(): void {
    for (const b of Object.values(this.buffers)) b.destroy();
  }
}
