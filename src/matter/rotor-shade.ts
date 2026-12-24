/**
 * What the helicopter takes of the light by being where it is.
 *
 * All of it but the blades is in a picture of its own, how deep it is as the light sees it (`heli-cast.ts`), and its shadow is had from that: as sharp
 * as it is near what throws it, since the sun is half a degree wide, a hand's breadth soft with the machine standing and a metre with it high up.
 *
 * Its blades go round several times while an eye takes them in, so what they cast is no star of five arms but a pale
 * disc, which is as dark as the share of it that is blade: deeper about the hub, where there is less of the way round
 * to cover, and hardly there at the tips. In a map drawn once a frame it was a star, and a frozen one. So it is worked
 * out in the light itself: the way from a place to the sun goes through the disc or it does not, and where. A little of
 * each blade is left in it, smeared by as much as it turns while an eye is open, and more smeared the further off the
 * ground is. Turning slowly, or stopped, it casts its five blades.
 *
 * And it stands in the way of the sky. The ground right under a skid sees half of it and no more, and without that it looked hung over the
 * ground and not stood on it: how much a skid hides can be said outright, and so can how much the round of the belly does.
 */
import { HELICOPTER } from '../helicopter';
import { CAST, CAST_UP } from '../heli-cast';
import { BLADE, SKID } from '../heli-lines';
import { swap } from '../splices';

const { rotorRadius, mastTop } = HELICOPTER.size;

/** The binding its picture has among the scene's own. */
export const CAST_AT = 15;

/**
 * How dark it is: `blade` is how many times over what the blades cover they are drawn, since a shadow so pale is not
 * seen at all; `least` is under the whole of the disc; `own` how much of a blade is left in it; and `deepest` the most
 * of the sun it may take anywhere.
 */
export const ROTOR_SHADE = { blade: 1.7, least: 0.1, own: 0.5, deepest: 0.45 } as const;
/** The belly's round, `up` its middle. */
const BELLY = { up: 1.5, round: 0.95 } as const;
/** Its hull as an egg, from the hub: where the middle of it is, and half how long, how wide and how tall. */
export const EGG = { at: [0, 0, 1.52 - mastTop], half: [2.1, 1, 1] } as const;
/** How far from the hub, across the light, its shadow can be, to its tail and what is soft beyond; and how far from it the skids and the belly are felt, in metres. */
export const REACH = { across: 7.4, under: 5.6 } as const;
/**
 * How far to each side a shadow's edge goes, for each metre it is from what throws it, by how wide the sun is, and at the least, which is what
 * the picture's texels are across.
 */
export const EDGE = { least: 0.007, metre: 0.0047 } as const;

/**
 * How much of the sun gets by the blades at `r` of the way out from the hub, on the whole. The shader says the same,
 * with a little of each blade in it.
 */
export function rotorLets(r: number): number {
  if (r >= 1) return 1;
  const share = (BLADE.count * BLADE.chord) / (Math.PI * 2 * Math.max(r, 0.12) * rotorRadius);
  return 1 - Math.min(ROTOR_SHADE.deepest, ROTOR_SHADE.least + ROTOR_SHADE.blade * share);
}
/**
 * How much of the sky a skid hides from level ground `below` its middle and `aside` from it: an endless tube's share,
 * as light is counted that falls on a floor.
 */
export const skidHides = (below: number, aside: number): number =>
  below <= 0
    ? 0
    : Math.min(0.85, (1.5 * SKID.thick * below) / Math.max(below * below + aside * aside, SKID.thick ** 2));

const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : v.toFixed(5));

/**
 * For any shader that has `ours`: what is left of the sun's light at a place, the way to which is l, and of the sky's. A pixel has its shadow by
 * `mtCraftSeen`, scattered a little otherwise in each frame, and is settled over several; the grass, the plants and the water by `mtCraftFew`, since their
 * own grain hides that it is had by so few; and what asks in a corner, which cannot have the picture, by `mtCraft`, with the hull as the egg it is.
 *
 * What is said of them is said here and not beside them, since all that is in the string is downloaded.
 *
 * - `mtPlace` is where in the helicopter's picture a place is, so far from the middle of it: across, down, and how deep, all from 0 to 1.
 * - `mtCastFew` is how much of the light gets by the machine, by four texels of the picture and the one in the middle.
 * - `mtCastSoft` is the same to a pixel of a surface that faces n: first how far off what is in the way is, and then the edge as soft as that makes it.
 *   It is asked from a texel or two out from the surface, or what is round would shade itself in stripes.
 * - `mtRotor` is how much gets by the blades to p, the way to the sun being d, both as the helicopter has them with its hub at nought. A blade hangs lower
 *   the further out it is, and is not in its own shade, so how far p is under the lowest of them is reckoned first. Turning fast, the shade goes round from the
 *   middle of what a blade has come through to where it is, a little of that left in the disc; slower, each is as sharp as if it stood, and as
 *   dark as the rest of the machine's, out from the head it is held by.
 * - `mtUnderneath` is how much of the sky gets by the skids and the belly to p, `far` from the hub. The machine itself, but for its skids, has none of it.
 * - `mtNear` is whether a place is anywhere near its shadow, `mtTurned` a way along it, to its left and up, and `mtMiddle` a place from the middle of the picture.
 */
export const ROTOR_SHADE_WGSL = /* wgsl */ `
@group(0) @binding(${CAST_AT}) var heliCast: texture_depth_2d;
const CAST_ACROSS: f32 = ${f(2 * CAST.round)};
fn mtPlace(m: vec3f, l: vec3f) -> vec3f {
  let right = vec3f(normalize(vec2f(l.y + 1e-5, -l.x)), 0.0);
  return vec3f(dot(m, right), -dot(m, cross(l, right)), -dot(m, l)) / CAST_ACROSS + 0.5;
}
fn mtCastAt(uv: vec2f) -> f32 { return textureLoad(heliCast, clamp(vec2i(uv * ${f(CAST.side)}), vec2i(0), vec2i(${CAST.side - 1})), 0); }
fn mtCastFew(m: vec3f, l: vec3f) -> f32 {
  let at = mtPlace(m, l);
  if (any(at.xy < vec2f(0.0)) || any(at.xy > vec2f(1.0))) { return 1.0; }
  let z = min(at.z, 1.0) - 0.002;
  let r = (${f(EDGE.least)} + ${f(EDGE.metre)} * max(at.z - 0.5, 0.0) * CAST_ACROSS) / CAST_ACROSS;
  let lit = step(vec4f(z), vec4f(mtCastAt(at.xy + vec2f(r, r * 0.4)), mtCastAt(at.xy + vec2f(-r * 0.4, r)), mtCastAt(at.xy - vec2f(r, r * 0.4)), mtCastAt(at.xy - vec2f(-r * 0.4, r))));
  return (dot(lit, vec4f(1.0)) + step(z, mtCastAt(at.xy))) * 0.2;
}
fn mtCastSoft(m: vec3f, n: vec3f, l: vec3f, pixel: vec2f) -> f32 {
  let c = clamp(dot(n, l), 0.0, 1.0);
  let at = mtPlace(m + n * (0.01 + 0.03 * sqrt(1.0 - c * c)), l);
  if (any(at.xy < vec2f(0.0)) || any(at.xy > vec2f(1.0))) { return 1.0; }
  let z = min(at.z, 1.0) - 0.0004;
  let turn = grainAt(pixel) * 6.2832;
  let wide = ${f(EDGE.least)} / CAST_ACROSS + ${f(EDGE.metre)} * max(at.z, 0.0);
  var over = 0.0; var many = 0.0;
  for (var i = 0; i < 5; i++) {
    let a = turn + f32(i) * 2.39996;
    let d = mtCastAt(at.xy + vec2f(cos(a), sin(a)) * wide * sqrt((f32(i) + 0.2) / 5.0));
    if (d < z) { over += at.z - d; many += 1.0; }
  }
  if (many == 0.0) { return 1.0; }
  let soft = ${f(EDGE.least)} / CAST_ACROSS + ${f(EDGE.metre)} * over / many;
  var lit = 0.0;
  for (var i = 0; i < 7; i++) {
    let a = turn + f32(i) * 2.39996;
    lit += textureSampleCompareLevel(heliCast, cmp, at.xy + vec2f(cos(a), sin(a)) * soft * sqrt((f32(i) + 0.5) / 7.0), z);
  }
  return lit / 7.0;
}
fn mtRotor(p: vec3f, d: vec3f) -> f32 {
  let under = -p.z - 0.17 - length(p.xy) * 0.04;
  if (d.z < 0.05 || under < 0.0) { return 1.0; }
  let t = -p.z / d.z; let hit = p.xy + d.xy * t; let r = length(hit) / ${f(rotorRadius)};
  let soft = 0.06 + t * 0.006;
  if (r > 1.0 + soft) { return 1.0; }
  let gap = ${f((Math.PI * 2) / BLADE.count)}; let wide = ${f(BLADE.chord / rotorRadius)} / max(r, 0.12);
  let share = wide / gap;
  let turned = atan2(hit.y, hit.x) - ours.up.w;
  let round = abs(fract((turned + 0.5 * ours.ahead.w) / gap + 0.5) - 0.5) * gap;
  let half = min(0.5 * (wide + ours.ahead.w), 0.5 * gap); let ease = (0.006 + t * 0.0012) / max(r, 0.12);
  let smeared = 1.0 - smoothstep(half - ease - 0.12, half + ease + 0.12, round);
  let fast = min(${f(ROTOR_SHADE.deepest)}, ${f(ROTOR_SHADE.least)} + ${f(ROTOR_SHADE.blade)} * share * mix(1.0, smeared * gap / (2.0 * half), ${f(ROTOR_SHADE.own)} / (1.0 + t * 0.03)));
  let one = abs(fract(turned / gap + 0.5) - 0.5) * gap;
  let slow = (1.0 - smoothstep(0.5 * wide - ease, 0.5 * wide + ease, one)) * smoothstep(0.05, 0.08, r);
  let rim = mix(0.004 + t * 0.0012, soft, ours.mast.w);
  return 1.0 - mix(slow, fast, ours.mast.w) * (1.0 - smoothstep(1.0 - rim, 1.0 + rim, r)) * smoothstep(0.0, 0.1, under);
}
fn mtUnderneath(p: vec3f, far: f32) -> f32 {
  let z = p.z + ${f(mastTop)};
  if (z > 0.9 || far > ${f(REACH.under)}) { return 1.0; }
  let up = max(${f(SKID.up)} - z, 0.0); let ends = max(max(${f(SKID.from)} - p.x, p.x - ${f(SKID.to)}), 0.0);
  let over = vec2f(p.y - ${f(SKID.out)}, p.y + ${f(SKID.out)});
  let hid = min(1.5 * ${f(SKID.thick)} * up / max(over * over + up * up + ends * ends, vec2f(${f(SKID.thick ** 2)})), vec2f(0.85));
  let b = vec3f(p.xy, z - ${f(BELLY.up)}); let b2 = dot(b, b);
  let sky = (1.0 - hid.x) * (1.0 - hid.y) * (1.0 - ${f(BELLY.round ** 2)} * max(-b.z, 0.0) / (b2 * sqrt(b2)) * smoothstep(0.35, 0.1, z));
  return mix(1.0, sky, 1.0 - smoothstep(${f(REACH.under - 1)}, ${f(REACH.under)}, far));
}
fn mtNear(q: vec3f, l: vec3f) -> bool {
  let along = dot(q, l); let near2 = dot(q, q);
  return near2 < ${f(REACH.across ** 2)} || (near2 - along * along < ${f(REACH.across ** 2)} && along < 0.0);
}
fn mtTurned(v: vec3f) -> vec3f { return vec3f(dot(v, ours.ahead.xyz), dot(v, cross(ours.up.xyz, ours.ahead.xyz)), dot(v, ours.up.xyz)); }
fn mtMiddle(q: vec3f) -> vec3f { return q - ours.up.xyz * ${f(CAST_UP)} - ours.ahead.xyz * ${f(CAST.ahead)}; }
fn mtCraft(w: vec3f, l: vec3f) -> vec2f {
  let q = w - ours.mast.xyz;
  if (!mtNear(q, l)) { return vec2f(1.0); }
  let p = mtTurned(q); let d = mtTurned(l);
  let e = (p - vec3f(${EGG.at.map(f).join(', ')})) / vec3f(${EGG.half.map(f).join(', ')}); let k = d / vec3f(${EGG.half.map(f).join(', ')});
  let on = dot(e, k) / dot(k, k);
  let egg = (1.0 - smoothstep(0.85, 1.15, length(e - k * on))) * step(on, 0.0);
  return vec2f(mtRotor(p, d) * (1.0 - egg), mtUnderneath(p, length(q)));
}
fn mtCraftFew(w: vec3f, l: vec3f) -> vec2f {
  let q = w - ours.mast.xyz;
  if (!mtNear(q, l)) { return vec2f(1.0); }
  let p = mtTurned(q);
  return vec2f(mtRotor(p, mtTurned(l)) * mtCastFew(mtMiddle(q), l), mtUnderneath(p, length(q)));
}
fn mtCraftSeen(w: vec3f, n: vec3f, l: vec3f, pixel: vec2f) -> vec2f {
  let q = w - ours.mast.xyz;
  if (!mtNear(q, l)) { return vec2f(1.0); }
  let p = mtTurned(q);
  return vec2f(mtRotor(p, mtTurned(l)) * mtCastSoft(mtMiddle(q), n, l, pixel), mtUnderneath(p, length(q)));
}
`;

/** Every build of the scene, with the above in its light. It goes in after the clouds, which bring what it reads. */
export function underRotor(code: string): string {
  code = swap(code, 'fn ggx(', `${ROTOR_SHADE_WGSL}\nfn ggx(`);
  code = swap(
    code,
    '  let sunSpec = ggx(',
    '  let mtUnder = mtCraftSeen(in.world, normalize(in.normal), l, in.pos.xy);\n  lit = lit * mtUnder.x;\n  let sunSpec = ggx(',
  );
  return swap(
    code,
    '  colour *= mix(1.0, occluded, frame.occlusion.x)',
    '  occluded *= mtUnder.y;\n  colour *= mix(1.0, occluded, frame.occlusion.x)',
  );
}

/** The water's, which has it on the light that plays on its bed, on the glitter of the sun in it and on its white. */
export function rotorOnWater(code: string): string {
  code = swap(
    code,
    'fn sunReaches(world: vec3f) -> f32 {',
    `${ROTOR_SHADE_WGSL}\nfn sunReaches(world: vec3f) -> f32 {`,
  );
  code = swap(
    code,
    'return sunLit(uv, sp.z - shLift());',
    'return sunLit(uv, sp.z - shLift()) * mtCraftFew(world, frame.sunDir).x;',
  );
  code = swap(
    code,
    '    let strength = cw.foam.w',
    '    sun *= mtCraftFew(floor1, frame.sunDir).x;\n    let strength = cw.foam.w',
  );
  return swap(code, 'let star = lit * sun', 'let star = lit * mtCraftFew(in.world, frame.sunDir).x * sun');
}
