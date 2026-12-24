/** The scene's shaders told how far apart the screen's pixels are, and not their own. */
import { describe, expect, it } from 'vitest';
import { finer } from '../src/matter/finer';

const bare = (code: string) => finer(`struct Ours { a: f32 };${code}`).replace('struct Ours { a: f32 };', '');

describe('a shader judging by its pixels', () => {
  it('is told of the screen’s, wherever it asks', () => {
    expect(bare('let w = dpdx(p.xy);')).toBe('let w = (dpdx(p.xy) * ours.fine);');
    expect(bare('let w = a / fwidth(n);')).toBe('let w = a / (fwidth(n) * ours.fine);');
    expect(bare('let n = -cross(dpdx(w), dpdy(w));')).toBe(
      'let n = -cross((dpdx(w) * ours.fine), (dpdy(w) * ours.fine));',
    );
    expect(bare('let c = textureSample(t, s, uv, layer).a;')).toBe(
      'let c = textureSampleBias(t, s, uv, layer, ours.finer).a;',
    );
  });

  it('is told of it in what one call hands another, and through all the brackets there are', () => {
    expect(bare('textureSample(t, s, (p + dpdx(p)) * f(1.0), i32(k))')).toBe(
      'textureSampleBias(t, s, (p + (dpdx(p) * ours.fine)) * f(1.0), i32(k), ours.finer)',
    );
  });

  it('is left alone where it reads at a level it worked out, or by slopes it was handed', () => {
    const code = 'textureSampleLevel(t, s, p, 0.0) + textureSampleGrad(t, s, p, dx, dy) + mydpdx(p)';
    expect(finer(code)).toBe(code);
  });

  it('has our numbers to read it from, said once, after what a shader has to say first', () => {
    const made = finer('diagnostic(off, derivative_uniformity);\nfn f() { let a = dpdx(p); }');
    expect(made).toMatch(/^diagnostic\(off, derivative_uniformity\);\s*struct Ours/);
    expect(finer(made).match(/struct Ours/g)).toHaveLength(1);
  });

  it('is not half read', () => {
    expect(() => finer('let a = dpdx(p;')).toThrow('never closed');
  });
});
