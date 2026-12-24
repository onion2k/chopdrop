/**
 * The main rotor turning, as it is seen: five broad dark smears over a thin haze, with no edge to it, laid over the finished picture.
 *
 * A blade at sixty frames a second is thirty degrees on at each, and drawn whole at every one it is a flickering stick. What a camera
 * sees while its shutter is open is each place on the disc covered by a blade for some of that time, so that is what is drawn: the share of it
 * that a blade as wide as ours, sweeping through so great an angle, is over the place. It is worked out and not painted, so that one disc
 * serves from the first speed at which the blades blur to the last.
 *
 * It is no part of the scene. The picture is settled over some ten frames, in which the smears went all the way round and were
 * averaged into next to nothing, a hoop with no rotor in it; so it is laid on after that, each frame by itself (`settled.ts`). Every pixel's
 * line of sight is taken into the hub's own frame and met with the cone the blades fly in, the far side of it and then the near, and each is
 * asked of the scene's depth, so that the mast stands before the one and behind the other. It takes the light by itself too: the sky's and
 * the sun's on dark paint, a gleam where the blades lie across the way between the eye and the sun, and whatever lamps are near.
 */
import type { PointLight } from 'artshape-render/game/lights';
import { HELI_LAMPS } from './heli-lamps';
import { BLADE, BLUR, coneAt as stoodAt } from './heli-lines';
import { HELICOPTER } from './helicopter';
import { onFilm } from './matter/film';
import type { Lens, Over } from './settled';
import { times, undo, wide } from './wide';

const { rotorRadius, mastTop } = HELICOPTER.size;

/** Where each of its numbers is, in fours, and how many there are. */
export const OVER = {
  eye: 0,
  x: 4,
  y: 8,
  far: 12,
  deep: 16,
  lens: 20,
  turn: 24,
  toSun: 28,
  sun: 32,
  sky: 36,
  lamp: 40,
} as const;
const FLOATS = 44;

/**
 * How much of a sixtieth of a second the shutter is open for it: half of one as the blades first blur, so that they go into it as sharp as they were, and
 * all of one at full speed. There a blade is thirty degrees on at each frame and the next one seventy-two behind, and with a gap left between one
 * frame's smear and the next they were five paddles, that jumped, and crept round backwards.
 */
const OPEN = { first: 0.5, full: 1 } as const;
/**
 * How much of what a blade covers is given to the disc all round, which is what the eye holds on to of the frames before, and how much darker it is
 * drawn than it would be: with the rotor at its speed, `slow`, when it has only begun to blur, and seen `along` the disc, where the way through it meets
 * more of the blades. There it is what is between the smears that must be kept thin: as dark as they are, it is a pane of glass and no rotor.
 */
const SEEN = {
  fast: { even: 0.62, darker: 4.4 },
  slow: { even: 0.36, darker: 3.6 },
  along: { even: 0.62, darker: 9 },
} as const;

/**
 * How low the eye is to the disc, as the up of its way there, when what is only seen edge on begins. From over it that is not until it is low, since the
 * blades are seen well enough against the ground; from under it, which is how it is followed with its nose down, sooner, or all there was of it was dark on a dark wood.
 */
export const EDGE_ON = { over: 0.35, under: 0.9 } as const;
/** How much of that there is, from none of it at `EDGE_ON` to all of it with the eye on a level with the disc: `up` is over nought for an eye that looks up at it. */
export function lowAt(up: number): number {
  const t = Math.min(1, Math.max(0, 1 - Math.abs(up) / (up > 0 ? EDGE_ON.under : EDGE_ON.over)));
  return t * t * (3 - 2 * t);
}

/**
 * How steeply the disc stands up from its middle to its rim: as the blades are drawn when they are slow enough to be seen (`heli-lines.ts`), less the
 * droop of a blade at rest, which goes as it is flung out straight. The blades give way to the disc at `BLUR.from`, and the two are at one height there.
 */
const DROOP = 0.15 / rotorRadius;
export const coneAt = (speed: number, thrust: number): number => stoodAt(speed, thrust) - DROOP * (1 - flungAt(speed));
/** How far it is from the speed at which its blades blur to its full one, from 0 to 1. */
const flungAt = (speed: number): number =>
  Math.min(1, Math.max(0, (speed - BLUR.from) / (HELICOPTER.rotorFull - BLUR.from)));

/**
 * The share of the time a place `a` round from the nearest blade's middle was under a blade, each `wide` in angle and having come through
 * `swept` to where it is, and `gap` from the next. The shader says it over again.
 */
export function coveredAt(a: number, wide: number, swept: number, gap: number): number {
  let share = 0;
  for (let k = -1; k <= 1; k++) {
    const off = a - k * gap;
    share += Math.max(0, Math.min(swept, wide / 2 - off) - Math.max(0, -wide / 2 - off)) / swept;
  }
  return share;
}

/**
 * How much thicker than it would be a smear at full speed is `t` of the way back along it, from nought to one: thick in its middle and thin at its two
 * ends, and as much in all, or each has an edge down either side and is a petal. The shader says it over again.
 */
export const thickAt = (t: number): number => 0.4 + 3.6 * t * (1 - t);

/**
 * How far in from the paths of the tips the disc is thinned away to nothing, in metres: seen well from over it, where the painted tips are, and seen
 * `along`, where the rim lies closer to the eye than anything else of it and is the edge of a plate if it has one.
 */
const RIM_GOES = { over: 0.3, along: 0.9 } as const;
/** How much of the disc there is `r` metres out from the hub, by where the rim is alone; `low` as `lowAt` has it. The shader says this over again too. */
export function rimAt(r: number, low = 0): number {
  const over = RIM_GOES.over + (RIM_GOES.along - RIM_GOES.over) * low;
  const t = Math.min(1, Math.max(0, (r - rotorRadius + over) / over));
  return 1 - t * t * (3 - 2 * t);
}

/**
 * How far out, in metres, a smear seen along the disc is as dark as it is said to be: darker than that further out and less so nearer the hub. Going by the share
 * of the way round a blade takes up alone, which is so little at its tip, the rotor was black at its roots and was not seen past the half of its length.
 */
const FULL = 2.6;

/** How dark the disc is drawn `a` round from the nearest blade, `r` metres out, over what is even all round; `low` as `lowAt` has it. The shader says this over again too. */
export function darkAt(a: number, r: number, swept: number, gap: number, low = 0): number {
  const wide = BLADE.chord / r;
  const [even, darker] = [mixed('even', low), mixed('darker', low) * (1 + (Math.max(0.75, r / FULL) - 1) * low)];
  const smear = coveredAt(a, wide, swept, gap) * thickAt(Math.min(1, Math.max(0, -a / swept)));
  return 1 - Math.pow(1 - Math.min(smear * (1 - even) + (wide / gap) * even, 0.98), darker);
}
const mixed = (what: 'even' | 'darker', low: number) => SEEN.fast[what] + (SEEN.along[what] - SEEN.fast[what]) * low;

/** The helicopter, as far as its rotor goes. */
interface Turning {
  readonly rotor: number;
  readonly rotorSpeed: number;
  readonly thrust: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
/** The light of the hour. */
interface Falling {
  readonly sunDir: ArrayLike<number>;
  readonly sunColour: ArrayLike<number>;
  readonly horizon: ArrayLike<number>;
  readonly ambient: number;
  readonly dark: number;
}
/** The lamps that shine, the first `count` of them. */
interface Shining {
  readonly lights: readonly Readonly<PointLight>[];
  count: number;
}

/** What the blades are painted, as light given back: nearly black, with a pale band near the tip and red at the end of it, neither so bright that they are a hoop round a rotor that is not seen. */
export const PAINT = { blade: [0.022, 0.0225, 0.024], band: [0.05, 0.047, 0.04], tip: [0.07, 0.018, 0.006] } as const;

/** Where the beacon on the fin is, from the hub. */
const BEACON = (() => {
  const [x, y, z] = HELI_LAMPS.find(({ when }) => when === 'beacon')!.at;
  return [x, y, z - mastTop];
})();
const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : v.toFixed(5));
const three = (v: readonly number[]) => `vec3f(${v.map(f).join(', ')})`;
const pair = ({ even, darker }: { even: number; darker: number }) => `vec2f(${f(even)}, ${f(darker)})`;

/**
 * How it is drawn. The eye holds on to a little of the frames before, which is the disc all round, and a smear is thickest just behind its blade. It goes into
 * its blur as the blades it was, and is a disc by about half its speed.
 *
 * The lower it is seen from, the more of the blades the way through it meets, one behind another, and on a level with it their edges as well: that is `low`. There
 * they have a little of the sky on them, greyed, by which they are seen against a dark wood: on them and not between them, where it was a pane of blue glass. And at the last,
 * on a level with it, it is all but a line, which is the path of the tips with the light on them. The bands at the tips are no more than an accent, and are on
 * the smears and hardly between them, or they are a hoop with no rotor in it. What is bright behind it spills round it, as it does round a twig held up
 * to the sky: as dark there as it must be to be seen before trees, it was five black paddles. By night the beacon on the fin, which is hardly over it, comes round on the back of it.
 */
const WGSL = /* wgsl */ `
struct Over {
  // in the hub's own frame, in metres: where the eye is, and whether there is a disc; and the furthest that is seen at a place on the screen
  eye: vec3f, on: f32, x: vec4f, y: vec4f, far: vec4f,
  // how far ahead of the eye a place there is; how that is a depth in the scene; how wide a pixel is at a metre; and how steep the cone is
  deep: vec4f, lens: vec4f,
  // where the first blade is, how far it came while the shutter was open, how dark the hour is, and how bright the beacon on the fin
  turn: vec4f,
  toSun: vec4f, sun: vec4f, sky: vec4f, lamp: vec4f,
};
fn filmOf(c: vec3f, dark: f32) -> vec3f {
    var m = c;
${onFilm('dark')}    return m;
}
const LUMA = vec3f(0.21, 0.72, 0.07);
/** Red, as it is by the lens of the beacon on the fin, and where that is from the hub. */
const GLOW = vec3f(1.0, 0.1, 0.05);
const FIN = ${three(BEACON)};
const GAP: f32 = ${f((Math.PI * 2) / BLADE.count)};
const RIM: f32 = ${f(rotorRadius)};
fn coveredAt(a: f32, wide: f32, swept: f32) -> f32 {
  var share = 0.0;
  for (var k = -1; k <= 1; k++) { let off = a - f32(k) * GAP; share += max(0.0, min(swept, wide * 0.5 - off) - max(0.0, -wide * 0.5 - off)); }
  return share / swept;
}
/** The rotor at a place on its disc, seen along \`way\`, a pixel being \`foot\` metres there: what light it gives, and how much of what is behind it hides. */
fn rotorSeen(p: vec2f, way: vec3f, foot: f32, over: Over) -> vec4f {
  let r = length(p); let turn = atan2(p.y, p.x) - over.turn.x;
  let a = (fract(turn / GAP + 0.5) - 0.5) * GAP;
  // the arm and its grip, and then the blade
  let chord = mix(0.09, ${f(BLADE.chord)}, smoothstep(0.55, 0.75, r));
  // no sharper than a pixel, however slowly it turns
  let swept = max(over.turn.y, 1.5 * foot / r); let wide = chord / r;
  let fast = smoothstep(0.08, 0.3, over.turn.y); let t = clamp(-a / swept, 0.0, 1.0);
  let smear = coveredAt(a, wide, swept) * mix(1.25 - 0.5 * t, 0.4 + 3.6 * t * (1.0 - t), fast);
  let low = fast * smoothstep(0.0, 1.0, 1.0 - abs(way.z) / select(${f(EDGE_ON.over)}, ${f(EDGE_ON.under)}, way.z > 0.0));
  let how = mix(mix(${pair(SEEN.slow)}, ${pair(SEEN.fast)}, fast), ${pair(SEEN.along)}, low);
  var share = 1.0 - pow(1.0 - min(mix(smear, wide / GAP, how.x), 0.98), how.y * mix(1.0, max(0.75, r / ${f(FULL)}), low));
  let line = smoothstep(0.09, 0.02, abs(way.z)) * fast * smoothstep(RIM - max(2.5 * foot, 0.05), RIM - foot, r);
  share *= smoothstep(0.24, 0.32 + foot, r) * (1.0 - smoothstep(RIM - max(foot, mix(${f(RIM_GOES.over)}, ${f(RIM_GOES.along)}, low)), RIM + foot, r));
  let ends = smoothstep(vec2f(${f(rotorRadius - 0.26)}, ${f(rotorRadius - 0.13)}) - foot, vec2f(${f(rotorRadius - 0.26)}, ${f(rotorRadius - 0.13)}) + foot, vec2f(r));
  var paint = mix(mix(${three(PAINT.blade)}, ${three(PAINT.band)}, ends.x), ${three(PAINT.tip)}, ends.y);
  share *= 1.0 - ends.x * (0.5 - 0.3 * clamp(smear * swept / wide, 0.0, 1.0));
  paint = mix(paint, vec3f(0.26, 0.245, 0.22), line); share = max(share, 0.12 * line);
  // the side of it that is seen
  let up = vec3f(0.0, 0.0, select(1.0, -1.0, way.z > 0.0));
  let lit = max(dot(up, over.toSun.xyz), 0.0);
  var light = paint * (over.sun.rgb * lit + over.sky.rgb * select(0.42, 1.0, up.z > 0.0) + 0.42 * over.lamp.rgb);
  // a blade gleams where it lies across the way half between the eye and the sun, and lying flat it has more of the sky the lower it is seen from
  if (lit > 0.0) {
    let half = normalize(over.toSun.xyz - way); let along = dot(half.xy, p / r);
    light += over.sun.rgb * 0.11 * pow(max(1.0 - along * along, 0.0), 22.0) * pow(abs(half.z), 6.0) * (1.0 - ends.x);
  }
  light += over.sky.rgb * pow(1.0 - abs(way.z), 5.0) * 0.05;
  light += mix(vec3f(dot(over.sky.rgb, LUMA)), over.sky.rgb, 0.4) * pow(1.0 - abs(way.z), 2.0) * 0.028 * low;
  let off = vec3f(p, 0.0) - FIN;
  light += GLOW * over.turn.w * over.turn.z * 0.4 / (0.6 + dot(off, off));
  return vec4f(light * share, share);
}
fn laidOver(seen: vec3f, at: vec2f, over: Over) -> vec3f {
  if (over.on < 0.5) { return seen; }
  let far = over.x * at.x + over.y * at.y + over.far;
  let eye = over.eye; let way = normalize(far.xyz / far.w - eye);
  // where the line of sight meets the cone, worked out so that a disc all but flat is still met
  let c = over.lens.w; let ee = dot(eye.xy, eye.xy); let dd = dot(way.xy, way.xy); let ed = dot(eye.xy, way.xy);
  let a = way.z * way.z - c * c * dd; let b = eye.z * way.z - c * c * ed;
  let under = way.z * way.z * ee + eye.z * eye.z * dd - 2.0 * eye.z * way.z * ed - c * c * (dd * ee - ed * ed);
  if (under < 0.0) { return seen; }
  let root = abs(c) * sqrt(under); let one = (-b - root) / a; let two = (-b + root) / a;
  var light = vec3f(0.0); var through = 1.0;
  let spilt = 1.0 - 0.6 * smoothstep(0.36, 0.66, dot(seen, LUMA));
  // the far side of it, and then the near
  for (var k = 0; k < 2; k++) {
    let t = select(min(one, two), max(one, two), k == 0);
    let p = eye + way * t;
    if (t <= 0.0 || p.z * c <= 0.0 || dot(p.xy, p.xy) > (RIM + 0.1) * (RIM + 0.1)) { continue; }
    let seenOf = rotorSeen(p.xy, way, t * over.lens.z / max(abs(way.z), 0.06), over);
    let part = seenOf * spilt * openTo(at, over.lens.x + over.lens.y / (dot(over.deep.xyz, p) + over.deep.w));
    light = light * (1.0 - part.a) + part.rgb; through *= 1.0 - part.a;
  }
  if (through >= 1.0) { return seen; }
  // it dims the light that comes from behind it, and not the numbers the screen is given for that
  return pow(pow(seen, vec3f(2.2)) * through + filmOf(light / max(1.0 - through, 1e-4), over.turn.z) * (1.0 - through), vec3f(1.0 / 2.2));
}
`;

/** How much of the light on a thing it gives back, as the renderer reckons it; and how much brighter the picture is taken. */
const GIVEN = 0.25;

export class RotorDisc implements Over {
  readonly wgsl = WGSL;
  readonly floats = FLOATS;
  private readonly told = new Float32Array(FLOATS);
  private readonly frame = wide();
  private readonly through = wide();
  private readonly back = wide();
  private readonly some = wide();
  private readonly sun = [0, 0, 1];
  private cone = 0;

  /** How bright the picture is taken is `exposure`. */
  constructor(private readonly exposure = 1) {}

  /** The rotor as `h` has it now, in the light of the hour, of what lamps shine and of the `beacon` on the fin, from 0 to 1. Makes nothing. */
  turn(h: Turning, light: Falling, lamps: Shining, beacon = 0): void {
    const { told, exposure } = this;
    told[OVER.eye + 3] = h.rotorSpeed > BLUR.from ? 1 : 0;
    told[OVER.turn] = h.rotor;
    const open = OPEN.first + (OPEN.full - OPEN.first) * flungAt(h.rotorSpeed);
    told[OVER.turn + 1] = Math.max(0.02, (h.rotorSpeed / 60) * open);
    told[OVER.turn + 2] = light.dark;
    told[OVER.turn + 3] = beacon;
    const cone = coneAt(h.rotorSpeed, h.thrust);
    // a disc quite flat would be met by no line of sight
    this.cone = Math.abs(cone) < 1e-3 ? (cone < 0 ? -1e-3 : 1e-3) : cone;
    for (let k = 0; k < 3; k++) {
      this.sun[k] = light.sunDir[k];
      told[OVER.sun + k] = light.sunColour[k] * GIVEN * exposure;
      told[OVER.sky + k] = light.horizon[k] * light.ambient * exposure;
      told[OVER.lamp + k] = 0;
    }
    for (let k = 0; k < lamps.count; k++) this.catch(lamps.lights[k], h);
  }

  /** What falls on it of a lamp, reckoned at the hub for all of it. It is kept from the sky's, which the disc mirrors seen low: a fire to one side of it is not a sky of fire, and made it a plate of orange. */
  private catch(lamp: Readonly<PointLight>, h: Turning): void {
    const { position: p, radius, colour, intensity, direction, cone } = lamp;
    const dx = h.x - p[0],
      dy = h.y - p[1],
      dz = h.z + mastTop - p[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= radius * radius) return;
    let much = (intensity * GIVEN * this.exposure * (1 - d2 / (radius * radius)) ** 2) / (1 + d2 / 64);
    if (direction && cone) {
      const facing = (dx * direction[0] + dy * direction[1] + dz * direction[2]) / Math.sqrt(d2 || 1);
      const [inner, outer] = [Math.cos((cone[0] * Math.PI) / 180), Math.cos((cone[1] * Math.PI) / 180)];
      much *= Math.min(1, Math.max(0, (facing - outer) / (inner - outer)));
    }
    for (let k = 0; k < 3; k++) this.told[OVER.lamp + k] += colour[k] * much;
  }

  write(into: Float32Array, at: number, lens: Lens, craft: ArrayLike<number>): void {
    const { told, frame, through, back, some, sun, cone } = this;
    if (told[OVER.eye + 3] > 0) {
      // the hub's own frame is the helicopter's, at the top of its mast
      for (let k = 0; k < 16; k++) frame[k] = craft[k];
      for (let k = 0; k < 3; k++) frame[12 + k] += craft[8 + k] * mastTop;
      times(some, lens.view, frame);
      times(through, lens.projection, some);
      undo(back, through);
      for (let k = 0; k < 4; k++) {
        told[OVER.x + k] = back[k];
        told[OVER.y + k] = back[4 + k];
        // the furthest there is, whose depth is one
        told[OVER.far + k] = back[8 + k] + back[12 + k];
        told[OVER.deep + k] = through[3 + 4 * k];
      }
      undo(back, frame);
      const { position: p } = lens;
      for (let k = 0; k < 3; k++) {
        told[OVER.eye + k] = back[k] * p[0] + back[4 + k] * p[1] + back[8 + k] * p[2] + back[12 + k];
        told[OVER.toSun + k] = back[k] * sun[0] + back[4 + k] * sun[1] + back[8 + k] * sun[2];
      }
      told[OVER.lens] = -lens.projection[10];
      told[OVER.lens + 1] = lens.projection[14];
      // how wide a pixel is a metre away, on a screen some fifteen hundred of them high
      told[OVER.lens + 2] = 0.0014 / lens.projection[5];
      told[OVER.lens + 3] = cone;
    }
    into.set(told, at);
  }
}
