/** The shaft of light over the pad that is wanted, written after the smoke in the renderer's one list of sprites. */
import { SPRITE_CAPACITY, SPRITE_STRIDE } from 'artshape-render/game/particles';
import { describe, expect, it } from 'vitest';
import { FIRES } from '../src/arena';
import { Column } from '../src/column';
import { lightAt, makeLight } from '../src/day';
import smoke from '../src/matter/smoke?raw';
import { LIGHT, SHAFT, shaft } from '../src/props/shaft';

const at = { x: 10, y: 20, z: 30, lit: true };
/** An eye a good way off. */
const FAR = [500, 20, 60] as const;

describe('the shaft', () => {
  it('writes its own puffs and none of what is before or after them', () => {
    const data = new Float32Array((20 + SHAFT.puffs) * SPRITE_STRIDE).fill(7);
    const n = shaft(data, 10, at, 1.5, 0.8, FAR);
    expect(n).toBe(10 + SHAFT.puffs);
    expect(data.subarray(0, 10 * SPRITE_STRIDE).every((v) => v === 7)).toBe(true);
    expect(data.subarray(n * SPRITE_STRIDE).every((v) => v === 7)).toBe(true);
    for (let k = 10; k < n; k++) {
      const o = k * SPRITE_STRIDE;
      expect([data[o], data[o + 1]]).toEqual([10, 20]);
      expect(data[o + 2]).toBeGreaterThanOrEqual(30);
      expect(data[o + 2]).toBeLessThanOrEqual(30 + SHAFT.height);
      expect(data[o + 7]).toBeGreaterThanOrEqual(LIGHT);
      expect(data[o + 7]).toBeLessThan(LIGHT + 1);
    }
  });

  it('writes nothing where nothing is wanted', () => {
    const data = new Float32Array(SHAFT.puffs * SPRITE_STRIDE).fill(7);
    expect(shaft(data, 0, { ...at, lit: false }, 1, 1, FAR)).toBe(0);
    expect(data.every((v) => v === 7)).toBe(true);
  });

  it('is light in the air by night and not a post: dimmer than by day, the more so the higher, and it hides little of what is behind it', () => {
    const [day, dusk, night] = [10.5, 21, 23].map((hour) => {
      const data = new Float32Array(SHAFT.puffs * SPRITE_STRIDE);
      shaft(data, 0, at, 0, lightAt(hour, makeLight()).air[1], FAR);
      return data;
    });
    const red = (of: Float32Array, k: number) => of[k * SPRITE_STRIDE + 4];
    const share = (k: number) => red(night, k) / red(day, k);
    expect(share(0)).toBeLessThan(0.35);
    expect(share(SHAFT.puffs - 1)).toBeLessThan(share(0) * 0.75);
    // and most of the way there by dusk, when it is not yet dark
    expect(red(dusk, 0) / red(day, 0)).toBeLessThan(0.55);
    // what a puff hides is the shader's to say, by how bright it is: all it did by day, wherever it is up it, and next to nothing by night
    const [, least, from, to] = /cover = mix\((0\.\d+), 1\.0, smoothstep\(([\d.]+), ([\d.]+), in\.colour\.r\)\)/
      .exec(smoke)!
      .map(Number);
    expect(least).toBeLessThan(0.2);
    for (let k = 0; k < SHAFT.puffs; k++) {
      expect(red(day, k)).toBeGreaterThan(to);
      expect(red(night, k)).toBeLessThan(from + 0.15);
    }
  });

  it('thins out as it is come to, when the pad under it can be seen for itself, and never goes', () => {
    const thick = (off: number) => {
      const data = new Float32Array(SHAFT.puffs * SPRITE_STRIDE);
      shaft(data, 0, at, 0, 1, [at.x - off, at.y, at.z + 20]);
      return data[(SHAFT.puffs >> 1) * SPRITE_STRIDE + 7] - LIGHT;
    };
    expect(thick(300)).toBeCloseTo(SHAFT.alpha, 5);
    expect(thick(500)).toBeCloseTo(SHAFT.alpha, 5);
    const all = [200, 150, 100, 60, 30].map(thick);
    all.forEach((v, k) => k > 0 && expect(v).toBeLessThanOrEqual(all[k - 1]));
    expect(thick(60)).toBeLessThan(SHAFT.alpha * 0.45);
    expect(thick(10)).toBeGreaterThan(SHAFT.alpha * 0.2);
  });

  it('fits in the renderer’s sprites beside three fires’ smoke', () => {
    const spare = SHAFT.puffs;
    const column = new Column(FIRES, spare);
    expect(column.data.length / SPRITE_STRIDE).toBeLessThanOrEqual(SPRITE_CAPACITY);
  });

  it('is told from the smoke by the shader that draws them both', () => {
    // the shader has the number written in it: what is over a half less than it is light, and that much is taken off
    expect(smoke).toContain(`s.alpha > ${LIGHT - 0.5}`);
    expect(smoke).toContain(`in.alpha - ${LIGHT}.0`);
  });
});
