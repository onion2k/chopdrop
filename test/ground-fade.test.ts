/** The far ground keeps its picture: the renderer's shader for a textured group, with its fade to the flat colour taken out. */
import { TEXTURE_SPLICES } from 'artshape-render/game/texture';
import { describe, expect, it } from 'vitest';
import { FADE, keepGroundPicture } from '../src/ground-fade';

describe('the ground’s picture', () => {
  it('is faded out by the renderer as it was read to be, and not once that is taken out, however often it is', () => {
    // a renderer that has changed this has perhaps given the game a way to ask for it, and then this is not needed
    expect(TEXTURE_SPLICES.albedo.to.split(FADE).length - 1).toBe(1);
    keepGroundPicture();
    expect(TEXTURE_SPLICES.albedo.to).not.toContain('smoothstep');
    expect(TEXTURE_SPLICES.albedo.to).toContain('let groundFade = (1.0) * select(0.0, 1.0, in.tex.x > 0.5);');
    keepGroundPicture();
    expect(TEXTURE_SPLICES.albedo.to).toContain('let groundFade = (1.0) * select(0.0, 1.0, in.tex.x > 0.5);');
  });
});
