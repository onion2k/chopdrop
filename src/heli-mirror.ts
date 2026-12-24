import { SOIL } from './day';
import { HELI_GROUND } from './heli-ground';

/**
 * What is seen in the helicopter's lacquer and its glass: the sky with its clouds, the rim of the land all round,
 * uneven with hills and trees, and the dark land under it, in the colour of what the helicopter is over. The renderer's baked sky has only the first of those, as
 * pale under the level as over it, so that a polished thing looked like milk; it is the hard line between the light and
 * the dark, running along the shoulder of a hull, by which paint is seen to be wet and glass to be there.
 *
 * For a shader that has the renderer's scene and the clouds (`matter/clouds.ts`) in it already.
 */
export const HELI_MIRROR = /* wgsl */ `${HELI_GROUND}const SOIL = vec3f(${SOIL.join(', ')});
/** The light off the ground under it, as it comes up so far to a place or to an eye: what the sun and the sky lay on it, in its own colour. */
fn heliBelow(far: f32) -> vec3f {
  let all = textureSampleLevel(envSpecular, samp, vec3f(0.0, 0.0, 1.0), frame.maxLod).rgb;
  return ours.under.rgb * SOIL * 0.8 * (frame.sunColour * (DIFFUSE * max(frame.sunDir.z, 0.0)) + all * frame.ambient) * heliLeft(far);
}
/** The light that comes from the way r to a place, as something so rough mirrors it. */
fn heliMirror(r: vec3f, w: vec3f, rough: f32) -> vec3f {
  let level = textureSampleLevel(envSpecular, samp, normalize(vec3f(r.xy, 0.12)), 0.6 * frame.maxLod).rgb;
  // the sun in it is a few texels across and would be seen as tiles, so it is left to the highlight
  var sky = min(textureSampleLevel(envSpecular, samp, normalize(vec3f(r.xy, max(r.z, 0.0) + 0.02)), max(rough, 0.3) * frame.maxLod).rgb, level * 1.6);
  let high = max(r.z, 0.0);
  let cloud = mtBroad((w.xy + r.xy / (high + 0.05) * 700.0) / 5200.0 + vec2f(ours.time * 0.0014, ours.time * 0.0005) + 0.12, 1.0).r;
  sky = mix(sky, level * 1.5, smoothstep(0.54, 0.66, cloud) * smoothstep(0.08, 0.3, high) * 0.85);
  // hills by their long swells and the trees on them by their short ones
  let a = atan2(r.y, r.x);
  let rim = 0.05 + 0.035 * sin(a * 3.0 + 0.7) + 0.02 * sin(a * 7.0 + 2.1) + 0.012 * sin(a * 23.0) * sin(a * 41.0 + 1.0);
  // what is near under it is in its shadow; and far off the land has no colour of its own left, but that of the haze it is seen through
  let land = mix(heliBelow(max(w.z - ours.under.w, 0.0) / max(-r.z, 0.02)), level * frame.ambient * 0.5, smoothstep(-0.55, -0.05, r.z));
  let soft = 0.02 + rough * 0.45;
  return mix(land, sky * frame.ambient, smoothstep(rim - soft, rim + soft, r.z));
}
`;
