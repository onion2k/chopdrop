/** The day and the night: a pure function of the game's time, that never jumps, and is the whole truth of the light there is. */
import { describe, expect, it } from 'vitest';
import { DAY, EXPOSURE, hourAt, lightAt, makeLight, skyHour, type Light, type Rgb } from '../src/day';
import { airSky, given, greyOf, shown, skyOn } from './light-sums';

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
  it('is written into what it is given, and makes nothing, however long the game goes on', () => {
    const out = makeLight();
    // every array and record in it, by its name
    const held = Object.entries(out).filter(([, v]) => typeof v === 'object');
    expect(held.length).toBeGreaterThan(12);
    for (let h = 0; h < 1000; h++) expect(lightAt((h * 7.3) % 24, out)).toBe(out);
    for (const [name, was] of held) expect(out[name as keyof Light], name).toBe(was);
    // and written whole: whatever was in it before, an hour is the same
    lightAt(15, out);
    expect(out).toEqual(at(15));
  });

  it('as the game opens is the clear day: a hard warm sun high in the south, over a blue sky', () => {
    const opening = at(DAY.opens);
    expect(opening.sunColour).toEqual([9.6, 8.6, 6.9]);
    expect(opening.zenith[2]).toBeGreaterThan(3 * opening.zenith[0]);
    expect(opening.sunDir[0]).toBeGreaterThan(0.35);
    expect(opening.sunDir[0]).toBeLessThan(0.5);
    expect(opening.sunDir[2]).toBeGreaterThan(0.75);
    // the sun gives ten times what the shade has, or the day is a dull one: a quarter of what falls on a thing comes back from it
    expect((0.25 * opening.sunColour[1]) / (opening.ambient * 0.6)).toBeGreaterThan(3);
    // and at noon the same but for where the sun is, higher, and turned down for it
    const noon = at(13);
    noon.zenith.forEach((v, k) => expect(v).toBeCloseTo(opening.zenith[k], 9));
    expect(noon.sunDir[2]).toBeGreaterThan(0.85);
    expect(noon.sunDir[1]).toBeLessThan(-0.4);
    expect(noon.sunColour[1]).toBeLessThan(opening.sunColour[1]);
  });

  it('comes up in the east and goes down in the west, and is never so low that a shadow has no end', () => {
    expect(at(DAY.rise + 1).sunDir[0]).toBeGreaterThan(0.8);
    expect(at(DAY.set - 1).sunDir[0]).toBeLessThan(-0.8);
    for (const h of hours) {
      const { sunDir, sunAt, moonAt, beam } = at(h);
      for (const way of [sunDir, sunAt, moonAt, beam]) expect(Math.hypot(...way), `${h}`).toBeCloseTo(1, 6);
      expect(sunDir[2], `${h}`).toBeGreaterThan(0.12);
      // what lights the clouds is never under them, or their floors would be the brightest of them
      expect(beam[2], `${h}`).toBeGreaterThan(0.01);
    }
  });

  it('never jumps, from any second to the next, right round through midnight', () => {
    /** The most each may move in a second, as a share of the most it ever is: a twentieth, and so less than a thousandth of it a frame, which is not seen. */
    const least = (pick: (l: Light) => number) => Math.max(...hours.map((h) => Math.abs(pick(at(h))))) / 20;
    const colours = [
      'sunColour',
      'zenith',
      'sunward',
      'leeward',
      'horizon',
      'disc',
      'cloudLit',
      'cloudShade',
      'ground',
      'air',
      'mirror',
    ] as const;
    const single = ['ambient', 'dark', 'stars', 'bloom', 'level', 'skyHeight'] as const;
    const limits = new Map<string, number>([
      ...colours.map((c): [string, number] => [c, least((l) => Math.max(...l[c]))]),
      ...single.map((c): [string, number] => [c, least((l) => l[c])]),
    ]);
    const near = (a: Light, b: Light, where: string) => {
      for (const c of colours)
        for (let k = 0; k < 3; k++)
          expect(Math.abs(a[c][k] - b[c][k]), `${where} ${c} ${k}`).toBeLessThan(limits.get(c)!);
      for (const c of single) expect(Math.abs(a[c] - b[c]), `${where} ${c}`).toBeLessThan(limits.get(c)!);
      // the brighter air about the sun goes as the sun does, in the quarter of a minute it takes to be gone
      expect(Math.abs(a.glow - b.glow), `${where} glow`).toBeLessThan(0.08);
      expect(Math.abs(a.haze.density / b.haze.density - 1), `${where} haze`).toBeLessThan(0.03);
      expect(Math.abs(a.haze.height / b.haze.height - 1), `${where} haze height`).toBeLessThan(0.03);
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
    // and what is lit by its direction alone, as the smoke is, is told how much of it there is: none, on either side of that, and all of it by day and by the moon
    for (let s = 1; s < hours.length; s++) {
      const [a, b] = [at(hours[s - 1]), at(hours[s])];
      expect(Math.abs(a.shine - b.shine), `${hours[s]}`).toBeLessThan(0.05);
      if (Math.hypot(...a.sunDir.map((v, k) => v - b.sunDir[k])) < 0.02) continue;
      expect(Math.max(a.shine, b.shine), `${hours[s]}`).toBeLessThan(0.01);
    }
    expect(at(13).shine).toBe(1);
    expect(at(1).shine).toBe(1);
    // and so with what lights the clouds, which have the sun for a while after the land has lost it
    let turned = 0;
    for (let s = 1; s < hours.length; s++) {
      const [a, b] = [at(hours[s - 1]), at(hours[s])];
      if (Math.hypot(...a.beam.map((v, k) => v - b.beam[k])) < 0.02) continue;
      turned++;
      expect(sum(a.cloudLit) + sum(b.cloudLit), `${hours[s]}`).toBeLessThan(0.002);
    }
    expect(turned).toBe(2);
    for (const h of [DAY.rise, DAY.set])
      for (const by of [-1e-6, 1e-6]) expect(sum(at(h + by).sunColour)).toBeLessThan(1e-6);
  });

  it('is dark at night but never too dark to fly by, and the lamps are wanted then and never by day', () => {
    const [noon, midnight] = [at(13), at(0.5)];
    expect(noon.dark).toBe(0);
    expect(noon.stars).toBe(0);
    expect(midnight.dark).toBe(1);
    expect(midnight.stars).toBe(1);
    expect(sum(midnight.sunColour)).toBeLessThan(sum(at(DAY.opens).sunColour) / 3.5);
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

  it('has a dusk that is orange by the sun and blue behind, and a day that is nearly the one colour all round', () => {
    const redder = ([r, , b]: readonly number[]) => r / b;
    for (const h of [DAY.set - 0.5, DAY.set, DAY.rise + 0.4]) {
      const l = at(h);
      expect(redder(l.sunward), `${h}`).toBeGreaterThan(3);
      expect(redder(l.leeward), `${h}`).toBeLessThan(0.7);
      expect(redder(l.zenith), `${h}`).toBeLessThan(0.4);
    }
    const noon = at(13);
    expect(redder(noon.sunward) / redder(noon.leeward)).toBeLessThan(1.5);
    // one colour for the level, for what wants one, is between the two
    for (const h of hours) {
      const { sunward, leeward, horizon } = at(h);
      for (let k = 0; k < 3; k++) {
        expect(horizon[k], `${h}`).toBeGreaterThanOrEqual(Math.min(sunward[k], leeward[k]) - 1e-9);
        expect(horizon[k], `${h}`).toBeLessThanOrEqual(Math.max(sunward[k], leeward[k]) + 1e-9);
      }
    }
  });

  it('has the water mirror the sky that is drawn, whatever brightness that is baked at', () => {
    for (const h of hours) {
      const l = at(h);
      // the sky is baked divided by how bright it is, and the renderer lights the water's mirror by the exposure and not the sky
      for (const v of l.mirror) expect((v * EXPOSURE) / l.level, `${h}`).toBeCloseTo(1, 9);
    }
    // by night there is a small part of it, as there is of the sky
    expect(sum(at(0.5).mirror)).toBeLessThan(0.15 * sum(at(12).mirror));
  });

  it('has a sun in the sky bright enough to bloom at every hour it is up, and so much less of one as it sets that it can be looked at', () => {
    const noon = Math.max(...at(13).disc);
    expect(Math.min(...at(13).disc)).toBeGreaterThan(20);
    // past the white the glow is made of, and orange
    const [r, , b] = at(DAY.set).disc;
    expect(r).toBeGreaterThan(5);
    expect(r).toBeLessThan(noon / 3);
    expect(r).toBeGreaterThan(4 * b);
  });

  it('lays a path on the far sea by a low sun and by a low moon, each its own, and by neither when it is high or as the one gives way to the other', () => {
    expect(at(20.9).lane).toBeGreaterThan(0.5);
    expect(at(5.2).lane).toBeGreaterThan(0.5);
    expect(at(21.75).lane).toBeLessThan(-0.1);
    expect(Math.abs(at(13).lane)).toBeLessThan(0.02);
    expect(Math.abs(at(1).lane)).toBeLessThan(0.1);
    let was = at(0).lane;
    for (let h = 0; h <= 24; h += 0.01) {
      const { lane } = at(h);
      expect(Math.abs(lane - was), `${h}`).toBeLessThan(0.08);
      was = lane;
    }
  });

  it('dims the smoke with the day: whole as the game opens, and a small part of it at night', () => {
    for (const v of at(DAY.opens).air) expect(v).toBeCloseTo(1, 6);
    // as much of it as there is of the light on the ground, a third or so, or it would shine
    const [r, g, b] = at(0.5).air;
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeGreaterThan(0.2);
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeLessThan(0.45);
    expect(b).toBeLessThan(0.7);
  });

  it('falls on level ground no harder at any hour than when the game opens, so sand and snow are never burnt out', () => {
    const light = makeLight();
    const falls = (hour: number) => {
      const { sunColour, sunDir, ambient } = lightAt(hour, light);
      // a quarter of the sun's comes back, and the sky is baked at six tenths
      return [0, 1, 2].map((c) => 0.25 * sunColour[c] * sunDir[2] + ambient * 0.6);
    };
    const opening = falls(DAY.opens);
    for (let hour = 0; hour < 24; hour += 0.1) {
      falls(hour).forEach((v, c) => expect(v, `${hour.toFixed(1)}`).toBeLessThan(opening[c] * 1.04));
    }
    // and noon is still the brightest there is, or near it
    expect(falls(13)[1]).toBeGreaterThan(opening[1] * 0.97);
  });
});

describe('the land under the light', () => {
  const GRASS: Rgb = [0.085, 0.105, 0.045];
  const every = Array.from({ length: 240 }, (_, k) => at(k / 10));

  it('is darker in the shade than the sky that lights it, at every hour: a dusk has silhouettes, and a night', () => {
    for (const l of every) {
      const flat = Math.hypot(l.sunAt[0], l.sunAt[1]);
      // away from the sun, a little over the level, where the sky is at its darkest beside the land
      const behind = airSky(l, [(-l.sunAt[0] / flat) * 0.998, (-l.sunAt[1] / flat) * 0.998, 0.06]);
      const land = greyOf(given(l, GRASS, false));
      expect(land / greyOf(behind), l.hour.toFixed(1)).toBeLessThan(0.62);
      // and still there to be seen
      expect(land, l.hour.toFixed(1)).toBeGreaterThan(0.012);
    }
  });

  it('can be flown over at every hour: open ground, a wood and the sky are told apart on a screen in a lit room, and the sky is the brightest', () => {
    // such a room lays some ten to fifteen of 255 over the whole of a screen, and what is darker than that is all one black
    const CROWN: Rgb = [0.035, 0.048, 0.02];
    for (const l of every) {
      const flat = Math.hypot(l.sunAt[0], l.sunAt[1]);
      const sky = skyOn(l);
      const seen = (c: Rgb) => greyOf(shown(c, l.dark));
      const behind = seen(airSky(l, [(-l.sunAt[0] / flat) * 0.998, (-l.sunAt[1] / flat) * 0.998, 0.06]));
      const [grass, crown] = [GRASS, CROWN].map((c) => seen(given(l, c, false, sky)));
      const when = l.hour.toFixed(1);
      expect(grass, when).toBeGreaterThan(34);
      expect(crown, when).toBeGreaterThan(20.5);
      expect(grass - crown, when).toBeGreaterThan(11);
      expect(behind - grass, when).toBeGreaterThan(14);
    }
  });

  it('has moonlight and moon shade told apart as soon as the moon is up and until it goes, and more the higher it stands', () => {
    /** How much brighter grass is shown in the moon's light than out of it. */
    const apart = (h: number) => {
      const l = at(h);
      const sky = skyOn(l);
      const [lit, not] = [true, false].map((by) => greyOf(shown(given(l, GRASS, by, sky), l.dark)));
      return lit - not;
    };
    const up = every.filter((l) => l.dark > 0.95 && l.shine > 0.98).map((l) => l.hour);
    expect(up.length).toBeGreaterThan(48);
    for (const h of up) expect(apart(h), h.toFixed(1)).toBeGreaterThan(10.5);
    for (const h of [0, 1, 2]) expect(apart(h), `${h}`).toBeGreaterThan(13);
    // and it is still a moon: never half of what the sun at noon is
    for (const l of every)
      if (l.sunAt[2] < 0) expect(greyOf(l.sunColour), l.hour.toFixed(1)).toBeLessThan(greyOf(at(13).sunColour) / 2.2);
  });

  it('is lit by no violet: what falls in the shade has as much green as red at every hour', () => {
    for (const l of every) {
      const [r, g, b] = skyOn(l);
      expect(g / r, l.hour.toFixed(1)).toBeGreaterThan(1);
      expect(g / Math.sqrt(r * b), l.hour.toFixed(1)).toBeGreaterThan(0.899);
    }
  });

  it('has a sun worth the name while there is one to cast a shadow, and a moon that is more of the night than the sky is', () => {
    for (const h of [6.5, 8, 10.5, 13, 16, 18, 19.5, 20]) {
      const l = at(h);
      expect(greyOf(given(l, GRASS, true)) / greyOf(given(l, GRASS, false)), `${h}`).toBeGreaterThan(2);
    }
    // and a low one is gold
    const [r, , b] = given(at(20), [0.1, 0.1, 0.1], true);
    expect(r / b).toBeGreaterThan(1.35);
    for (const h of [0, 1, 2]) {
      const l = at(h);
      expect(greyOf(given(l, GRASS, true)) / greyOf(given(l, GRASS, false)), `${h}`).toBeGreaterThan(1.8);
    }
  });
});

describe('the hour the sky’s light is baked at', () => {
  /** Every one there is, right round. */
  const bakes: number[] = [];
  for (let h = 0; h < 24; h += DAY.bake / 3) if (skyHour(h) !== bakes[bakes.length - 1]) bakes.push(skyHour(h));

  it('is the nearest of so many round the day, the same however the hour was come to', () => {
    expect(new Set(bakes).size).toBe(Math.round(24 / DAY.bake));
    expect(skyHour(24 - 1e-4)).toBe(skyHour(0));
    for (const h of hours.slice(0, -1)) {
      expect(Math.abs(((skyHour(h) - h + 36) % 24) - 12), `${h}`).toBeLessThanOrEqual(DAY.bake / 2 + 1e-9);
      expect(skyHour(skyHour(h)), `${h}`).toBe(skyHour(h));
    }
  });

  it('moves no colour of the shade by what is seen from one bake to the next, at first light as by day', () => {
    // a night sky is a twentieth as bright as the dawn's: mixed straight from one to the other it went a third of the way to orange at one bake
    let [most, when] = [0, 0];
    bakes.forEach((h, n) => {
      const [a, b] = [at(h), at(bakes[(n + 1) % bakes.length])];
      for (const c of ['zenith', 'sunward', 'leeward'] as const)
        for (let k = 0; k < 3; k++) {
          // of what it is, or of the six tenths that a whole sky is baked at where there is less of it than that, and so less of it in the shade
          const [now, next] = [a[c][k] / a.level, b[c][k] / b.level];
          const moved = Math.abs(now - next) / Math.max(now, 0.6);
          if (moved > most) [most, when] = [moved, h];
        }
    });
    expect(most, `at ${when}`).toBeLessThan(0.03);
  });
});
