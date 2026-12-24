/** The last pass: the light laid on the picture as a film takes it by day, and as an eye does by night. */
import { OURS, oursWGSL } from '../ours';
import { swap } from '../splices';

/**
 * An eye by night. `lift` is how many times over it has what there is no light on, and `under` how much light has little of that. Colours are `told` between how bright and how
 * bright, as it is shown, which is over most of what the moon lights and under what a lamp does; the `blue` of the sky and the sea sooner, and the gold and lime of a `leaf`
 * later, by `gold`, and never by the last share of it: what the moon shines through is as bright as what a lamp lights the edge of, and one leaf was lime beside a grey one. `grey` is
 * how much of a colour is lost where they are not told, and `leaf` what a leaf is known by: how much red there is to its green, from and to, and how much green to its red.
 */
export const NIGHT = {
  lift: 1.5,
  under: 0.055,
  told: [0.032, 0.075],
  gold: [0.05, 0.1, 0.15],
  blue: [0.018, 0.05],
  grey: 0.6,
  leaf: [0.3, 0.55, 0.5, 0.7],
} as const;

/**
 * The words that lay the light `c` on it as `m`, when it is as `dark` as the shader's own word for that says.
 *
 * An eye sees next to no colour by the moon, and all of it where there is light enough, whatever the colour: that is told by how bright a place is and not by its hue, or
 * in one pool of a lamp the yellow leaves are yellow and the green ones grey. A light seen from far off is a dot and dim, and is known by its colour, so what has a deep one keeps
 * it sooner, but for the blue that the sky and all that lies in the shade by night have.
 *
 * And an eye that has been in the dark a while opens to it: what there is next to no light on is lifted by night, the darker the more, and a lamp and a fire not at all. The film's
 * own curve crushes such light to nothing, and for six hours of the clock the woods, the ground and the water were one black (`test/day.test.ts` holds the least there may be).
 */
export const onFilm = (
  dark: string,
) => /* wgsl */ `    // a film's curve (Hill's fit of the ACES one), a little less than all of its colour, cool in the shade and warm in the light
    let e = c * (1.0 + ${NIGHT.lift.toFixed(2)} * ${dark} * exp(-dot(c, vec3f(0.2126, 0.7152, 0.0722)) / ${NIGHT.under.toFixed(3)}));
    let v0 = mat3x3f(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * e;
    let r0 = (v0 * (v0 + 0.0245786) - 0.000090537) / (v0 * (0.983729 * v0 + 0.4329510) + 0.238081);
    m = clamp(mat3x3f(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * r0, vec3f(0.0), vec3f(1.0));
    // the fit bleeds a bright orange into pink, so a red that is far ahead of the blue keeps its own share of it
    let own = r0 / max(max(r0.r, max(r0.g, r0.b)), 1e-4) * max(m.r, max(m.g, m.b));
    m = mix(m, vec3f(m.r, m.g, min(m.b, m.b * 0.45 + own.b * 0.1)), smoothstep(0.35, 0.75, (m.r - m.b) / max(m.r, 1e-3)) * 0.7);
    let grey = dot(m, vec3f(0.2126, 0.7152, 0.0722));
    m = mix(vec3f(grey), m, 0.95);
    m = m * mix(vec3f(0.95, 1.0, 1.06), vec3f(1.035, 1.0, 0.955), smoothstep(0.02, 0.6, grey));
    let most = max(m.r, max(m.g, m.b));
    let blue = smoothstep(0.0, 0.25, (m.b - max(m.r, m.g)) / max(most, 1e-3));
    let deep = smoothstep(0.45, 0.8, (most - min(m.r, min(m.g, m.b))) / max(most, 1e-3)) * (1.0 - blue);
    // green as far as gold and no deeper into it, which is a leaf that the light comes through and no lamp there is
    let leaf = smoothstep(${NIGHT.leaf[0].toFixed(2)}, ${NIGHT.leaf[1].toFixed(2)}, m.r / max(m.g, 1e-4)) * smoothstep(${NIGHT.leaf[2].toFixed(2)}, ${NIGHT.leaf[3].toFixed(2)}, m.g / max(m.r, 1e-4));
    let plain = (1.0 - ${NIGHT.gold[2].toFixed(2)} * leaf) * smoothstep(mix(${NIGHT.told[0].toFixed(3)}, ${NIGHT.gold[0].toFixed(3)}, leaf), mix(${NIGHT.told[1].toFixed(3)}, ${NIGHT.gold[1].toFixed(3)}, leaf), grey);
    let told = max(plain, max(blue * smoothstep(${NIGHT.blue[0].toFixed(3)}, ${NIGHT.blue[1].toFixed(3)}, grey), deep * (1.0 - leaf) * smoothstep(0.004, 0.03, grey)));
    m = mix(m, grey * vec3f(0.82, 1.0, 1.26), ${dark} * mix(${NIGHT.grey.toFixed(2)}, 0.0, told));
`;

/** The last pass's shader with that in it. */
export const filmed = (code: string): string =>
  swap(
    swap(code, '    m = softTone(c);\n', onFilm('ours.dark')),
    '@group(0) @binding(3) var<uniform> post: Post;\n',
    `@group(0) @binding(3) var<uniform> post: Post;\n${oursWGSL(OURS.film)}`,
  );
