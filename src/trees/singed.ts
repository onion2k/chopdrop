/**
 * Which trees a fire has singed, and how far. Those that stand on a patch burn with it, by the game's own rule, and are drawn as poles; this is of those beside it, which are in no
 * rule and are only looked at. The heat goes some way past where the fire does, so that a tree in full green leaf is not left standing against a black one.
 *
 * Which trees are near which patches is found once. What has changed is told when a patch does, and nothing is made then.
 */
import { SINGES } from './leaf-matter';

/** How near the middle of a patch a tree has to stand to be singed right through, and how far off one is not at all, in metres. */
export const SINGED = { from: 6, to: 13.5 } as const;

export class Singed {
  /** By patch: the trees near it, from `first[p]` up to `first[p + 1]`, and how far each would singe the tree. */
  private readonly first: Uint32Array;
  private readonly tree: Uint32Array;
  private readonly by: Uint8Array;
  /** By tree, of those near any: which of the above are of it. */
  private readonly mine = new Map<number, readonly { patch: number; by: number }[]>();
  private readonly burnt: Uint8Array;
  /** How far each tree was last said to be singed. */
  private readonly level: Uint8Array;

  constructor(
    patches: readonly { readonly x: number; readonly y: number }[],
    { trees, stride, count }: { trees: Float32Array; stride: number; count: number },
  ) {
    this.burnt = new Uint8Array(patches.length);
    this.level = new Uint8Array(count);
    this.first = new Uint32Array(patches.length + 1);
    const near: { tree: number; by: number }[] = [];
    patches.forEach(({ x, y }, patch) => {
      for (let t = 0; t < count; t++) {
        const off = Math.hypot(trees[t * stride + 1] - x, trees[t * stride + 2] - y);
        const by = Math.round(SINGES * Math.min(1, (SINGED.to - off) / (SINGED.to - SINGED.from)));
        if (by <= 0) continue;
        near.push({ tree: t, by });
        this.mine.set(t, [...(this.mine.get(t) ?? []), { patch, by }]);
      }
      this.first[patch + 1] = near.length;
    });
    this.tree = Uint32Array.from(near, (n) => n.tree);
    this.by = Uint8Array.from(near, (n) => n.by);
  }

  /** That patch `patch` has burnt, or has not after all; `tell` is told each tree that is singed more or less for it, and how far, 0 to `SINGES`. */
  burn(patch: number, burnt: boolean, tell: (tree: number, level: number) => void): void {
    this.burnt[patch] = burnt ? 1 : 0;
    for (let k = this.first[patch]; k < this.first[patch + 1]; k++) {
      const t = this.tree[k];
      let most = burnt ? this.by[k] : 0;
      for (const near of this.mine.get(t)!) if (this.burnt[near.patch]) most = Math.max(most, near.by);
      if (most === this.level[t]) continue;
      this.level[t] = most;
      tell(t, most);
    }
  }
}
