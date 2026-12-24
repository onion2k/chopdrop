/** The sky's light on things, drawn again as the hour moves: once a step of it, over the last, and the same however the hour was come to. */
import { describe, expect, it } from 'vitest';
import { DAY, hourAt, lightAt, makeLight, skyHour, type Light } from '../src/day';
import { mirrorTable } from '../src/sky-bake';
import { SkyLight } from '../src/sky-light';
import { Skies, WEATHERS, makeWeather, weatherAt } from '../src/weather';

function rigged() {
  const drawn: Light[] = [];
  const handed = new Set<Readonly<Light>>();
  const sky = new SkyLight((light) => {
    handed.add(light);
    drawn.push(structuredClone(light));
  });
  return { sky, drawn, handed };
}

describe('the sky’s light', () => {
  it('is drawn for the first hour it is asked for, and not again until the hour has moved a step', () => {
    const { sky, drawn } = rigged();
    expect(sky.step(12)).toBe(true);
    expect(sky.step(12)).toBe(false);
    expect(sky.step(12 + DAY.bake * 0.4)).toBe(false);
    expect(drawn).toHaveLength(1);
    expect(sky.step(12 + DAY.bake)).toBe(true);
    expect(drawn).toHaveLength(2);
  });

  it('is drawn by the light of the rounded hour, so the same hour is the same light however it was come to', () => {
    const { sky, drawn } = rigged();
    sky.step(18.301);
    sky.step(3);
    sky.step(18.299);
    expect(drawn[2]).toEqual(drawn[0]);
    expect(drawn[0]).toEqual(lightAt(skyHour(18.3), makeLight()));
  });

  it('is of the weather there is at the hour it is rounded to, however far into it the game is, so a spell coming on is the same light every time', () => {
    const skies = new Skies();
    const t = 162.5;
    // the same half second come to early and come to late, and so the one light of the time at the middle of it
    const lights = [-0.2, 0, 0.21].map((by) => {
      const { sky, drawn } = rigged();
      const middle = skyHour(hourAt(t));
      const time = t + ((middle - hourAt(t)) / 24) * DAY.seconds;
      sky.step(hourAt(time + by), time + by, skies);
      return { light: drawn[0], should: lightAt(middle, makeLight(), weatherAt(time, makeWeather())) };
    });
    for (const { light, should } of lights) {
      expect(light.hour).toBe(lights[0].light.hour);
      light.zenith.forEach((v, k) => expect(v).toBeCloseTo(should.zenith[k], 9));
      expect(light.zenith).not.toEqual(lightAt(light.hour, makeLight()).zenith);
    }
  });

  it('is drawn again at once when the skies are held at another weather, and not again while they stay there', () => {
    const { sky, drawn } = rigged();
    const skies = new Skies();
    sky.step(12, 5, skies);
    skies.held = 'storm';
    expect(sky.step(12, 5, skies)).toBe(true);
    expect(drawn[1]).toEqual(lightAt(skyHour(12), makeLight(), WEATHERS.storm));
    expect(sky.step(12, 5, skies)).toBe(false);
  });

  it('is drawn again as the weather changes though the hour is held at one, as a test holds it, and at the same hour of another day', () => {
    const { sky, drawn } = rigged();
    const skies = new Skies();
    for (const t of [130, 170, 190, 200]) expect(sky.step(13, t, skies), `${t}`).toBe(true);
    drawn.forEach((l, k) =>
      expect(l.haze.density).toBeCloseTo(
        lightAt(
          skyHour(13),
          makeLight(),
          weatherAt([130, 170, 190, 200][k] + ((skyHour(13) - 13) / 24) * DAY.seconds, makeWeather()),
        ).haze.density,
        9,
      ),
    );
    for (const day of [0, 1, 2]) expect(sky.step(hourAt(day * DAY.seconds), day * DAY.seconds, skies)).toBe(true);
    // and in play no oftener than it was: twice a second
    const { sky: playing } = rigged();
    let bakes = 0;
    for (let k = 0; k < 60 * 60; k++) if (playing.step(hourAt(140 + k / 60), 140 + k / 60, skies)) bakes++;
    expect(bakes).toBeGreaterThan(118);
    expect(bakes).toBeLessThan(123);
  });

  it('is handed the one light, written over, since it is drawn twice a second for as long as the game goes on', () => {
    const { sky, handed } = rigged();
    for (let k = 0; k < 500; k++) sky.step((k * 0.37) % 24);
    expect(handed.size).toBe(1);
  });
});

describe('how much of a mirror a surface is', () => {
  const side = 32;
  const table = mirrorTable(side);
  /** What of white light comes back, for a surface of a colour, seen so square on and so rough. */
  const back = (own: number, facing: number, rough: number) => {
    const o = 4 * (Math.floor(rough * (side - 1)) * side + Math.floor(facing * (side - 1)));
    return (own * table[o] + table[o + 1]) / 255;
  };

  it('is most of it for a white one, less than half of it for the roughest, and never more than there was', () => {
    for (const facing of [0.05, 0.3, 0.7, 1])
      for (const rough of [0.05, 0.3, 0.6, 1]) {
        expect(back(1, facing, rough), `${facing} ${rough}`).toBeGreaterThan(rough < 1 ? 0.6 : 0.4);
        expect(back(1, facing, rough), `${facing} ${rough}`).toBeLessThanOrEqual(1.01);
      }
  });

  it('is more for paint seen edge on than square on, and less the rougher it is there', () => {
    expect(back(0.04, 0.02, 0.1)).toBeGreaterThan(5 * back(0.04, 1, 0.1));
    expect(back(0.04, 0.05, 0.9)).toBeLessThan(0.5 * back(0.04, 0.05, 0.1));
  });
});
