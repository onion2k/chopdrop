/** What may be on the screen: never a thing left out that is on it, or whose shadow is, and little let in that is not. */
import { describe, expect, it } from 'vitest';
import { View } from '../src/view';

const level = { eye: [10, 20, 30], toward: [10, 120, 30], half: 0.6 };
const noon = [0, 0, 1];

describe('what is in view', () => {
  it('is what is ahead within the angle, and not what is behind or well aside', () => {
    const view = new View();
    view.look(level, noon);
    expect(view.sees(10, 70, 30, 1)).toBe(true);
    expect(view.sees(10 + 50 * Math.tan(0.59), 70, 30, 0)).toBe(true);
    expect(view.sees(10 + 50 * Math.tan(0.62), 70, 30, 0)).toBe(false);
    expect(view.sees(10, -30, 30, 1)).toBe(false);
    expect(view.distance(13, 24, 30)).toBe(5);
  });

  it('is a thing any of which is, however little, and one the camera is inside of', () => {
    const view = new View();
    view.look(level, noon);
    expect(view.sees(10 + 50 * Math.tan(0.62), 70, 30, 3)).toBe(true);
    expect(view.sees(10, 18, 30, 4)).toBe(true);
  });

  it('leaves out nothing that a point of is on the screen, tried all round with a camera that looks every way', () => {
    const view = new View();
    let left = 0;
    for (let k = 0; k < 4000; k++) {
      // a spread of numbers that is the same every run
      const u = (n: number) => ((k + 1) * n) % 1;
      const yaw = u(0.618034) * 6.283,
        pitch = (u(0.754878) - 0.5) * 2.4,
        half = 0.3 + u(0.56984) * 0.6;
      const way = [Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch)];
      view.look({ eye: [0, 0, 0], toward: way.map((c) => c * 9), half }, noon);
      const x = (u(0.438579) - 0.5) * 200,
        y = (u(0.324718) - 0.5) * 200,
        z = (u(0.819173) - 0.5) * 80,
        reach = u(0.671044) * 12;
      // a point of the ball about it that leans most toward where the camera looks
      const far = Math.hypot(x, y, z);
      const along = x * way[0] + y * way[1] + z * way[2];
      const out = Math.acos(along / far) - Math.asin(Math.min(1, reach / far));
      if (out < half - 1e-6) expect(view.sees(x, y, z, reach), `${k}`).toBe(true);
      else if (!view.sees(x, y, z, reach)) left++;
    }
    expect(left).toBeGreaterThan(1500);
  });

  it('has what stands behind the camera and throws its shadow into the picture, and not what throws it the other way', () => {
    const view = new View();
    // a low sun behind the camera, and then before it
    const low = Math.sin(0.35),
      flat = Math.cos(0.35);
    view.look({ eye: [0, 0, 12], toward: [0, 50, 6], half: 0.6 }, [0, -flat, low]);
    expect(view.sees(0, -14, 14, 3)).toBe(false);
    expect(view.shades(0, -14, 14, 3, 14)).toBe(true);
    view.look({ eye: [0, 0, 12], toward: [0, 50, 6], half: 0.6 }, [0, flat, low]);
    expect(view.shades(0, -30, 14, 3, 14)).toBe(false);
  });

  it('is never at a loss for a sun that has set, or a camera that looks at itself', () => {
    const view = new View();
    view.look({ eye: [0, 0, 0], toward: [0, 0, 0], half: 2 }, [1, 0, -0.2]);
    expect(view.sees(1, 1, 1, 0)).toBe(true);
    expect(view.shades(1, 1, 1, 0, 10)).toBe(true);
  });
});
