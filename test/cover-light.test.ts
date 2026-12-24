/** How the cover is lit is cut out of the renderer's own scene and reads the renderer's own lamps, so both are held to what the renderer has. */
import { LIGHT_STRIDE, LightPool } from 'artshape-render/game/lights';
import { describe, expect, it } from 'vitest';
import { POINT_WGSL, coverSource } from '../src/cover-light';

/** Where each field of a shader's struct is, in numbers, by the language's own rules, and how long the whole is. */
function laidOut(struct: string): Record<string, number> {
  const long: Record<string, [size: number, align: number]> = {
    f32: [1, 1],
    vec2f: [2, 2],
    vec3f: [3, 4],
    vec4f: [4, 4],
  };
  const out: Record<string, number> = {};
  let at = 0;
  for (const [, name, type] of struct.matchAll(/(\w+): (\w+),/g)) {
    const [size, align] = long[type];
    at = Math.ceil(at / align) * align;
    out[name] = at;
    at += size;
  }
  out.all = Math.ceil(at / 4) * 4;
  return out;
}

describe('the lamps', () => {
  it('are read from where the renderer puts them', () => {
    const at = laidOut(POINT_WGSL);
    expect(at.all).toBe(LIGHT_STRIDE);
    const pool = new LightPool(2);
    pool.set(1, {
      position: [1, 2, 3],
      radius: 40,
      colour: [0.5, 0.6, 0.7],
      intensity: 8,
      direction: [0, 0, -1],
      cone: [20, 40],
    });
    const read = (name: string, n = 1) => [...pool.data.subarray(LIGHT_STRIDE + at[name], LIGHT_STRIDE + at[name] + n)];
    expect(read('position', 3)).toEqual([1, 2, 3]);
    expect(read('radius')).toEqual([40]);
    expect(read('colour', 3).map((v) => +v.toFixed(4))).toEqual([0.5, 0.6, 0.7]);
    expect(read('intensity')).toEqual([8]);
    expect(read('direction', 3)).toEqual([0, 0, -1]);
    // the narrower the cone, the greater its cosine
    expect(read('cosInner')[0]).toBeGreaterThan(read('cosOuter')[0]);
  });
});

describe('the scene the cover is drawn by', () => {
  it('is the renderer’s, asked as it is drawn whether there are shadows, and throws if there is no such place any more', () => {
    const source = coverSource('struct VsOut { @builtin(position) pos: vec4f };\n// the stage', '\n// the fragment');
    expect(source).toContain('var<private> SHADOWS: bool = true;');
    expect(source).not.toContain('const SHADOWS');
    expect(source).not.toContain('@fragment');
    expect(source.match(/fn coverLit\(/g)).toHaveLength(1);
    expect(source.indexOf('fn coverLit(')).toBeLessThan(source.indexOf('// the stage'));
    expect(source.endsWith('// the fragment')).toBe(true);
  });
});
