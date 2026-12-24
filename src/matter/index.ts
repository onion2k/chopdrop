/**
 * What things are made of, as the light sees it: every change made to the renderer's shaders, by name, in the one order they fit together
 * in. A shader is told by the label the renderer gives it, and the scene's by what the label says it draws: the ground, which is textured; leaves
 * and panes, which are cards; made things, which are surfaced; and what is patterned or plain.
 */
import { heldGlow } from '../bloom';
import { steadyFoam } from '../far-foam';
import { paintedHull } from '../heli-paint';
import { OURS, oursWGSL } from '../ours';
import { HULL } from '../reliefs';
import { swap, swapAll, type Splice } from '../splices';
import { leafMatter, woodMatter } from '../trees/leaf-matter';
import { ownHaze } from './air';
import { GROUND_BINDINGS, ON_THINGS } from './clouds';
import { filmed } from './film';
import { finer } from './finer';
import { landed } from './land';
import { SHADED, SHADED_WATER } from './shaded';
import { clouded, misted } from './sky';
import { smoky } from './smoke';
import { rotorOnWater, underRotor } from './rotor-shade';
import { wet } from './water';
import { WEATHERED } from './weathered';

/** The scene's builds that draw the ground, those that do not, and the rest by what they are of. */
const SCENE = /^game scene /;
const LAND = /^game scene .*-textured/;
const CARDS = /^game scene .*-carded/;
const MADE = /^game scene .*-surfaced/;
/** Those a tree's wood is drawn with, which has a pattern: not what flows, sways, or is painted, which are other shaders in the places it changes, and draw none. */
const WOOD = /^game scene (?=.*-patterned)(?!.*-(?:textured|carded|surfaced|flowing|swaying|painted|mirrored))/;
const WATER = /^game clear(?: unshadowed)?$/;

/** The sun through the clouds, on everything there is, and its shadow begun where a thing stands. */
function underClouds(code: string, label: string): string {
  const own = `${LAND.test(label) ? '' : GROUND_BINDINGS}${oursWGSL(OURS.scene)}${ON_THINGS}${SHADED}`;
  code = swap(code, 'fn ggx(', `${own}\nfn ggx(`);
  code = swap(
    code,
    '    let sp = shadows.sun * vec4f(in.world, 1.0);\n',
    '    let sp = shadows.sun * vec4f(shStand(in.world, normalize(in.normal), l), 1.0);\n',
  );
  code = swap(code, 'sp.z - shadows.sunParams.y * (1.0 + min(slope, 8.0))', 'sp.z - shLift()');
  code = swap(code, '  let sunSpec = ggx(', '  lit = lit * mtSun(in.world, l, frame.spare0);\n  let sunSpec = ggx(');
  // no lamp here casts a shadow, and the words for one that does cost every pixel, by day as well, whether there is a lamp or not
  return swap(code, 'if (SHADOWS && p.shadow >= 0.0) {', 'if (false) {');
}

/** The shadow on the water's bed, and in what lies over it, begun as near what throws it as it is on land. */
const underWater = (code: string): string =>
  swapAll(
    swap(code, 'fn sunLit(', `${SHADED_WATER}fn sunLit(`),
    'sp.z - shadows.sunParams.y * 2.0',
    'sp.z - shLift()',
    WATER_LOOKS,
  );
/** How many places the renderer's water looks for one from. */
const WATER_LOOKS = 3;

/** Paint, bark, stone and leaf: matte in their colour, and reflecting a little white. */
function matte(code: string): string {
  code = swap(
    code,
    'let sunSpec = ggx(n, v, l, ndv, a2, k) * fresnel(f0,',
    'let sunSpec = ggx(n, v, l, ndv, a2, k) * fresnel(vec3f(0.04),',
  );
  return swap(
    code,
    'let spec = ggx(n, v, pl, ndv, a2, k) * fresnel(f0,',
    'let spec = ggx(n, v, pl, ndv, a2, k) * fresnel(vec3f(0.04),',
  );
}

/** The sky's light, by which a thing gives back its colour whichever way it faces and only its gleam by the way it mirrors. */
const roundabout = (code: string): string =>
  swap(
    code,
    'colour += pre * (f0 * ab.x + ab.y) * frame.ambient * occluded;',
    `let mtRound = textureSampleLevel(envSpecular, samp, n, frame.maxLod).rgb;
    colour += (f0 * mtRound + pre * (0.04 * ab.x + ab.y) * (1.0 - 0.85 * rough)) * frame.ambient * occluded;`,
  );

/** All of them, for a shore field in which a metre is `shore`. */
export const matter = (shore: number): Splice[] => [
  { name: 'the clouds on things', on: SCENE, cut: underClouds },
  { name: 'the rotor’s shade', on: SCENE, cut: underRotor },
  { name: 'the hull’s paint', on: MADE, cut: (code) => paintedHull(code, HULL) },
  { name: 'the land', on: LAND, cut: landed },
  { name: 'matte things', on: /^game scene (?!.*-(?:textured|surfaced))/, cut: matte },
  { name: 'the sky’s light', on: /^game scene (?!.*-surfaced)/, cut: roundabout },
  { name: 'the leaves', on: CARDS, cut: leafMatter },
  { name: 'the trees’ wood', on: WOOD, cut: woodMatter },
  { name: 'the shadow under water', on: WATER, cut: underWater },
  { name: 'the far foam', on: WATER, cut: (code) => steadyFoam(code, shore) },
  { name: 'the water', on: WATER, cut: wet },
  { name: 'the helicopter’s shadow in the water', on: WATER, cut: rotorOnWater },
  { name: 'the sky', on: /^game sky/, cut: clouded },
  { name: 'the haze', on: /^game fog(?: x\d+)?$/, cut: misted },
  { name: 'the haze on the smoke', on: /^(?:particles|sprites) draw fogged$/, cut: ownHaze },
  { name: 'the smoke', on: /^(?:particles|sprites) draw/, cut: smoky },
  { name: 'the glow', on: /^game bright$/, cut: heldGlow },
  { name: 'the film', on: /^game composite$/, cut: filmed },
  // last of all, since it is done to whatever the rest have written
  { name: 'the finer pixel', on: /^(?:game scene|game clear(?: unshadowed)?$|cover (?!sun|grass grow))/, cut: finer },
];

/** The same, and what the weather adds to them: what a shader has in it for as long as there is any. */
export const inWeather = (shore: number): Splice[] => {
  const all = matter(shore);
  return [...all.slice(0, -1), ...WEATHERED, all[all.length - 1]];
};
