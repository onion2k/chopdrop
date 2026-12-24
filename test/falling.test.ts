/**
 * The rain, headless: that each drop goes a frame's way in a frame, however long the game has gone on; that it stands in the world and is flown through; and that a stroke of
 * lightning goes from the cloud to the ground.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DROPS,
  FALLING_WGSL,
  Falling,
  LENGTHS,
  MOST_DROPS,
  TOLD,
  fallenBy,
  strokeOf,
  type Struck,
} from '../src/falling';
import { SPELLS, WEATHERS, makeWeather, weatherAt } from '../src/weather';

const STRIDE = 4;
/** How far, in metres, what is in a box of `wide` has moved, that is so much of the box on: the short way round it. */
const moved = (was: number, now: number, wide: number) => {
  const by = now - was;
  return (by - Math.round(by)) * wide;
};
const fallen = (t: number, slant: number, eye: readonly number[] = [0, 0, 0]) =>
  fallenBy(new Float32Array(DROPS.length * STRIDE), 0, t, slant, eye);

describe('what it is drawn with', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is waited for to the last though one of it is refused', async () => {
    vi.stubGlobal('GPUBufferUsage', { UNIFORM: 1, COPY_DST: 2, VERTEX: 4 });
    vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2 });
    const [made, thing] = [[] as string[], () => ({})];
    const device = {
      createBuffer: thing,
      createBindGroupLayout: thing,
      createSampler: thing,
      createPipelineLayout: thing,
      createShaderModule: thing,
      createRenderPipelineAsync: ({ label }: { label: string }) =>
        label === 'falling'
          ? Promise.reject(new Error('the driver would not have it'))
          : new Promise((after) => setTimeout(() => (made.push(label), after({})), 20)),
    };
    const falling = new Falling(device as unknown as GPUDevice, 'bgra8unorm');
    await expect(falling.prepare()).rejects.toThrow('the driver would not have it');
    expect(made).toEqual(['thrown', 'bolt']);
  });
});

describe('the rain', () => {
  it('goes a frame’s way in a frame, a third of a metre in a storm, at two minutes, at ten and after two hours', () => {
    // each was thrown up to eighty metres sideways a frame while it was placed by the wind of the moment times the clock
    for (const slant of [WEATHERS.rain.slant, WEATHERS.storm.slant])
      for (const from of [5, 120, 600, 7200, 36000]) {
        let [least, most] = [Infinity, 0];
        let was = fallen(from, slant);
        for (let k = 1; k <= 600; k++) {
          const now = fallen(from + k / 60, slant);
          DROPS.forEach(({ box }, n) => {
            const o = n * STRIDE;
            const by = [0, 1, 2].map((c) => moved(was[o + c], now[o + c], box));
            const far = Math.hypot(...by);
            least = Math.min(least, far);
            most = Math.max(most, far);
            expect(by[2]).toBeLessThan(0);
          });
          was = now;
        }
        expect(most, `${from} s`).toBeLessThan(0.5);
        expect(least, `${from} s`).toBeGreaterThan(0.1);
      }
  });

  it('is carried on with no jump as a storm gets up, blows and goes', () => {
    const { at, lasts } = SPELLS.each[1];
    const w = makeWeather();
    for (const round of [0, 1]) {
      let was = null as Float32Array | null;
      for (let t = round * SPELLS.round + at; t < round * SPELLS.round + at + lasts; t += 1 / 60) {
        const { rain, slant } = weatherAt(t, w);
        const now = rain > 0 ? fallen(t, slant) : null;
        if (was && now)
          for (let c = 0; c < 3; c++) {
            const by = Math.abs(moved(was[c], now[c], DROPS[0].box));
            if (by > 0.5) expect.fail(`${by} m at ${t}`);
          }
        was = now;
      }
    }
  });

  it('stands in the world and is flown through: as the eye goes one way the drops go the other by as much', () => {
    const [here, there] = [fallen(300, 1.2, [10, 20, 30]), fallen(300, 1.2, [10.4, 19.7, 30.1])];
    DROPS.forEach(({ box }, n) => {
      const by = [0, 1, 2].map((c) => moved(here[n * STRIDE + c], there[n * STRIDE + c], box));
      [-0.4, 0.3, -0.1].forEach((v, c) => expect(by[c]).toBeCloseTo(v, 3));
    });
  });
});

describe('what the rain’s shader is told', () => {
  it('is put where it looks for it', () => {
    const fields = /struct Fall \{([^}]*)\}/.exec(FALLING_WGSL)![1].replace(/\/\/.*$/gm, '');
    // a size and what it has to begin at a whole number of, in floats
    const sizes: Record<string, [number, number]> = { mat4x4f: [16, 4], vec4f: [4, 4], vec3f: [3, 4], vec2f: [2, 2], f32: [1, 1] }; // prettier-ignore
    const at: Record<string, number> = {};
    let next = 0;
    for (const [, name, type, , many] of fields.matchAll(/(\w+): (?:(\w+)(?:,|$|\n)|(array)<vec4f, (\d+)>)/g)) {
      const [size, whole] = many ? [4 * +many, 4] : sizes[type];
      at[name] = Math.ceil(next / whole) * whole;
      next = at[name] + size;
    }
    const { matrix, screen, ...rest } = TOLD.at;
    expect({ matrix: at.viewProj, screen: at.size }).toEqual({ matrix, screen });
    for (const [name, k] of Object.entries(rest)) expect(at[name], name).toBe(k);
    expect(at.near_).toBe(TOLD.depths);
    expect(next).toBe(TOLD.floats);
  });

  it('gives no two drops the one place, that fall at the one pace: a quarter of them fell on top of another', () => {
    const f32 = Math.fround;
    const by = /fract\(vec4f\(n\) \* vec4f\(([^)]+)\)\)/
      .exec(FALLING_WGSL)![1]
      .split(',')
      .map((v) => f32(+v));
    const over = (v: number) => f32(v - Math.floor(v));
    const chance = (n: number) => {
      const q = by.map((v) => over(f32(n * v)));
      const add = f32(q[0] * f32(q[3] + f32(33.33)) + q[1] * f32(q[2] + f32(33.33)) + q[2] * f32(q[0] + f32(33.33)) + q[3] * f32(q[1] + f32(33.33))); // prettier-ignore
      const [x, y, z, w] = q.map((v) => f32(v + add));
      return [over(f32(f32(x + y) * z)), over(f32(f32(x + z) * y)), over(f32(f32(y + z) * w))];
    };
    // the far ones, in squares of the box a third of a metre wide, by the pace they fall at
    const [box, near] = [DROPS[DROPS.length - 1].box, 14000];
    const kinds = DROPS.length / 2;
    const seen = new Map<string, number>();
    let doubled = 0;
    for (let i = near; i < MOST_DROPS; i++) {
      const at = [i % kinds, ...chance(i + 1).map((v) => Math.floor((v * box) / 0.33))].join(' ');
      if (seen.has(at)) doubled++;
      seen.set(at, i);
    }
    expect(doubled).toBeLessThan(25);
  });
});

describe('a stroke of lightning', () => {
  const struck = (n: number): Struck =>
    strokeOf(n, { lengths: new Float32Array(LENGTHS * 8), thick: new Float32Array(LENGTHS), x: 0, y: 0 });

  it('goes from the cloud to the ground in one unbroken way, over a kilometre off or near it, with branches that go nowhere', () => {
    for (let n = 0; n < 40; n++) {
      const { lengths, thick, x, y } = struck(n);
      const off = Math.hypot(x, y);
      expect(off).toBeGreaterThan(850);
      expect(off).toBeLessThan(3000);
      const trunk = [...thick].filter((v) => v === 1).length;
      expect(lengths[2]).toBeGreaterThan(600);
      expect(lengths[(trunk - 1) * 8 + 6]).toBeCloseTo(0, 3);
      for (let k = 1; k < trunk; k++)
        for (let c = 0; c < 3; c++) expect(lengths[k * 8 + c]).toBe(lengths[(k - 1) * 8 + 4 + c]);
      for (let k = trunk; k < LENGTHS; k++) {
        expect(thick[k]).toBeLessThan(0.5);
        expect(lengths[k * 8 + 6]).toBeGreaterThan(20);
      }
      expect([...lengths, ...thick].every(Number.isFinite)).toBe(true);
    }
  });

  it('is the same for the same one and another for the next', () => {
    expect(struck(7)).toEqual(struck(7));
    expect(struck(7).lengths).not.toEqual(struck(8).lengths);
  });
});
