/** The surf far off: the two lines of the renderer's shader that made it flicker over deep water, put right as the shader is handed to the device. */
import { clearSource } from 'artshape-render/game/shaders';
import { describe, expect, it } from 'vitest';
import { SHORE } from '../src/clear-water';
import { WAS, steadyFoam } from '../src/far-foam';

describe('the surf far off', () => {
  it('finds in the renderer’s shader the lines it puts right, each once, with shadows and without', () => {
    // a renderer that has changed these has perhaps put them right itself, and then this is not needed
    for (const shadows of [true, false])
      for (const line of Object.values(WAS)) expect(clearSource(shadows).split(line).length - 1, line).toBe(1);
  });

  it('eases a line of surf by a pixel as the shore field counts it and by no more than four of its metres, and the foam of thin water by its depth and no pixel', () => {
    for (const shadows of [true, false]) {
      const code = steadyFoam(clearSource(shadows), SHORE.scale);
      // a pixel far out at a graze is hundreds of metres long, and eased by all of that the surf reached the horizon
      expect(code).toContain(`max(width * cw.foamOpt.x, min(4.0, perPixel * 0.75 * ${SHORE.scale}))`);
      const thin = code.split('\n').find((l) => l.includes('let thin ='))!;
      expect(thin).not.toMatch(/\bsoft\b|perPixel/);
      // and the thin water's foam comes in where the surf leaves off, from none in it to all of it past it, and not at a line
      expect(thin).toContain('* smoothstep(to2, to2 + width, shore)');
      expect(thin).not.toMatch(/\bstep\(/);
      for (const line of Object.values(WAS)) expect(code).not.toContain(line);
    }
  });
});
