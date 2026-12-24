/** The trunks a fire climbs: those on each patch, as tall as they are left standing, the tallest first. */
import { expect, it } from 'vitest';
import { FIRES, TREE_KINDS, TREE_SHAPE, theIsland } from '../src/arena';
import { PATCH, treesOnPatches } from '../src/fire';
import { TREE_STRIDE } from '../src/island';
import { trunksOf } from '../src/trunks';

it('are those that stand on each patch, the tallest first, and on every fire there are some to climb', () => {
  const { trees, treeCount: count } = theIsland();
  const patches = FIRES.flatMap((f) => f.patches);
  const trunks = trunksOf(
    treesOnPatches(FIRES, { trees, stride: TREE_STRIDE, count }),
    trees,
    TREE_KINDS.map((k) => TREE_SHAPE[k].top),
  );
  expect(trunks).toHaveLength(patches.length);
  trunks.forEach((of, k) => {
    of.forEach((t, i) => {
      expect(Math.max(Math.abs(t.x - patches[k].x), Math.abs(t.y - patches[k].y))).toBeLessThanOrEqual(
        PATCH.half + 1e-3,
      );
      expect(t.tall).toBeGreaterThan(0);
      if (i > 0) expect(t.tall).toBeLessThanOrEqual(of[i - 1].tall);
    });
  });
  let k = 0;
  for (const f of FIRES) {
    expect(trunks.slice(k, k + f.patches.length).filter((t) => t.length > 0).length).toBeGreaterThan(
      f.patches.length / 3,
    );
    k += f.patches.length;
  }
});
