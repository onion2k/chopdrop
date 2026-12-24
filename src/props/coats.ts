/**
 * What the props' coats are, and the groups they are drawn through: painted steel that chips to rust, concrete, sawn
 * timber, cloth, and the metals. The colours are the things' own, weathered, as they are and not as they look in the sun.
 */
import type { GroupSurface } from 'artshape-render/game/surface';
import { SAWN, SCRATCHED, WEATHERED } from '../reliefs';
import { BASE, clamp, mix3, mottleAt, noiseAt, seen, smooth, times, type Coat, type V3 } from './maker';

/** Colours, each named once. */
export const HUES = {
  red: seen(0x932f20),
  redWorn: seen(0x8f4a36),
  white: seen(0xbdb8aa),
  whiteWorn: seen(0x9a917f),
  rust: seen(0x5e3a24),
  rustDark: seen(0x3b2519),
  zinc: seen(0x7d8282),
  steel: seen(0x565a5c),
  black: seen(0x1f2022),
  concrete: seen(0x8d8574),
  concreteDark: seen(0x59523f),
  moss: seen(0x4a4d2a),
  soil: seen(0x4e4130),
  yellow: seen(0xb98a1c),
  orange: seen(0xc4561a),
};

/**
 * What the lamps of a hoop give out: the glass of each, and on the drums what falls there from the lamps at their ends, the most of it, the least, and
 * how far from an end it is down to a third, in metres. The one that is wanted has every lamp full on, and is amber where the rest are white.
 */
export const SHINES = {
  waiting: { lamp: 16, near: 0.7, least: 0.1, carries: 0.4, glass: [1, 0.88, 0.7] as V3 },
  wanted: { lamp: 34, near: 6.4, least: 1.6, carries: 0.5, glass: [1, 0.62, 0.16] as V3 },
};

/** What a group of the scene's is painted with. */
export interface Paint {
  albedo: V3;
  roughness: number;
  /**
   * How much light of its own it gives out, in its own colour, over what falls on it: nothing for most things. A lamp has as much
   * as a lamp does. What has a `surface` says it there.
   */
  glow?: number;
  /** What it is made of, through the renderer's surfaced build; its glow is then the surface's own, by the share its mesh's corners have. */
  surface?: GroupSurface;
  /** The card image it is cut from. */
  card?: { layer: number; cut?: number };
  /** Whether it casts a shadow, and whether it darkens what it stands near. Both, if it is not said. */
  shadow?: boolean;
  occlusion?: boolean;
}

/** Painted and galvanised steel: scuffed, and rusted brown where it is worn. */
export const STEELWORK: Paint = {
  albedo: BASE,
  roughness: 1,
  surface: {
    relief: WEATHERED,
    scale: 0.36,
    slope: 0.08,
    cavity: 0.4,
    worn: { colour: seen(0x5a3420), metal: 0, roughness: 0.9, amount: 1 },
  },
};
/** What is on the towers and seen only from near, whose shadows are lost in the towers' own. */
export const FITTINGS: Paint = { ...STEELWORK, shadow: false, occlusion: false };
/** The same of something that moves, whose relief goes with it. */
export const MOVED_STEELWORK: Paint = {
  ...STEELWORK,
  surface: { ...STEELWORK.surface, space: 'local', relief: SCRATCHED, scale: 1.1, slope: 0.2 },
};
/** The same with fire in it: a flare, where it says it is alight. */
export const ALIGHT: Paint = { ...STEELWORK, surface: { ...STEELWORK.surface, glow: 4 } };
/** The webbing and the irons round a parcel, and the light stick under them, which gives out as much as a hidden package's do. */
export const STRAPPED: Paint = { ...MOVED_STEELWORK, surface: { ...MOVED_STEELWORK.surface, glow: 7 } };
/** Concrete, and the paint on it, which wears through to it. */
export const CONCRETE: Paint = {
  albedo: BASE,
  roughness: 1,
  surface: {
    relief: WEATHERED,
    scale: 0.7,
    slope: 0.24,
    cavity: 0.4,
    worn: { colour: times(HUES.concrete, 0.86), metal: 0, roughness: 0.9, amount: 1 },
  },
};

/** The same lying flat on the ground, floated smooth when it was poured and roughened by the weather since, whose edge casts nothing to speak of. */
export const SLAB: Paint = {
  ...CONCRETE,
  surface: { ...CONCRETE.surface, scale: 0.85, slope: 0.45, cavity: 0.42 },
  shadow: false,
};

/** Rock that has come down, its faces as fresh as they broke. */
export const ROCK: Paint = {
  albedo: BASE,
  roughness: 1,
  surface: { relief: WEATHERED, scale: 0.6, slope: 0.7, cavity: 0.6, space: 'local' },
};
/** Sawn boards, a little furred and split, whose colour is on their vertices. */
export const TIMBER: Paint = {
  albedo: BASE,
  roughness: 1,
  surface: { relief: SAWN, scale: 1.1, slope: 0.8, cavity: 0.65, space: 'local' },
};
/** Cloth, skin and rope: matte, with a little light of its own where it is dyed to be seen. */
export const CLOTH: Paint = {
  albedo: BASE,
  roughness: 1,
  surface: { relief: WEATHERED, scale: 1.7, slope: 0.25, cavity: 0.25, space: 'local', glow: 0.1 },
};
/** The start flags' cloth, a share of it lit by the small lamp on the pole's top, which is the whole of the glow. */
export const BUNTING: Paint = { ...CLOTH, surface: { ...CLOTH.surface, glow: 7 } };
/** How much of that glow is on the cloth. */
export const FLAG_LIT = 0.036;
/** Moulded plastic and rubber, scuffed pale, with as much light of its own as finds it by night. */
export const MOULDED: Paint = {
  albedo: BASE,
  roughness: 1,
  surface: {
    relief: SCRATCHED,
    scale: 0.8,
    slope: 0.3,
    cavity: 0.35,
    space: 'local',
    glow: 0.2,
    worn: { colour: seen(0x7f8688), metal: 0, roughness: 0.85, amount: 0.7 },
  },
};
/** The same for the hidden packages, whose light sticks are the brightest thing on them and the rest of them a small share of that. */
export const CASED: Paint = { ...MOULDED, surface: { ...MOULDED.surface, glow: 7 } };
/** The drums of the hoops, painted steel that has flown its colours for years, giving out as much light as the lamps between them do and each a share of it. */
export const HOOP: Paint = {
  ...STEELWORK,
  surface: { ...STEELWORK.surface, space: 'local', scale: 0.55, slope: 0.2, glow: SHINES.waiting.lamp },
};
/** The one that is wanted, every lamp of it full on. */
export const HOOP_LIT: Paint = { ...HOOP, surface: { ...HOOP.surface, glow: SHINES.wanted.lamp } };
/** Gilded plate, which gives out a little light of its own, as what is won does. */
export const GILT: Paint = {
  albedo: BASE,
  roughness: 1,
  surface: {
    relief: WEATHERED,
    scale: 0.33,
    slope: 0.4,
    cavity: 0.55,
    glow: 0.8,
    worn: { colour: seen(0x59401d), metal: 0.3, roughness: 0.75, amount: 1 },
  },
};
/** Burnt wood. */
export const CHAR: Paint = {
  albedo: BASE,
  roughness: 1,
  surface: { relief: WEATHERED, scale: 0.55, slope: 0.5, cavity: 0.9 },
};
/** Water standing in a bucket. */
export const WATER: Paint = { albedo: BASE, roughness: 1, surface: { glow: 0.25 }, shadow: false };

/** Grass that stands round what is made: matte, and too fine to cast a shadow worth drawing. */
export const GRASS: Paint = { albedo: BASE, roughness: 1, surface: {}, shadow: false, occlusion: false };

/**
 * Painted steel at a place: the paint, faded and dirtied by where it is, with rust run down from what is over it. `rust`
 * is how much of that there is, nought to one, and `run` how far under a joint it is, in metres.
 */
export function painted(paint: V3, faded: V3, x: number, y: number, z: number, rust = 0.3, run = 9): Coat {
  const m = mottleAt(x * 0.7, y * 0.7, z * 0.5);
  const streak = noiseAt(x * 5.3, y * 5.3, z * 0.35);
  const run01 = smooth(1.5, 0, run) * smooth(0.35, 0.75, streak);
  const stained = clamp(run01 * 0.75 * rust * 2 + smooth(0.62, 0.8, m) * rust);
  const c = mix3(mix3(paint, faded, smooth(0.3, 0.7, m)), HUES.rust, stained * 0.8);
  const worn = 0.08 + smooth(0.3, 0.72, m) * 0.5 * (0.35 + rust) + run01 * 0.35;
  return { c: times(c, 0.82 + 0.3 * streak), rough: 0.62 + 0.25 * m, wear: worn };
}
