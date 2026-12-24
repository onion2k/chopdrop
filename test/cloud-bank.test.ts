/** The clouds as they are drawn: what they are shaped like, how many frames there are in each place of the picture of them, and how that lies on a screen that has been turned. */
import { describe, expect, it } from 'vitest';
import { AT_ONCE, CLOUDS_WGSL, CloudBank, SETTLED, onItsSide, partOf } from '../src/cloud-bank';
import { CLOUD, CLOUD_PICTURE } from '../src/matter/clouds';
import { clouded } from '../src/matter/sky';
import { SKY_WGSL } from 'artshape-render/game/sky';
import { FOOT, SAG, deepAt, toldAt, wordsOf, worked } from './cloud-sums';

/** Lumps as the block of them has: between two, the middling one, and the middle of one. */
const LUMPS = [0.2, 0.46, 0.7];
/** Where the lowest of a cloud is, in metres over the middling floor, or nothing where there is none. */
const floorOf = (much: number, off: number, lump: number): number | null => {
  for (let up = FOOT * CLOUD.tall; up < CLOUD.tall; up += 2) if (deepAt(up, much, off, lump) > 0) return up;
  return null;
};

describe('a cloud', () => {
  it('stands over every place that it shades', () => {
    let shaded = 0;
    for (let x = -1700; x <= 1700; x += 85)
      for (let y = -1700; y <= 1700; y += 85) {
        // the land reads the picture of them with more of its detail than they are heaped by
        if (toldAt(x, y, 2)[0] < CLOUD.from + CLOUD.over / 2) continue;
        shaded++;
        const [much, off] = toldAt(x, y, 3.4);
        let deepest = -Infinity;
        for (let up = -60; up < CLOUD.tall; up += 20)
          deepest = Math.max(deepest, deepAt(up, much, off, 0.46, { x, y }));
        expect(deepest, `${x} ${y}`).toBeGreaterThan(0);
      }
    // and there are some, but the island lies in the sun
    expect(shaded / 41 ** 2).toBeGreaterThan(0.08);
    expect(shaded / 41 ** 2).toBeLessThan(0.35);
  });

  it('has its floor near the one height that all of them have, and not on it as if it were cut by a ruler', () => {
    const floors: number[] = [];
    for (const much of [0.6, 0.66, 0.72])
      for (const off of [-0.3, 0, 0.3])
        for (const lump of LUMPS) {
          const floor = floorOf(much, off, lump);
          if (floor !== null) floors.push(floor);
        }
    const [least, most] = [Math.min(...floors), Math.max(...floors)];
    expect(most - least).toBeGreaterThan(90);
    expect(most - least).toBeLessThan(260);
    // the one cloud is lumped underneath, by a good deal less than it is over
    expect(floorOf(0.66, 0, 0.2)! - floorOf(0.66, 0, 0.7)!).toBeGreaterThan(8);
    // and it bellies: its middle hangs lower than its edge
    expect(floorOf(0.6, 0, 0.46)! - floorOf(0.75, 0, 0.46)!).toBeGreaterThan(8);
  });

  it('leans in as it goes up, as a heap does, and is no wall', () => {
    /** How much of a cloud there has to be for there to be any so far up it, which is how far in from its edge that is. */
    const needed = (share: number) => {
      let much = 0.3;
      while (deepAt(share * CLOUD.tall, much, 0, 0.46) <= 0) much += 0.001;
      return much;
    };
    expect(needed(0.35) - needed(0.06)).toBeGreaterThan(0.085);
    expect(needed(0.7) - needed(0.35)).toBeGreaterThan(0.085);
  });

  it('is never cut off by the height it is looked for from, or up to', () => {
    for (const off of [-0.6, -0.3, 0, 0.3, 0.6])
      for (const lump of LUMPS) {
        expect(deepAt(FOOT * CLOUD.tall, 0.8, off, lump), `under it, ${off} ${lump}`).toBeLessThan(0);
        expect(deepAt((1 + SAG) * CLOUD.tall, 0.8, off, lump), `over it, ${off} ${lump}`).toBeLessThan(0);
      }
  });

  it('is told as close by from under its floor, or a low ray would leap in past the skin of it', () => {
    const clear = Number(/const CLEAR: f32 = ([-\d.]+);/.exec(CLOUDS_WGSL)![1]);
    for (let up = FOOT * CLOUD.tall; up < 60; up += 5) expect(deepAt(up, 0.7, 0, 0.46)).toBeGreaterThanOrEqual(clear);
    // out in the open it is not, and is gone over the faster
    expect(deepAt(200, 0.3, 0, 0.46)).toBeLessThan(clear - 0.2);
  });
});

describe('the picture of the clouds', () => {
  it('is all of the first frame, and then the frames so far in equal parts, until there are enough of them', () => {
    let shares: number[] = [];
    for (let n = 1; n <= SETTLED; n++) {
      const part = partOf(n);
      shares = [...shares.map((s) => s * (1 - part)), part];
      for (const s of shares) expect(s).toBeCloseTo(1 / n, 9);
    }
    // from there on what is old goes a little each frame, and what goes by is not smeared over more than it takes to be smooth
    expect(partOf(SETTLED + 100)).toBe(1 / SETTLED);
    expect(SETTLED).toBeGreaterThanOrEqual(6);
    expect(SETTLED).toBeLessThanOrEqual(12);
  });

  it('keeps nothing that is no number, and nothing of a place the last picture did not have', () => {
    expect(CLOUDS_WGSL).toMatch(/let had = on\.w > 0\.0 && all\(uv >= vec2f\(0\.0\)\) && all\(uv <= vec2f\(1\.0\)\);/);
    expect(CLOUDS_WGSL).toMatch(
      /if \(!had \|\| !\(was\.a >= 0\.0 && was\.a <= 1\.0\)\) \{\s*was = vec4f\(0\.0\); part = 1\.0; times = \d+;/,
    );
  });

  it('goes through a place that has just come in over its edge many times at once, and counts each time after for one more', () => {
    // the shader's own lines, along the one way it is going
    const part = worked(
      `${wordsOf('let went = uv - here;', '    }\n  }')
        .replace(/vec2f\(([^)]*)\)/g, '$1')
        .replace('min(left.x, left.y)', 'left')} return part;`,
      'uv, here, went, part',
    ) as unknown as (uv: number, here: number, went: number, part: number) => number;
    for (const step of [0.004, 0.011, -0.02]) {
      // a place that was a third of a step in when it was first seen, and has gone on by one each frame since
      const seen = (n: number) => (step > 0 ? step * (n + 0.33) : 1 + step * (n + 0.33));
      let shares = Array.from({ length: AT_ONCE }, () => 1 / AT_ONCE);
      for (let n = 1; n < 40; n++) {
        const now = part(seen(n - 1), seen(n), -step, 1 / SETTLED);
        shares = [...shares.map((s) => s * (1 - now)), now];
        expect(now, `frame ${n}`).toBeCloseTo(Math.max(1 / (AT_ONCE + n), 1 / SETTLED), 9);
        if (AT_ONCE + n <= SETTLED) for (const s of shares) expect(s).toBeCloseTo(shares[0], 9);
      }
    }
    // a picture that stands still has all its frames in it right up to its edge
    expect(part(0.001, 0.001, 0, 1 / SETTLED)).toBe(1 / SETTLED);
    expect(AT_ONCE).toBeGreaterThanOrEqual(4);
    expect(AT_ONCE).toBeLessThan(SETTLED);
  });
});

describe('a screen that is turned after the picture was made for it', () => {
  // a lens at 3, 1, 40 that looks along a level, a little rolled, through a screen taller than it is wide
  const way = new Float32Array([0.21, 0.92, -0.31, -0.3, 1.74, -0.16, -0.95, -0.95, -0.09, 1.31, 0.08, 0.08, -1.1, -56, 1, 2]); // prettier-ignore
  const placeOf = (m: Float32Array, p: readonly number[]): [number, number] => {
    const [x, y, w] = [0, 1, 3].map((r) => m[r] * p[0] + m[r + 4] * p[1] + m[r + 8] * p[2] + m[r + 12]);
    return [(x / w) * 0.5 + 0.5, 0.5 - (y / w) * 0.5];
  };

  it('has it laid on its side: what is across the screen is down the picture, and what is down it across', () => {
    const laid = onItsSide(new Float32Array(16), way);
    for (const p of [
      [-50, -300, 900],
      [120, -700, 850],
      [-400, -90, 1000],
    ]) {
      const [across, down] = placeOf(way, p);
      const [u, v] = placeOf(laid, p);
      expect(u).toBeCloseTo(down, 4);
      expect(v).toBeCloseTo(across, 4);
    }
    // and laid so twice it is as it was
    expect([...onItsSide(new Float32Array(16), laid)]).toEqual([...way]);
  });

  it('is told so by the bank and by the sky from the same two sizes, whichever way it was held when it was made', () => {
    const texture = { createView: () => ({}) };
    const device = { createTexture: () => texture, createBuffer: () => ({}) } as unknown as GPUDevice;
    const usage = { TEXTURE_BINDING: 4, RENDER_ATTACHMENT: 16, COPY_SRC: 1, COPY_DST: 2, STORAGE_BINDING: 8, UNIFORM: 64 }; // prettier-ignore
    Object.assign(globalThis, { GPUTextureUsage: usage, GPUBufferUsage: usage });
    const asked = /select\(uv, uv\.yx, (\(sky\.size\.y > sky\.size\.x\) != \(whole\.y > whole\.x\))\)/.exec(clouded(SKY_WGSL)); // prettier-ignore
    expect(asked).not.toBeNull();
    const { long, short } = CLOUD_PICTURE;
    for (const upright of [true, false]) {
      const bank = new CloudBank(device, upright);
      const whole = upright ? { x: short, y: long } : { x: long, y: short };
      for (const [x, y] of [
        [281, 608],
        [608, 281],
        [500, 500],
        [500, 501],
        [501, 500],
        [1, 600],
      ]) {
        bank.lay(x, y);
        expect(bank.turned, `${x} by ${y}, made ${upright ? 'upright' : 'on its side'}`).toBe(y > x !== whole.y > whole.x); // prettier-ignore
      }
    }
  });
});
