/** Which tree is drawn where: how each stands among the others, and what that makes of it. */
import { describe, expect, it } from 'vitest';
import { TREE_KINDS, theIsland } from '../src/arena';
import { TREE_STRIDE } from '../src/island';
import { VARIANTS } from '../src/trees/atlas';
import { ASH, OAKS } from '../src/trees/broadleaf';
import { DEAD_VARIANT } from '../src/trees/models';
import { STAND, Stands } from '../src/trees/stands';

const { trees, treeCount } = theIsland();
const BUSH = TREE_KINDS.indexOf('bush');
const made = () => new Stands({ trees, stride: TREE_STRIDE, count: treeCount, low: BUSH });
const stands = made();
const variants = stands.variants(TREE_KINDS);
const at = (t: number, k: number) => trees[t * TREE_STRIDE + k];
const nameOf = (t: number) => TREE_KINDS[at(t, 0)];
const all = Array.from({ length: treeCount }, (_, t) => t);
const broad = all.filter((t) => nameOf(t) === 'broadleaf' && variants[t] !== DEAD_VARIANT.broadleaf!.variant);
const shareOf = (list: readonly number[], is: (t: number) => boolean) => list.filter(is).length / list.length;
const oak = (t: number) => (OAKS as readonly number[]).includes(variants[t]);

describe('how a tree stands among the others', () => {
  it('is how many are near it, and the widest way out from it that none of them is in, as counted without any squares', () => {
    for (let t = 3; t < treeCount; t += 97) {
      const ways: number[] = [];
      for (let u = 0; u < treeCount; u++) {
        if (u === t || at(u, 0) === BUSH) continue;
        const [dx, dy] = [at(u, 1) - at(t, 1), at(u, 2) - at(t, 2)];
        if (Math.hypot(dx, dy) < STAND.near) ways.push(Math.atan2(dy, dx));
      }
      expect(stands.near[t], `tree ${t}`).toBe(ways.length);
      ways.sort((a, b) => a - b);
      const gaps = ways.map((w, k) => (k + 1 < ways.length ? ways[k + 1] : ways[0] + 2 * Math.PI) - w);
      const widest = ways.length ? Math.max(...gaps) : 2 * Math.PI;
      expect(stands.gap[t], `tree ${t}`).toBeCloseTo(widest, 4);
      // and the middle of it is as far from all of them as that says
      for (const w of ways) {
        const off = Math.abs(((stands.way[t] - w + 5 * Math.PI) % (2 * Math.PI)) - Math.PI);
        expect(off, `tree ${t}`).toBeGreaterThan(widest / 2 - 1e-3);
      }
    }
  });
});

describe('which tree is drawn where', () => {
  it('is one of its kind’s, the same each time it is asked', () => {
    for (const t of all) expect(variants[t]).toBeLessThan(VARIANTS[nameOf(t)]);
    expect(made().variants(TREE_KINDS)).toEqual(variants);
  });

  it('is an oak clothed to the ground for most that stand alone or at the edge of a wood, and for none in the middle of one', () => {
    const alone = broad.filter((t) => stands.near[t] <= STAND.alone);
    expect(alone.length).toBeGreaterThan(100);
    expect(shareOf(alone, oak)).toBeGreaterThan(0.7);
    const edge = broad.filter((t) => stands.near[t] > STAND.alone && stands.gap[t] > STAND.open);
    expect(edge.length).toBeGreaterThan(200);
    expect(shareOf(edge, oak)).toBeGreaterThan(0.5);
    const deep = broad.filter((t) => stands.near[t] > STAND.alone && stands.gap[t] <= STAND.open);
    expect(deep.length).toBeGreaterThan(500);
    expect(shareOf(deep, oak)).toBe(0);
    // and there, one in a few is an ash, and the rest have the wood's own crowns
    const ashes = shareOf(deep, (t) => variants[t] === ASH);
    expect(ashes).toBeGreaterThan(0.15);
    expect(ashes).toBeLessThan(0.45);
  });

  it('is hardly ever the same as the nearest other of its kind', () => {
    for (const kind of ['broadleaf', 'pine', 'poplar', 'palm'] as const) {
      const mine = all.filter((t) => nameOf(t) === kind);
      let [same, pairs] = [0, 0];
      for (const t of mine) {
        let best = -1;
        let off: number = STAND.near;
        for (const u of mine) {
          const d = Math.hypot(at(u, 1) - at(t, 1), at(u, 2) - at(t, 2));
          if (u !== t && d < off) [best, off] = [u, d];
        }
        if (best < 0) continue;
        pairs++;
        if (variants[best] === variants[t]) same++;
      }
      expect(pairs, kind).toBeGreaterThan(100);
      expect(same / pairs, kind).toBeLessThan(0.12);
    }
  });

  it('is dead for a few of the kinds that have a dead one', () => {
    for (const kind of ['broadleaf', 'pine'] as const) {
      const { variant, share } = DEAD_VARIANT[kind]!;
      const mine = all.filter((t) => nameOf(t) === kind);
      const dead = shareOf(mine, (t) => variants[t] === variant);
      expect(dead, kind).toBeGreaterThan(share / 3);
      expect(dead, kind).toBeLessThan(share * 2);
    }
  });
});
