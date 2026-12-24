/** What the particles and the sprites are drawn as: that every kind the effects tell is one the shaders know, and what each does with what is behind it. */
import { DRAW_OWN_WGSL, DRAW_WGSL, SPRITE_OWN_WGSL, SPRITE_WGSL } from 'artshape-render/game/particles';
import { describe, expect, it } from 'vitest';
import { FIRES } from '../src/arena';
import { Column } from '../src/column';
import { KINDS, STANDS, smoky } from '../src/matter/smoke';
import { OURS } from '../src/ours';
import { worked } from './worked';

const particles = [DRAW_WGSL, DRAW_OWN_WGSL].map(smoky);
const sprites = [SPRITE_WGSL, SPRITE_OWN_WGSL].map(smoky);
/** The halves the shader has a kind by, since it is told as twos on the alpha. */
const half = (kind: keyof typeof KINDS) => KINDS[kind] / 2;

describe('the smoke’s shaders', () => {
  it('tell each kind from the next by the same number the effects add to it', () => {
    expect(Object.values(KINDS).map((told) => told / 2)).toEqual([0, 1, 2, 3, 4, 5]);
    for (const code of particles) {
      expect(code).toContain('let kind = floor(p.alpha * 0.5);');
      // and take it off again, so that what is drawn hides what it was told to
      expect(code).toContain('out.alpha = (p.alpha - 2.0 * kind) * near;');
      for (const kind of ['water', 'flame', 'spark', 'dust', 'leaf'] as const)
        expect(code).toContain(`mtIs(in.seed.z, ${half(kind).toFixed(1)})`);
    }
  });

  it('light the smoke, near and in the column over it, by the one rule, from where the sun is', () => {
    for (const code of [...particles, ...sprites]) {
      expect(code).toContain('fn mtSmokeLit(');
      expect(code.match(/mtSmokeLit\(puff\)/g)).toHaveLength(1);
    }
    // the build that hazes itself is told where the sun is; the plain one, which is never drawn, is not
    for (const code of [particles[1], sprites[1]]) expect(code).toContain('normalize(fog.sunDir)');
    for (const code of [particles[0], sprites[0]]) expect(code).not.toContain('fog.sunDir');
  });

  it('end softly on what is behind them, all but what is a hard thing or too small to be seen cut', () => {
    for (const code of [particles[1], sprites[1]]) {
      expect(code).toContain('var behind: texture_depth_2d;');
      expect(code).toContain('mtEdge(in.pos, in.more.x)');
      // it is brought forward by its depth alone, and stands in the picture where it did
      expect(code).toMatch(/if \(fat > 0\.0\) \{ out\.pos\.z = /);
    }
    // the build nobody draws has no depth to ask, and is bound to none
    for (const code of [particles[0], sprites[0]]) expect(code).not.toContain('texture_depth_2d');
  });

  it('let go of what is so near the eye that it would be the whole picture, before it is drawn at all', () => {
    for (const code of [...particles, ...sprites])
      expect(code).toMatch(/<= 0\.0(?:15)?\) \{ out\.pos = vec4f\(2\.0, 2\.0, 2\.0, 1\.0\); return out; \}/);
  });

  it('thin a flame out over what stands lower down at its foot, by as much as it is thinned there, and not over what is far in front of it', () => {
    const cut = worked(particles[1], 'mtCut') as (nearer: number, fat: number) => number;
    expect(cut(-20, 2)).toBe(1);
    expect(cut(0, 2)).toBeCloseTo(0.5, 6);
    for (const near of [2, 5, 9]) expect(cut(near, 2)).toBe(0);
    for (const far of [14, 40]) expect(cut(far, 2)).toBe(1);
  });

  it('draw a drop as a thread, whole along its middle and nothing by a third of the way out from it, and not as a grain', () => {
    for (const code of particles) {
      const drop = worked(code, 'mtDrop');
      expect(drop([0, 0])).toBe(1);
      expect(drop([0.33, 0])).toBeLessThan(0.32);
      expect(drop([1, 0])).toBe(0);
      expect(drop([0, 0.9])).toBeLessThan(0.2);
      expect(code).toContain('if (falls && size < 0.2) { return vec2f(mtDrop(uv)');
    }
  });

  it('are refused a renderer whose lines have moved, and say which', () => {
    expect(() => smoky(DRAW_WGSL.replace('out.alpha = p.alpha;', 'out.alpha = p.alpha * 1.0;'))).toThrow(/no line/);
    expect(() => smoky(SPRITE_WGSL.replaceAll('finite(in.colour * a)', 'finite(a * in.colour)'))).toThrow();
  });
});

describe('what stands behind a column of smoke', () => {
  const code = particles[1];
  const past = worked(code, 'mtPast');
  /** How much of what is `at` a place is seen from `eye` through the smoke of a fire at the origin that stands straight up. */
  const seen = (eye: number[], at: number[], thick = 0.8) => {
    const [low, high] = STANDS.over;
    const [foot, mid, top] = STANDS.round;
    const lengths = [
      past(eye, at, [0, 0, 0, foot], [0, 0, low, mid], 1),
      past(eye, at, [0, 0, low, mid], [0, 0, high, top], STANDS.thins),
    ] as number[];
    return Math.exp(-STANDS.hides * thick * Math.max(...lengths));
  };

  it('is next to nothing of it, seen through the middle at any height it stands to, and from either side of it alike', () => {
    for (const z of [5, 20, 45, 65])
      for (const side of [-1, 1]) expect(seen([side * 90, 0, z], [-side * 250, 0, z]), `at ${z} m`).toBeLessThan(0.05);
  });

  it('is all of it where the line of sight goes by the smoke, or over it, or ends before it', () => {
    expect(seen([90, 0, 20], [40, 0, 20])).toBe(1);
    expect(seen([90, 60, 20], [-250, 60, 20])).toBe(1);
    expect(seen([90, 0, 200], [-250, 0, 200])).toBe(1);
    expect(seen([-90, 0, 20], [-250, 0, 20]), 'and with the smoke at the back of the eye').toBe(1);
  });

  it('comes in by degrees from the edge, and none of it stops at a line', () => {
    let last = 0;
    for (let off = 0; off <= 40; off += 0.25) {
      const now = seen([90, off, 20], [-250, off, 20]);
      expect(now).toBeGreaterThanOrEqual(last - 1e-9);
      expect(now - last).toBeLessThan(0.12);
      last = now;
    }
    expect(last).toBe(1);
  });

  it('is seen by an eye in the smoke as far as there is any drawn round it, which near the eye there is not', () => {
    const within = seen([0, 0, 20], [-250, 0, 20]);
    expect(within).toBeGreaterThan(seen([60, 0, 20], [-250, 0, 20]));
    expect(within).toBeLessThanOrEqual(1);
  });

  it('is told for every fire there is, and every kind of particle is thinned by it, what is only light too', () => {
    expect(FIRES.length).toBeLessThanOrEqual(OURS.smokes);
    expect(new Column(FIRES).told).toHaveLength(4 + 4 * OURS.smokes);
    for (const shader of [particles[1], sprites[1]]) expect(shader).toContain('fn mtThrough(');
    expect(code).toContain('* mtThrough(middle, -1);');
    // a spark is added to what is behind it, and so has to be thinned where it is coloured
    expect(code).toContain('line * line * min(1.0, in.fade * 2.2) * in.alpha');
    // a puff of a column is not behind its own
    expect(sprites[1]).toMatch(/mtThrough\(world, .*i32\(i\) \/ 48/);
    // the build nobody draws is told of no fire
    for (const shader of [particles[0], sprites[0]]) expect(shader).not.toContain('ours.');
  });
});
