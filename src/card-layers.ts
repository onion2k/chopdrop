/**
 * Which of the card images is what, counting from one. They are painted by `card-images.ts` in this order, and it is
 * said here, by itself, because the shaders and the meshes go by it and need none of the painting. Eight is the most the renderer takes.
 */
export const CARD_LAYER = {
  broadleaf: 1,
  pine: 2,
  poplar: 3,
  palm: 4,
  /** Ferns, bracken and the rest of what grows on the ground. */
  undergrowth: 5,
  /** What lies on made things, by its own colour. */
  stains: 6,
} as const;

/** How many texels each of them is across. */
export const CARD_SIDE = 512;
