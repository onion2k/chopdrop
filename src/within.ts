/**
 * What the renderer keeps to itself that ours is made with, in the one place: the layout and the buffers its scene is drawn with, by which
 * the grass and the plants are lit as everything else is, the depth of the finished picture, by which a frame is laid over the last,
 * the place its own grass has in its passes, and what it draws a shadow's map with, by which the helicopter has one of its own. All of it is looked for by name at boot, and one that has gone stops the game and says so.
 */
import type { GameRenderer } from 'artshape-render/game/renderer';

export interface Within {
  /** The layout of the group every scene shader is bound to. */
  readonly sceneLayout: GPUBindGroupLayout;
  /** That group as it is now, made again whenever something in it is: none before there is a sky to be lit by. */
  readonly sceneBind: GPUBindGroup | null;
  /** The matrices of each pass, the sun's first. */
  readonly passBuffers: GPUBuffer[];
  /** The lamps it was last given, and how many. */
  readonly lightBuffer: GPUBuffer;
  readonly lightCount: number;
  /** The picture last drawn, as light and before it is laid on the film, and its depth: made together, and again at every size. */
  readonly colour: GPUTexture | null;
  readonly depth: GPUTexture | null;
  /** Its glow, at a quarter of the size, which the last of its passes lays on the picture. */
  readonly bloomA: GPUTexture | null;
  /** What it draws for grass, in the sun's pass and in the scene's. */
  grass: unknown;
  /** What it draws a map of shadows with, none until it is compiled, and the layout of the one matrix that takes. */
  readonly depthPipeline?: GPURenderPipeline;
  readonly depthLayout: GPUBindGroupLayout;
  /** What it draws the scene with, by the name of each look and kind of thing: those of the lower rungs are put here once they are made. */
  readonly scenePipelines: Map<string, GPURenderPipeline>;
  /** The groups that move, in the order they were handed over. */
  readonly dynamicGroups: readonly Drawn[];
}
/** What is wanted of a group to draw how deep it is. */
interface Drawn {
  readonly position: GPUBuffer;
  readonly instance: GPUBuffer;
  readonly index: GPUBuffer;
  readonly indexCount: number;
  readonly count: number;
}

/** The names, for the test, which reads them in the renderer's own words. */
export const WITHIN = [
  'sceneLayout',
  'sceneBind',
  'passBuffers',
  'lightBuffer',
  'lightCount',
  'colour',
  'depth',
  'bloomA',
  'grass',
  'depthLayout',
  'scenePipelines',
  'dynamicGroups',
] as const;
/** What it has only once it is compiled, so that it cannot be asked for at boot: the test holds it to its name as well. */
export const WITHIN_LATER = ['depthPipeline'] as const;

export function within(renderer: GameRenderer): Within {
  for (const name of WITHIN)
    if (!(name in renderer)) throw new Error(`the renderer keeps nothing called “${name}” any more`);
  return renderer as unknown as Within;
}
