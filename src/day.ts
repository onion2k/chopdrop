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
 * The haze is made to come out the very colour of the horizon at every hour, whatever it is lit by, so its own is worked out
 * here from the two: made of any other, the far sea meets the sky in a line.
 */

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
   * The hour the sky's light on things is baked at is rounded to this while the sun is up, and to half of it while it is down, when
   * the sky changes the most: five seconds of the game, a degree and a bit of the sun, and two and a half. Each changes what
   * falls on the ground by under two parts in a hundred, which is not seen to happen. The water shows more: it mirrors the baked
   * sun, whose lane on the sea was seen to jump sideways at each. So for `low.hours` after it rises and before it sets, when it lays one, it is
   * rounded to `low.bake`, a second, and moves no more than the waves do; and to `last.bake`, a quarter of one, from `last.hours` before it sets
   * until `low.after`, while the lane goes, and so as it comes.
   */
  bake: 0.1,
  low: { hours: 2, after: 0.2, bake: 0.02 },
  last: { hours: 0.7, bake: 0.005 },
  /**
   * How big the sun is in the baked sky, in radians: a good deal wider than it is, and as much dimmer, since at its own size it is
   * smaller than a texel and came and went between them. Once it has `set` it is so wide that nothing is left of it, or it laid its
   * lane on the sea from under the horizon for a minute after. It goes from one to the other between two heights, as sines: from `going` over the
   * horizon to `gone` under it, and evenly in how bright it is and not how wide, or most of the lane went at two bakes.
   */
  sun: { size: 0.06, set: 0.3, going: 0.1, gone: 0.05 },
} as const;

/**
 * How much light the haze has that is not the sun's: the renderer's `fog.ambient`. It is so much that the sun's is nothing to
 * it, because the renderer takes the sun's away wherever the air is in shadow, and looks to see whether it is only every
 * five hundred metres: beside a mountain with the sun low it found the shadow or missed it by chance, in specks across the sky.
 */
export const HAZE_AMBIENT = 1000;

/** The light at an hour, everything the page sets. Made once by `makeLight` and written in place by `lightAt`. */
export interface Light {
  hour: number;
  /** Where the sun and the moon really are, unit vectors, under the level when they are down: what is drawn of them. */
  sunAt: Rgb;
  moonAt: Rgb;
  /** Toward the light that casts the shadows, the sun or the moon, a unit vector; and its colour, all noughts as one passes to the other. */
  sunDir: Rgb;
  sunColour: Rgb;
  /** How much the sky lights what is under it. */
  ambient: number;
  /** The sky, overhead and at the level. */
  zenith: Rgb;
  horizon: Rgb;
  /** How far up the sky the colour of the level reaches: the renderer's `sky.height`. */
  skyHeight: number;
  haze: { density: number; height: number; colour: Rgb };
  bloom: number;
  /** How big the sun is in the baked sky: see `DAY.sun`. */
  sunSize: number;
  /** Toward the sun as the baked sky has it: the sun's own way by day, and lifted by night, when a low one would leave the sky red. */
  skySun: Rgb;
  /** How dark it is, from nothing by day to one at night: what brings the lamps on. */
  dark: number;
  /** How plain the stars are, nought to one. */
  stars: number;
  /** What the air's smoke and spray are lit by, a share of what they are at noon in each colour. */
  air: Rgb;
  /** What the sky baked for the water to mirror is to be tinted by, for the water to have the sky that is drawn over it, by the `EXPOSURE` it is lit with. */
  mirror: Rgb;
}

/** What the light is made of at an hour named. The colour is the sun's, and not read while it is down, when the light is the moon's. */
interface Key {
  hour: number;
  sun: Rgb;
  ambient: number;
  zenith: number;
  horizon: number;
  skyHeight: number;
  density: number;
  height: number;
  bloom: number;
}

/** The moon's light: a seventh of the day's, and blue, since the eye sees so little red by night. */
const MOON: Rgb = [0.62, 0.8, 1.2];

/** The clear day that was picked from a sheet of eight views, 23 December 2026, from the game's opening to the afternoon. */
const CLEAR = {
  sun: [6.2, 5.7, 4.9] as Rgb,
  ambient: 2,
  zenith: 0x3f74b5,
  horizon: 0xbcd2e2,
  skyHeight: 0.5,
  density: 6e-4,
  height: 200,
  bloom: 0.12,
};
const NIGHT = {
  sun: [5, 2.3, 1] as Rgb,
  ambient: 0.34,
  zenith: 0x0e1a2a,
  horizon: 0x242e4f,
  skyHeight: 0.5,
  density: 6e-4,
  height: 200,
  bloom: 0.3,
};

const KEYS: readonly Key[] = [
  { hour: 0, ...NIGHT },
  { hour: 3.5, ...NIGHT },
  // first light: the sky pales before there is a sun, and mist lies on the water
  {
    hour: 4.3,
    sun: [4, 2, 1],
    ambient: 0.62,
    zenith: 0x1f2f58,
    horizon: 0x7d6c8c,
    skyHeight: 0.4,
    density: 8e-4,
    height: 150,
    bloom: 0.26,
  },
  {
    hour: 5,
    sun: [4.4, 2.5, 1.3],
    ambient: 1.05,
    zenith: 0x3a5086,
    horizon: 0xdca58c,
    skyHeight: 0.35,
    density: 1.05e-3,
    height: 125,
    bloom: 0.2,
  },
  {
    hour: 6.2,
    sun: [5.4, 3.8, 2.5],
    ambient: 1.5,
    zenith: 0x4a69a4,
    horizon: 0xe8c49e,
    skyHeight: 0.38,
    density: 1.05e-3,
    height: 125,
    bloom: 0.15,
  },
  {
    hour: 8.4,
    sun: [6, 5.2, 4.2],
    ambient: 1.85,
    zenith: 0x4472af,
    horizon: 0xcdd3d6,
    skyHeight: 0.46,
    density: 7.5e-4,
    height: 170,
    bloom: 0.12,
  },
  { hour: DAY.opens, ...CLEAR },
  // the sun is higher and would burn the sand white, so it is turned down as an eye would close to it
  { hour: 13, ...CLEAR, sun: [5.5, 5.05, 4.35] },
  { hour: 15, ...CLEAR },
  {
    hour: 17.8,
    sun: [6.6, 5.5, 4.2],
    ambient: 1.95,
    zenith: 0x4874ad,
    horizon: 0xd3d4cc,
    skyHeight: 0.47,
    density: 6e-4,
    height: 200,
    bloom: 0.12,
  },
  {
    hour: 19.8,
    sun: [6.7, 4.6, 2.7],
    ambient: 1.65,
    zenith: 0x4a65a0,
    horizon: 0xe6c29a,
    skyHeight: 0.4,
    density: 6.5e-4,
    height: 190,
    bloom: 0.14,
  },
  {
    hour: 21,
    sun: [6, 3.1, 1.5],
    ambient: 1.25,
    zenith: 0x3d4684,
    horizon: 0xe59a80,
    skyHeight: 0.32,
    density: 7.5e-4,
    height: 180,
    bloom: 0.2,
  },
  {
    hour: 21.8,
    sun: [5, 2.3, 1],
    ambient: 0.72,
    zenith: 0x222c5a,
    horizon: 0x93607c,
    skyHeight: 0.36,
    density: 7e-4,
    height: 190,
    bloom: 0.26,
  },
  { hour: 22.6, ...NIGHT },
  { hour: 24, ...NIGHT },
];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (from: number, to: number, x: number) => {
  const k = clamp01((x - from) / (to - from));
  return k * k * (3 - 2 * k);
};

/** The keys, each colour in the light it is mixed in, laid out as rows of floats so that an hour is worked out with nothing made. */
const ROW = 14;
const TABLE = new Float64Array(KEYS.length * ROW);
KEYS.forEach((k, row) => {
  TABLE.set(
    [...k.sun, k.ambient, ...seen(k.zenith), ...seen(k.horizon), k.density, k.height, k.bloom, k.skyHeight],
    row * ROW,
  );
});

/** The hour, from 0 to 24, at game time `t`. */
export function hourAt(t: number): number {
  const h = (DAY.opens + (t / DAY.seconds) * 24) % 24;
  return h < 0 ? h + 24 : h;
}

/** The hour the sky's light is baked at for `hour`, the nearest of so many round the day: the same however the hour was come to. */
export function skyHour(hour: number): number {
  const up = Math.min(hour - DAY.rise, DAY.set - hour);
  const { bake, low, last } = DAY;
  const step = up <= -low.after ? bake / 2 : up < last.hours ? last.bake : up < low.hours ? low.bake : bake;
  const steps = Math.round(24 / step);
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
    ambient: 0,
    zenith: [0, 0, 0],
    horizon: [0, 0, 0],
    skyHeight: 0,
    haze: { density: 0, height: 0, colour: [0, 0, 0] },
    bloom: 0,
    sunSize: DAY.sun.size,
    skySun: [0, 0, 1],
    dark: 0,
    stars: 0,
    air: [1, 1, 1],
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

/** How far up the sky, as a sine, the water's mirror is matched to it: most of what is seen of the sky in water is seen at a graze, from low in it. */
export const MIRROR = { up: 0.12 };

/**
 * The sky the renderer bakes, `up` of the way up it, with the sun at `sun`: what its water mirrors. It is a blue one that reddens as its
 * sun goes down, and knows nothing of our hours. Said here as the renderer's shader has it but for the sun itself and the glow round it, which
 * the water is meant to have while the sun is up; written into `out`.
 */
export function bakedSky(up: number, sun: Readonly<Rgb>, out: Rgb = [0, 0, 0]): Rgb {
  const warm = 1 - smooth(0.1, 0.6, Math.max(0.05, sun[2]));
  const high = up ** 0.55;
  for (let k = 0; k < 3; k++) {
    const horizon = BAKED.horizon[0][k] * (1 - warm) + BAKED.horizon[1][k] * warm;
    const zenith = BAKED.zenith[0][k] * (1 - 0.6 * warm) + BAKED.zenith[1][k] * 0.6 * warm;
    out[k] = horizon * (1 - high) + zenith * high;
  }
  return out;
}
/** Its colours at the level and overhead, under a high sun and under a low one. */
const BAKED = {
  horizon: [
    [0.78, 0.8, 0.82],
    [0.95, 0.72, 0.5],
  ],
  zenith: [
    [0.28, 0.46, 0.85],
    [0.4, 0.42, 0.62],
  ],
};
const mirrored: Rgb = [0, 0, 0];

/** How much light is in the air: what the sky gives and what the light gives, in one colour. */
const inAir = (ambient: number, light: number) => 0.25 * ambient + 0.08 * light;

/** What the light is at `hour`, 0 to 24, written into `out`, which is handed back. */
export function lightAt(hour: number, out: Light): Light {
  let row = 0;
  while (row < KEYS.length - 2 && hour >= KEYS[row + 1].hour) row++;
  const [from, to] = [KEYS[row].hour, KEYS[row + 1].hour];
  const share = clamp01((hour - from) / (to - from));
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
  const strength = bySun ? smooth(0, 0.12, sunUp) : smooth(0.035, 0.2, moonUp);
  // the sky the bake draws reddens with a low sun, which is right at dusk and wrong at midnight, so its sun is lifted again as
  // the night comes, all the while the sun goes down: done by the end of the dusk, the ground was seen to change colour at each bake
  const deep = smooth(0, Math.sin(DAY.lean), -sunUp);
  toward(out.skySun, turn, DAY.lean, 0.05 + 0.7 * deep);

  const { size, going, gone } = DAY.sun;
  const least = (size / DAY.sun.set) ** 2;
  out.sunSize = size / Math.sqrt(least + (1 - least) * smooth(-gone, going, sunUp));
  out.hour = hour;
  out.ambient = v(3);
  for (let k = 0; k < 3; k++) {
    out.sunColour[k] = (bySun ? v(k) : MOON[k]) * strength;
    out.zenith[k] = v(4 + k);
    out.horizon[k] = v(7 + k);
    out.haze.colour[k] = out.horizon[k] / (HAZE_AMBIENT + out.sunColour[k]);
    out.air[k] = inAir(out.ambient, out.sunColour[k]) / inAir(CLEAR.ambient, CLEAR.sun[k]);
  }
  out.haze.density = v(10);
  out.haze.height = v(11);
  out.bloom = v(12);
  out.skyHeight = v(13);
  bakedSky(MIRROR.up, out.skySun, mirrored);
  const own = smooth(0, out.skyHeight, MIRROR.up);
  for (let k = 0; k < 3; k++)
    out.mirror[k] = (out.horizon[k] * (1 - own) + out.zenith[k] * own) / (mirrored[k] * EXPOSURE);
  out.dark = 1 - smooth(-0.4, 0.1, sunUp);
  out.stars = smooth(0.08, 0.4, -sunUp);
  return out;
}
