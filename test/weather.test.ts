/**
 * The weather, headless: a clear day that clouds over, rains and clears again, and a storm with lightning in it, all of it a function of the game's
 * time, so that the same time is the same weather on every run. It is only looked at, so what is held here is that it comes when it is said to, that
 * nothing of it jumps however long the game has gone on, and that its lightning is never more than eyes can stand.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DAY, hourAt } from '../src/day';
import {
  LIGHTNING,
  SPELLS,
  Skies,
  WEATHERS,
  isWeather,
  makeWeather,
  strokeAt,
  weatherAt,
  type Stroke,
  type Weather,
} from '../src/weather';
import { WIND, windAt } from '../src/wind';

const at = (t: number): Weather => weatherAt(t, makeWeather());
const NUMBERS = ['rain', 'storm', 'cover', 'gloom', 'wet', 'haze', 'blows'] as const;
/** How far it moves in a sixtieth of a second at its fastest: a spell builds in three quarters of a minute, each part of it in a share of that. */
const FRAME = 1 / 60;

describe('the weather of a time', () => {
  it('opens clear, rains in the afternoon and is clear again before the sunset, storms by night, and rains the next noon', () => {
    const during = (from: number, to: number) => {
      const seen = new Set<string>();
      for (let t = from; t < to; t += 0.5) {
        const w = at(t);
        seen.add(w.storm > 0 ? 'storm' : w.rain > 0 || w.cover > 0 || w.wet > 0 ? 'rain' : 'clear');
      }
      return [...seen];
    };
    expect(during(0, 150)).toEqual(['clear']);
    expect(during(152, 328)).toEqual(['rain']);
    expect(during(330, 690)).toEqual(['clear']);
    expect(during(725, 890)).toEqual(['storm']);
    expect(during(692, 928)).toEqual(['rain', 'storm']);
    expect(during(930, 1230)).toEqual(['clear']);
    expect(during(1232, 1408)).toEqual(['rain']);
    expect(during(1410, SPELLS.round + 150)).toEqual(['clear']);
    // the first sunset is a clear one, which a player who stays ten minutes sees
    const sunset = ((DAY.set - DAY.opens) / 24) * DAY.seconds;
    expect(hourAt(sunset)).toBeCloseTo(DAY.set, 6);
    for (let t = sunset - 120; t < sunset + 60; t++) expect(at(t).cover, `${t}`).toBe(0);
  });

  it('comes round again every twenty-six minutes, at another hour each time', () => {
    expect(SPELLS.round).toBe(26 * 60);
    for (const t of [10, 200, 260, 800, 1300]) {
      const [once, again] = [at(t), at(t + SPELLS.round)];
      for (const n of NUMBERS) expect(again[n], `${t} ${n}`).toBeCloseTo(once[n], 9);
      expect(Math.abs(hourAt(t) - hourAt(t + SPELLS.round))).toBeGreaterThan(2);
    }
  });

  it('is there for less than two fifths of the time, and at its height for some minutes of each spell', () => {
    let some = 0;
    for (let t = 0; t < SPELLS.round; t++) if (at(t).cover > 0) some++;
    expect(some / SPELLS.round).toBeGreaterThan(0.3);
    expect(some / SPELLS.round).toBeLessThan(0.4);
    for (const { at: from, lasts, of } of SPELLS.each) {
      const middle = at(from + lasts / 2);
      for (const n of NUMBERS) expect(middle[n], `${of} ${n}`).toBeCloseTo(WEATHERS[of][n], 9);
      let whole = 0;
      for (let t = from; t < from + lasts; t++) if (at(t).rain >= WEATHERS[of].rain - 1e-9) whole++;
      expect(whole, of).toBeGreaterThan(60);
    }
  });

  it('is nothing at all on a clear day, so that a clear day is drawn as it was before there was any weather', () => {
    for (const t of [0, 60, 149, 331, 500, 689, 1000, 1500]) expect(at(t), `${t}`).toEqual(WEATHERS.clear);
    const { rain, storm, cover, gloom, wet, haze, blows } = WEATHERS.clear;
    expect([rain, storm, cover, gloom, wet]).toEqual([0, 0, 0, 0, 0]);
    expect([haze, blows]).toEqual([1, 1]);
  });

  it('never jumps from one frame to the next, over two rounds of it', () => {
    let was = at(0);
    for (let t = FRAME; t < 2 * SPELLS.round; t += FRAME) {
      const now = at(t);
      for (const n of NUMBERS) {
        const most = Math.max(...Object.values(WEATHERS).map((w) => w[n]));
        if (Math.abs(now[n] - was[n]) / most > 0.0025)
          expect.fail(`${n} jumps at ${t.toFixed(2)} s: ${was[n]} to ${now[n]}`);
      }
      was = now;
    }
  });

  it('clouds over before a drop falls, and has the last of the rain out of it before the cloud is gone', () => {
    for (let t = 0; t < SPELLS.round; t += 0.25) {
      const w = at(t);
      if (w.rain > 0) expect(w.cover, `${t}`).toBeGreaterThan(0.75);
      if (w.storm > 0) expect(w.cover, `${t}`).toBeGreaterThan(0.5);
    }
  });

  it('leaves the ground wet for as long as it rains, and for a while after', () => {
    for (const { at: from, lasts, of } of SPELLS.each)
      for (let t = from + lasts - SPELLS.clears; t < from + lasts; t += 0.25) {
        const w = at(t);
        expect(w.wet / WEATHERS[of].wet, `${t}`).toBeGreaterThanOrEqual(w.rain / WEATHERS[of].rain - 1e-9);
        if (w.rain === 0 && t < from + lasts - SPELLS.clears * 0.2) expect(w.wet, `${t}`).toBeGreaterThan(0);
      }
  });

  it('carries its drops at one slant for the whole of a spell, and changes that only while none is falling', () => {
    let was = at(0);
    for (let t = 0.25; t < 2 * SPELLS.round; t += 0.25) {
      const now = at(t);
      if (now.slant !== was.slant) expect([was.rain, now.rain], `${t}`).toEqual([0, 0]);
      was = now;
    }
  });

  it('is the same for the same time, is written into what it is given, and is clear of no time and of none that is a number', () => {
    const out = makeWeather();
    expect(weatherAt(800, out)).toBe(out);
    const first = { ...out };
    weatherAt(20, out);
    weatherAt(800, out);
    expect(out).toEqual(first);
    for (const t of [NaN, Infinity, -5]) expect(at(t)).toEqual(WEATHERS.clear);
  });

  it('is of the page alone: nothing the game is played by reads it', () => {
    // whatever it is made of, all the way down: that the trees gave to a storm's wind would be read by the camera and the autopilot, and no other gate flies as far as the first shower
    const reached = new Set<string>();
    const reach = (file: string) => {
      if (reached.has(file)) return;
      reached.add(file);
      for (const [, from] of readFileSync(file, 'utf8').matchAll(
        /^(?:import|export) (?!type )[^;]*?from '(\.[^']*)';/gm,
      )) {
        const its = join(dirname(file), from);
        reach(existsSync(`${its}.ts`) ? `${its}.ts` : `${its}/index.ts`);
      }
    };
    for (const f of ['game', 'autopilot', 'invariants', 'chase']) reach(`src/${f}.ts`);
    expect(reached.size).toBeGreaterThan(20);
    for (const f of ['sway', 'solids', 'downwash', 'helicopter']) expect(reached).toContain(`src/${f}.ts`);
    for (const f of ['weather', 'falling', 'day', 'wind']) expect(reached).not.toContain(`src/${f}.ts`);
  });
});

describe('the skies the page has', () => {
  it('go by the time, and are held at one for as long as that is asked for', () => {
    const skies = new Skies();
    const seen = (t: number) => skies.at(t, makeWeather());
    expect(seen(800).storm).toBe(1);
    expect(seen(0)).toEqual(WEATHERS.clear);
    skies.held = 'rain';
    expect(seen(0)).toEqual(WEATHERS.rain);
    expect(seen(800)).toEqual(WEATHERS.rain);
    skies.held = 'clear';
    expect(seen(800)).toEqual(WEATHERS.clear);
    skies.held = null;
    expect(seen(800).storm).toBe(1);
    const out = makeWeather();
    expect(skies.at(800, out)).toBe(out);
  });

  it('blow the wind the harder for a storm, the same way, and as it always blew on a clear day', () => {
    const skies = new Skies();
    const one = { x: 0, y: 0 };
    const fair = { x: 0, y: 0 };
    for (const t of [0, 77, 500]) expect(skies.blow(t, one)).toEqual(windAt(t, fair));
    let [mean, was] = [0, 0];
    for (let t = 780; t < 850; t += 0.1) {
      skies.blow(t, one);
      windAt(t, fair);
      mean += Math.hypot(one.x, one.y) / 700;
      was += Math.hypot(fair.x, fair.y) / 700;
      expect(Math.cos(Math.atan2(one.y, one.x) - Math.atan2(fair.y, fair.x))).toBeCloseTo(1, 9);
      // its gusts are no greater than they were: a puff is put where the wind of a moment would have it by now, and by so many times the gusts it ran back up the wind as fast as it came down it
      expect(Math.hypot(one.x, one.y) - Math.hypot(fair.x, fair.y)).toBeCloseTo(
        WIND.speed * (WEATHERS.storm.blows - 1),
        6,
      );
    }
    expect(mean / was).toBeCloseTo(WEATHERS.storm.blows, 1);
  });

  it('know the names that may be asked for, and no other', () => {
    expect(['clear', 'rain', 'storm'].every(isWeather)).toBe(true);
    expect([null, '', 'snow', 'toString', 'constructor'].some(isWeather)).toBe(false);
  });
});

describe('the lightning', () => {
  const stroke = (t: number, calm = false): Stroke => strokeAt(t, { n: 0, bolt: 0, sky: 0 }, 1, calm);
  /** The sky's glow at a hundred and twenty a second, which no flash falls between two of. */
  const glow = (from: number, to: number, calm = false) => {
    const out: number[] = [];
    for (let k = 0; k <= (to - from) * 120; k++) out.push(stroke(from + k / 120, calm).sky);
    return out;
  };
  /** When each flash begins: a rise of a tenth of the most there is, after a fall of as much. */
  const flashes = (lights: readonly number[]) => {
    const starts: number[] = [];
    let [low, high, rising] = [lights[0], lights[0], false];
    lights.forEach((v, k) => {
      if (rising) {
        if (v > high) high = v;
        else if (high - v > 0.1) [rising, low] = [false, v];
      } else if (v < low) low = v;
      else if (v - low > 0.1) {
        [rising, high] = [true, v];
        starts.push(k / 120);
      }
    });
    return starts;
  };

  it('flashes, and never more than three times in any second, which is as many as is safe for eyes that flashing harms', () => {
    const starts = flashes(glow(0, 3600));
    expect(starts.length).toBeGreaterThan(600);
    starts.forEach((s, k) => {
      if (k >= 3) expect(s - starts[k - 3], `the flash at ${s.toFixed(2)} s`).toBeGreaterThan(1);
    });
  });

  it('has a stroke every ten seconds or so, more than one flash to most, and is dark between them', () => {
    const starts = flashes(glow(0, 600));
    const strokes = starts.filter((s, k) => k === 0 || s - starts[k - 1] > 1.2);
    expect(600 / strokes.length).toBeGreaterThan(5);
    expect(600 / strokes.length).toBeLessThan(14);
    expect(starts.length).toBeGreaterThan(1.4 * strokes.length);
    const lights = glow(0, 600);
    expect(lights.filter((v) => v < 0.02).length / lights.length).toBeGreaterThan(0.75);
    expect(Math.max(...lights)).toBeGreaterThan(0.9);
    expect(Math.max(...lights)).toBeLessThanOrEqual(1);
  });

  it('for a player who has asked for less motion is one slow glow with no bolt in it, that never flashes', () => {
    const lights = glow(0, 600, true);
    expect(Math.max(...lights)).toBeGreaterThan(0.15);
    expect(Math.max(...lights)).toBeLessThanOrEqual(LIGHTNING.calm.most);
    lights.forEach((v, k) => {
      if (k) expect(Math.abs(v - lights[k - 1])).toBeLessThan(0.01);
    });
    for (let t = 0; t < 600; t += 0.02) expect(stroke(t, true).bolt).toBe(0);
    // never more than one of them in two seconds
    const starts = flashes(lights);
    starts.forEach((s, k) => k && expect(s - starts[k - 1]).toBeGreaterThan(2));
  });

  it('is in a storm and nowhere else, comes in with it, and is the same at the same time', () => {
    for (let t = 0; t < 60; t += 0.1) {
      const none = strokeAt(t, { n: 9, bolt: 9, sky: 9 }, 0, false);
      expect([none.bolt, none.sky]).toEqual([0, 0]);
      expect(strokeAt(t, { n: 0, bolt: 0, sky: 0 }, 0.5, false).sky).toBeCloseTo(0.5 * stroke(t).sky, 9);
      expect(stroke(t)).toEqual(stroke(t));
    }
  });
});
