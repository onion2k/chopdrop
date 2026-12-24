/** The helicopter's own shadow: that all of it is in the picture its shadow is had from, whichever way the light comes and however it is tilted. */
import type { Mesh } from 'artshape-render/mesh/types';
import { describe, expect, it } from 'vitest';
import { CAST, castAlong } from '../src/heli-cast';
import { CASTS, HELICOPTER_GROUPS, TOLD, drawHelicopter, helicopterGroups, tellOfHelicopter } from '../src/heli-draw';
import { HELICOPTER } from '../src/helicopter';
import { EGG, ROTOR_SHADE_WGSL } from '../src/matter/rotor-shade';
import { pose } from './scene-drawn';

const names: string[] = [],
  meshes: Mesh[] = [],
  pools: Float32Array[] = [],
  counts: number[] = [],
  casting: boolean[] = [];
helicopterGroups((name, mesh, paint, matrices = new Float32Array(16), count = 1) => {
  names.push(name);
  meshes.push(mesh);
  pools.push(matrices);
  counts.push(count);
  casting.push(paint.shadow !== false);
});

type V3 = [number, number, number];
const unit = (v: V3): V3 => v.map((x) => x / Math.hypot(...v)) as V3;
/** Where `m` puts a place: the renderer's matrices have a column after another. */
const put = (m: Float32Array, [x, y, z]: V3, at = 0): V3 =>
  [0, 1, 2].map((k) => m[at + k] * x + m[at + 4 + k] * y + m[at + 8 + k] * z + m[at + 12 + k]) as V3;

const SUNS: V3[] = ([[0.3, 0.2, 0.93], [0.9, -0.4, 0.06], [-0.6, 0.7, 0.4], [0, 0, 1], [1e-5, 0, 1], [0, -1, 0.3]] as V3[]).map(unit); // prettier-ignore
const POSES = [{}, { yaw: 2.1, pitch: 0.3, roll: -0.5, rotorSpeed: 0 }, { yaw: -1, pitch: -0.2, roll: 0.7, rotor: 1 }];

const told = new Float32Array(TOLD),
  m = new Float32Array(16);
/** The matrix of its picture, as it stands in `over` and with the light from `sun`. */
function cast(over: Parameters<typeof pose>[0], sun: V3): Float32Array {
  const at = pose(over);
  drawHelicopter(pools, counts, at);
  tellOfHelicopter(told, pools[0], at, 0, 0);
  castAlong(m, told, sun);
  return m;
}

describe('the helicopter’s shadow', () => {
  it('is the whole machine’s: every part of it is in the picture, and the blades alone are left to the light', () => {
    expect(CASTS.map((k) => names[k])).toEqual(names.filter((n) => n !== 'blades'));
    expect(names).toHaveLength(HELICOPTER_GROUPS);
  });

  it('is in no other: with a second in the sun’s own map it would have two edges', () => {
    expect(casting).toEqual(names.map(() => false));
  });

  it.each(POSES)('has nothing of the machine outside its picture, however it is lit, tilted by %o', (over) => {
    for (const sun of SUNS) {
      const view = cast(over, sun);
      let out = 0;
      for (const k of CASTS)
        for (let i = 0; i < counts[k]; i++) {
          const { positions: p } = meshes[k];
          for (let v = 0; v < p.length; v += 9) {
            const [x, y, z] = put(view, put(pools[k], [p[v], p[v + 1], p[v + 2]], i * 16));
            out = Math.max(out, Math.hypot(x, y, z * 2 - 1));
          }
        }
      // and a little to spare, so that the edge of the picture is always empty
      expect(out, sun.join()).toBeLessThan(0.985);
      expect(out).toBeGreaterThan(0.9);
    }
  });

  it('is as big one way as the other, and what is nearer the sun is nearer in it', () => {
    for (const sun of SUNS) {
      const view = cast({ yaw: 0.6 }, sun);
      const at = put(view, [10, -20, 6]);
      const by = (d: V3): V3 => put(view, [10 + d[0], -20 + d[1], 6 + d[2]]).map((v, k) => v - at[k]) as V3;
      const near = by(sun);
      expect(near[0]).toBeCloseTo(0, 4);
      expect(near[1]).toBeCloseTo(0, 4);
      expect(near[2]).toBeCloseTo(-1 / (2 * CAST.round), 4);
      for (const d of [unit([1, 2, 3]), unit([-3, 1, 0.2])]) {
        const [x, y, z] = by(d);
        expect(Math.hypot(x, y, z * 2) * CAST.round).toBeCloseTo(1, 3);
      }
    }
  });

  it('is of a fine enough picture that a skid is several texels through', () => {
    expect((2 * CAST.round) / CAST.side).toBeLessThan(0.011);
  });

  it('is read by pixels alone: a corner that asks for the helicopter’s shade has its hull as an egg, or the scene would wait for the picture', () => {
    const from = (name: string) => {
      const at = ROTOR_SHADE_WGSL.indexOf(`fn ${name}(`);
      return ROTOR_SHADE_WGSL.slice(at, ROTOR_SHADE_WGSL.indexOf('\n}', at));
    };
    for (const name of ['mtCraft', 'mtRotor', 'mtUnderneath', 'mtNear']) {
      expect(from(name).length, name).toBeGreaterThan(40);
      expect(from(name), name).not.toMatch(/textureSample|heliCast|grainAt|mtCast|mtPlace/);
    }
    // and the egg is the hull's: every corner of the skin that is on it is by the face of it
    const { positions: p } = meshes[0];
    let [near, far] = [9, 0];
    for (let v = 0; v < p.length; v += 3) {
      if (p[v] < -1.2 || p[v + 2] > 2.35) continue;
      const by = Math.hypot(
        ...[p[v], p[v + 1], p[v + 2] - HELICOPTER.size.mastTop].map((q, k) => (q - EGG.at[k]) / EGG.half[k]),
      );
      [near, far] = [Math.min(near, by), Math.max(far, by)];
    }
    expect(near).toBeGreaterThan(0.75);
    expect(far).toBeLessThan(1.25);
  });

  it('makes nothing as it is told where it is', () => {
    const was = globalThis.Float32Array;
    let news = 0;
    globalThis.Float32Array = new Proxy(was, {
      construct: (t, args: unknown[]) => (news++, Reflect.construct(t, args) as Float32Array),
    });
    try {
      for (let k = 0; k < 50; k++) castAlong(m, told, SUNS[k % SUNS.length]);
    } finally {
      globalThis.Float32Array = was;
    }
    expect(news).toBe(0);
  });
});
