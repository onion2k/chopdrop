/** The trees beside a fire: which are singed, how far, and that they are green again when it has not burnt. */
import { describe, expect, it } from 'vitest';
import { FIRES, theIsland } from '../src/arena';
import { TREE_STRIDE } from '../src/island';
import { SINGE, SINGES } from '../src/trees/leaf-matter';
import { SINGED, Singed } from '../src/trees/singed';
import { treesOnPatches } from '../src/fire';

/** Trees standing at so many metres along one line from the first patch, with a second patch 8 m the other way, and what each has been told. */
const beside = (...off: number[]) => {
  const trees = new Float32Array(off.length * 3);
  off.forEach((x, t) => (trees[t * 3 + 1] = x));
  const singed = new Singed(
    [
      { x: 0, y: 0 },
      { x: -8, y: 0 },
    ],
    { trees, stride: 3, count: off.length },
  );
  const told: number[] = off.map(() => 0);
  let calls = 0;
  const burn = (patch: number, burnt: boolean) => {
    calls = 0;
    singed.burn(patch, burnt, (tree, level) => {
      told[tree] = level;
      calls++;
    });
    return { told: [...told], calls };
  };
  return { burn };
};

describe('the trees beside a fire', () => {
  it('are singed the more the nearer they stand, and not at all past where the heat reaches', () => {
    const { told } = beside(5, 8, 11, SINGED.to + 0.1).burn(0, true);
    expect(told[0]).toBe(SINGES);
    expect(told[1]).toBeLessThan(told[0]);
    expect(told[2]).toBeLessThan(told[1]);
    expect(told[2]).toBeGreaterThan(0);
    expect(told[3]).toBe(0);
  });

  it('are singed by the nearest of what has burnt, and stay so while any of it has', () => {
    const { burn } = beside(3, -11);
    const far = burn(1, true).told;
    expect(far[1]).toBe(SINGES);
    const both = burn(0, true).told;
    expect(both[0]).toBeGreaterThan(far[0]);
    expect(both[1]).toBe(SINGES);
    expect(burn(0, false).told).toEqual(far);
    expect(burn(1, false).told).toEqual([0, 0]);
  });

  it('are told of only when they have changed', () => {
    const { burn } = beside(3, 4, 30);
    expect(burn(0, true).calls).toBe(2);
    expect(burn(0, true).calls).toBe(0);
    // the farther patch has nothing to add to what the nearer has done
    expect(burn(1, true).calls).toBe(0);
  });

  it('are told with their lamps in one number that is kept whole', () => {
    const most = SINGE * SINGES + SINGE - 1;
    expect(Math.fround(most)).toBe(most);
    expect(Math.fround(most + 0.25)).toBe(most + 0.25);
  });

  it('are some of those by every fire on the island, beside those that stand on it', () => {
    const { trees, treeCount: count } = theIsland();
    const from = { trees, stride: TREE_STRIDE, count };
    const patches = FIRES.flatMap((f) => f.patches);
    const singed = new Singed(patches, from);
    const on = new Set(treesOnPatches(FIRES, from).tree);
    let p = 0;
    for (const { patches: own } of FIRES) {
      const told = new Set<number>();
      for (const _ of own) singed.burn(p++, true, (t) => void (!on.has(t) && told.add(t)));
      expect(told.size).toBeGreaterThan(5);
    }
  });
});
