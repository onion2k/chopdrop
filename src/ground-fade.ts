/**
 * The ground's picture kept however far off the ground is.
 *
 * The renderer means a ground texture for grain over a flat colour, and fades it out to that colour as its texels shrink under
 * a pixel, so that a far field is not a grey blur. Here the picture is the whole of the ground's colour, and the flat colour
 * under it is only what it is multiplied by, half the brightest there is in the quarter (`groundMap`): faded out, land seen edge
 * on came out near white, and every crest had a broken white line along it. There is no telling the renderer so yet, and so its
 * shader is put right here before it is built. The smaller pictures a texture is drawn from at a distance do what the fade was for.
 *
 * It is here until the renderer can be asked for it. The test that goes with it fails if the renderer's line is ever another.
 */
import { TEXTURE_SPLICES } from 'artshape-render/game/texture';

/** How much of the picture is left, by how many texels there are to a pixel, as the renderer has it. */
export const FADE = '1.0 - smoothstep(2.0, 6.0, groundTexels)';

/** The renderer's textured shader without its fade, for every renderer made after it. */
export function keepGroundPicture(): void {
  const albedo: { to: string } = TEXTURE_SPLICES.albedo;
  albedo.to = albedo.to.replace(FADE, '1.0');
}
