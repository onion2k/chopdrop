/**
 * The day and the night: what the light is at any hour, and what hour it is at any time of the game.
 *
 * It is a pure function of the game's own time and draws on no chance, so the same time gives the same light on every run,
 * a game held behind the panel holds the light with it, and a picture taken at a time is the same picture. It is the
 * page's alone: nothing in the game reads the hour, so a level is the same level at noon and at midnight, and a save
 * knows nothing of it.
 *
 * There is one light with a shadow, since the renderer has one: the sun by day and the moon by night. It passes from one
 * to the other while both are at nothing, in the dusk, when the sky is all the light there is, so no shadow is ever seen
 * to jump. The rest, the colours of the sky and the sun and how thick the haze lies, are named at a few hours in `KEYS`
 * and drawn out straight between them.
 *
 * The sky is not one colour all round. By a low sun it is orange, overhead it is blue still, and behind the watcher it is slate, so the level has
 * two colours, `sunward` and `leeward`, and what is drawn between them is one piece of the shaders' (`matter/air.ts`), read by the sky, by the haze over
 * the land, by the smoke and by the picture of the sky that lights the shade and lies in the water: said once, none of them can part from another.
 */

import { WEATHERS, type Stroke, type Weather } from './weather';

export type Rgb = [number, number, number];

/** A colour written as it is seen, in the linear light the renderer lights. */
const seen = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => (c / 255) ** 2.2) as Rgb;

/**
 * How long a day is and how the sun goes. A day is twenty minutes, so a player who flies a few levels sees it change; the
 * game opens in mid-morning, on the light that was picked, and the sun first sets some nine minutes in. The sun is up
 * for nearly seventeen hours of the twenty-four and stands `lean` radians up at its highest, in the south; the moon crosses while it
 * is down, `moon.lean` up. The camera looks a little down, so on a wide screen the moon is seen as it rises and as it sets,
 * and at speed for longer, and is overhead between: lower, and the ground would have half its light.
 */
export const DAY = {
  seconds: 1200,
  opens: 10.5,
  rise: 4.6,
  set: 21.4,
  lean: (62 * Math.PI) / 180,
  moon: { rise: 21.2, set: 4.8, lean: (24 * Math.PI) / 180 },
  /**
   * The lowest the light comes from, as a sine: seven and a half degrees, where a shadow is eight times as long as what
   * casts it. Under it the sun goes on down and out, and its shadows stay as long as they are until they are gone.
   */
  lowest: 0.13,
  /**
   * The hour the sky's light on things is baked at is rounded to this, half a second of the game: the sky's colours go from one to another in a minute as the
   * sun sets, and at anything longer the shade was seen to change in steps. The sun itself is not in what is baked, or its lane on the water was seen to
   * jump sideways at each: the water draws that from the light's own way.
   */
  bake: 0.01,
} as const;

/** The light at an hour, everything the page sets. Made once by `makeLight` and written in place by `lightAt`. */
export interface Light {
  hour: number;
  /** Where the sun and the moon really are, unit vectors, under the level when they are down: what is drawn of them. */
  sunAt: Rgb;
  moonAt: Rgb;
  /** Toward the light that casts the shadows, the sun or the moon, a unit vector; and its colour, all noughts as one passes to the other. */
  sunDir: Rgb;
  sunColour: Rgb;
  /** How much of that light there is of all it ever has, nought as the one passes to the other: for what is lit by its direction, which turns right round just then. */
  shine: number;
  /** How much of a path the light lays on the sea at the horizon, where the sea is all haze: over nothing for the sun's, under it for the moon's, and none by either when it is high. */
  lane: number;
  /** How much of a glint what gives the light makes in the water and on what is wet: all of it where it is seen, and none from behind a cloud. */
  glints: number;
  /** How much the sky lights what is under it. */
  ambient: number;
  /** The sky, overhead and at the level: toward the sun, away from it, and the two together, for what wants one colour for it. */
  zenith: Rgb;
  sunward: Rgb;
  leeward: Rgb;
  horizon: Rgb;
  /** How far up the sky, as a sine, the colour of the level is down to a third. */
  skyHeight: number;
  /** How much brighter the air is about the sun: none of it once it is down. */
  glow: number;
  /** The sun's own face. */
  disc: Rgb;
  /** Toward what lights the clouds, which have the sun for a while after the land has lost it; its light on them, and what light they have in their own shade. */
  beam: Rgb;
  cloudLit: Rgb;
  cloudShade: Rgb;
  haze: { density: number; height: number };
  bloom: number;
  /** What the ground gives back to what stands over it, and how bright the sky is: the sky is baked at one brightness at every hour, and `ambient` says how much of it there is. */
  ground: Rgb;
  level: number;
  /** How dark it is, from nothing by day to one at night: what brings the lamps on. */
  dark: number;
  /** How plain the stars are, nought to one. */
  stars: number;
  /** What the air's smoke and spray are lit by, a share of what they are at noon in each colour: for what keeps the colour it is let go with. */
  air: Rgb;
  /** The same for this frame alone, with a stroke of lightning in it: for what is coloured afresh each frame. */
  airNow: Rgb;
  /** What the sky baked is to be tinted by where the water mirrors it, for the water to have the sky that is drawn over it, by the `EXPOSURE` it is lit with. */
  mirror: Rgb;
}

/** What the light is made of at an hour named. `sun` is its colour as it stands well up, and `bright` how bright the sky's three colours are, over what is written. */
interface Key {
  hour: number;
  sun: Rgb;
  ambient: number;
  bright: number;
  zenith: number;
  sunward: number;
  leeward: number;
  skyHeight: number;
  density: number;
  height: number;
  bloom: number;
  /** How many times the sun the land has of it, over what is written, and how much of the sun a cloud has: see `CLOUD`. */
  open: number;
  cloud: number;
}

/** The moon's light: a quarter of the day's, and a little blue. */
const MOON: Rgb = [1.9, 2.28, 2.93];
/**
 * How many times over the land has the moon's light as it comes up and as it goes, and from what height to what, as sines, that comes down to once: level ground
 * has a sixth of so low a light, and for an hour at either end of the night moonlight and shade were one grey.
 */
const LOW_MOON = { open: 1.55, from: 0.16, to: 0.36 };

/** The clear day, 24 December 2026, from the game's opening to the afternoon: a hard warm sun, and shade lit by nothing but a blue sky. */
const CLEAR = {
  sun: [9.6, 8.6, 6.9] as Rgb,
  ambient: 1.15,
  bright: 1.4,
  zenith: 0x2c60ab,
  sunward: 0xbccfdb,
  leeward: 0xa3c2da,
  skyHeight: 0.2,
  density: 6.5e-4,
  height: 260,
  bloom: 0.1,
  open: 1,
  cloud: 0.21,
};
const NIGHT = {
  sun: [6, 2.6, 1] as Rgb,
  ambient: 0.55,
  bright: 1.35,
  zenith: 0x17253f,
  sunward: 0x3c4e68,
  leeward: 0x364a64,
  skyHeight: 0.3,
  density: 6e-4,
  height: 220,
  bloom: 0.45,
  open: 1,
  cloud: 0.13,
};

const KEYS: readonly Key[] = [
  { hour: 0, ...NIGHT },
  { hour: 3.4, ...NIGHT },
  // first light: the sky pales before there is a sun, and mist lies on the water
  {
    hour: 4.2,
    sun: [6, 2.8, 1.2],
    ambient: 0.85,
    bright: 0.8,
    zenith: 0x24396c,
    sunward: 0xc08a78,
    leeward: 0x4f5c7e,
    skyHeight: 0.24,
    density: 8e-4,
    height: 120,
    bloom: 0.34,
    cloud: 0.13,
    open: 1,
  },
  {
    hour: 5,
    sun: [8, 4.3, 2],
    ambient: 1.6,
    bright: 1.1,
    zenith: 0x35548f,
    sunward: 0xf4b27c,
    leeward: 0x8794b2,
    skyHeight: 0.2,
    density: 1.05e-3,
    height: 110,
    bloom: 0.2,
    cloud: 0.13,
    open: 2,
  },
  {
    hour: 6.2,
    sun: [9, 6.1, 3.7],
    ambient: 1.3,
    bright: 1.3,
    zenith: 0x355e9f,
    sunward: 0xf0cfa2,
    leeward: 0x9bb0c6,
    skyHeight: 0.2,
    density: 1e-3,
    height: 120,
    bloom: 0.13,
    cloud: 0.13,
    open: 1.7,
  },
  {
    hour: 8.4,
    sun: [9.5, 7.8, 5.7],
    ambient: 1.15,
    bright: 1.4,
    zenith: 0x2f60a8,
    sunward: 0xcdd3d2,
    leeward: 0xa2bfd4,
    skyHeight: 0.2,
    density: 7.5e-4,
    height: 200,
    bloom: 0.1,
    cloud: 0.19,
    open: 1,
  },
  { hour: DAY.opens, ...CLEAR },
  // the sun is higher and would burn the sand white, so it is turned down as an eye would close to it
  { hour: 13, ...CLEAR, sun: [8.6, 7.7, 6.2] },
  { hour: 15, ...CLEAR },
  {
    hour: 17.8,
    sun: [9.8, 7.9, 5.6],
    ambient: 1.15,
    bright: 1.4,
    zenith: 0x2f5fa6,
    sunward: 0xd9d3c4,
    leeward: 0xa1bcd0,
    skyHeight: 0.2,
    density: 6.5e-4,
    height: 240,
    bloom: 0.1,
    cloud: 0.19,
    open: 1,
  },
  {
    hour: 19.8,
    sun: [10, 6, 2.9],
    ambient: 1.2,
    bright: 1.3,
    zenith: 0x345a9a,
    sunward: 0xf3c68a,
    leeward: 0x94a9c0,
    skyHeight: 0.2,
    density: 6.5e-4,
    height: 210,
    bloom: 0.12,
    cloud: 0.13,
    open: 2,
  },
  {
    hour: 20.9,
    sun: [9.4, 4.4, 1.6],
    ambient: 1.3,
    bright: 1.15,
    zenith: 0x2f5292,
    sunward: 0xf7a058,
    leeward: 0x7f8ba9,
    skyHeight: 0.2,
    density: 6.5e-4,
    height: 200,
    bloom: 0.16,
    cloud: 0.13,
    open: 2,
  },
  // the sun just down: orange where it went, slate behind, and light enough from overhead to see the ground by
  {
    hour: 21.45,
    sun: [8, 3.3, 1.1],
    ambient: 1.15,
    bright: 1,
    zenith: 0x2a4a88,
    sunward: 0xf0843f,
    leeward: 0x626f90,
    skyHeight: 0.2,
    density: 6e-4,
    height: 200,
    bloom: 0.27,
    cloud: 0.13,
    open: 2,
  },
  {
    hour: 21.95,
    sun: [6, 2.6, 1],
    ambient: 0.8,
    bright: 1,
    zenith: 0x20355d,
    sunward: 0x98624e,
    leeward: 0x445370,
    skyHeight: 0.24,
    density: 6e-4,
    height: 200,
    bloom: 0.38,
    cloud: 0.13,
    open: 1,
  },
  { hour: 22.7, ...NIGHT },
  { hour: 24, ...NIGHT },
];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (from: number, to: number, x: number) => {
  const k = clamp01((x - from) / (to - from));
  return k * k * (3 - 2 * k);
};

/**
 * The keys laid out as rows of floats, so that an hour is worked out with nothing made. The sky's nine colours are kept as their logarithms, and so go from one hour
 * to the next by a share of themselves: drawn out straight, a night sky twenty times as dark as the dawn had all of the change in its first seconds,
 * and the shade went from blue to orange in steps that were seen.
 */
const ROW = 19;
const TABLE = new Float64Array(KEYS.length * ROW);
KEYS.forEach((k, row) => {
  const sky = [k.zenith, k.sunward, k.leeward].flatMap((c) => seen(c).map((v) => Math.log(v * k.bright)));
  TABLE.set([...k.sun, k.ambient, ...sky, k.density, k.height, k.bloom, k.skyHeight, k.open, k.cloud], row * ROW);
});

/** The hour, from 0 to 24, at game time `t`. */
export function hourAt(t: number): number {
  const h = (DAY.opens + (t / DAY.seconds) * 24) % 24;
  return h < 0 ? h + 24 : h;
}

/** The hour the sky's light is baked at for `hour`, the nearest of so many round the day: the same however the hour was come to. */
export function skyHour(hour: number): number {
  const steps = Math.round(24 / DAY.bake);
  return ((Math.round((hour / 24) * steps) % steps) * 24) / steps;
}

/** A light to be written into. */
export function makeLight(): Light {
  return {
    hour: 0,
    sunAt: [0, 0, 1],
    moonAt: [0, 0, 1],
    sunDir: [0, 0, 1],
    sunColour: [0, 0, 0],
    shine: 0,
    lane: 0,
    glints: 1,
    ambient: 0,
    zenith: [0, 0, 0],
    sunward: [0, 0, 0],
    leeward: [0, 0, 0],
    horizon: [0, 0, 0],
    skyHeight: 0,
    glow: 0,
    disc: [0, 0, 0],
    beam: [0, 0, 1],
    cloudLit: [0, 0, 0],
    cloudShade: [0, 0, 0],
    haze: { density: 0, height: 0 },
    bloom: 0,
    ground: [0, 0, 0],
    level: 1,
    dark: 0,
    stars: 0,
    air: [1, 1, 1],
    airNow: [1, 1, 1],
    mirror: [1, 1, 1],
  };
}

/** Toward something `turn` of the way round from the east, through a south `lean` high, to the west, into `out`; no lower than `lowest`. */
function toward(out: Rgb, turn: number, lean: number, lowest: number): void {
  const x = Math.cos(turn);
  const y = -Math.abs(Math.sin(turn)) * Math.cos(lean);
  const z = Math.max(lowest, Math.sin(turn) * Math.sin(lean));
  const l = Math.hypot(x, y, z);
  out[0] = x / l;
  out[1] = y / l;
  out[2] = z / l;
}

/** How much the light on things is turned up as it is drawn: the renderer's `exposure`, which it lights the water's mirror by and not the sky itself. */
export const EXPOSURE = 1.2;

/** How bright the sky is baked at every hour, on the whole. Only its colours change from one bake to the next, and how much light it gives goes smoothly by `ambient`. */
const BAKED = 0.6;

/** What the ground gives back of the light on it, on the whole: grass, earth and stone. */
export const SOIL: Rgb = [0.13, 0.13, 0.085];

/** How bright the moon is on a cloud, as a share of what it is on the land, as `cloud` is for the sun at each hour; and how bright a cloud's own shade is, as a share of the sky round it. */
const CLOUD = { moon: 0.045, shade: 0.55 };

/** How bright a colour is to the eye. */
const bright = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** How much light is in the air: what the sky gives, in half its own colour, since smoke has the ground's light from under it as well, and what the light gives. */
const inAir = (ambient: number, sky: number, light: number) => 0.25 * ambient * (0.5 + 0.5 * sky) + 0.08 * light;
/** The same as the game opens, which the smoke's own colours were chosen by. */
const OPENING: Rgb = [0, 0, 0];

/**
 * What the cloud leaves of the light: the grey of it, and how much less red that is by a low sun, or with what is left of an orange sky it came to violet; the share of the sun that
 * comes through it; and how high the haze of a wet day stands, in metres.
 */
const UNDER = { grey: [0.93, 1, 1.02], low: 0.2, sun: 0.05, haze: 420 } as const;

/**
 * What the light is at `hour`, 0 to 24, in such a `weather`, written into `out`, which is handed back: a clear sky's, and what the cloud leaves of it. The one cloud goes from side
 * to side, brightest overhead and of one grey all round, and what the sun gave is in it.
 */
export function lightAt(hour: number, out: Light, { cover, gloom, haze }: Readonly<Weather> = WEATHERS.clear): Light {
  const opened = clearAt(hour, out);
  if (cover > 0) {
    // by night and by a low sun the sky is held back and the lens open for the land as it is, so the cloud takes nothing more of the one and gives nothing to the other, or they were as bright
    const day = smooth(-0.05, 0.4, out.sunAt[2]);
    const level = bright(out.horizon[0], out.horizon[1], out.horizon[2]);
    const whole = level * (1 - 0.72 * gloom * day + (0.3 - 0.28 * gloom) * (1 - day));
    for (let k = 0; k < 3; k++) {
      const grey = whole * UNDER.grey[k] * (k ? 1 : 1 - UNDER.low * (1 - day));
      out.zenith[k] += (grey * 0.98 - out.zenith[k]) * cover;
      out.sunward[k] += (grey * 0.84 - out.sunward[k]) * cover;
      out.leeward[k] += (grey * 0.78 - out.leeward[k]) * cover;
      out.horizon[k] = 0.35 * out.sunward[k] + 0.65 * out.leeward[k];
      out.sunColour[k] *= 1 - (1 - UNDER.sun) * cover;
      out.cloudLit[k] += (grey * (1.42 - 0.2 * gloom) - out.cloudLit[k]) * cover;
      out.cloudShade[k] += (grey * (0.72 - 0.42 * gloom) - out.cloudShade[k]) * cover;
      out.disc[k] *= 1 - cover;
    }
    out.glow *= 1 - cover;
    out.shine *= 1 - (1 - UNDER.sun) * cover;
    out.lane *= 1 - cover;
    // what is left of the sun is in no one place, and makes no path on the sea: held to what a path may be at the most, a twentieth of it was a whole one
    out.glints = 1 - cover;
    out.stars *= 1 - cover;
    // a dull day is not a dark one to an eye that is used to it, so the lens is opened for it, and the less the darker it is meant to be
    out.ambient *= 1 + (1.25 * cover - 0.45 * gloom) * day;
    out.haze.density *= haze;
    out.haze.height += (UNDER.haze - out.haze.height) * cover;
  }
  derive(out, opened);
  return out;
}

/** The light of a stroke of lightning at its brightest, on whatever faces it. */
const STRUCK: Rgb = [4.4, 4.9, 6.4];

/**
 * The light with so much of a `stroke` of lightning in it, written over: the whole of the cloud lights up, and everything under it by that; and while the stroke gives more than
 * the sun or the moon behind the cloud does, the shadows are its, from where it is, `toward`. For a player who is to be spared the flashing it is `calm`, and only the cloud's.
 */
export function struck(light: Light, { sky }: Readonly<Stroke>, toward: Readonly<Rgb>, calm: boolean): Light {
  if (!(sky > 0)) return light;
  const more = sky * (0.75 + 1.8 * light.dark);
  light.ambient += more;
  for (let k = 0; k < 3; k++) light.airNow[k] += inAir(more, 1, 0) / OPENING[k];
  const { zenith, sunward, leeward, horizon, cloudLit, cloudShade, sunColour, sunDir } = light;
  const add = (c: Rgb) => {
    c[0] += 0.3 * sky;
    c[1] += 0.345 * sky;
    c[2] += 0.465 * sky;
  };
  add(zenith);
  add(sunward);
  add(leeward);
  add(horizon);
  add(cloudLit);
  add(cloudShade);
  mirrored(light);
  const [its, had] = [bright(STRUCK[0], STRUCK[1], STRUCK[2]) * sky, bright(sunColour[0], sunColour[1], sunColour[2])];
  if (calm || its <= had) return light;
  // it is under the cloud, and is seen in the water as the sun behind that is not: from nothing, as it comes to be the brighter
  light.glints += (1 - light.glints) * (1 - had / its);
  for (let k = 0; k < 3; k++) {
    sunDir[k] = toward[k];
    sunColour[k] = STRUCK[k] * sky;
  }
  return light;
}

/** The light of a clear sky at `hour`, but for what comes of the rest of it (`derive`), written into `out`; and how far the lens is opened for it. */
function clearAt(hour: number, out: Light): number {
  let row = 0;
  while (row < KEYS.length - 2 && hour >= KEYS[row + 1].hour) row++;
  const from = KEYS[row].hour;
  const share = clamp01((hour - from) / (KEYS[row + 1].hour - from));
  const v = (k: number) => TABLE[row * ROW + k] * (1 - share) + TABLE[(row + 1) * ROW + k] * share;

  // the sun's turn: half round while it is up and the other half while it is down
  const up = DAY.set - DAY.rise;
  const since = hour - DAY.rise;
  const turn =
    since >= 0 && since <= up ? (Math.PI * since) / up : Math.PI * (1 + (((since + 24) % 24) - up) / (24 - up));
  const sunUp = Math.sin(turn) * Math.sin(DAY.lean);
  const { rise, set, lean } = DAY.moon;
  const night = 24 - rise + set;
  const risen = (hour - rise + 24) % 24;
  const moonTurn = risen <= night ? (Math.PI * risen) / night : Math.PI * (1 + (risen - night) / (24 - night));
  const moonUp = Math.sin(moonTurn) * Math.sin(lean);
  toward(out.sunAt, turn, DAY.lean, -1);
  toward(out.moonAt, moonTurn, lean, -1);

  // one light: the sun while it is up at all, and the moon once it is not. Each is at nothing as it is at the horizon, and
  // the moon until it is well over it, so there is a while when neither gives anything
  const bySun = sunUp > 0;
  if (bySun) toward(out.sunDir, turn, DAY.lean, DAY.lowest);
  else toward(out.sunDir, moonTurn, lean, DAY.lowest);
  const strength = bySun ? smooth(0, 0.12, sunUp) : smooth(0.045, 0.155, moonUp);
  // the clouds stand high enough to have the sun for a while after the land has lost it, and before it has it; and none of the moon until that is over
  const late = smooth(-0.12, 0.12, sunUp);
  const byMoon = late > 0 ? 0 : smooth(0.11, 0.25, moonUp);
  if (late > 0) toward(out.beam, turn, DAY.lean, 0.02);
  else toward(out.beam, moonTurn, lean, 0.02);

  out.hour = hour;
  out.glints = 1;
  out.shine = strength;
  // how steep a wave far off has to lie to send it to the eye, by how high it is: the water's own sum (`matter/water.ts`), so that the one path goes on as the other
  const steep = out.sunDir[2] / (1 + Math.sqrt(1 - out.sunDir[2] ** 2));
  out.lane = (bySun ? 1 : -1) * strength * Math.exp((-steep * steep) / 0.012);
  out.ambient = v(3);
  out.haze.density = v(13);
  out.haze.height = v(14);
  out.bloom = v(15);
  out.skyHeight = v(16);
  out.dark = 1 - smooth(-0.4, 0.1, sunUp);
  out.stars = smooth(0.08, 0.4, -sunUp);
  out.glow = smooth(-0.12, 0.05, sunUp);
  // a low sun is dimmed by all the air it comes through, and can be looked at
  const face = 1.1 + 2.65 * smooth(0, 0.3, sunUp);
  // and what it lights so far up is white by the time it is well up itself
  const white = 0.65 * smooth(0.1, 0.6, sunUp);
  const its = bright(v(0), v(1), v(2));
  // a photographer opens the lens for the land by a low sun or a low moon and holds the sky back, so it is the land alone that has the more of it; and none of that is left as it sets
  const open =
    1 +
    ((bySun ? v(17) : LOW_MOON.open + (1 - LOW_MOON.open) * smooth(LOW_MOON.from, LOW_MOON.to, moonUp)) - 1) * strength;
  for (let k = 0; k < 3; k++) {
    out.sunColour[k] = (bySun ? v(k) : MOON[k]) * open * strength;
    out.zenith[k] = Math.exp(v(4 + k));
    out.sunward[k] = Math.exp(v(7 + k));
    out.leeward[k] = Math.exp(v(10 + k));
    out.horizon[k] = 0.35 * out.sunward[k] + 0.65 * out.leeward[k];
    out.disc[k] = v(k) * face;
    out.cloudLit[k] = (v(k) * (1 - white) + its * white) * v(18) * late + MOON[k] * CLOUD.moon * byMoon;
    out.cloudShade[k] = CLOUD.shade * (0.7 * out.horizon[k] + 0.3 * out.zenith[k]);
  }
  return open;
}

/** What of a light comes of the rest of it, where the lens was `opened` so much for the land's own sun. */
function derive(out: Light, opened: number): void {
  const whole = mirrored(out);
  // the sky on the whole, half of it near the level: what colour its light is, and how much is to be made up for by `ambient`
  const { horizon, zenith, sunColour } = out;
  for (let k = 0; k < 3; k++) {
    const sky = (0.5 * (horizon[k] + zenith[k])) / whole;
    out.air[k] = out.airNow[k] = inAir(out.ambient, sky, sunColour[k] / opened) / (OPENING[k] || 1);
    out.ground[k] = SOIL[k] * (BAKED * sky + (0.25 * sunColour[k] * out.sunDir[2]) / out.ambient);
  }
}
/** How bright the sky is on the whole, half of it near the level, which is handed back; and what is baked is turned up by for the water to have the sky that is drawn. */
function mirrored(out: Light): number {
  const { horizon, zenith } = out;
  const whole = 0.5 * (bright(horizon[0], horizon[1], horizon[2]) + bright(zenith[0], zenith[1], zenith[2]));
  out.level = whole / BAKED;
  out.mirror.fill(out.level / EXPOSURE);
  return whole;
}
lightAt(DAY.opens, makeLight()).air.forEach((v, k) => (OPENING[k] = v));
