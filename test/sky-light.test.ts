/** The sky's light on things, baked again as the hour moves: once a step of it, the one before let go, the same however the hour was come to. */
import { describe, expect, it } from 'vitest';
import { DAY, lightAt, makeLight, skyHour } from '../src/day';
import { SkyLight } from '../src/sky-light';

function rigged() {
  const baked: { sun: number[]; size: number; gone: boolean }[] = [];
  const worn: number[] = [];
  /** Whether the light worn before was gone already as each was worn: the renderer would have been holding what was thrown away. */
  const early: boolean[] = [];
  const sky = new SkyLight(
    ({ skySun, sunSize }) => {
      const env = { sun: [...skySun], size: sunSize, gone: false, dispose: () => void (env.gone = true) };
      baked.push(env);
      return env;
    },
    (env) => {
      early.push(worn.length > 0 && baked[worn[worn.length - 1]].gone);
      worn.push(baked.indexOf(env));
    },
  );
  return { sky, baked, worn, early };
}

describe('the sky’s light', () => {
  it('is baked for the first hour it is asked for, and not again until the hour has moved a step', () => {
    const { sky, baked, worn } = rigged();
    expect(sky.step(12)).toBe(true);
    expect(sky.step(12)).toBe(false);
    expect(sky.step(12.01)).toBe(false);
    expect(baked).toHaveLength(1);
    expect(sky.step(12 + DAY.bake)).toBe(true);
    expect(worn).toEqual([0, 1]);
  });

  it('lets the one before go only once the next is worn, and holds the last', () => {
    const { sky, baked, early } = rigged();
    for (let k = 0; k < 6; k++) sky.step(8 + k * DAY.bake);
    expect(early).toEqual(Array(6).fill(false));
    expect(baked.map((e) => e.gone)).toEqual([true, true, true, true, true, false]);
  });

  it('is baked with the sun where it is at the rounded hour, so the same hour is the same light', () => {
    const { sky, baked } = rigged();
    sky.step(18.32);
    sky.step(3);
    sky.step(18.28);
    expect(baked[2].sun).toEqual(baked[0].sun);
    expect(baked[0].sun).toEqual(lightAt(skyHour(18.3), makeLight()).skySun);
  });

  it('is baked with the hour’s own size of sun, which is none to speak of by night', () => {
    const { sky, baked } = rigged();
    sky.step(12);
    sky.step(1);
    expect(baked.map((e) => e.size)).toEqual([12, 1].map((h) => lightAt(skyHour(h), makeLight()).sunSize));
    expect(baked[1].size).toBeGreaterThan(4 * baked[0].size);
  });
});
