/**
 * The light through the weather: what the cloud leaves of the hour's light, that it closes over by degrees, that a storm at any hour can still be flown in, and what a
 * stroke of lightning adds. A clear day has the light it had before there was any weather, to the last figure.
 */
import { describe, expect, it } from 'vitest';
import { DAY, EXPOSURE, hourAt, lightAt, makeLight, skyHour, struck, type Light, type Rgb } from '../src/day';
import { SPELLS, WEATHERS, makeWeather, weatherAt, type Weather } from '../src/weather';
import { airSky, given, greyOf, shown, skyOn } from './light-sums';

const under = (hour: number, weather: Readonly<Weather>) => lightAt(hour, makeLight(), weather);
const every = Array.from({ length: 96 }, (_, k) => k / 4);
/** A weather part of the way from the clear to `to`, as it is while it builds. */
const part = (to: Readonly<Weather>, share: number): Weather => {
  const w = makeWeather();
  for (const n of ['rain', 'storm', 'cover', 'gloom', 'wet', 'haze', 'blows'] as const)
    w[n] = WEATHERS.clear[n] + (to[n] - WEATHERS.clear[n]) * share;
  return w;
};
const COLOURS = ['sunColour', 'zenith', 'sunward', 'leeward', 'horizon', 'cloudLit', 'cloudShade', 'ground', 'air', 'mirror'] as const; // prettier-ignore

describe('the light under the weather', () => {
  it('is the hour’s own on a clear day, to the last figure', () => {
    for (const h of every) expect(under(h, WEATHERS.clear), `${h}`).toEqual(lightAt(h, makeLight()));
  });

  it('is one grey all round in the rain, with the sun gone into the cloud, and darker in a storm', () => {
    const [fair, rain, storm] = [WEATHERS.clear, WEATHERS.rain, WEATHERS.storm].map((w) => under(13, w));
    expect(greyOf(rain.sunColour)).toBeLessThan(0.1 * greyOf(fair.sunColour));
    for (const l of [rain, storm]) {
      expect(Math.max(...l.zenith) / Math.min(...l.zenith)).toBeLessThan(1.25);
      expect(greyOf(l.sunward) / greyOf(l.leeward)).toBeLessThan(1.3);
      expect(Math.max(...l.disc)).toBeLessThan(1e-6);
      expect(l.haze.density).toBeGreaterThan(2 * fair.haze.density);
    }
    expect(greyOf(storm.horizon)).toBeLessThan(0.7 * greyOf(rain.horizon));
    // nothing of the sun is seen through it, nor in what mirrors it: a gold path lay on the sea under a sky that had no sun in it
    for (const h of every)
      for (const w of [WEATHERS.rain, WEATHERS.storm]) {
        const l = under(h, w);
        expect([l.glow, Math.abs(l.lane), l.stars, l.glints], `${h}`).toEqual([0, 0, 0, 0]);
        expect(l.shine).toBeLessThan(0.06);
      }
    for (const h of every) expect(under(h, WEATHERS.clear).glints).toBe(1);
  });

  it('never jumps, from any second to the next, as each spell comes and goes over two rounds of it', () => {
    const most = new Map<string, number>(
      COLOURS.map((c) => [c, Math.max(...every.map((h) => Math.max(...lightAt(h, makeLight())[c])))]),
    );
    const w = makeWeather();
    let was: Light | null = null;
    for (const round of [0, 1])
      for (const { at, lasts } of SPELLS.each)
        for (let t = round * SPELLS.round + at - 2; t < round * SPELLS.round + at + lasts + 2; t++) {
          const now = under(hourAt(t), weatherAt(t, w));
          if (was && t > round * SPELLS.round + at - 2) {
            for (const c of COLOURS)
              for (let k = 0; k < 3; k++)
                if (Math.abs(now[c][k] - was[c][k]) > 0.1 * most.get(c)!)
                  expect.fail(`${c} ${k} at ${t} s: ${was[c][k]} to ${now[c][k]}`);
            expect(Math.abs(now.ambient - was.ambient), `${t}`).toBeLessThan(0.1);
            expect(Math.abs(now.haze.density / was.haze.density - 1), `${t}`).toBeLessThan(0.2);
            expect(Math.abs(now.haze.height / was.haze.height - 1), `${t}`).toBeLessThan(0.2);
          }
          was = now;
        }
  });

  it('moves no colour of the shade by what is seen from one bake to the next, as a spell comes and as it goes', () => {
    let [most, when] = [0, 0];
    const w = makeWeather();
    const shade = (t: number) => lightAt(skyHour(hourAt(t)), makeLight(), weatherAt(t, w));
    for (const round of [0, 1, 2])
      for (const { at, lasts } of SPELLS.each)
        for (let t = round * SPELLS.round + at; t < round * SPELLS.round + at + lasts; t += 0.5) {
          const [a, b] = [shade(t), shade(t + 0.5)];
          for (const c of ['zenith', 'sunward', 'leeward'] as const)
            for (let k = 0; k < 3; k++) {
              // measured as it is for the hour alone (`day.test.ts`): how much light it gives goes by `ambient`, every frame, and it is only its colours that wait for a bake
              const [now, next] = [a[c][k] / a.level, b[c][k] / b.level];
              const moved = Math.abs(now - next) / Math.max(now, 0.6);
              if (moved > most) [most, when] = [moved, t];
            }
        }
    // twice what the hour alone is let: it is a cloud closing over a night sky that comes near it, in one colour of a shade that is a sixth of the way up the screen, which is a step of one or two there
    expect(most, `at ${when} s`).toBeLessThan(0.06);
  });

  it('can be flown in at every hour and in every weather, whole or building: the ground, a wood and the sky are told apart on a screen in a lit room', () => {
    const [GRASS, CROWN]: Rgb[] = [
      [0.085, 0.105, 0.045],
      [0.035, 0.048, 0.02],
    ];
    for (const of of ['rain', 'storm'] as const)
      for (const share of [0.2, 0.33, 0.66, 1])
        for (const h of every) {
          const l = under(h, part(WEATHERS[of], share));
          const flat = Math.hypot(l.sunAt[0], l.sunAt[1]);
          const sky = skyOn(l);
          const seen = (c: Rgb) => greyOf(shown(c, l.dark));
          const behind = seen(airSky(l, [(-l.sunAt[0] / flat) * 0.998, (-l.sunAt[1] / flat) * 0.998, 0.06]));
          const [grass, crown] = [GRASS, CROWN].map((c) => seen(given(l, c, false, sky)));
          const when = `${of} ${share} at ${h}`;
          expect(grass, when).toBeGreaterThan(34);
          expect(crown, when).toBeGreaterThan(20.5);
          expect(grass - crown, when).toBeGreaterThan(11);
          expect(behind - grass, when).toBeGreaterThan(14);
        }
  });

  it('is of no violet in any weather: what falls in the shade has as much green as red', () => {
    for (const of of ['rain', 'storm'] as const)
      for (const share of [0.2, 0.33, 0.5, 1])
        for (const h of every) {
          const [r, g, b] = skyOn(under(h, part(WEATHERS[of], share)));
          // with a sunset still to be seen past the first of the cloud, by a hundredth
          expect(g / r, `${of} ${share} at ${h}`).toBeGreaterThan(share < 0.3 ? 0.99 : 1);
          expect(g / Math.sqrt(r * b), `${of} ${share} at ${h}`).toBeGreaterThan(0.899);
        }
  });

  it('is written whole into what it is given, whatever weather was in it before', () => {
    const out = lightAt(DAY.opens, makeLight(), WEATHERS.storm);
    lightAt(15, out);
    expect(out).toEqual(lightAt(15, makeLight()));
  });
});

describe('what a stroke of lightning adds', () => {
  const TOWARD: Rgb = [0.6, 0, 0.8];
  const lit = (h: number, sky: number, bolt: number) =>
    struck(under(h, WEATHERS.storm), { n: 0, bolt, sky }, TOWARD, false);

  it('is nothing while there is none', () => {
    for (const h of [1, 13]) expect(lit(h, 0, 0)).toEqual(under(h, WEATHERS.storm));
  });

  it('lights the cloud and the land under it from where the stroke is, by night as by day', () => {
    for (const h of [1, 13]) {
      const [before, now] = [under(h, WEATHERS.storm), lit(h, 1, 1)];
      expect(greyOf(now.sunColour)).toBeGreaterThan(3);
      expect(now.sunDir).toEqual(TOWARD);
      expect(greyOf(now.zenith)).toBeGreaterThan(greyOf(before.zenith) + 0.15);
      expect(now.ambient).toBeGreaterThan(before.ambient + 0.5);
      for (const c of ['cloudLit', 'cloudShade'] as const)
        expect(greyOf(now[c]), c).toBeGreaterThan(greyOf(before[c]) + 0.2);
      // the smoke that is coloured afresh each frame is lit by it, and what keeps the colour it was let go with is not, or a puff would glow on for as long as it lived
      now.airNow.forEach((v, k) => expect(v).toBeGreaterThan(before.air[k] + 0.15));
      expect(now.air).toEqual(before.air);
      expect(before.airNow).toEqual(before.air);
      expect(now.glints, 'it is seen in the water, which the sun is not').toBeGreaterThan(0.9);
    }
  });

  it('is mirrored in the water and in what is wet: the sky they have is the sky that is drawn, struck or not, for every player', () => {
    for (const calm of [false, true])
      for (const h of [0.5, 5.5, 12])
        for (const sky of [0, 0.35, 1]) {
          const l = struck(under(h, WEATHERS.storm), { n: 0, bolt: 0, sky }, TOWARD, calm);
          const drawn = 0.5 * (greyOf(l.horizon) + greyOf(l.zenith));
          // the sky is baked at six tenths, as `test/day.test.ts` has it, and the water has it by the mirror and the exposure
          for (const m of l.mirror) expect(0.6 * m * EXPOSURE, `${h} ${sky}`).toBeCloseTo(drawn, 6);
          expect(0.6 * l.level).toBeCloseTo(drawn, 6);
        }
  });

  it('dies away with no step in it, and gives the shadows back to the sun or the moon while its own light is no more than theirs', () => {
    for (const h of [1, 5.5, 13]) {
      let was = lit(h, 1, 0);
      for (let sky = 0.995; sky >= 0; sky -= 0.005) {
        const now = lit(h, sky, 0);
        expect(Math.abs(greyOf(now.sunColour) - greyOf(was.sunColour)), `${h} ${sky}`).toBeLessThan(0.05);
        expect(Math.abs(now.ambient - was.ambient), `${h} ${sky}`).toBeLessThan(0.02);
        // at the moment its light is handed back it is as bright as the sun's was, which is seen in nothing
        expect(Math.abs(now.glints * greyOf(now.sunColour) - was.glints * greyOf(was.sunColour))).toBeLessThan(0.05);
        was = now;
      }
      expect(lit(h, 0.001, 0).sunDir).toEqual(under(h, WEATHERS.storm).sunDir);
    }
  });

  it('of a glow with no bolt in it moves no shadow', () => {
    const calm = struck(under(1, WEATHERS.storm), { n: 0, bolt: 0, sky: 0.35 }, TOWARD, true);
    expect(calm.sunDir).toEqual(under(1, WEATHERS.storm).sunDir);
    expect(calm.sunColour).toEqual(under(1, WEATHERS.storm).sunColour);
    expect(greyOf(calm.zenith)).toBeGreaterThan(greyOf(under(1, WEATHERS.storm).zenith));
  });
});
