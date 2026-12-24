/**
 * The size the game has each kind of tree, which the camera, the pilot, the wash and every level's way go by. They are
 * numbers now and not a mesh measured, so they are held here to be the numbers of a tree at all.
 */
import { describe, expect, it } from 'vitest';
import { TREE_KINDS, TREE_SHAPE } from '../src/arena';
import { treeSize, trunkRadius } from '../src/meshes';

describe('the size of each kind of tree', () => {
  it('is told in sixteen bands of its height, the widest of them its spread and the lowest no narrower than its trunk', () => {
    for (const kind of TREE_KINDS) {
      const { top, radius, trunk, profile } = TREE_SHAPE[kind];
      expect(profile, kind).toHaveLength(16);
      expect(Math.max(...profile), kind).toBe(radius);
      expect(profile[0], kind).toBeGreaterThanOrEqual(trunk);
      expect(Math.min(...profile), kind).toBeGreaterThan(0);
      expect(trunk, kind).toBeGreaterThan(0.1);
      expect(top, kind).toBeGreaterThan(1.5);
    }
  });

  it('is to the last digit what the trees drawn measure, so that no way flown over them moves', () => {
    for (const kind of TREE_KINDS) {
      const { trunk, ...size } = TREE_SHAPE[kind];
      expect(size, kind).toEqual(treeSize(kind));
      expect(trunk, kind).toBe(trunkRadius(kind));
    }
  });

  it('is what every level was laid out over', () => {
    const tall = Object.fromEntries(TREE_KINDS.map((kind) => [kind, TREE_SHAPE[kind].top]));
    expect(tall.broadleaf).toBeCloseTo(10.348, 6);
    expect(tall.pine).toBeCloseTo(13.2, 6);
    expect(tall.poplar).toBeCloseTo(12.2, 6);
    expect(tall.palm).toBeCloseTo(9.027378, 6);
    expect(tall.bush).toBeCloseTo(1.8925, 6);
  });
});
