const lift = (metres: number) => /* wgsl */ `/** So many metres toward the sun, as the map measures them. */
fn shLift() -> f32 { return ${metres} * length(vec3f(shadows.sun[0].z, shadows.sun[1].z, shadows.sun[2].z)); }
`;

/**
 * Where the sun's shadow is looked for from a place. The renderer's own allowance, against land that would shade itself, is a share of how deep its map is,
 * and ours is seven hundred metres deep: it came to a metre and more, so nothing under a metre high had a shadow, and what was higher had its own begin
 * that far from its feet. Here it is in metres. A place is looked for a little out from its surface, the more the more edge on the sun is to it, by about
 * what the shadow's soft edge is across, and hardly at all toward the sun, which is what parts a shadow from what throws it.
 */
export const SHADED = /* wgsl */ `
fn shStand(world: vec3f, n: vec3f, l: vec3f) -> vec3f {
  let c = clamp(dot(n, l), 0.0, 1.0);
  return world + n * (0.03 + 0.15 * sqrt(1.0 - c * c));
}
${lift(0.05)}`;

/** The same for the water, which looks for the shadow on its bed and in what lies between with no surface to stand out from: a hand's breadth or two. */
export const SHADED_WATER = lift(0.25);
