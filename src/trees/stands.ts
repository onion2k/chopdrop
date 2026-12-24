/**
 * How each tree stands among the others, and which of its kind's it is drawn as for it. A tree in a wood goes up for the light and its lower limbs die, one in the open is clothed
 * nearly to the ground, and one at a wood's edge is clothed too; and two of a kind beside one another are not the same tree. Taken by chance, a lone oak was as bare
 * under its crown as one in a wood, and a wood's edge was a row of legs with daylight between them.
 *
 * It is worked out once, when the trees are built, from where the game has put them, and only which mesh stands there goes by it.
 */
import type { TreeKind } from '../arena';
import { seeded, type Random } from '../random';
import { TreeGrid } from '../tree-grid';
import { VARIANTS } from './atlas';
import { ASH, OAKS } from './broadleaf';
import { DEAD_VARIANT } from './models';

/** How near a tree is to be counted, in metres; how many there may be about one that is as good as alone; and how wide a way out of a wood there is, in radians, from one that is at its edge. */
export const STAND = { near: 12, alone: 2, open: 2.2 } as const;
/** How many in a hundred of those that have the room are clothed to the ground, and of those that have not how many are ashes. */
const CLOTHED = { alone: 0.88, edge: 0.75 };
const ASHES = 0.3;

/** The trees, `stride` floats each: kind, x, y and on; and the kind too `low` to shade another. */
export interface Standing {
  trees: Float32Array;
  stride: number;
  count: number;
  low: number;
}

export class Stands {
  /** Of each tree: how many stand near it, how wide the widest way out from it is with none of them in it, and which way that is, in radians. */
  readonly near: Uint8Array;
  readonly gap: Float32Array;
  readonly way: Float32Array;
  private readonly grid: TreeGrid;

  constructor(private readonly from: Standing) {
    const { trees, stride, count, low } = from;
    this.near = new Uint8Array(count);
    this.gap = new Float32Array(count).fill(2 * Math.PI);
    this.way = new Float32Array(count);
    const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (let o = 0; o < count * stride; o += stride) {
      bounds.minX = Math.min(bounds.minX, trees[o + 1]);
      bounds.maxX = Math.max(bounds.maxX, trees[o + 1]);
      bounds.minY = Math.min(bounds.minY, trees[o + 2]);
      bounds.maxY = Math.max(bounds.maxY, trees[o + 2]);
    }
    if (!count) Object.assign(bounds, { minX: 0, minY: 0, maxX: 1, maxY: 1 });
    this.grid = new TreeGrid({ trees, stride, count, bounds }, STAND.near);
    const ways: number[] = [];
    for (let t = 0; t < count; t++) {
      ways.length = 0;
      this.about(t, (u, dx, dy) => void (trees[u * stride] !== low && ways.push(Math.atan2(dy, dx))));
      this.near[t] = ways.length;
      if (!ways.length) continue;
      ways.sort((a, b) => a - b);
      let widest = 0;
      ways.forEach((w, k) => {
        const next = k + 1 < ways.length ? ways[k + 1] : ways[0] + 2 * Math.PI;
        if (next - w <= widest) return;
        widest = next - w;
        this.way[t] = w + widest / 2;
      });
      this.gap[t] = widest;
    }
  }

  /** Every other tree within `STAND.near` of tree `t`, and how far off it is each way. */
  private about(t: number, each: (other: number, dx: number, dy: number) => void): void {
    const { grid } = this;
    const { trees, stride } = this.from;
    const [x, y] = [trees[t * stride + 1], trees[t * stride + 2]];
    for (let j = grid.row(y - STAND.near); j <= grid.row(y + STAND.near); j++)
      for (let i = grid.col(x - STAND.near); i <= grid.col(x + STAND.near); i++) {
        const c = grid.at(i, j);
        for (let n = grid.cellStart[c]; n < grid.cellStart[c + 1]; n++) {
          const u = grid.cellTrees[n];
          const [dx, dy] = [trees[u * stride + 1] - x, trees[u * stride + 2] - y];
          if (u !== t && dx * dx + dy * dy < STAND.near ** 2) each(u, dx, dy);
        }
      }
  }

  /** Whether it has light on it from the side: it is as good as alone, or at the edge of what it stands in. */
  lit(t: number): boolean {
    return this.near[t] <= STAND.alone || this.gap[t] > STAND.open;
  }

  /** Which of its kind's each tree is drawn as. */
  variants(kinds: readonly TreeKind[]): Uint8Array {
    const { trees, stride, count } = this.from;
    const r = seeded(77);
    const NONE = 255;
    const out = new Uint8Array(count).fill(NONE);
    for (let t = 0; t < count; t++) {
      const kind = kinds[trees[t * stride]];
      const dead = DEAD_VARIANT[kind];
      const some = kind === 'broadleaf' ? this.broadleaf(t, r) : LIVING[kind];
      const roll = r();
      if (dead && r() < dead.share) {
        out[t] = dead.variant;
        continue;
      }
      // not the one the nearest of its kind has, of those chosen by now
      let [nearest, off] = [NONE, Infinity];
      this.about(t, (u, dx, dy) => {
        const d = dx * dx + dy * dy;
        if (d < off && out[u] !== NONE && trees[u * stride] === trees[t * stride]) [nearest, off] = [out[u], d];
      });
      const at = Math.floor(roll * some.length);
      out[t] = some[at] === nearest ? some[(at + 1) % some.length] : some[at];
    }
    return out;
  }

  private broadleaf(t: number, r: Random): readonly number[] {
    const roll = r();
    if (this.lit(t)) return roll < (this.near[t] <= STAND.alone ? CLOTHED.alone : CLOTHED.edge) ? OAKS : WOODLAND;
    return roll < ASHES ? [ASH] : WOODLAND;
  }
}

/** Those of a kind that are alive, and of the broadleaves those of the wood. */
const living = (kind: TreeKind): readonly number[] =>
  Array.from({ length: VARIANTS[kind] - (DEAD_VARIANT[kind] ? 1 : 0) }, (_, v) => v);
const LIVING: Readonly<Record<TreeKind, readonly number[]>> = {
  broadleaf: living('broadleaf'),
  pine: living('pine'),
  poplar: living('poplar'),
  palm: living('palm'),
  bush: living('bush'),
};
const WOODLAND = LIVING.broadleaf.filter((v) => v !== ASH && !(OAKS as readonly number[]).includes(v));
