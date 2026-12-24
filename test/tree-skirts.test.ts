/** The shrubs at the edges of the woods: where they stand, and where none may. */
import { describe, expect, it } from 'vitest';
import { FIRES, LEVELS, PACKAGES, RESCUE_SPOTS, STRUCTURES, TREE_KINDS, TREE_SHAPE, theIsland } from '../src/arena';
import { keptBare } from '../src/cover-kept';
import { TREE_STRIDE } from '../src/island';
import { startFlags } from '../src/props/course';
import { SKIRT, clearOf, skirtsOf } from '../src/trees/skirts';
import { STAND, Stands } from '../src/trees/stands';

const island = theIsland();
const { trees, treeCount: count, terrain, ground, seaLevel } = island;
const bare = keptBare({
  pads: island.pads,
  packages: PACKAGES,
  people: RESCUE_SPOTS,
  flags: LEVELS.flatMap(startFlags),
  fires: FIRES.flatMap((f) => f.patches),
  blocks: STRUCTURES,
});
const from = { trees, stride: TREE_STRIDE, count, low: TREE_KINDS.indexOf('bush') };
const stands = new Stands(from);
const { first, at } = skirtsOf(stands, from, TREE_KINDS, { land: island, bare, shapes: TREE_SHAPE });
const all = Array.from({ length: at.length / SKIRT.stride }, (_, k) => {
  const [x, y, z, yaw, wide, tall] = at.subarray(k * SKIRT.stride);
  let tree = 0;
  while (first[tree + 1] <= k) tree++;
  return { x, y, z, yaw, wide, tall, tree };
});
const tree = (t: number) => {
  const [kind, x, y, , , size] = trees.subarray(t * TREE_STRIDE);
  return { kind: TREE_KINDS[kind], x, y, size };
};

describe('the skirts of the woods', () => {
  it('are many, each of a tree at the edge of a wood, and on the side of it that is open', () => {
    expect(all.length).toBeGreaterThan(800);
    expect(all.length).toBeLessThan(4000);
    for (const { x, y, tree: t } of all) {
      expect(stands.near[t]).toBeGreaterThanOrEqual(SKIRT.wood);
      expect(stands.gap[t]).toBeGreaterThan(STAND.open);
      expect(tree(t).kind).not.toBe('palm');
      const way = Math.atan2(y - tree(t).y, x - tree(t).x);
      const off = Math.abs(((way - stands.way[t] + 5 * Math.PI) % (2 * Math.PI)) - Math.PI);
      expect(off).toBeLessThan(stands.gap[t] / 2);
    }
  });

  it('stand under the crown of their tree and are lower than it, so that there is nothing where the game has nothing', () => {
    for (const { x, y, tall, tree: t } of all) {
      const { kind, size, x: tx, y: ty } = tree(t);
      expect(Math.hypot(x - tx, y - ty)).toBeLessThanOrEqual(TREE_SHAPE[kind].radius * size + 1e-3);
      expect(tall * TREE_SHAPE.bush.top).toBeLessThan(TREE_SHAPE[kind].top * size * 0.6);
      expect(tall * TREE_SHAPE.bush.top).toBeGreaterThan(1.2);
      expect(tall * TREE_SHAPE.bush.top).toBeLessThan(3.4);
    }
  });

  it('stand on the land, in no water and on nothing steep', () => {
    for (const { x, y, z } of all) {
      expect(z).toBeCloseTo(terrain.heightAt(x, y), 3);
      expect(ground.heightAt(x, y) - z).toBeLessThan(0.02);
      expect(z).toBeGreaterThan(seaLevel + 0.5);
    }
  });

  it('are kept off all that has to be found or stood on', () => {
    for (const { x, y } of all) expect(clearOf(bare, x, y)).toBeGreaterThanOrEqual(SKIRT.clear);
    // and what is said to be clear is measured from the side of a long thing and not its middle
    const block = [{ x: 0, y: 0, yaw: Math.PI / 2, long: 10, wide: 1, round: 2, low: 0 }];
    expect(clearOf(block, 0, 15)).toBeCloseTo(3);
    expect(clearOf(block, 6, 0)).toBeCloseTo(3);
    expect(clearOf([], 0, 0)).toBe(Infinity);
  });

  it('are the same each time they are asked for', () => {
    expect(skirtsOf(stands, from, TREE_KINDS, { land: island, bare, shapes: TREE_SHAPE }).at).toEqual(at);
  });
});
