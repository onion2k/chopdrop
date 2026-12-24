/**
 * What the weather does to things: rain wets them, darkens what drinks it, and stands in what is flat with rings running out where each drop falls; a storm tears the tops off the sea;
 * the air is thick, and one low cloud closes over the sky. These are the lines the shaders have in weather and not on a clear day (`weather-builds.ts`), put into them after all the others of ours
 * have been. Every one of them comes to nothing as the weather does, so that a picture drawn with them on a day that has only just begun to cloud over is the one drawn without.
 *
 * It is asked of every surface by the one rule, so that a wet pad is as wet as the ground beside it. They read `ours.weather`: how hard it rains, how wet everything is, how much of a storm it is,
 * and how much of the sky is under the cloud.
 */
import { LACQUER } from '../heli-paint';
import { swap, type Splice } from '../splices';
import { AIR, LOOK } from './air';

/** How far off the rings of the drops are drawn on what is wet, and on open water, in metres, going from the first to the second. */
const RINGS = { land: [18, 45], water: [20, 60] } as const;
const f = (v: number) => v.toFixed(1);

/**
 * What is not of the helicopter, which is polished, and the rain runs off it. It is told by how rough its lacquer is, which it has to itself. Told by where a thing is, by a box round it, it was
 * never right for long: the parcel up between its skids, whoever is winched up beside it and the pad under its tail were in the box, and on a hillside its tail was out of it.
 */
const NOT_IT = `abs(sf.coatRough - ${LACQUER}) > 0.004`;

const WET = /* wgsl */ `
/** How the water standing on a flat place is tilted by the drops that fall in it: rings of them, each in a square of its own, run out and gone in a second. */
fn wxRings(p: vec2f, t: f32, hard: f32) -> vec2f {
  var sum = vec2f(0.0);
  for (var k = 0; k < 2; k++) {
    let q = p * (2.6 + 1.1 * f32(k)) + f32(k) * 17.3; let cell = floor(q);
    var h = fract(cell.xyx * vec3f(0.1031, 0.1030, 0.0973)); h += dot(h, h.yzx + 33.33); let r = fract((h.xxy + h.yzz) * h.zyx);
    let turn = t * (1.1 + 0.5 * r.z) + r.x * 7.0; let age = fract(turn);
    // another place in its square at each go
    let at = 0.25 + 0.5 * fract(r.xy + floor(turn) * vec2f(0.618, 0.377));
    let to = fract(q) - at; let d = length(to);
    let wave = sin((d - age * 0.42) * 46.0) * smoothstep(0.09, 0.0, abs(d - age * 0.42)) * (1.0 - age) * (1.0 - age);
    sum += to / max(d, 1e-3) * wave * step(r.z, hard * 1.4);
  }
  return sum;
}
`;

/** What is smooth mirrors the sky as it is drawn, as the lakes do, and not as much of it as is let light the shade. */
const MIRRORS = /* wgsl */ `
fn wxMirrors(rough: f32) -> f32 { return mix(ours.level / (frame.ambient * frame.exposure), 1.0, smoothstep(0.3, 0.95, rough)); }
`;

const ON_A_THING = /* wgsl */ `
struct Wx { left: f32, n: vec3f, rough: f32, pool: f32 };
/** What is left of a made thing's colour, the way it faces, how rough it is and how much of it is under water, for its being wet: nothing, under the sea. */
fn wxOn(w: vec3f, n: vec3f, rough: f32, dist: f32) -> Wx {
  var out = Wx(1.0, n, rough, 0.0);
  let wet = ours.weather.y * smoothstep(-1.0, 0.0, w.z);
  out.left *= 1.0 - 0.4 * wet;
  out.rough = mix(rough, min(rough, 0.34), wet * 0.85);
  // a film on what is flat, and standing in the low of it
  let flat = smoothstep(0.97, 0.995, n.z) * wet;
  if (flat > 0.01) {
    let pool = flat * smoothstep(0.49, 0.55, mtBroad(w.xy / 23.0 + 0.4, 0.0).r * 0.7 + mtBroad(w.yx / 7.0, 0.0).b * 0.3);
    // the water lies level over whatever is rough under it
    out.pool = pool; out.rough = mix(out.rough, 0.06, pool); out.left *= 1.0 - 0.3 * pool;
    out.n = normalize(mix(n, vec3f(0.0, 0.0, 1.0), pool));
    let near = 1.0 - smoothstep(${f(RINGS.land[0])}, ${f(RINGS.land[1])}, dist);
    if (near > 0.0 && ours.ripples > 0.5) {
      let ring = wxRings(w.xy, ours.time, ours.weather.x) * near * flat * (0.25 + 0.75 * pool);
      out.n = normalize(out.n + vec3f(ring * 0.22, 0.0));
      // a ring gathers the light under it as well, which is most of what is seen of one below an even sky
      out.left *= 1.0 + clamp(ring.x + ring.y, -0.4, 1.0) * 0.8;
    }
  }
  return out;
}
`;

const ON_THE_LAND = /* wgsl */ `
/** The land, that is wet as earth is, down to where the sea already has it. */
fn wxLand(dry: Land, w: vec3f, flat: vec3f, dist: f32) -> Land {
  var out = dry;
  let wet = ours.weather.y * smoothstep(-1.0, 0.0, w.z);
  out.colour *= 1.0 - 0.45 * wet;
  out.rough = mix(out.rough, 0.6, wet);
  // it stands in the level places, and in more of them the lower the ground lies about them
  let level = smoothstep(0.985, 0.998, flat.z) * wet;
  if (level > 0.01) {
    let hollow = mtBroad(w.xy / 61.0 + 0.4, 0.0).r * 0.6 + mtBroad(w.yx / 13.0, 0.0).b * 0.4;
    let pool = level * smoothstep(0.54, 0.62, hollow + (0.5 - dry.n.z) * 0.1);
    out.colour *= 1.0 - 0.5 * pool; out.rough = mix(out.rough, 0.04, pool);
    let near = 1.0 - smoothstep(${f(RINGS.land[0])}, ${f(RINGS.land[1])}, dist);
    var tilt = vec2f(0.0);
    if (near > 0.0 && pool > 0.05 && ours.ripples > 0.5) { tilt = wxRings(w.xy, ours.time, ours.weather.x) * 0.25 * near; }
    out.n = normalize(mix(out.n, vec3f(tilt, 1.0), pool));
  }
  return out;
}
`;

/** On whatever the scene draws that is neither land nor leaf: pads, crates, people, stone and steel. */
function wetThings(code: string, label: string): string {
  code = swap(code, 'fn ggx(', `${WET}${MIRRORS}${ON_A_THING}\nfn ggx(`);
  // whoever says which way it faces and how rough it is, what follows changes them
  const from = code.indexOf('@fragment fn fsMain(');
  const says = (name: string, body: string) => {
    const made = body.replace(new RegExp(`^ {2}let ${name} = `, 'm'), `  var ${name} = `);
    if (!made.includes(`  var ${name} = `)) throw new Error(`nothing says what its “${name}” is`);
    return made;
  };
  code = code.slice(0, from) + says('pre', says('rough', says('n', code.slice(from))));
  // what is painted, as pads and towers and crates are, has the colour it is seen by apart from what it shines with
  const painted = label.includes('-surfaced');
  if (painted) code = swap(code, '  let sfMatte = ', '  var sfMatte = ');
  code = swap(
    code,
    '  let a = rough * rough;\n',
    `  var pool = 0.0;
  ${painted ? `if (${NOT_IT}) ` : ''}{
    let wx = wxOn(in.world, n, rough, distance(frame.camPos, in.world));
    ${painted ? 'sfMatte' : 'f0'} *= wx.left; n = wx.n; rough = wx.rough; pool = wx.pool;
  }
  let a = rough * rough;
`,
  );
  code = swap(
    code,
    '  let ab = textureSampleLevel(envBrdf,',
    // what stands on it has more of the sky in it than so thin a water has, or from over it by day it is a dark stain; and no more along the pad, where it has nearly all of the sky already
    '  pre *= mix(1.0, wxMirrors(rough), ours.weather.y) * (1.0 + pool * smoothstep(0.1, 0.6, ndv));\n  let ab = textureSampleLevel(envBrdf,',
  );
  code = swap(code, 'let sunSpec = ggx(', 'let sunSpec = ours.struck.x * ggx(');
  if (painted) return code;
  // the far islands are lost behind the rain, and have to be of the very colour that hides them: the edges of things are smoothed before the air is laid over them, and one of any other is drawn round with a line
  code = swap(code, '@fragment fn fsMain(', `${AIR}\n@fragment fn fsMain(`);
  return swap(
    code,
    '  return vec4f(finite(colour * frame.exposure), 1.0);',
    `  colour *= frame.exposure;
  let away = in.world - frame.camPos;
  let lost = ours.weather.w * smoothstep(${f(LOOK.stands.from)}, ${f(LOOK.stands.to)}, length(away));
  if (lost > 0.0) { colour = mix(colour, airSky(normalize(away)), lost); }
  return vec4f(finite(colour), 1.0);`,
  );
}

function wetLand(code: string): string {
  code = swap(code, 'fn ggx(', `${WET}${MIRRORS}${ON_THE_LAND}\nfn ggx(`);
  code = swap(
    code,
    'distance(frame.camPos, in.world), grainAt(in.pos.xy));\n',
    'distance(frame.camPos, in.world), grainAt(in.pos.xy));\n  let land = wxLand(landDry, in.world, normalize(in.normal), distance(frame.camPos, in.world));\n',
  );
  code = swap(code, 'let land = landAt(', 'let landDry = landAt(');
  code = swap(code, '{ sunSpec = ggx(', '{ sunSpec = ours.struck.x * ggx(');
  // wet, it has the sky in it, which dry it is not worth asking for
  return swap(
    code,
    '  let pre = vec3f(0.0); let ab = vec2f(0.0);\n',
    `  var pre = vec3f(0.0); var ab = vec2f(0.0);
  let mirrors = smoothstep(0.0, 0.3, ours.weather.y);
  if (mirrors > 0.0) {
    pre = mirrors * textureSampleLevel(envSpecular, samp, r, rough * frame.maxLod).rgb * wxMirrors(rough);
    ab = textureSampleLevel(envBrdf, samp, vec2f(ndv, rough), 0.0).rg;
  }
`,
  );
}

/** A leaf is darker for being wet, and bark as much; and a tree gives to a gale. */
const LEAF = '(1.0 - 0.28 * ours.weather.y)';
const wetTrees = (code: string): string => {
  code = swap(
    code,
    '  let give = 0.00055 * up * up * gust;\n',
    '  let give = 0.00055 * up * up * gust * (1.0 + 2.2 * ours.weather.z);\n',
  );
  code = swap(code, 't * 2.3 + root.y)), gust);', 't * 2.3 + root.y)), gust * (1.0 + 2.0 * ours.weather.z));');
  return code;
};
const wetLeaves = (code: string): string =>
  swap(
    code,
    'fn trLight(w: vec3f, n: vec3f, f0: vec3f, sun: vec3f, lamps: f32, thin: f32) -> vec3f {\n',
    `fn trLight(w: vec3f, n: vec3f, own: vec3f, sun: vec3f, lamps: f32, thin: f32) -> vec3f {\n  let f0 = own * ${LEAF};\n`,
  );
/** Stone and dead wood drink it as the ground does that they lie on, or they lie there pale; and none of it under the sea, as that does not. */
const STONE = '(1.0 - 0.42 * ours.weather.y * smoothstep(-1.0, 0.0, world.z))';
const wetCover = (code: string, label: string): string =>
  swap(swap(code, 'fn coverLit(f0: vec3f, ', 'fn coverLit(own: vec3f, '), '  let craft = mtCraftFew(world, l);\n', `  let f0 = own * ${label === 'cover solids' ? STONE : LEAF};\n  let craft = mtCraftFew(world, l);\n`); // prettier-ignore

/** Water under one low cloud has no blue in it to give back: its own colour, and the greyer the darker it is over it. */
const BODY = /* wgsl */ `
fn wxBody(body: vec3f) -> vec3f {
  let grey = vec3f(dot(body, vec3f(0.3, 0.45, 0.25))) * mix(vec3f(0.62, 0.86, 0.96), vec3f(0.36, 0.44, 0.5), ours.weather.z);
  return mix(body, grey, 0.78 * ours.weather.w);
}
`;
function stormWater(code: string): string {
  code = swap(code, 'fn sunReaches(', `${WET}${BODY}\nfn sunReaches(`);
  // the swell stands higher and comes no quicker: hurried, all the time there has been would be hurried with it, and it would run past as the storm got up
  code = swap(
    code,
    '  let slope = wtSlope(',
    '  let storm = ours.weather.z;\n  var slope = (1.0 + 1.5 * storm) * wtSlope(',
  );
  code = swap(
    code,
    '  let toSun = normalize(frame.sunDir);\n',
    `  let toSun = normalize(frame.sunDir);\n  if (ours.weather.x > 0.0 && ours.ripples > 0.5 && distant < ${f(RINGS.water[1])}) { slope += wxRings(in.world.xy, ours.time, ours.weather.x) * 0.5 * smoothstep(0.0, 0.3, ours.weather.x) * (1.0 - smoothstep(${f(RINGS.water[0])}, ${f(RINGS.water[1])}, distant)); }\n`,
  );
  // what it gives back is grey, and not how far each colour gets down through it, or the shallows go brown
  code = swap(code, 'let deep = body * ', 'let deep = wxBody(body) * ');
  // the sun behind the cloud lays no path on it
  code = swap(code, '    lobe = lobe * clouded; ', '    lobe = lobe * clouded * ours.struck.x; ');
  // and white water is lit by the dark sky that is over it: it was the brightest thing there was
  code = swap(code, '    let lit = white * frame.exposure;\n', '    let lit = white * frame.exposure * (1.0 - 0.25 * ours.weather.w - 0.25 * ours.weather.z);\n'); // prettier-ignore
  // a gale tears the tops off the sea
  return swap(
    code,
    '  if (width > 0.0 && inField && shore > 14.0',
    `  if (storm > 0.0 && fresh < 0.5) {
    // the way the swell runs, which is no wind's of the moment: a sea does not turn round in six minutes
    let wind = vec2f(0.906, 0.423); let run = frame.spare0;
    let q = vec2f(dot(in.world.xy, wind), dot(in.world.xy, vec2f(-wind.y, wind.x)));
    // crests no longer than a boat, that come and go as they run, more of them where a gust is on the water
    let foot = clamp(log2(perPixel * 26.0), 0.0, 6.0);
    let crest = mtBroad(vec2f(q.x / 15.0 - run * 0.33, q.y / 41.0) + 0.13, foot).r;
    let other = mtBroad(vec2f(q.x / 23.0 - run * 0.2, q.y / 57.0 + run * 0.02) + 0.57, foot).g;
    let gust = mtBroad(in.world.xy / 700.0 - wind * run * 0.012, 1.5).b;
    let caps = smoothstep(0.62, 0.78, crest * 0.55 + other * 0.45 + (gust - 0.5) * 0.4 + 0.03) * storm;
    let cap = max(wtFroth(in.world.xy - wind * run * 3.0, caps * (0.34 + 0.3 * mtBroad(in.world.xy / 3.1 - wind * run * 0.9, 0.0).b), wdx, wdy) * 0.85, caps * 0.7 * smoothstep(0.03, 0.3, perPixel));
    colour = mix(colour, cw.foam.rgb * white * frame.exposure * 0.6, cap * 0.75);
  }
  if (width > 0.0 && inField && shore > 14.0`,
  );
}

/** The haze comes nearer, more of it is let lie before a thing, and what stands far off is less and less a shape against the sky until it is none. */
function thickAir(code: string): string {
  code = swap(code, `dist / (dist + ${LOOK.clear.toFixed(1)});`, `dist / (dist + ${LOOK.clear.toFixed(1)} * (1.0 - 0.75 * ours.weather.w));`); // prettier-ignore
  code = swap(
    code,
    `  let thick = ${LOOK.most} * (1.0 - exp(-lies / ${LOOK.most}));\n`,
    `  let most = ${LOOK.most} + 2.2 * ours.weather.w;\n  let thick = most * (1.0 - exp(-lies / most));\n`,
  );
  return swap(
    code,
    `behind * vec3f(${LOOK.stands.share.join(', ')})`,
    `behind * mix(vec3f(${LOOK.stands.share.join(', ')}), vec3f(1.0), ours.weather.w)`,
  );
}

/**
 * One low cloud over everything, seen from under: rolls and rags of it, the darker where it hangs the lower. It comes over in those: where it hangs lowest first, and
 * the clouds of the day are seen between them until there is no more between.
 */
const DECK = /* wgsl */ `
struct Deck { light: vec3f, shut: f32 };
/** A picture of it so many metres wide, where a texel of the clouds' own picture is so many metres \`across\` and so many \`along\` the way it is looked: no finer than those, and even once what is in it runs together. */
fn skRolls(p: vec2f, wide: f32, across: f32, along: f32) -> vec4f {
  let told = textureSampleLevel(skyNoise, skySampler, p / wide, clamp(log2(sqrt(across * along) * 1024.0 / wide), 0.0, 5.0));
  return mix(vec4f(0.5), told, smoothstep(0.3, 0.05, along / wide));
}
fn skOver(eye: vec3f, dir: vec3f) -> Deck {
  let high = max(620.0 - eye.z, 60.0);
  let p = eye.xy + dir.xy * (high / dir.z);
  let far = high / dir.z;
  let across = far * 0.0016; let along = across / dir.z;
  // at the one pace, however hard it blows: a pace that changed would change where all the time there has been had taken it
  let blown = vec2f(20.0, 10.5) * ours.time;
  let bend = skRolls(p + blown, 5200.0, across, along).ba - 0.5;
  let a = skRolls(p + bend * 900.0 + blown, 3900.0, across, along);
  let b = skRolls(vec2f(p.y, -p.x) + bend * 420.0 + vec2f(blown.y, -blown.x), 1500.0, across, along);
  let c = skRolls(p + bend.yx * 500.0 + blown * 1.1, 620.0, across, along);
  let hangs = a.r * 0.5 + b.g * 0.32 + c.b * 0.18;
  // where it hangs low it is dark and smooth, and at its edges torn and pale
  let storm = ours.weather.z;
  let low = smoothstep(mix(0.34, 0.32, storm), mix(0.66, 0.62, storm), hangs);
  let torn = smoothstep(0.44, 0.66, b.r * 0.6 + c.g * 0.4) * (1.0 - low);
  let colour = mix(ours.cloudLit, ours.cloudShade, low) * (1.0 + 0.2 * torn);
  // the rain under it hides it by degrees, and it meets the level in the level's own colour
  let air = exp(-far / 11000.0) * smoothstep(0.0, 0.2, dir.z);
  // what there is of it over there, of all that is to come
  let come = ours.weather.w * 1.3;
  let shut = smoothstep(0.0, 0.3, come - (1.0 - smoothstep(0.25, 0.7, hangs)));
  return Deck(mix(airSky(dir), colour, air), shut);
}
`;
function overcast(code: string): string {
  code = swap(code, 'fn skWay(', `${DECK}fn skWay(`);
  code = swap(
    code,
    '  let on = lens.last * ',
    '  let deck = skOver(lens.eye, mid);\n  if (deck.shut >= 1.0) { return vec4f(deck.light, 0.0); }\n  let on = lens.last * ',
  );
  return swap(
    code,
    '  return mix(was, now / f32(times), part);',
    '  now /= f32(times);\n  return mix(was, vec4f(mix(now.rgb, deck.light, deck.shut), now.a * (1.0 - deck.shut)), part);',
  );
}

/** All of them, to be made after every other but that of the finer pixel. */
export const WEATHERED: readonly Splice[] = [
  { name: 'the wet land', on: /^game scene .*-textured/, cut: wetLand },
  { name: 'the wet on things', on: /^game scene (?!.*-(?:textured|carded|patterned))/, cut: wetThings },
  { name: 'the trees in the wind', on: /^game scene (?=.*-patterned)(?!.*-(?:textured|flowing|swaying|painted|mirrored))/, cut: wetTrees }, // prettier-ignore
  { name: 'the wet leaves and bark', on: /^game scene (?=.*-patterned)(?!.*-(?:textured|flowing|swaying|painted|mirrored))/, cut: wetLeaves }, // prettier-ignore
  { name: 'the wet on what covers the ground', on: /^cover (?:solids|cards|grass)$/, cut: wetCover },
  { name: 'the water in a storm', on: /^game clear(?: unshadowed)?$/, cut: stormWater },
  { name: 'the thick air', on: /^(?:game fog(?: x\d+)?|(?:particles|sprites) draw fogged)$/, cut: thickAir },
  { name: 'the cloud that closes over', on: /^clouds$/, cut: overcast },
];
