/** The shapes of what covers the ground: the same thing at each of the three ways it is drawn, so that none is seen to change as it is flown up to. */
import { describe, expect, it } from 'vitest';
import { PLANT_SHAPES, SHAPE, SHAPES, VERTEX, type Shape } from '../src/cover-meshes';
import { theGround } from './cover-ground';

const { shapes } = theGround();
const sizeOf = ({ first, count }: Shape) => {
  const out = { top: -Infinity, low: Infinity, round: 0 };
  for (let i = first; i < first + count; i++) {
    const o = shapes.indices[i] * VERTEX;
    const [x, y, z] = shapes.vertices.subarray(o, o + 3);
    out.top = Math.max(out.top, z);
    out.low = Math.min(out.low, z);
    out.round = Math.max(out.round, Math.hypot(x, y));
  }
  return out;
};

describe('every shape', () => {
  it.each(SHAPES.map((name) => [name]))('%s is less the further off it is, and about as large', (name) => {
    const fine = shapes.fine[SHAPE[name]];
    const [near, mid, far] = fine.map(sizeOf);
    expect(fine[0].count).toBeGreaterThan(fine[1].count);
    expect(fine[1].count).toBeGreaterThanOrEqual(fine[2].count);
    expect(fine[2].count).toBeGreaterThan(0);
    expect(fine[2].count / 3).toBeLessThanOrEqual(80);
    for (const other of [mid, far]) {
      // what lies flat may be a hand's breadth flatter
      expect(other.top).toBeGreaterThan(near.top * 0.55 - 0.02);
      expect(other.top).toBeLessThan(near.top * 1.35);
      // and of nine pebbles only the two that can still be seen are drawn from far off
      expect(other.round).toBeGreaterThan(near.round * (name === 'pebbles' ? 0.4 : 0.6));
      expect(other.round).toBeLessThan(near.round * 1.45);
    }
  });

  it('is said to be as high and as wide as its corners are', () => {
    SHAPES.forEach((_, k) => {
      const of = shapes.fine[k].map(sizeOf);
      expect(shapes.extents[k].top).toBeCloseTo(Math.max(...of.map((s) => s.top)), 5);
      expect(shapes.extents[k].round).toBeCloseTo(Math.max(...of.map((s) => s.round)), 5);
    });
  });

  it('has its foot at the ground or in it, and every corner a number', () => {
    const name = (fine: (typeof shapes.fine)[number]) => SHAPES[shapes.fine.indexOf(fine)];
    expect(shapes.vertices.every(Number.isFinite)).toBe(true);
    for (const fine of shapes.fine)
      for (const [k, f] of fine.entries())
        expect(sizeOf(f).low, `${name(fine)} ${k}`).toBeLessThan(
          // bracken is held off the ground by stalks, which are too thin to draw past a dozen metres
          name(fine) === 'bracken' && k > 0 ? 0.12 : 0.05,
        );
    expect(shapes.vertices.length % VERTEX).toBe(0);
    expect(Math.max(...shapes.indices)).toBe(shapes.vertices.length / VERTEX - 1);
  });

  it('throws a shadow no larger than itself, if it stands up', () => {
    PLANT_SHAPES.forEach((name, k) => {
      const shade = shapes.shade[k];
      expect(shade.count > 0).toBe(name !== 'creeper');
      if (!shade.count) return;
      const [lump, whole] = [sizeOf(shade), shapes.extents[k]];
      expect(lump.top).toBeLessThanOrEqual(whole.top * 1.1);
      expect(lump.round).toBeLessThanOrEqual(whole.round * 1.1);
    });
  });

  it.each(['shrub', 'bush', 'bramble'] as const)('%s throws one with light in it, seen from straight over', (name) => {
    const { first, count } = shapes.shade[SHAPE[name]];
    const at = (i: number) => shapes.vertices.subarray(shapes.indices[i] * VERTEX, shapes.indices[i] * VERTEX + 2);
    const covers = (x: number, y: number) => {
      for (let i = first; i < first + count; i += 3) {
        const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
        const side = (p: Float32Array, q: Float32Array) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
        const [u, v, w] = [side(a, b), side(b, c), side(c, a)];
        if ((u > 0 && v > 0 && w > 0) || (u < 0 && v < 0 && w < 0)) return true;
      }
      return false;
    };
    const { round } = sizeOf(shapes.shade[SHAPE[name]]);
    let [dark, all] = [0, 0];
    for (let x = -round; x < round; x += round / 20)
      for (let y = -round; y < round; y += round / 20) {
        if (Math.hypot(x, y) > round) continue;
        all++;
        if (covers(x, y)) dark++;
      }
    expect(dark / all).toBeGreaterThan(0.2);
    expect(dark / all).toBeLessThan(0.45);
  });
});
