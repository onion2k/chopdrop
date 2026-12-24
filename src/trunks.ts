/** The trunks a fire climbs: for each patch of every fire, those that stand on it, from the island's trees and how tall each is left standing. */
import type { Trunk } from './effects';
import type { PatchTrees } from './fire';
import { TREE_STRIDE } from './island';
import { standing } from './props/burnt';

/** The tallest of each patch first, since only so many of them have flames up them. `tops` says how tall each kind is, by its number. */
export function trunksOf(
  { tree, first }: Readonly<PatchTrees>,
  trees: Float32Array,
  tops: readonly number[],
): Trunk[][] {
  return Array.from({ length: first.length - 1 }, (_, p) =>
    [...tree.subarray(first[p], first[p + 1])]
      .map((t) => {
        const [kind, x, y, z, , scale] = trees.subarray(t * TREE_STRIDE, (t + 1) * TREE_STRIDE);
        return { x, y, z, tall: tops[kind] * scale * standing(t) };
      })
      .sort((a, b) => b.tall - a.tall),
  );
}
