/**
 * How the air bends what grows on the ground, for every shader that draws some of it: the island's wind, in gusts that cross
 * the land, and the rotor's air, which drives down, runs out across the ground and sets what stands in it rippling. The rotor's
 * is `downwash.ts` said again in the shader's own language, and `test/cover-air.test.ts` holds the two to each other.
 */
import { DOWNWASH, washStrength, type WashSource } from './downwash';
import { WIND, windYaw, type Wind } from './wind';

const f = (n: number) => n.toFixed(4);

/**
 * `airBend(foot, give, phase, wind, gust, rotor)`: how far, in radians and which way, a thing rooted at `foot` leans. `wind` is the way it
 * blows, how hard, and how large a gust is; `gust` how far the gusts have been carried, and the time; `rotor` the hub's place and how
 * hard it blows. Wants `groundNoise`.
 *
 * The gusts lie still on the air and the air is carried over the land (`carriedAt`): read along the way the wind blows now, they swung round
 * the middle of the island as it turned, and went over its far shore at the speed of a train.
 */
export const AIR_WGSL = /* wgsl */ `
fn airBend(foot: vec3f, give: f32, phase: f32, wind: vec4f, gust: vec3f, rotor: vec4f) -> vec2f {
  let p = (foot.xy - gust.xy) / wind.w;
  let g = 0.65 * groundNoise(p) + 0.35 * groundNoise(2.0 * p + vec2f(5.2, 1.3));
  var bent = wind.xy * give * wind.z * (0.2 + 0.9 * g + 0.12 * sin(6.2831853 * (1.7 * gust.z + phase)));
  let out = foot.xy - rotor.xy;
  let d = length(out);
  if (rotor.w > 0.0 && d < ${f(DOWNWASH.reach)}) {
    let felt = rotor.w * (1.0 - smoothstep(${f(DOWNWASH.full)}, ${f(DOWNWASH.depth)}, rotor.z - foot.z));
    let blown = select(1.0 - smoothstep(${f(DOWNWASH.column)}, ${f(DOWNWASH.reach)}, d), smoothstep(0.0, ${f(DOWNWASH.column)}, d), d < ${f(DOWNWASH.column)});
    // rings of it run out over the ground, broken up
    let ring = 0.5 + 0.5 * sin(d * 1.15 - gust.z * 17.0 + 5.0 * groundNoise(foot.xy / 3.1));
    let shake = sin(6.2831853 * (4.3 * gust.z + phase)) * 0.16;
    bent += out / max(d, 0.05) * felt * blown * (0.55 + 0.75 * ring + shake) * (0.45 + 0.55 * give);
  }
  return bent;
}
`;

/** How far air that moves at `speed` the way the island's wind blows has come by game time `t`, written into `out`: the wind turns steadily, so it is an arc of a circle, and comes round again. */
export function carriedAt(t: number, speed: number, out: Wind): Wind {
  const yaw = windYaw(t);
  const round = (speed * WIND.turn) / (2 * Math.PI);
  out.x = round * (Math.sin(yaw) - Math.sin(WIND.yaw));
  out.y = round * (Math.cos(WIND.yaw) - Math.cos(yaw));
  return out;
}

/** How hard the rotor blows on what grows, which is `washStrength` let in from nothing: that begins all at once at its floor, which a tree is too heavy to show and grass is not. */
export function blowsAt(h: Readonly<WashSource>): number {
  const strength = washStrength(h);
  const t = Math.min(1, Math.max(0, strength / DOWNWASH.floor - 1));
  return strength * t * t * (3 - 2 * t);
}
