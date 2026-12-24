/**
 * What the island's made things are put together with: bars rolled to a section, plates, tubes, sheets and blocks, each
 * laid down with a coat that says what it is made of at every corner, so that one group of the renderer's can hold
 * concrete beside paint beside rust. A group's own colour is `BASE`, a middling grey, and a corner's colour is told
 * against it, which is why a coat's colour is the thing's own and can be any at all.
 *
 * Shapes and numbers only, Z up. Nothing here knows what it is making, draws, or calls on chance: what varies does so by
 * where it is (`noiseAt`), the same every time.
 */
import type { GroupSpans } from 'artshape-render/game/renderer';
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';

export type V3 = [number, number, number];
export type V2 = [number, number];

/** The colour every surfaced group of the props is given, which the corners' own colours are told against. */
export const BASE: V3 = [0.5, 0.5, 0.5];

/** A colour as it is seen in daylight, written as hex, in the linear light the renderer works in. */
export const seen = (hex: number): V3 =>
  [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => (c / 255) ** 2.2) as V3;

/** What a corner is made of: its colour, and what of the rest is not plain. */
export interface Coat {
  c: V3;
  /** Its roughness, as itself and not against the group's, whose own is one. */
  rough?: number;
  metal?: number;
  /** From grimed at -1 to rubbed through at 1: what shows through is the group's `worn`. */
  wear?: number;
  /** How open it is to the light, 0 to 1. */
  open?: number;
  /** Its share of the group's glow. */
  glow?: number;
}
/** A coat, or one worked out from where a corner is and which way it faces. */
export type Coating = Coat | ((x: number, y: number, z: number, nx: number, ny: number, nz: number) => Coat);
/** What a coating is at a place on a thing, whichever sort it is: for one coating made out of another. */
export const coatAt = (c: Coating, x: number, y: number, z: number, nx = 0, ny = 0, nz = 1): Coat =>
  typeof c === 'function' ? c(x, y, z, nx, ny, nz) : c;

/** A number in [0, 1) for a corner of a grid, the same every time. */
export function hash3(x: number, y: number, z: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 846779029);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth noise over space, 0 to 1, a cell to a unit. Written out at length, since most of the time that the props take to make is spent in it. */
export function noiseAt(x: number, y: number, z = 0): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  let u = x - i;
  let v = y - j;
  let w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash3(i, j, k);
  const b = hash3(i, j + 1, k);
  const near = a + (hash3(i + 1, j, k) - a) * u;
  const low = near + (b + (hash3(i + 1, j + 1, k) - b) * u - near) * v;
  if (w === 0) return low;
  w = w * w * (3 - 2 * w);
  const c = hash3(i, j, k + 1);
  const d = hash3(i, j + 1, k + 1);
  const far = c + (hash3(i + 1, j, k + 1) - c) * u;
  const high = far + (d + (hash3(i + 1, j + 1, k + 1) - d) * u - far) * v;
  return low + (high - low) * w;
}
/** Three layers of it, each half the size and weight of the last. */
export const mottleAt = (x: number, y: number, z = 0): number =>
  (noiseAt(x, y, z) * 4 + noiseAt(x * 2.1 + 7, y * 2.1, z * 2.1) * 2 + noiseAt(x * 4.3, y * 4.3 + 3, z * 4.3)) / 7;

export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const smooth = (from: number, to: number, x: number) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};
export const mix3 = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (u: V3, v: V3): V3 => [
  u[1] * v[2] - u[2] * v[1],
  u[2] * v[0] - u[0] * v[2],
  u[0] * v[1] - u[1] * v[0],
];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Seeded chance for what is strewn, handed the number it begins at. */
export function dice(seed: number): () => number {
  let n = 0;
  return () => hash3(seed, ++n, 91);
}

/** A bar's section, going round it; an open one is a line, whose two ends are not joined. */
export type Section = V2[] & { open?: boolean };
const open = (points: V2[]): Section => Object.assign(points, { open: true });
/** The outlines bars are rolled to, about their middles or their heels, anticlockwise. */
export const SECTION = {
  /** An angle iron by its two outer faces alone: a flange is a hand thick, and nothing is culled, so its back is its front. */
  angle: (size: number): Section =>
    open([
      [0, size],
      [0, 0],
      [size, 0],
    ]),
  /** A strap or a plate on edge, one face of it, which is seen from either side. */
  strip: (wide: number): Section =>
    open([
      [-wide / 2, 0],
      [wide / 2, 0],
    ]),
  flat: (wide: number, thick: number): Section => [
    [-wide / 2, -thick / 2],
    [wide / 2, -thick / 2],
    [wide / 2, thick / 2],
    [-wide / 2, thick / 2],
  ],
  /** An I beam `tall` along the second axis: its two flanges and the web between them, each one face. */
  beam: (wide: number, tall: number): Section[] => {
    const [w, h] = [wide / 2, tall / 2];
    return [
      open([
        [-w, -h],
        [w, -h],
      ]),
      open([
        [w, h],
        [-w, h],
      ]),
      open([
        [0, h],
        [0, -h],
      ]),
    ];
  },
  round: (r: number, sides: number): Section =>
    Array.from({ length: sides }, (_, k): V2 => {
      const a = (k / sides) * Math.PI * 2;
      return [Math.cos(a) * r, Math.sin(a) * r];
    }),
};

/** A frame a piece is laid down in: where its nought is, and its three axes. */
export interface Frame {
  at: V3;
  x: V3;
  y: V3;
  z: V3;
}
export const upright = (at: V3, yaw = 0): Frame => ({
  at,
  x: [Math.cos(yaw), Math.sin(yaw), 0],
  y: [-Math.sin(yaw), Math.cos(yaw), 0],
  z: [0, 0, 1],
});

const HOME: Frame = upright([0, 0, 0]);

/** A list of floats that doubles its room when it is full, which is a good deal quicker to fill than an array of numbers and to hand over. */
const grown = <T extends Float32Array | Uint32Array>(was: T, need: number): T => {
  if (need <= was.length) return was;
  const now = new (was.constructor as new (n: number) => T)(Math.max(need, was.length * 2));
  now.set(was);
  return now;
};

export class Maker {
  /** What is laid down so far: `corners` of them and `ends` of the triangles' corners, in lists with room for more. */
  private corners = 0;
  private ends = 0;
  private pos = new Float32Array(3 * 256);
  private nrm = new Float32Array(3 * 256);
  private uv = new Float32Array(2 * 256);
  private srf = new Float32Array(SURFACE_VERTEX * 256);
  private idx = new Uint32Array(3 * 512);
  private starts: number[] = [];
  private frame: Frame = HOME;

  /** Begins a part: what is laid down from here to the next is drawn only by a pass that can see the box round it. */
  part(): void {
    this.starts.push(this.triangles);
  }

  /** The parts there are, as the renderer takes them; whatever was laid down before the first is in it. */
  spans(): GroupSpans {
    const all = this.triangles;
    const starts = [0, ...this.starts.slice(1).filter((s, k, them) => s > (k ? them[k - 1] : 0) && s < all)];
    return {
      of: 'triangles',
      list: starts.map((first, k) => {
        const end = starts[k + 1] ?? all;
        const [min, max]: V3[] = [
          [Infinity, Infinity, Infinity],
          [-Infinity, -Infinity, -Infinity],
        ];
        for (let i = first * 3; i < end * 3; i++)
          for (let c = 0; c < 3; c++) {
            const at = this.pos[this.idx[i] * 3 + c];
            min[c] = Math.min(min[c], at);
            max[c] = Math.max(max[c], at);
          }
        return { first, count: end - first, box: { min, max } };
      }),
    };
  }

  get triangles(): number {
    return this.ends / 3;
  }

  /** What `make` lays down, laid down in `frame`, over whatever frame there is. */
  within(frame: Frame, make: () => void): this {
    const was = this.frame;
    const way = (v: V3): V3 => add(add(times(was.x, v[0]), times(was.y, v[1])), times(was.z, v[2]));
    this.frame = { at: add(was.at, way(frame.at)), x: way(frame.x), y: way(frame.y), z: way(frame.z) };
    make();
    this.frame = was;
    return this;
  }

  /** One corner, in the frame: its place, its normal, its coat and its place on an image. */
  corner(p: V3, n: V3, coat: Coating, u = 0, v = 0): number {
    const { at, x, y, z } = this.frame;
    const [nx, ny, nz] = [
      x[0] * n[0] + y[0] * n[1] + z[0] * n[2],
      x[1] * n[0] + y[1] * n[1] + z[1] * n[2],
      x[2] * n[0] + y[2] * n[1] + z[2] * n[2],
    ];
    const f = typeof coat === 'function' ? coat(p[0], p[1], p[2], nx, ny, nz) : coat;
    const i = this.corners++;
    const pos = (this.pos = grown(this.pos, 3 * this.corners));
    const nrm = (this.nrm = grown(this.nrm, 3 * this.corners));
    const uv = (this.uv = grown(this.uv, 2 * this.corners));
    const srf = (this.srf = grown(this.srf, SURFACE_VERTEX * this.corners));
    for (let c = 0; c < 3; c++) {
      pos[3 * i + c] = at[c] + x[c] * p[0] + y[c] * p[1] + z[c] * p[2];
      srf[SURFACE_VERTEX * i + c] = f.c[c] / BASE[c];
    }
    nrm[3 * i] = nx;
    nrm[3 * i + 1] = ny;
    nrm[3 * i + 2] = nz;
    uv[2 * i] = u;
    uv[2 * i + 1] = v;
    const o = SURFACE_VERTEX * i;
    srf[o + 3] = f.open ?? 1;
    srf[o + 4] = clamp(f.wear ?? 0, -1, 1);
    srf[o + 5] = f.metal ?? 0;
    srf[o + 6] = f.rough ?? 0.8;
    srf[o + 7] = f.glow ?? 0;
    return i;
  }
  /** A corner already laid down, laid down again to be lit another way. */
  private again(i: number, n: V3): number {
    const { x, y, z } = this.frame;
    const k = this.corners++;
    this.pos = grown(this.pos, 3 * this.corners);
    this.nrm = grown(this.nrm, 3 * this.corners);
    this.uv = grown(this.uv, 2 * this.corners);
    this.srf = grown(this.srf, SURFACE_VERTEX * this.corners);
    for (let c = 0; c < 3; c++) {
      this.pos[3 * k + c] = this.pos[3 * i + c];
      this.nrm[3 * k + c] = x[c] * n[0] + y[c] * n[1] + z[c] * n[2];
    }
    this.srf.copyWithin(SURFACE_VERTEX * k, SURFACE_VERTEX * i, SURFACE_VERTEX * (i + 1));
    return k;
  }
  tri(a: number, b: number, c: number): void {
    this.idx = grown(this.idx, this.ends + 3);
    this.idx[this.ends++] = a;
    this.idx[this.ends++] = b;
    this.idx[this.ends++] = c;
  }
  square(a: number, b: number, c: number, d: number): void {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  /** A flat face over these points, anticlockwise as it is looked at, lit flat. */
  face(points: V3[], coat: Coating): this {
    const n = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
    const first = points.map((p) => this.corner(p, n, coat))[0];
    for (let k = 1; k + 1 < points.length; k++) this.tri(first, first + k, first + k + 1);
    return this;
  }

  /**
   * A flat sheet from `at`, `u` one way and `v` the other, cut `cols` by `rows` so that a coat can vary across it. It faces
   * the way of u × v.
   */
  sheet(at: V3, u: V3, v: V3, cols: number, rows: number, coat: Coating): this {
    const n = unit(cross(u, v));
    const first = this.corners;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const [s, t] = [i / cols, j / rows];
        this.corner(add(at, add(times(u, s), times(v, t))), n, coat, s, t);
      }
    this.stitch(first, rows + 1, cols + 1);
    return this;
  }
  /** Joins a grid of corners already laid down, `rows` by `cols`, from the first of them. */
  stitch(first: number, rows: number, cols: number): void {
    for (let j = 0; j + 1 < rows; j++)
      for (let i = 0; i + 1 < cols; i++) {
        const a = first + j * cols + i;
        this.square(a, a + 1, a + cols + 1, a + cols);
      }
  }

  /**
   * A bar of a section from `a` to `b`, the section's first axis turned to `side`; cut into `lengths` so that a coat can
   * vary along it, with its ends shut if it is told, and lit as round if it is `round`.
   */
  bar(
    section: Section | Section[],
    a: V3,
    b: V3,
    side: V3,
    coat: Coating,
    o: { ends?: boolean; lengths?: number; round?: boolean } = {},
  ): this {
    if (Array.isArray(section[0]?.[0])) {
      for (const one of section as Section[]) this.bar(one, a, b, side, coat, o);
      return this;
    }
    return this.drawnOut(section as Section, a, b, side, coat, o);
  }
  private drawnOut(
    section: Section,
    a: V3,
    b: V3,
    side: V3,
    coat: Coating,
    o: { ends?: boolean; lengths?: number; round?: boolean },
  ): this {
    const along = unit(sub(b, a));
    const across = unit(sub(side, times(along, side[0] * along[0] + side[1] * along[1] + side[2] * along[2])));
    const other = cross(along, across);
    const n = section.length;
    const lengths = o.lengths ?? 1;
    const out = (p: V2, t: number): V3 => {
      const c = add(a, times(sub(b, a), t));
      return add(c, add(times(across, p[0]), times(other, p[1])));
    };
    for (let k = 0; k < (section.open ? n - 1 : n); k++) {
      const [p, q] = [section[k], section[(k + 1) % n]];
      const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
      const l = Math.hypot(dx, dy) || 1;
      const flat = add(times(across, dy / l), times(other, -dx / l));
      const lit = (r: V2): V3 => (o.round ? unit(add(times(across, r[0]), times(other, r[1]))) : flat);
      const first = this.corners;
      for (let j = 0; j <= lengths; j++) {
        this.corner(out(p, j / lengths), lit(p), coat);
        this.corner(out(q, j / lengths), lit(q), coat);
      }
      for (let j = 0; j < lengths; j++) {
        const e = first + j * 2;
        this.square(e, e + 1, e + 3, e + 2);
      }
    }
    if (o.ends && !section.open) {
      const mid: V2 = [section.reduce((s, p) => s + p[0], 0) / n, section.reduce((s, p) => s + p[1], 0) / n];
      for (const [t, way] of [
        [0, -1],
        [1, 1],
      ] as const) {
        const normal = times(along, way);
        const c = this.corner(out(mid, t), normal, coat);
        const first = section.map((p) => this.corner(out(p, t), normal, coat))[0];
        for (let k = 0; k < n; k++) {
          const [e, f] = [first + k, first + ((k + 1) % n)];
          if (way > 0) this.tri(c, e, f);
          else this.tri(c, f, e);
        }
      }
    }
    return this;
  }

  /**
   * A block standing on `at` (its middle, at its foot), square to the frame. `cuts` are how many each way its faces are cut
   * into, and `without` names the faces that nothing sees, which are left out: `-z` for what stands on something.
   */
  block(at: V3, [w, d, h]: V3, coat: Coating, cuts: V3 = [1, 1, 1], without = ''): this {
    const [x, y, z] = [at[0] - w / 2, at[1] - d / 2, at[2]];
    const [cx, cy, cz] = cuts;
    const seen = (face: string) => !without.includes(face);
    if (seen('+z')) this.sheet([x, y, z + h], [w, 0, 0], [0, d, 0], cx, cy, coat);
    if (seen('-z')) this.sheet([x, y + d, z], [w, 0, 0], [0, -d, 0], cx, cy, coat);
    if (seen('-y')) this.sheet([x, y, z], [w, 0, 0], [0, 0, h], cx, cz, coat);
    if (seen('+y')) this.sheet([x + w, y + d, z], [-w, 0, 0], [0, 0, h], cx, cz, coat);
    if (seen('+x')) this.sheet([x + w, y, z], [0, d, 0], [0, 0, h], cy, cz, coat);
    if (seen('-x')) this.sheet([x, y + d, z], [0, -d, 0], [0, 0, h], cy, cz, coat);
    return this;
  }

  /** A pipe of `sides` round a path, `r` wide or as wide as it is told at each point of it, lit as round. */
  pipe(
    path: V3[],
    r: number | ((k: number) => number),
    sides: number,
    coat: Coating,
    o: { shut?: boolean; ends?: boolean } = {},
  ): this {
    const n = path.length;
    const first = this.corners;
    let side: V3 = [0, 0, 1];
    const ways = path.map((_, k) => {
      const before = path[o.shut ? (k + n - 1) % n : Math.max(0, k - 1)];
      const after = path[o.shut ? (k + 1) % n : Math.min(n - 1, k + 1)];
      return unit(sub(after, before));
    });
    if (Math.abs(ways[0][2]) > 0.9) side = [1, 0, 0];
    path.forEach((p, k) => {
      const w = ways[k];
      const dot = side[0] * w[0] + side[1] * w[1] + side[2] * w[2];
      side = unit(sub(side, times(w, dot)));
      const other = cross(w, side);
      const wide = typeof r === 'number' ? r : r(k);
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const m = add(times(side, Math.cos(a)), times(other, Math.sin(a)));
        this.corner(add(p, times(m, wide)), m, coat, s / sides, k / Math.max(1, n - 1));
      }
    });
    const rows = o.shut ? n : n - 1;
    for (let k = 0; k < rows; k++)
      for (let s = 0; s < sides; s++) {
        const [e, f] = [first + k * (sides + 1) + s, first + ((k + 1) % n) * (sides + 1) + s];
        this.square(e, e + 1, f + 1, f);
      }
    if (o.ends && !o.shut)
      for (const k of [0, n - 1]) {
        const w = k ? ways[k] : times(ways[k], -1);
        const c = this.corner(path[k], w, coat);
        const ring = Array.from({ length: sides + 1 }, (_, s) => this.again(first + k * (sides + 1) + s, w));
        for (let s = 0; s < sides; s++)
          if (k) this.tri(c, ring[s], ring[s + 1]);
          else this.tri(c, ring[s + 1], ring[s]);
      }
    return this;
  }

  /**
   * A skin over rings of points, each with as many as the next and going the same way round, lit smoothly all over: a limb,
   * a hull, a fold of cloth. Its ends are shut if it is told.
   */
  loft(rings: V3[][], coat: Coating, ends = false): this {
    const [rows, n] = [rings.length, rings[0].length];
    const first = this.corners;
    const mids = rings.map((r) =>
      times(
        r.reduce((s, p) => add(s, p), [0, 0, 0] as V3),
        1 / n,
      ),
    );
    for (let j = 0; j < rows; j++)
      for (let i = 0; i <= n; i++) {
        const [p, k] = [rings[j][i % n], i % n];
        const round = sub(rings[j][(k + 1) % n], rings[j][(k + n - 1) % n]);
        const along = sub(rings[Math.min(rows - 1, j + 1)][k], rings[Math.max(0, j - 1)][k]);
        let m = unit(cross(round, along));
        const out = sub(p, mids[j]);
        if (m[0] * out[0] + m[1] * out[1] + m[2] * out[2] < 0) m = times(m, -1);
        this.corner(p, m, coat, i / n, j / (rows - 1));
      }
    this.stitch(first, rows, n + 1);
    if (ends)
      for (const j of [0, rows - 1]) {
        const way = unit(sub(mids[j], mids[j ? j - 1 : 1]));
        const c = this.corner(mids[j], way, coat);
        const e = rings[j].map((p) => this.corner(p, way, coat))[0];
        for (let i = 0; i < n; i++) this.tri(c, e + i, e + ((i + 1) % n));
      }
    return this;
  }
  /** A limb along a path, oval across: at each point as wide as `radii` says along `side` and across it. `lump` moves its skin out by so much, for folds. */
  limb(
    path: V3[],
    radii: V2[],
    sides: number,
    side: V3,
    coat: Coating,
    o: { ends?: boolean; lump?: (p: V3) => number } = {},
  ): this {
    const rings = path.map((p, k) => {
      const w = unit(sub(path[Math.min(path.length - 1, k + 1)], path[Math.max(0, k - 1)]));
      const a = unit(sub(side, times(w, side[0] * w[0] + side[1] * w[1] + side[2] * w[2])));
      const b = cross(w, a);
      return Array.from({ length: sides }, (_, s): V3 => {
        const t = (s / sides) * Math.PI * 2;
        const way = add(times(a, Math.cos(t) * radii[k][0]), times(b, Math.sin(t) * radii[k][1]));
        const q = add(p, way);
        return o.lump ? add(q, times(unit(way), o.lump(q))) : q;
      });
    });
    return this.loft(rings, coat, o.ends);
  }

  /** A shape turned about Z from [radius, height] points, going up; each length lit flat, or as one curve if `round`. */
  turned(points: V2[], sides: number, coat: Coating, round = false): this {
    const facing = (a: V2, b: V2): V2 => {
      const [dr, dz] = [b[0] - a[0], b[1] - a[1]];
      const l = Math.hypot(dr, dz) || 1;
      return [dz / l, -dr / l];
    };
    for (let k = 0; k + 1 < points.length; k++) {
      const [a, b] = [points[k], points[k + 1]];
      const flat = facing(a, b);
      const joined = (i: number): V2 => {
        if (!round || i <= 0 || i >= points.length - 1) return flat;
        const [p, q] = [facing(points[i - 1], points[i]), facing(points[i], points[i + 1])];
        const l = Math.hypot(p[0] + q[0], p[1] + q[1]) || 1;
        return [(p[0] + q[0]) / l, (p[1] + q[1]) / l];
      };
      const first = this.corners;
      for (const [p, m] of [
        [a, joined(k)],
        [b, joined(k + 1)],
      ] as const)
        for (let s = 0; s <= sides; s++) {
          const t = (s / sides) * Math.PI * 2;
          const [c, n] = [Math.cos(t), Math.sin(t)];
          this.corner([p[0] * c, p[0] * n, p[1]], [m[0] * c, m[0] * n, m[1]], coat, s / sides, k ? 1 : 0);
        }
      const above = first + sides + 1;
      for (let s = 0; s < sides; s++)
        if (a[0] === 0) this.tri(first + s, above + s + 1, above + s);
        else if (b[0] === 0) this.tri(first + s, first + s + 1, above + s);
        else this.square(first + s, first + s + 1, above + s + 1, above + s);
    }
    return this;
  }

  /** A bolt's head at each place, standing out along `way`: four sides that come to a point, which is all that is seen of one. */
  studs(r: number, at: V3[], way: V3, coat: Coating): this {
    const side: V3 = Math.abs(way[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    const other = cross(way, side);
    for (const p of at) {
      const top = this.corner(add(p, times(way, r)), way, coat);
      const foot = [0, 1, 2, 3].map((k) => {
        const [x, y] = [
          [1, 1],
          [-1, 1],
          [-1, -1],
          [1, -1],
        ][k];
        const out = add(times(side, x), times(other, y));
        return this.corner(add(p, times(out, r)), add(way, times(out, 0.8)), coat);
      });
      for (let k = 0; k < 4; k++) this.tri(top, foot[k], foot[(k + 1) % 4]);
    }
    return this;
  }

  /** A mesh made elsewhere, coated; cut finer, given a length, until no edge of it is longer, for a coat to have corners to be told at. */
  mesh(whole: Mesh, coat: Coating, longest = 0): this {
    const m = longest > 0 ? cutFiner(whole, longest) : whole;
    const first = this.corners;
    const { positions: p, normals: n, uvs, surface, indices } = m;
    for (let k = 0; k < p.length / 3; k++) {
      this.corner(
        [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]],
        [n[k * 3], n[k * 3 + 1], n[k * 3 + 2]],
        coat,
        uvs[k * 2] ?? 0,
        uvs[k * 2 + 1] ?? 0,
      );
      if (surface) this.srf[(first + k) * SURFACE_VERTEX + 4] += surface[k * SURFACE_VERTEX + 4];
    }
    this.idx = grown(this.idx, this.ends + indices.length);
    for (let k = 0; k < indices.length; k++) this.idx[this.ends++] = first + indices[k];
    return this;
  }

  build(): Mesh {
    return {
      positions: this.pos.slice(0, 3 * this.corners),
      normals: this.nrm.slice(0, 3 * this.corners),
      uvs: this.uv.slice(0, 2 * this.corners),
      surface: this.srf.slice(0, SURFACE_VERTEX * this.corners),
      indices: this.idx.slice(0, this.ends),
    };
  }
}

/** A mesh with every edge longer than `longest` halved, and halved again. Two triangles that share an edge halve it at the one place, so no crack opens. */
function cutFiner({ positions, normals, uvs, indices }: Mesh, longest: number): Mesh {
  const [p, n, t] = [Array.from(positions), Array.from(normals), Array.from(uvs)];
  const made = new Map<string, number>();
  const long = (a: number, b: number) =>
    Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
  const between = (a: number, b: number): number => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    const had = made.get(key);
    if (had !== undefined) return had;
    const i = p.length / 3;
    for (let c = 0; c < 3; c++) {
      p.push((p[a * 3 + c] + p[b * 3 + c]) / 2);
      n.push((n[a * 3 + c] + n[b * 3 + c]) / 2);
    }
    for (let c = 0; c < 2; c++) t.push(((t[a * 2 + c] ?? 0) + (t[b * 2 + c] ?? 0)) / 2);
    made.set(key, i);
    return i;
  };
  const out: number[] = [];
  const cut = (a: number, b: number, c: number): void => {
    const [ab, bc, ca] = [long(a, b), long(b, c), long(c, a)];
    const most = Math.max(ab, bc, ca);
    if (most <= longest) {
      out.push(a, b, c);
      return;
    }
    // turned so that the longest edge is the first
    const [i, j, k] = most === ab ? [a, b, c] : most === bc ? [b, c, a] : [c, a, b];
    const mid = between(i, j);
    cut(i, mid, k);
    cut(mid, j, k);
  };
  for (let k = 0; k < indices.length; k += 3) cut(indices[k], indices[k + 1], indices[k + 2]);
  return {
    positions: new Float32Array(p),
    normals: new Float32Array(n),
    uvs: new Float32Array(t),
    indices: new Uint32Array(out),
  };
}
