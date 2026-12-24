/**
 * The weather: when it clouds over and rains, how hard, and the lightning of a storm. It is only looked at: no rule of the game asks after it, so a level is
 * the same level in a storm, and its best time as good. All of it is worked out from the game's own time, as the day is, so that the same time is the same
 * weather on every run, and a game held behind the panel holds it. Without it every day was the one fine day.
 */
import { WIND, windAt, windYaw, type Wind } from './wind';

export interface Weather {
  /** How hard it rains, nought to one at the hardest, and how much of a storm it is: the waves, the wind in the trees, the lightning. */
  rain: number;
  storm: number;
  /** How much of the sky is under one low cloud, and how dark that is. */
  cover: number;
  gloom: number;
  /** How wet everything is. */
  wet: number;
  /** How many times as thick the haze lies, and as hard the wind blows. */
  haze: number;
  blows: number;
  /** How many times as far as the wind on a clear day the rain is carried: one number for a spell, since where a drop is is worked out from all of the wind there has been. */
  slant: number;
}

export type WeatherName = 'clear' | 'rain' | 'storm';

/** Each at its height. */
export const WEATHERS: Readonly<Record<WeatherName, Readonly<Weather>>> = {
  clear: { rain: 0, storm: 0, cover: 0, gloom: 0, wet: 0, haze: 1, blows: 1, slant: 1 },
  rain: { rain: 0.6, storm: 0, cover: 1, gloom: 0.32, wet: 0.9, haze: 3, blows: 1.2, slant: 1.2 },
  storm: { rain: 1, storm: 1, cover: 1, gloom: 0.85, wet: 1, haze: 4.5, blows: 2.6, slant: 2.6 },
};

/** Whether `name` is one there is, for what is asked for in the address. */
export const isWeather = (name: string | null): name is WeatherName => name !== null && Object.hasOwn(WEATHERS, name);

/**
 * When there is any, in seconds of the game: so many spells in a round, which is longer than a day, so that each comes at another hour the next time.
 * The first is over well before the first sunset. A spell `builds` and `clears` within the time it `lasts`.
 */
export const SPELLS: {
  readonly round: number;
  readonly builds: number;
  readonly clears: number;
  readonly each: readonly { readonly at: number; readonly lasts: number; readonly of: 'rain' | 'storm' }[];
} = {
  round: 1560,
  builds: 45,
  clears: 60,
  each: [
    { at: 150, lasts: 180, of: 'rain' },
    { at: 690, lasts: 240, of: 'storm' },
    { at: 1230, lasts: 180, of: 'rain' },
  ],
};

/** One to be written into. */
export const makeWeather = (): Weather => ({ ...WEATHERS.clear });

const smooth = (from: number, to: number, v: number) => {
  const s = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return s * s * (3 - 2 * s);
};

/**
 * The weather at game time `t`, written into `out`, which is handed back. The cloud closes over first and is the last to go; the storm gets up under it;
 * and only then does it rain, which wets the ground, and that is still drying as the sun comes back.
 */
export function weatherAt(t: number, out: Weather): Weather {
  Object.assign(out, WEATHERS.clear);
  if (!(t >= 0 && t < Infinity)) return out;
  const when = t % SPELLS.round;
  for (const { at, lasts, of } of SPELLS.each) {
    if (when < at || when > at + lasts) continue;
    const whole = WEATHERS[of];
    const [built, left] = [(when - at) / SPELLS.builds, (at + lasts - when) / SPELLS.clears];
    const over = smooth(0, 0.55, built) * smooth(0, 0.55, left);
    const up = smooth(0.35, 0.9, built) * smooth(0.35, 0.95, left);
    out.cover = whole.cover * over;
    out.gloom = whole.gloom * over;
    out.haze = 1 + (whole.haze - 1) * over;
    out.storm = whole.storm * up;
    out.blows = 1 + (whole.blows - 1) * up;
    out.rain = whole.rain * smooth(0.5, 1, built) * smooth(0.4, 1, left);
    out.wet = whole.wet * smooth(0.55, 1, built) * smooth(0, 0.7, left);
    out.slant = whole.slant;
  }
  return out;
}

/** The weather the page draws: the game's time's, or one it is `held` at, by the address or for a test. */
export class Skies {
  held: WeatherName | null = null;
  private readonly then = makeWeather();

  /** At game time `t`, written into `out`, which is handed back. */
  at(t: number, out: Weather): Weather {
    return this.held ? Object.assign(out, WEATHERS[this.held]) : weatherAt(t, out);
  }

  /**
   * The wind at game time `t`, in this weather, written into `out`: for a puff of smoke, of the moment it rose, which is not now. It is as much harder as the weather has it, and its gusts no
   * greater: a puff is where the wind of that one moment would have it by now, so a gust runs through all of the smoke at once, and by gusts two and a half times as great it went back up the wind.
   */
  readonly blow = (t: number, out: Wind): Wind => {
    const { blows } = this.held ? WEATHERS[this.held] : weatherAt(t, this.then);
    windAt(t, out);
    if (blows === 1) return out;
    const [yaw, more] = [windYaw(t), WIND.speed * (blows - 1)];
    out.x += Math.cos(yaw) * more;
    out.y += Math.sin(yaw) * more;
    return out;
  };
}

/** One number, 0 to 1, for a whole one, the same every time. */
export function lot(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * The lightning's numbers. There may be a stroke `every` so many seconds, by such a `chance`, and it is one flash or as many `more` after it, some way `apart`. More
 * than three in a second can bring on a fit in eyes that flashing harms, so there are never more than three to a stroke, nor two strokes within a second. And
 * `calm`, for a player who has asked for less motion: a glow in the cloud, that comes and goes in so many `seconds` and is never very bright.
 */
export const LIGHTNING = {
  every: 7,
  chance: 0.8,
  more: 2,
  apart: { least: 0.09, most: 0.2 },
  bolt: 0.045,
  sky: 0.16,
  calm: { seconds: 2.4, most: 0.35 },
} as const;

/** A stroke of lightning as it stands at a moment: which one it is, how bright its bolt is, and how bright it leaves the sky. */
export interface Stroke {
  n: number;
  bolt: number;
  sky: number;
}

/**
 * The lightning at game time `t`, in so much of a `storm`, into `out`. The flashes of a stroke go down the same way through the air; the bolt is gone between them, and the cloud
 * goes on glowing a little after.
 */
export function strokeAt(t: number, out: Stroke, storm: number, calm: boolean): Stroke {
  const { every, chance, more, apart, bolt, sky, calm: slow } = LIGHTNING;
  const n = Math.floor(t / every);
  out.n = n;
  out.bolt = out.sky = 0;
  if (!(storm > 0) || lot(n) > chance) return out;
  let since = t - n * every - (0.5 + lot(n + 0.3) * (every - 4));
  if (calm) {
    if (since > 0 && since < slow.seconds)
      out.sky = storm * slow.most * Math.sin((Math.PI * since) / slow.seconds) ** 2;
    return out;
  }
  const flashes = 1 + Math.floor(lot(n + 0.6) * (more + 1));
  for (let k = 0; k < flashes && since >= 0; k++) {
    const much = k === 0 ? 1 : 0.6 + 0.4 * lot(n * 7 + k);
    out.bolt = Math.max(out.bolt, storm * much * Math.exp(-since / bolt));
    out.sky = Math.max(out.sky, storm * much * Math.exp(-since / sky));
    since -= apart.least + (apart.most - apart.least) * lot(n * 13 + k);
  }
  return out;
}
