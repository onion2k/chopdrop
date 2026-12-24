/**
 * What the trees are built with: cards of leaves cut to their outlines, and tubes of bark, which are solid. The leaves of a tree are one mesh that
 * wears one image, and its wood another that wears the bark in it.
 *
 * A corner of a card tells three numbers for its normal (`packed.ts`), and the whole part of its v, 0 to 15, whether it is a bluer or a yellower leaf,
 * or `BARK`, which is painted in the group's own second colour, or `DEAD`, in a browner one.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import type { Random } from '../random';
import type { Cell } from './atlas';
import { COMING, grownAt, partsOf } from './distances';
import { packOffset, packSelf, packWay, stepped, type V3 } from './packed';

export type { V3 };

/**
 * What a tree is built as: its wood, and the same in fewer sides for farther off; its leaves, all of them and then the shares of them that `partsOf`
 * has, which are the same cards and fewer; and one that is only for the shadow it casts, wood and leaves together, as it is where few are left.
 */
export const WOOD = 0;
export const STICKS = 1;
export const LEAVES = [2, 3, 4, 5, 6] as const;
export const SHADE = 7;
export type Detail = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const DETAILS = [WOOD, STICKS, ...LEAVES, SHADE] as const;
/** The least share of its leaves a shadow is cast by. */
const SHADE_SHARE = 0.12;

/** A tree as each of `DETAILS`, in that order: a mesh of nothing where it has none; and the `least` of its leaves that it is ever drawn with. */
export interface Built {
  meshes: readonly Mesh[];
  least: number;
}
/**
 * `build` is asked for a mesh of a detail at a time, and begins its own chance again each time, so that a card is the same card in all of them. A mesh with fewer
 * leaves than another whose cards are cut alike is that one with some let go, and is not built again: half the time the trees took at boot. A kind whose
 * leaves are made otherwise at each detail is built `each` time.
 */
export function built(least: number, build: (d: Detail, mesh: Leaves) => void, each = false): Built {
  const make = (d: Detail): Leaves => {
    const mesh = new Leaves(d, least);
    build(d, mesh);
    return mesh;
  };
  const parts = partsOf(least);
  const wood = [make(WOOD).build(), make(STICKS).build()];
  const shade = make(SHADE).build();
  if (each) return { least, meshes: [...wood, ...LEAVES.map((d) => make(d).build()), shade] };
  const all = make(LEAVES[0]);
  const few = make(LEAVES[2]);
  const leaves = [all, all, few, few, few].map((mesh, k) => mesh.build(parts[k]));
  return { least, meshes: [...wood, ...leaves, shade] };
}

/** What the whole part of v is on bark, and on a dead brown leaf: past the leaves' sixteen hues. */
export const BARK = 16;
export const DEAD = 17;

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 1];
};
export const lerp = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const clamp = (x: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, x));
export const between = (r: Random, a: number, b: number): number => a + (b - a) * r();
/** A number about nought, most of them small, `spread` at the most. */
export const about = (r: Random, spread: number): number => (r() + r() - 1) * spread;
/** A way at random, as likely one as another. */
export function anyWay(r: Random): V3 {
  const z = 2 * r() - 1;
  const a = r() * Math.PI * 2;
  const s = Math.sqrt(1 - z * z);
  return [s * Math.cos(a), s * Math.sin(a), z];
}
/** A way across `d`, turned round it by `angle`. */
export function acrossOf(d: V3, angle: number): V3 {
  const side = unit(cross(d, Math.abs(d[2]) > 0.95 ? [1, 0, 0] : [0, 0, 1]));
  const other = cross(d, side);
  return [0, 1, 2].map((k) => side[k] * Math.cos(angle) + other[k] * Math.sin(angle)) as V3;
}

/** Which way a crown faces at a point of it, by which the light falls on its leaves, and how open to the sky it is there, nought to one. */
export type Facing = (p: V3) => V3;
export type Open = (p: V3) => number;

/** How a card is grown and lit. */
interface Sprig {
  cell: Cell;
  root: V3;
  /** Which way it grows, and what lies across it, both a unit long. */
  along: V3;
  side: V3;
  long: number;
  wide: number;
  /** How far it has come over by its tip, as a share of its length. */
  droop: V3;
  /** How far its two sides fall from its stem, as a share of how wide they are: none for a flat card. */
  fold?: number;
  facing: Facing;
  open: Open;
  /** 0 to 15, bluer to yellower, and 0 to 1, a half being as painted. */
  hue: number;
  light?: number;
  rows?: Rows;
  /** Whether it is cut like that however few cards there are, and not to a plainer shape too small to be told from it. */
  whole?: boolean;
  /** What of it shrinks as it goes: all of it, to its middle, or only its width, to its stem, which keeps a bough's reach. */
  keeps?: 'length';
  /** How dark it is at its root, where it comes out from under the others, for how light it is at its tip. */
  under?: number;
  /** Whether it is there however far off the tree is; and where it is not, which part of the order it goes in it has its place in, 0 to 1, the first to go being the last of it: all of it, if it is not said. */
  always?: boolean;
  order?: readonly [number, number];
  /** Whether it is bare twigs, painted as the wood is and not as the leaves are. */
  bare?: boolean;
}
/** How a card is cut: how far up it, and how far out to each side there, as shares of its length and its width. */
export type Rows = readonly (readonly [up: number, half: number])[];
const LEAFY: Rows = [
  [0, 0.2],
  [0.36, 0.5],
  [1, 0.4],
];
/** The same, where it is too far off for its corners to be seen, and near enough as big. */
export const FLAT: Rows = [
  [0, 0.34],
  [1, 0.46],
];
export const WHOLE: Rows = [
  [0, 0.5],
  [1, 0.5],
];

export class Leaves {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];
  /** Whether this is wood, which is solid: its normals are as long as each point is open to the sky. */
  readonly solid: boolean;
  /** The share of the cards this mesh is to have, and how big they are made in it, which only a shadow's are. */
  private readonly part: number;
  private readonly grown: number;
  /** Whether it is one of those with few cards. */
  private readonly few: boolean;
  private cards = 1;
  /** Each card put in: where it begins among the triangles and among the corners, the order it goes in, and how far its middle is up and out from the foot. */
  private readonly starts: { from: number; corner: number; rank: number; middle: V3 }[] = [];
  /**
   * Whether the cards put in from now on have a crown in front of them when they are on its far side, and may be let go there.
   */
  backed = false;

  constructor(detail: Detail, least: number) {
    this.solid = detail === WOOD || detail === STICKS;
    const shade = Math.max(SHADE_SHARE, least);
    this.part = detail === SHADE ? shade : this.solid ? 0 : partsOf(least)[detail - LEAVES[0]];
    this.grown = detail === SHADE ? grownAt(shade) : 1;
    this.few = !this.solid && detail !== LEAVES[0] && detail !== LEAVES[1];
  }

  /** The order the next card goes in, all of them spread evenly through whatever order they are put in by, and nought for one that never goes or grows; and null if this mesh is to do without it. */
  private next(kept: boolean, [from, to]: readonly [number, number] = [0, 1]): number | null {
    const share = from + (to - from) * ((this.cards++ * 0.6180339887) % 1);
    const rank = kept ? 0 : Math.max(0.002, share * (1 - COMING));
    return !this.solid && rank < this.part ? rank : null;
  }

  private corner(
    pivot: V3,
    offset: V3,
    n: V3,
    rank: number,
    open: number,
    light: number,
    backed: boolean,
    u: number,
    v: number,
  ): number {
    const o = stepped(offset);
    const p = add(pivot, o, this.grown);
    this.positions.push(p[0], p[1], p[2]);
    this.normals.push(packWay(n), packOffset(o), packSelf(rank, open, light, backed));
    this.uvs.push(u, v);
    return this.positions.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  /** A spray of leaves from its root out, each of its lengths flat across or folded about its stem. The image is narrow at its root, so the card is cut to it. */
  spray(s: Sprig): void {
    const rank = this.next(s.always ?? false, s.order);
    if (rank === null) return;
    const { cell, root, along, side, long, wide, droop, fold = 0, facing, open, light = 0.5, under = 0.55 } = s;
    // seen from far enough off a card is as good as its corners, but one that is folded keeps its fold to the last, or a spruce's boughs were seen edge on and its tiers were gone
    const rows = this.few && !s.whole ? FLAT : (s.rows ?? LEAFY);
    const at = (t: number): V3 => add(add(root, along, t * long), droop, t * t * long);
    const middle = at(0.5);
    this.starts.push({ from: this.indices.length, corner: this.positions.length / 3, rank, middle });
    const hue = s.bare ? BARK : Math.floor(clamp(s.hue, 0, 15));
    // two corners to a row, or three where it is folded
    const across = fold ? [-1, 0, 1] : [-1, 1];
    let last = -1;
    for (const [t, half] of rows) {
      const stem = at(t);
      const pivot = s.keeps === 'length' ? stem : middle;
      const v = hue + cell.v + (1 - t) * cell.h;
      let first = -1;
      for (const w of across) {
        const p = add(add(stem, side, w * half * wide), [0, 0, 1], -Math.abs(w) * half * wide * fold);
        const n = facing(p);
        const k = this.corner(
          pivot,
          sub(p, pivot),
          fold ? unit(add(n, side, w * 0.4)) : n,
          rank,
          open(p) * (under + (1 - under) * t),
          light,
          this.backed,
          cell.u + (0.5 + w * half) * cell.w,
          v,
        );
        if (first < 0) first = k;
      }
      if (last >= 0)
        for (let k = 0; k + 1 < across.length; k++) {
          this.triangle(last + k, last + k + 1, first + k + 1);
          this.triangle(last + k, first + k + 1, first + k);
        }
      last = first;
    }
  }

  /** A strip of an image between two edges, corner by corner, that is there at every distance: a palm's frond. */
  strip(
    rows: readonly { near: V3; far: V3; n: V3; u: number }[],
    v: readonly [near: number, far: number],
    open: number,
    light = 0.5,
  ): void {
    if (this.next(true) === null) return;
    this.starts.push({
      from: this.indices.length,
      corner: this.positions.length / 3,
      rank: 0,
      middle: rows[rows.length >> 1].near,
    });
    let last = -1;
    for (const { near, far, n, u } of rows) {
      const k = this.corner(near, [0, 0, 0], n, 0, open, light, false, u, v[0]);
      this.corner(far, [0, 0, 0], n, 0, open, light, false, u, v[1]);
      if (last >= 0) {
        this.triangle(last, last + 1, k + 1);
        this.triangle(last, k + 1, k);
      }
      last = k;
    }
  }

  /** A trunk or a branch along `path`, `radius` at each of its points and as `open` to the sky as each is: solid in the wood, and in a shadow a tube of the image's bark. */
  tube(cell: Cell, path: readonly V3[], radius: readonly number[], sides: number, open: Open): void {
    let frame = acrossOf(unit(sub(path[1], path[0])), 0);
    let last = -1;
    path.forEach((p, k) => {
      const way = unit(sub(path[Math.min(path.length - 1, k + 1)], path[Math.max(0, k - 1)]));
      frame = unit(sub(frame, way.map((w) => w * dot(frame, way)) as V3));
      const other = cross(way, frame);
      const seen = 0.3 + 0.7 * clamp(open(p));
      const base = this.positions.length / 3;
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const n = [0, 1, 2].map((q) => frame[q] * Math.cos(a) + other[q] * Math.sin(a)) as V3;
        const q = add(p, n, radius[k]);
        this.positions.push(q[0], q[1], q[2]);
        this.normals.push(n[0] * seen, n[1] * seen, n[2] * seen);
        this.uvs.push(cell.u + cell.w * 0.5, BARK + cell.v + cell.h * 0.5);
      }
      if (last >= 0)
        for (let s = 0; s < sides; s++) {
          const next = (s + 1) % sides;
          this.triangle(last + s, last + next, base + next);
          this.triangle(last + s, base + next, base + s);
        }
      last = base;
    });
  }

  /** A small lump, a coconut or the husk they hang from: `sides` round and `bands` up, solid as wood is. */
  lump(middle: V3, radius: V3, sides: number, bands: number, open: number, r: Random): void {
    const base = this.positions.length / 3;
    for (let b = 0; b <= bands; b++)
      for (let s = 0; s < sides; s++) {
        const up = (b / bands) * Math.PI;
        const a = ((s + (b % 2) * 0.5) / sides) * Math.PI * 2;
        const n: V3 = [Math.sin(up) * Math.cos(a), Math.sin(up) * Math.sin(a), -Math.cos(up)];
        const k = b === 0 || b === bands ? 1 : 1 + about(r, 0.2);
        this.positions.push(...middle.map((m, q) => m + n[q] * radius[q] * k));
        this.normals.push(n[0] * open, n[1] * open, n[2] * open);
        this.uvs.push(0.75, 0.75);
      }
    for (let b = 0; b < bands; b++)
      for (let s = 0; s < sides; s++) {
        const next = (s + 1) % sides;
        const [i, i1, j, j1] = [
          base + b * sides + s,
          base + b * sides + next,
          base + (b + 1) * sides + s,
          base + (b + 1) * sides + next,
        ];
        this.triangle(i, i1, j1);
        this.triangle(i, j1, j);
      }
  }

  /**
   * Which of the cards there are with an order under `part`, the outermost of the crown first. Those on its far side are not drawn, so it is nearly the nearest
   * first, from wherever it is seen, and what is behind them is hidden before it is lit.
   */
  private outermost(part: number): number[] {
    const { starts } = this;
    const [low, high] = [
      [9e9, 9e9, 9e9],
      [-9e9, -9e9, -9e9],
    ];
    for (const { middle } of starts)
      for (let q = 0; q < 3; q++) {
        low[q] = Math.min(low[q], middle[q]);
        high[q] = Math.max(high[q], middle[q]);
      }
    const far = starts.map(({ middle }) =>
      Math.hypot(...middle.map((m, q) => (2 * m - low[q] - high[q]) / Math.max(0.1, high[q] - low[q]))),
    );
    return starts
      .map((_, n) => n)
      .filter((n) => starts[n].rank < part)
      .sort((a, b) => far[b] - far[a]);
  }

  /** The mesh, of no more of its cards than those with an order under `part`. */
  build(part = 1): Mesh {
    const { starts, indices } = this;
    const [positions, normals, uvs, out]: [number[], number[], number[], number[]] = [[], [], [], []];
    /** The corners from one to another, and the triangles from one to another, put in after what is there. */
    const put = (corner: number, corners: number, from: number, to: number) => {
      const moved = positions.length / 3 - corner;
      for (let k = corner * 3; k < corners * 3; k++) {
        positions.push(this.positions[k]);
        normals.push(this.normals[k]);
      }
      for (let k = corner * 2; k < corners * 2; k++) uvs.push(this.uvs[k]);
      for (let k = from; k < to; k++) out.push(indices[k] + moved);
    };
    const corners = this.positions.length / 3;
    // what was put in before the first of the cards is a shadow's wood, and stays first
    if (starts.length) put(0, starts[0].corner, 0, starts[0].from);
    else put(0, corners, 0, indices.length);
    for (const k of this.outermost(part)) {
      const last = k + 1 === starts.length;
      const [corner, from] = last ? [corners, indices.length] : [starts[k + 1].corner, starts[k + 1].from];
      put(starts[k].corner, corner, starts[k].from, from);
    }
    return {
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      uvs: new Float32Array(uvs),
      indices: new Uint32Array(out),
    };
  }
}

/** A smooth curve through `points`, `steps` lengths to each gap. */
export function curve(points: readonly V3[], steps: number): V3[] {
  const out: V3[] = [];
  for (let k = 0; k + 1 < points.length; k++) {
    const [a, b, c, d] = [
      points[Math.max(0, k - 1)],
      points[k],
      points[k + 1],
      points[Math.min(points.length - 1, k + 2)],
    ];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const [t2, t3] = [t * t, t * t * t];
      out.push(
        [0, 1, 2].map(
          (q) =>
            0.5 *
            (2 * b[q] +
              (c[q] - a[q]) * t +
              (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 +
              (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3),
        ) as V3,
      );
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Widths along a path of `count` points from `from` to `to`, thinning as `power` has it. */
export const tapered = (count: number, from: number, to: number, power = 1): number[] =>
  Array.from({ length: count }, (_, k) => from + (to - from) * (k / (count - 1)) ** power);
