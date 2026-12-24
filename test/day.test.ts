/** The day and the night: a pure function of the game's time, that never jumps, and whose haze always meets its sky. */
import { readFileSync } from 'node:fs';
import { skyColour } from 'artshape-render/game/sky';
import { describe, expect, it } from 'vitest';
import {
  DAY,
  EXPOSURE,
  HAZE_AMBIENT,
  MIRROR,
  bakedSky,
  hourAt,
  lightAt,
  makeLight,
  skyHour,
  type Light,
} from '../src/day';

const at = (hour: number) => lightAt(hour, makeLight());
const sum = (c: readonly number[]) => c[0] + c[1] + c[2];
/** Every hour of the day a second of the game apart, from midnight. */
const SECOND = 24 / DAY.seconds;
const hours = Array.from({ length: DAY.seconds + 1 }, (_, s) => s * SECOND);

describe('the hour', () => {
  it('is the game time’s: it opens in the morning, goes once round in a day, and is the same for the same time', () => {
    expect(hourAt(0)).toBe(DAY.opens);
    expect(DAY.opens).toBeGreaterThan(DAY.rise + 3);
    expect(DAY.opens).toBeLessThan(13);
    expect(hourAt(DAY.seconds)).toBeCloseTo(DAY.opens, 9);
    expect(hourAt(DAY.seconds * 7 + 100)).toBeCloseTo(hourAt(100), 6);
    for (const t of [0, 1, 599, 1e5]) {
      expect(hourAt(t)).toBeGreaterThanOrEqual(0);
      expect(hourAt(t)).toBeLessThan(24);
    }
    // the sun is up for twice as long as it is down, or longer: most of the flying is by day
    expect(DAY.set - DAY.rise).toBeGreaterThanOrEqual(16);
  });

  it('has a first sunset within ten minutes, so that a player who stays sees one', () => {
    const until = ((DAY.set - DAY.opens) / 24) * DAY.seconds;
    expect(until).toBeGreaterThan(6 * 60);
    expect(until).toBeLessThan(10 * 60);
  });
});

describe('the light', () => {
  it('is written into what it is given, and makes nothing', () => {
    const out = makeLight();
    const { sunDir, sunColour, zenith, horizon, haze, air, skySun } = out;
    expect(lightAt(3, out)).toBe(out);
    expect(lightAt(15, out)).toBe(out);
    expect([out.sunDir, out.sunColour, out.zenith, out.horizon, out.haze, out.air, out.skySun]).toEqual([
      sunDir,
      sunColour,
      zenith,
      horizon,
      haze,
      air,
      skySun,
    ]);
    expect(out.haze).toBe(haze);
    // and written whole: whatever was in it before, an hour is the same
    expect(out).toEqual(at(15));
  });

  it('as the game opens is the clear day that was picked, 23 December 2026: high in the south, a blue sky', () => {
    const opening = at(DAY.opens);
    expect(opening.sunColour).toEqual([6.2, 5.7, 4.9]);
    expect(opening.ambient).toBe(2);
    expect(opening.zenith[2]).toBeGreaterThan(2 * opening.zenith[0]);
    expect(opening.sunDir[0]).toBeGreaterThan(0.35);
    expect(opening.sunDir[0]).toBeLessThan(0.5);
    expect(opening.sunDir[2]).toBeGreaterThan(0.75);
    // and at noon the same but for where the sun is, higher, and turned down for it
    const noon = at(13);
    expect(noon.zenith).toEqual(opening.zenith);
    expect(noon.sunDir[2]).toBeGreaterThan(0.85);
    expect(noon.sunDir[1]).toBeLessThan(-0.4);
    expect(noon.sunColour[1]).toBeLessThan(opening.sunColour[1]);
  });

  it('comes up in the east and goes down in the west, and is never so low that a shadow has no end', () => {
    expect(at(DAY.rise + 1).sunDir[0]).toBeGreaterThan(0.8);
    expect(at(DAY.set - 1).sunDir[0]).toBeLessThan(-0.8);
    for (const h of hours) {
      const { sunDir, skySun } = at(h);
      expect(Math.hypot(...sunDir), `${h}`).toBeCloseTo(1, 6);
      expect(Math.hypot(...skySun), `${h}`).toBeCloseTo(1, 6);
      expect(sunDir[2], `${h}`).toBeGreaterThan(0.12);
      expect(skySun[2], `${h}`).toBeGreaterThan(0.04);
    }
  });

  it('never jumps, from any second to the next, right round through midnight', () => {
    /** The most each may move in a second, of about what it is at noon: a sixtieth of it a frame, which is not seen. */
    const near = (a: Light, b: Light, where: string) => {
      for (let k = 0; k < 3; k++) {
        expect(Math.abs(a.sunColour[k] - b.sunColour[k]), `${where} sun ${k}`).toBeLessThan(0.3);
        expect(Math.abs(a.zenith[k] - b.zenith[k]), `${where} zenith ${k}`).toBeLessThan(0.01);
        expect(Math.abs(a.horizon[k] - b.horizon[k]), `${where} horizon ${k}`).toBeLessThan(0.03);
        expect(Math.abs(a.air[k] - b.air[k]), `${where} air ${k}`).toBeLessThan(0.03);
        expect(Math.abs(a.mirror[k] - b.mirror[k]), `${where} mirror ${k}`).toBeLessThan(0.05);
        expect(Math.abs(a.skySun[k] - b.skySun[k]), `${where} sky sun ${k}`).toBeLessThan(0.03);
      }
      expect(Math.abs(a.ambient - b.ambient), `${where} ambient`).toBeLessThan(0.04);
      expect(Math.abs(a.dark - b.dark), `${where} dark`).toBeLessThan(0.03);
      expect(Math.abs(a.stars - b.stars), `${where} stars`).toBeLessThan(0.04);
      expect(Math.abs(shines(a) - shines(b)), `${where} sun in the sky baked`).toBeLessThan(0.1);
      expect(Math.abs(a.bloom - b.bloom), `${where} bloom`).toBeLessThan(0.01);
      expect(Math.abs(a.haze.density - b.haze.density) / b.haze.density, `${where} haze`).toBeLessThan(0.03);
      expect(Math.abs(a.haze.height - b.haze.height) / b.haze.height, `${where} haze height`).toBeLessThan(0.03);
      expect(Math.abs(a.skyHeight - b.skyHeight), `${where} sky height`).toBeLessThan(0.01);
    };
    for (let s = 1; s < hours.length; s++) near(at(hours[s]), at(hours[s - 1]), hours[s].toFixed(2));
    near(at(0), at(24 - 1e-6), 'midnight');
  });

  it('has one light, that passes between the sun and the moon while it is at nothing, so no shadow jumps', () => {
    let passed = 0;
    for (let s = 1; s < hours.length; s++) {
      const [a, b] = [at(hours[s - 1]), at(hours[s])];
      const turned = Math.hypot(...a.sunDir.map((v, k) => v - b.sunDir[k]));
      if (turned < 0.02) continue;
      passed++;
      // a second either side of it there is as good as none, a sixtieth of the moon’s
      expect(sum(a.sunColour), `${hours[s]}`).toBeLessThan(0.03);
      expect(sum(b.sunColour), `${hours[s]}`).toBeLessThan(0.03);
    }
    expect(passed).toBe(2);
    for (const h of [DAY.rise, DAY.set])
      for (const by of [-1e-6, 1e-6]) expect(sum(at(h + by).sunColour)).toBeLessThan(1e-6);
  });

  it('is dark at night but never too dark to fly by, and the lamps are wanted then and never by day', () => {
    const [noon, midnight] = [at(13), at(0.5)];
    expect(noon.dark).toBe(0);
    expect(noon.stars).toBe(0);
    expect(midnight.dark).toBe(1);
    expect(midnight.stars).toBe(1);
    expect(sum(midnight.sunColour)).toBeLessThan(sum(at(DAY.opens).sunColour) / 6);
    expect(midnight.sunColour[2]).toBeGreaterThan(midnight.sunColour[0]);
    for (const h of hours) {
      const l = at(h);
      // by the sky alone, as in the shade: what is there is seen at every hour
      expect(l.ambient, `${h}`).toBeGreaterThan(0.3);
      expect(l.dark, `${h}`).toBeGreaterThanOrEqual(0);
      expect(l.dark, `${h}`).toBeLessThanOrEqual(1);
      if (h > DAY.rise + 1.5 && h < DAY.set - 1.5) expect(l.dark, `${h}`).toBe(0);
    }
    // it only darkens from noon to midnight, and only lightens after
    for (let h = 13; h < 24; h += 0.05) expect(at(h + 0.05).dark).toBeGreaterThanOrEqual(at(h).dark);
    for (let h = 0; h < 13; h += 0.05) expect(at(h + 0.05).dark).toBeLessThanOrEqual(at(h).dark);
  });

  it('is dark for a fifth of the day or so, and not longer', () => {
    const dark = hours.filter((h) => at(h).dark > 0.9).length;
    expect(dark).toBeGreaterThan(2.5 * 60);
    expect(dark).toBeLessThan(5.5 * 60);
  });

  it('lights the haze to the very colour of the horizon at every hour, so there is no seam', () => {
    for (const h of hours) {
      const l = at(h);
      for (let k = 0; k < 3; k++)
        expect(l.haze.colour[k] * (HAZE_AMBIENT + l.sunColour[k]), `${h} ${k}`).toBeCloseTo(l.horizon[k], 9);
    }
  });

  it('takes next to none of the haze’s light from the sun, so that a shadow lying in the air is not seen as specks', () => {
    // the renderer looks for the sun's shadow in the haze every five hundred metres, and finds a mountain's by chance
    for (const h of hours) for (const c of at(h).sunColour) expect(c / (HAZE_AMBIENT + c), `${h}`).toBeLessThan(0.01);
  });

  it('has the water mirror the sky that is drawn and not the one the renderer bakes, a little over the level, at every hour', () => {
    for (let h = 0; h < 24; h += 0.25) {
      const l = at(h);
      const baked = bakedSky(MIRROR.up, l.skySun);
      // the sky as the renderer draws it, which it does without the exposure that it lights the water by
      const drawn = skyColour({ zenith: l.zenith, horizon: l.horizon, height: l.skyHeight }, MIRROR.up);
      for (let k = 0; k < 3; k++) expect(baked[k] * l.mirror[k] * EXPOSURE, `${h} ${k}`).toBeCloseTo(drawn[k], 6);
      expect(Math.max(...l.mirror), `${h}`).toBeLessThan(2);
    }
    // by night there is next to nothing in it
    expect(sum(at(0.5).mirror)).toBeLessThan(0.12 * sum(at(12).mirror));
  });

  it('has a sun small enough in the baked sky to lay a lane on the water while it is up, and none to lay one once it has set', () => {
    for (const h of [DAY.rise + 0.3, 12, 20.9, DAY.set - 0.3]) expect(at(h).sunSize, `${h}`).toBeLessThan(0.07);
    // the disc is as much dimmer as it is wider, so five times across is a twenty-fifth as bright and lost in the sky round it
    for (const h of [0, 3, DAY.rise - 0.2, DAY.set + 0.2, 22]) expect(at(h).sunSize, `${h}`).toBeGreaterThan(0.29);
  });

  it('knows the renderer’s baked sky as it is written, so that a renderer that changes its sky is noticed', () => {
    const wgsl = readFileSync(new URL('../node_modules/artshape-render/src/render/env.ts', import.meta.url), 'utf8');
    const sky = wgsl.slice(wgsl.indexOf('fn daylight'), wgsl.indexOf('// aureole'));
    for (const line of [
      'let sunHeight = clamp(sunDir.z, 0.05, 1.0);',
      'let warmth = 1.0 - smoothstep(0.1, 0.6, sunHeight);',
      'let zenith = mix(vec3f(0.28, 0.46, 0.85), vec3f(0.40, 0.42, 0.62), warmth * 0.6);',
      'let horizon = mix(vec3f(0.78, 0.80, 0.82), vec3f(0.95, 0.72, 0.50), warmth);',
      'var col = mix(horizon, zenith, pow(clamp(h, 0.0, 1.0), 0.55));',
    ])
      expect(sky).toContain(line);
    expect(bakedSky(0, [0, 0, 1])).toEqual([0.78, 0.8, 0.82]);
    expect(bakedSky(1, [0, 0, 1])).toEqual([0.28, 0.46, 0.85]);
    bakedSky(0, [1, 0, 0]).forEach((v, k) => expect(v).toBeCloseTo([0.95, 0.72, 0.5][k], 9));
  });

  it('dims the smoke with the day: whole as the game opens, and a small part of it at night', () => {
    for (const v of at(DAY.opens).air) expect(v).toBeCloseTo(1, 6);
    for (const v of at(0.5).air) {
      expect(v).toBeGreaterThan(0.03);
      expect(v).toBeLessThan(0.3);
    }
  });

  it('falls on level ground no harder at any hour than when the game opens, so sand and snow are never burnt out', () => {
    const light = makeLight();
    const falls = (hour: number) => {
      const { sunColour, sunDir, ambient } = lightAt(hour, light);
      return [0, 1, 2].map((c) => sunColour[c] * Math.max(0, sunDir[2] / Math.hypot(...sunDir)) + ambient * 0.5);
    };
    const opening = falls(DAY.opens);
    for (let hour = 0; hour < 24; hour += 0.1) {
      falls(hour).forEach((v, c) => expect(v, `${hour.toFixed(1)}`).toBeLessThan(opening[c] * 1.04));
    }
    // and noon is still the brightest there is, or near it
    expect(falls(13)[1]).toBeGreaterThan(opening[1] * 0.97);
  });
});

describe('the hour the sky’s light is baked at', () => {
  it('is rounded to a step of five seconds at the most, and the same however the hour was come to', () => {
    const seen = new Set(hours.slice(0, -1).map(skyHour));
    expect(seen.size).toBeGreaterThan(DAY.seconds / 10);
    expect(seen.size).toBeLessThanOrEqual(DAY.seconds / 1.5);
    expect(skyHour(23.999)).toBe(skyHour(0));
    for (const h of hours.slice(0, -1)) expect(Math.abs(((skyHour(h) - h + 36) % 24) - 12)).toBeLessThan(0.1);
  });

  it('comes round every second while the sun is low, so that its lane on the water is not seen to jump, and seldom while it is high', () => {
    const apart = (from: number, to: number) => {
      const seen = new Set<number>();
      for (let h = from; h < to; h += SECOND / 4) seen.add(skyHour(h));
      return (to - from) / SECOND / seen.size;
    };
    for (const low of [DAY.rise + 0.1, DAY.set - 1.6]) expect(apart(low, low + 1.5)).toBeLessThan(1.1);
    expect(apart(9, 17)).toBeGreaterThan(4);
  });

  it('takes the sun’s lane off the water a little at each bake as it sets, and brings it back so as it rises', () => {
    // how bright the disc is, not how big: widened evenly, it lost a third of its light at one bake and a third of the rest at the next
    const bakes = [...new Set(hours.slice(0, -1).map((h) => skyHour(h)))];
    for (let h = 4; h < 7; h += SECOND / 8) bakes.push(skyHour(h), skyHour(h + 16));
    const round = [...new Set(bakes)].sort((a, b) => a - b).map((h) => shines(at(h)));
    let most = 0;
    round.forEach((now, k) => (most = Math.max(most, Math.abs(round[(k + 1) % round.length] - now))));
    expect(most).toBeLessThan(0.025);
    expect(shines(at(DAY.set - 0.7))).toBe(1);
    for (const h of [DAY.set + 0.2, DAY.rise - 0.2, 0]) expect(shines(at(h)), `${h}`).toBeLessThan(0.05);
  });

  it('moves what falls on the ground by no more than is not seen from one bake to the next, at dusk and at dawn as by day', () => {
    // the hours it is baked at, right round, and back to the first
    const bakes = [...new Set(hours.slice(0, -1).map(skyHour))].sort((a, b) => a - b);
    const falls = bakes.map((h) => skyFalls(at(h).skySun));
    let most = 0;
    falls.forEach((now, k) => {
      const next = falls[(k + 1) % falls.length];
      now.forEach((v, c) => (most = Math.max(most, Math.abs(next[c] - v) / v)));
    });
    expect(most).toBeLessThan(0.025);
    // and by midnight it is a good deal bluer than it was at dusk
    const [night, dusk] = [skyFalls(at(0).skySun), skyFalls(at(21.4).skySun)];
    expect(night[2] / night[0]).toBeGreaterThan(1.2 * (dusk[2] / dusk[0]));
  });
});

/** How bright the sun is in the baked sky, as a share of what it is by day: the wider it is, the dimmer. */
function shines({ sunSize }: Light): number {
  return (DAY.sun.size / sunSize) ** 2;
}

/** What falls on level ground from the sky the renderer bakes for a sun that way: its `daylight`, summed over the sky, but for the sun's disc. */
function skyFalls(sun: readonly number[]): number[] {
  const mix = (a: readonly number[], b: readonly number[], k: number) => a.map((v, c) => v + (b[c] - v) * k);
  const share = Math.min(1, Math.max(0, (Math.max(0.05, sun[2]) - 0.1) / 0.5));
  const warm = 1 - share * share * (3 - 2 * share);
  const zenith = mix([0.28, 0.46, 0.85], [0.4, 0.42, 0.62], warm * 0.6);
  const horizon = mix([0.78, 0.8, 0.82], [0.95, 0.72, 0.5], warm);
  const round = mix([1.4, 1.1, 0.8], [1.6, 0.9, 0.5], warm);
  const [out, up, turns] = [[0, 0, 0], 16, 48];
  for (let i = 0; i < up; i++) {
    // rings of the sky that each light level ground by the same
    const z = Math.sqrt((i + 0.5) / up);
    const level = Math.sqrt(1 - z * z);
    for (let j = 0; j < turns; j++) {
      const a = (2 * Math.PI * (j + 0.5)) / turns;
      const near = Math.max(0, Math.cos(a) * level * sun[0] + Math.sin(a) * level * sun[1] + z * sun[2]);
      mix(horizon, zenith, z ** 0.55).forEach((v, c) => {
        out[c] += (v + round[c] * near ** 6 * 0.55 + [0.9, 0.85, 0.75][c] * near ** 30 * 0.6) / (up * turns);
      });
    }
  }
  return out;
}
