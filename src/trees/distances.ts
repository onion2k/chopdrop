/**
 * How much of a tree is drawn, by how far off it is. Its leaves are the same cards at every distance: as it draws away they are let go one at a
 * time, each shrinking to nothing where it is, and those that stay grow to cover for them, so that a tree is as thick and as light far off as it is near to, and
 * there is no distance at which one thing is changed for another. The order they go in is each card's own (`packed.ts`). The shader works it out for
 * itself with the numbers here, and the forest, which draws a tree from as few cards as will do, with the same.
 */
/** All of them are there as far as this, in metres. */
export const WHOLE_TO = 36;
/** How fast they go past it: the share left is how much nearer that is than the tree, to this power. */
export const FALLS = 1.15;
/** Of the share there is, how much of it is growing from nothing at any time. */
export const COMING = 0.18;
/** How far its limbs are drawn round, and past which they are a few plain sticks. */
export const WOOD_ENDS = 46;
/** How far off a tree may be and still cast a shadow: past where the sun's shadows are drawn. */
export const SHADE_ENDS = 320;

/** The share of its leaves a tree has `far` metres off, where the `least` it ever has is that. */
export const shareAt = (far: number, least: number): number =>
  far <= WHOLE_TO ? 1 : Math.max(least, (WHOLE_TO / far) ** FALLS);
/** How many times its own size a card is, across, where that is the share left: what covers for those gone, or nearly, since they lie over one another. */
const COVERS = 0.4;
export const grownAt = (share: number): number => share ** -COVERS;
/** How near its middle the whole of a crown is drawn there, for a crown drawn in by `inward`, so that it does not grow with its leaves. It is one number for all of its cards: were each drawn in by its own size, one on its way out would leave the crown as it shrank, and hang in the air over it. */
export const drawnIn = (share: number, inward: number): number => 1 - inward * (grownAt(share) - 1);
/** The shares a tree is built with, the most first: it is drawn from the smallest that has all it needs. */
export const partsOf = (least: number): readonly number[] => [
  1,
  0.5,
  0.5 * (2 * least) ** (1 / 3),
  0.5 * (2 * least) ** (2 / 3),
  least,
];
/** Which of `parts` a tree with this share is drawn from: the last that holds every card that has begun to come. */
export function partFor(share: number, parts: readonly number[]): number {
  let k = parts.length - 1;
  while (k > 0 && parts[k] < share) k--;
  return k;
}

export const SHARES = /* wgsl */ `
fn trShare(far: f32, least: f32) -> f32 {
  return select(max(least, pow(${WHOLE_TO}.0 / max(far, 1.0), ${FALLS})), 1.0, far <= ${WHOLE_TO}.0);
}
/** How big a card of an order is where a share is left: grown for those that are gone, and coming from nothing at the end of it. The first of them all, which never go, do not grow. */
fn trSize(rank: f32, share: f32) -> f32 {
  if (rank == 0.0) { return 1.0; }
  return pow(share, -${COVERS}) * clamp((share - rank) / (share * ${COMING}), 0.0, 1.0);
}
/** How near its middle a crown is drawn there. */
fn trDrawnIn(share: f32, inward: f32) -> f32 { return 1.0 - inward * (pow(share, -${COVERS}) - 1.0); }
`;
