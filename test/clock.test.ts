/** A frame cut into steps: never longer than a step may be, never none, and a screen's own wobble not a second one. */
import { describe, expect, it } from 'vitest';
import { STEP, stepsIn } from '../src/clock';

describe('the steps in a frame', () => {
  it('is one for a frame of a sixtieth of a second or less', () => {
    for (const hz of [60, 72, 90, 120, 144, 240]) expect(stepsIn(1 / hz), `${hz} Hz`).toBe(1);
    expect(stepsIn(0)).toBe(1);
  });

  it('is still one for a frame a hair over, as a 60 Hz screen’s are, told to a tenth of a millisecond', () => {
    for (const ms of [16.6, 16.7, 16.8, 17]) expect(stepsIn(ms / 1000), `${ms} ms`).toBe(1);
  });

  it('is as many as keep each no longer than a step, for a longer frame', () => {
    expect(stepsIn(1 / 30)).toBe(2);
    expect(stepsIn(1 / 20)).toBe(3);
    for (let ms = 1; ms <= 50; ms += 0.5) expect(ms / 1000 / stepsIn(ms / 1000), `${ms} ms`).toBeLessThan(STEP * 1.1);
  });
});
