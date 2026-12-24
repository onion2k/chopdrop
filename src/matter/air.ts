/**
 * The air: what colour the sky is each way one looks, and how much of it lies between the eye and a place.
 *
 * It is said once and read by the sky, by the haze over the land and the sea, by the smoke and the spray, which are hazed each by its own distance,
 * and by the picture of the sky that lights the shade and is seen in water (`sky-bake.ts`). So the far sea meets the sky, a ridge goes back into the very
 * colour behind it, orange toward a low sun and slate away from it, and a column of smoke is hazed as the hill beside it.
 */
import { FOG_AHEAD_WGSL } from 'artshape-render/game/fog';
import { OURS, oursWGSL } from '../ours';
import { swap } from '../splices';

/**
 * What is a matter of taste in it. The air is `clear` for so many metres: a place is hazed as if it were nearer by as much, nearly nothing at a hundred metres
 * and nearly all of it at a few thousand. It is no thicker than `most` over anything that is land, and from `far[0]` metres out to `far[1]`, where
 * there is only sea, it comes to be all that is seen: the sea is drawn no further than eight thousand, short of the level, and there it has to be what the sky draws
 * under the level. That is the level's own colour as a far `sea` has it, which has some of the sky from higher up in it, so that there is a line where the one meets the other,
 * as there is on a clear day, and the lower the sun the less of one: under an orange level the blue from overhead made a mauve sea with a ruled edge. And the air takes the red of what is behind it last and gives back its own blue first, so that a near ridge goes blue before a far one goes pale.
 * What `stands` out of the sea as far off as there is nothing but far land (`far-land.ts`) is hazed as the sky behind it is, and as the sea is where it is seen from
 * above against that, the one passing into the other about the `level`, or the line of that would be seen through it; and is that `share` of it: a shape, and no
 * more. Nothing as far off as the haze is laid, which is the sea and not land whatever its height comes to.
 */
export const LOOK = {
  clear: 480,
  most: 1.7,
  first: [0.72, 0.94, 1.3],
  far: [2200, 7200],
  sea: { over: [0.25, 0.1], light: 0.93, join: [-0.01, 0.002] },
  stands: { from: 2500, to: 3000, foot: [1, 16], level: [-0.014, 0.004], share: [0.7, 0.735, 0.79] },
} as const;

/**
 * The most that the path of a low sun on the sea may be, and of the moon, in whites before the film, the light's own colour and all: a sun a hand's breadth over the water lays
 * gold there, and held to no more than it came to it was a white with a hard edge, as the moon's was, which is the last thing that is bright by night.
 */
export const LANE = { sun: 1.15, moon: 0.42 } as const;

/**
 * Orange light and blue light laid one on the other make magenta, and a dusk has none: what comes between them there is a dusty grey and a pale green, since the light has
 * been scattered many times over. So there is never less green in the sky, or in what falls of it in the shade, than so much of what lies midway from its red to its blue: a
 * plain orange and a plain blue have as much already and are left as they are, and without it rock, sand and concrete went violet.
 */
export const GREEN = { sky: 0.92, shade: 0.9 } as const;

/**
 * The sky's colour by the way `dir` looks, without the sun, the moon, the stars and the clouds. It reads `ours`. `airLate` is how low the sun is, by how orange the level is toward
 * it: 0 by day and by night, and most of the way to 1 as it sets. `airLane` is the path of the sun or the moon on the far sea, out where that is no more than a colour: what the
 * water has of it nearer to (`water.ts`) goes on in this toward the level, and is lost a little short of it in the brightness there. Whole up to that, it ends in a square.
 */
export const AIR = /* wgsl */ `
fn airLate() -> f32 { return clamp(1.0 - ours.sunward.z / max(ours.sunward.x, 1e-4), 0.0, 1.0); }
fn airGreen(c: vec3f, least: f32) -> vec3f { return vec3f(c.r, max(c.g, least * sqrt(max(c.r * c.b, 0.0))), c.b); }
/**
 * The colour the air comes to at the level, that way round, and the brighter air about the sun. The lower a low sun's light is looked for the more air it has
 * come through, and the more of its blue and its green it has lost by then: its sky is red gold at the level, paler over that, and only then blue.
 */
fn airLevel(dir: vec3f) -> vec3f {
  let way = dir.xy / max(length(dir.xy), 1e-4);
  let by = 0.5 + 0.5 * dot(way, normalize(ours.sun.xy));
  let low = airLate() * by;
  let up = max(dir.z, 0.0);
  let lost = vec3f(0.05, 0.5, 0.9) * exp(-up / 0.045) - vec3f(-0.12, 0.0, 0.62) * (1.0 - exp(-up / 0.09));
  return mix(ours.leeward, ours.sunward, by * by) * exp(-low * low * lost);
}
fn airGlow(dir: vec3f) -> vec3f {
  let facing = max(dot(dir, ours.sun), 0.0);
  return ours.sunward * ((0.16 * pow(facing, 6.0) + 0.3 * pow(facing, 60.0)) * ours.glow);
}
fn airSky(dir: vec3f) -> vec3f {
  return airGreen(mix(airLevel(dir), ours.zenith, 1.0 - exp(-max(dir.z, 0.0) / ours.height)), ${GREEN.sky}) + airGlow(dir);
}
/** The same with the far sea under the level, and what is before it. */
fn airLow(dir: vec3f) -> vec3f {
  let sea = mix(airLevel(dir), ours.zenith, mix(${LOOK.sea.over[0]}, ${LOOK.sea.over[1]}, airLate())) * ${LOOK.sea.light};
  return airGreen(mix(sea, airLevel(dir), smoothstep(${LOOK.sea.join[0]}, ${LOOK.sea.join[1]}, dir.z)), ${GREEN.sky}) + airGlow(dir);
}
fn airLane(dir: vec3f) -> vec3f {
  let light = select(ours.moon, ours.sun, ours.lane > 0.0);
  let way = dir.xy / max(length(dir.xy), 1e-4); let toward = light.xy / max(length(light.xy), 1e-4);
  if (ours.lane == 0.0 || dir.z > 0.0 || dot(way, toward) < 0.9) { return vec3f(0.0); }
  let across = (way.x * toward.y - way.y * toward.x) / (0.006 + 0.055 * max(light.z, 0.04));
  let its = select(vec3f(0.92, 1.0, 1.12) * ${LANE.moon}, ours.disc * (${LANE.sun} / max(dot(ours.disc, vec3f(0.2126, 0.7152, 0.0722)), 1e-4)), ours.lane > 0.0);
  return its * (0.3 * abs(ours.lane) * exp(-across * across) * smoothstep(0.002, -0.011, dir.z));
}
`;

/** What the air puts before a place `dist` off along `dir`, and the share of the place that is still seen. It reads the renderer's \`fog\` for how thick it lies and how high. */
export const HAZE = /* wgsl */ `
fn airBefore(dir: vec3f, dist: f32) -> vec4f {
  let lies = fogOptical(fog.camPos.z, dir.z, dist) * dist / (dist + ${LOOK.clear.toFixed(1)});
  let thick = ${LOOK.most} * (1.0 - exp(-lies / ${LOOK.most}));
  let out = smoothstep(${LOOK.far[0].toFixed(1)}, ${LOOK.far[1].toFixed(1)}, dist);
  var air = airLow(dir); var lane = airLane(dir) * out; var through = exp(-thick) * (1.0 - out);
  if (dist > ${LOOK.stands.from.toFixed(1)} && dist < fog.march.x - 1.0) {
    let stands = smoothstep(${LOOK.stands.from.toFixed(1)}, ${LOOK.stands.to.toFixed(1)}, dist) * smoothstep(${LOOK.stands.foot[0].toFixed(1)}, ${LOOK.stands.foot[1].toFixed(1)}, fog.camPos.z + dir.z * dist);
    let behind = mix(airLow(vec3f(dir.xy, -0.01)), airSky(dir), smoothstep(${LOOK.stands.level[0]}, ${LOOK.stands.level[1]}, dir.z));
    air = mix(air, behind * vec3f(${LOOK.stands.share.join(', ')}), stands); through *= 1.0 - 0.4 * stands; lane *= 1.0 - stands;
  }
  return vec4f(air * mix(1.0 - exp(-thick * vec3f(${LOOK.first.join(', ')})), vec3f(1.0), out) + lane, through);
}
`;

/** The renderer's sum of how thick its haze lies along a straight line, which its march has no need of. */
export const OPTICAL = FOG_AHEAD_WGSL.slice(0, FOG_AHEAD_WGSL.indexOf('fn fogAhead('));

/** A particle's or a sprite's shader that hazes itself, by the same air. */
export function ownHaze(code: string): string {
  const from = 'fn fogAhead(point: vec3f) -> vec4f {\n';
  const its = FOG_AHEAD_WGSL.slice(FOG_AHEAD_WGSL.indexOf(from));
  return swap(
    code,
    its,
    `${oursWGSL(OURS.puffs)}${AIR}${HAZE}${from}  let ray = point - fog.camPos;\n  let dist = max(length(ray), 1e-3);\n  return airBefore(ray / dist, min(dist, fog.march.x));\n}\n`,
  );
}
