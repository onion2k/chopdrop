/** The sky's light on things, drawn again as the hour moves: once a step of it, over the last, and the same however the hour was come to. */
import { describe, expect, it } from 'vitest';
import { DAY, lightAt, makeLight, skyHour, type Light } from '../src/day';
import { mirrorTable } from '../src/sky-bake';
import { SkyLight } from '../src/sky-light';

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
