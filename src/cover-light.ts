/**
 * How what covers the ground is lit, said once for the grass, the plants and the stones: by the sun, in the shadow of
 * what stands over it and of the clouds; by the sky, as much of it as each place is open to; and by the lamps. It is the
 * renderer's own scene, read from the bind group it lights everything by, without its mirror of the sky, its highlight and
 * its second look at everything: a million leaves a pixel across have none of those, and they cost half as much again.
 */
import { sceneWith } from 'artshape-render/game/shaders';
import { GROUND_BINDINGS, ON_THINGS } from './matter/clouds';
import { ROTOR_SHADE_WGSL } from './matter/rotor-shade';
import { SHADED } from './matter/shaded';
import { OURS, oursWGSL } from './ours';
import { swap } from './splices';

/** A light as the renderer keeps it (`artshape-render/game/lights`). */
export const POINT_WGSL = /* wgsl */ `
struct Point {
  position: vec3f, radius: f32,
  colour: vec3f, intensity: f32,
  direction: vec3f, cosOuter: f32,
  cosInner: f32, layer: f32, room: vec2f,
};`;

/**
 * The lamps' light on what faces n at a place, from `points`, the first `count` of them, each half what it was at `half`
 * metres. It is asked once for a blade and once for a leaf's corner, and not for every pixel: a meadow by night is
 * millions of them, each of which every lamp would be gone through for.
 */
export const lampsWGSL = (points: string, count: string, half: string): string => /* wgsl */ `
fn coverLamps(n: vec3f, world: vec3f) -> vec3f {
  var sum = vec3f(0.0);
  let count = u32(${count});
  for (var i = 0u; i < count; i++) {
    let p = ${points}[i];
    let to = p.position - world;
    let d2 = dot(to, to);
    if (d2 > p.radius * p.radius) { continue; }
    let pl = to * inverseSqrt(max(d2, 1e-6));
    let reach = 1.0 - d2 / (p.radius * p.radius);
    let half = max(${half}, 1e-6);
    sum += p.colour * p.intensity * max(dot(n, pl) * 0.7 + 0.3, 0.0) * reach * reach / (1.0 + d2 / (half * half)) * smoothstep(p.cosOuter, p.cosInner, dot(-pl, p.direction));
  }
  return sum;
}
`;

/** The light on a leaf. Close by a lamp it is bleached: all there is to light it is the one light, and green under that is a yellow no meadow has. */
export const LIT = /* wgsl */ `
/** Matte light on f0, facing n at world: \`cloud\` of the sun comes past the clouds, \`wrap\` is how far round a thing it reaches, \`through\` what comes through from behind, \`open\` how much of the sky it sees, \`soft\` whether its shadow's edge is smoothed, and \`lamps\` what light there is on it by night. */
fn coverLit(f0: vec3f, n: vec3f, world: vec3f, cloud: f32, wrap: f32, through: vec3f, open: f32, soft: bool, lamps: vec3f) -> vec3f {
  let l = frame.sunDir;
  let craft = mtCraftFew(world, l);
  var lit = cloud * craft.x;
  if (SHADOWS && shadows.sunParams.z > 0.5) {
    let sp = shadows.sun * vec4f(shStand(world, n, l), 1.0);
    let uv = vec2f(sp.x, -sp.y) * 0.5 + 0.5;
    if (all(uv > vec2f(0.0)) && all(uv < vec2f(1.0)) && sp.z < 1.0) {
      let edge = max(abs(uv.x * 2.0 - 1.0), abs(uv.y * 2.0 - 1.0));
      let z = sp.z - shLift();
      var got: f32;
      if (soft) { got = sunLit(uv, z); } else { got = textureSampleCompareLevel(sunShadow, cmp, uv, z); }
      lit *= mix(got, 1.0, smoothstep(1.0 - max(shadows.sunParams.w, 0.001), 1.0, edge));
    }
  }
  var colour = f0 * DIFFUSE * frame.sunColour * lit * (max((dot(n, l) + wrap) / (1.0 + wrap), 0.0) * mix(0.55, 1.0, open) + through);
  colour += mix(vec3f(dot(f0, vec3f(0.3, 0.5, 0.2))), f0, 0.5) * DIFFUSE * lamps;
  return colour + f0 * textureSampleLevel(envSpecular, samp, n, frame.maxLod).rgb * frame.ambient * open * craft.y;
}
fn coverShown(colour: vec3f, alpha: f32) -> vec4f { return vec4f(finite(colour * frame.exposure), alpha); }
`;

/**
 * The renderer's scene drawn some other way: its own words for what lights it, `stage` for the vertices, and `fragment`, which has
 * `coverLit`. Whether there are shadows is asked as it is drawn, and each fragment says so first, so that a rung without them has no
 * shaders of its own to wait for.
 */
export function coverSource(stage: string, fragment: string): string {
  const whole = sceneWith(stage, { matte: true });
  const head = whole.slice(0, whole.indexOf('@fragment fn fsMain('));
  const told = swap(head, 'const SHADOWS: bool = true;', 'var<private> SHADOWS: bool = true;');
  const ours = `${GROUND_BINDINGS}${oursWGSL(OURS.scene)}${ON_THINGS}${SHADED}${ROTOR_SHADE_WGSL}${LIT}`;
  return swap(told, stage, `${ours}${stage}`) + fragment;
}
