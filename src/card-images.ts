/**
 * The card images, all SIDE across, each painted by code at load, in the order `CARD_LAYER` names them: leaves for the trees
 * (`tree-images.ts`), what grows on the ground (`undergrowth-images.ts`) and the stains on made things (`props/stains.ts`). What each channel means is in `trees/leaf-matter.ts` and `props/stains.ts`.
 */
import { CARD_LAYER, CARD_SIDE } from './card-layers';
import { stainImage } from './props/stains';
import { treeImages } from './tree-images';
import { undergrowthImage } from './undergrowth-images';

export const SIDE = CARD_SIDE;
export type Painter = (g: OffscreenCanvasRenderingContext2D, side: number) => void;

export const PAINTERS: readonly Painter[] = [...treeImages, undergrowthImage, stainImage];

export async function cardImages(): Promise<ImageBitmap[]> {
  if (PAINTERS.length !== Object.keys(CARD_LAYER).length)
    throw new Error('a card image has no name, or a name no image');
  return Promise.all(
    PAINTERS.map((paint) => {
      const canvas = new OffscreenCanvas(SIDE, SIDE);
      const g = canvas.getContext('2d', { willReadFrequently: true })!;
      paint(g, SIDE);
      return createImageBitmap(g.getImageData(0, 0, SIDE, SIDE), {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
    }),
  );
}
