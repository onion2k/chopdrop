/**
 * The forms the helicopter is made of: a lofted skin with openings cut in it, aerofoils, tubes, and what is seated on a
 * skin. A hull is a row of sections along X, each a rounded box of its own width, height and squareness, with a smooth
 * line drawn through each of those from section to section. A place on it is where along it, and what angle round it:
 * nothing is the roof, a half turn the belly. Over it is laid a net of a few lines named by hand (the edges of the
 * doors, the sills), and the skin is cut into faces between them, so that a window is an opening in the skin and no
 * face crosses its edge.
 *
 * Shapes and numbers only. Nothing here knows what it is making, or draws.
 */
import { sweep } from 'artshape-render/mesh/sweep';
import { circle } from 'artshape-render/geom/profile';
import { catmullRom, resample } from 'artshape-render/geom/curve';
import { mergeMeshes, type Mesh } from 'artshape-render/mesh/types';
import { skin, type V3 } from './shapes';

/**
 * A section: where along, half its width, its bottom and top, how high it is widest, and how square it is over that and
 * under it (two is round).
 */
export type Section = readonly [
  x: number,
  half: number,
  bottom: number,
  top: number,
  widest: number,
  over: number,
  under: number,
];

const unit = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class Loft {
  constructor(private readonly sections: readonly Section[]) {}

  /**
   * One of a section's measures at `x`, on a smooth line through all of them that never swings past two that are alike.
   */
  private measure(k: number, x: number): number {
    const s = this.sections;
    let i = 0;
    while (i < s.length - 2 && x > s[i + 1][0]) i++;
    const [b, c] = [s[i], s[i + 1]],
      h = c[0] - b[0],
      t = Math.min(1, Math.max(0, (x - b[0]) / h)),
      rise = (c[k] - b[k]) / h;
    const slope = (a: Section | undefined, d: Section | undefined, near: Section) => {
      if (!a || !d) return rise;
      const [p, q] = [(near[k] - a[k]) / (near[0] - a[0]), (d[k] - near[k]) / (d[0] - near[0])];
      return p * q <= 0 ? 0 : (2 * p * q) / (p + q);
    };
    const [m, n] = [slope(s[i - 1], c, b) * h, slope(b, s[i + 2], c) * h],
      t2 = t * t,
      t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * n;
  }

  /** The place at `x` along and `a` round, `a` nothing at the roof and growing down the left side. */
  at(x: number, a: number): V3 {
    const [c, s] = [Math.cos(a), Math.sin(a)],
      widest = this.measure(4, x),
      over = c >= 0;
    const e = 2 / this.measure(over ? 5 : 6, x),
      reach = over ? this.measure(3, x) - widest : widest - this.measure(2, x);
    return [
      x,
      this.measure(1, x) * Math.sign(s) * Math.abs(s) ** e,
      widest + Math.max(reach, 0.001) * Math.sign(c) * Math.abs(c) ** e,
    ];
  }

  /** Which way the skin faces there. */
  facing(x: number, a: number): V3 {
    const d = 0.004,
      [p, q, r, s] = [this.at(x - d, a), this.at(x + d, a), this.at(x, a - d * 4), this.at(x, a + d * 4)];
    const n = unit(cross([s[0] - r[0], s[1] - r[1], s[2] - r[2]], [q[0] - p[0], q[1] - p[1], q[2] - p[2]]));
    const here = this.at(x, a),
      out = n[1] * here[1] + n[2] * (here[2] - this.measure(4, x));
    return out < 0 ? [-n[0], -n[1], -n[2]] : n;
  }

  /** The measures at even steps along it, worked out once, for what asks of a great many places. */
  private table: Float32Array | null = null;
  /** About how far outside the hull a place is, in metres, and under nought within it. */
  outside(x: number, y: number, z: number): number {
    const s = this.sections,
      [x0, x1] = [s[0][0], s[s.length - 1][0]],
      n = 96;
    if (!this.table) {
      this.table = new Float32Array((n + 1) * 6);
      for (let i = 0; i <= n; i++)
        for (let k = 0; k < 6; k++) this.table[i * 6 + k] = this.measure(k + 1, x0 + ((x1 - x0) * i) / n);
    }
    const past = Math.max(x0 - x, x - x1, 0),
      o = Math.round((Math.min(x1, Math.max(x0, x)) - x0) * (n / (x1 - x0))) * 6,
      t = this.table;
    const over = z > t[o + 3],
      half = Math.max(t[o], 0.01),
      tall = Math.max(over ? t[o + 2] - t[o + 3] : t[o + 3] - t[o + 1], 0.01),
      e = over ? t[o + 4] : t[o + 5];
    const out = ((Math.abs(y) / half) ** e + (Math.abs(z - t[o + 3]) / tall) ** e) ** (1 / e) - 1,
      d = out * Math.min(half, tall);
    return past > 0 ? Math.hypot(past, Math.max(d, 0)) : d;
  }

  /** The angle on the left side at which the skin at `x` is at the height `z`. */
  angleAt(x: number, z: number): number {
    let [lo, hi] = [0, Math.PI];
    for (let k = 0; k < 26; k++) {
      const mid = (lo + hi) / 2;
      if (this.at(x, mid)[2] > z) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }
}

/**
 * The lines of a net: columns along the hull, each a place (x and angle) on every row, and into how many faces the gaps
 * between are cut.
 */
export interface Net {
  readonly loft: Loft;
  readonly columns: readonly (readonly (readonly [x: number, a: number])[])[];
  readonly along: readonly number[];
  readonly round: readonly number[];
}

/**
 * An opening: the block of the net it is cut in, by its first and last columns and rows, the part of the block it takes
 * (each from −1 to 1), and how square it is.
 */
export interface Opening {
  readonly block: readonly [from: number, to: number, top: number, foot: number];
  readonly part: readonly [from: number, to: number, top: number, foot: number];
  readonly square: number;
}

const sum = (n: readonly number[], to: number) => n.slice(0, to).reduce((a, b) => a + b, 0);

/** The place on the hull at a count of faces along and round. */
function netted(net: Net, u: number, v: number): [number, number] {
  let [i, j] = [0, 0];
  while (i < net.along.length - 1 && u > net.along[i]) u -= net.along[i++];
  while (j < net.round.length - 1 && v > net.round[j]) v -= net.round[j++];
  const [s, t] = [u / net.along[i], v / net.round[j]];
  const mix = (k: 0 | 1) => {
    const [a, b, c, d] = [
      net.columns[i][j][k],
      net.columns[i + 1][j][k],
      net.columns[i][j + 1][k],
      net.columns[i + 1][j + 1][k],
    ];
    return (a * (1 - s) + b * s) * (1 - t) + (c * (1 - s) + d * s) * t;
  };
  return [mix(0), mix(1)];
}

/**
 * Where an opening's edge is, at `size` times its own size, as places on the hull: twice as many as the faces round its
 * block, going round it once.
 */
function edgeOf(net: Net, hole: Opening, size = 1): [x: number, a: number][] {
  const [i0, i1, j0, j1] = hole.block,
    [p0, p1, q0, q1] = hole.part;
  const [u0, u1, v0, v1] = [sum(net.along, i0), sum(net.along, i1), sum(net.round, j0), sum(net.round, j1)];
  return outerOf(u1 - u0, v1 - v0, 2).map(([p, q]) => {
    const m = hole.square,
      k = size / (Math.abs(p) ** m + Math.abs(q) ** m) ** (1 / m);
    const [s, t] = [(p0 + p1) / 2 + (p * k * (p1 - p0)) / 2, (q0 + q1) / 2 + (q * k * (q1 - q0)) / 2];
    return netted(net, u0 + ((s + 1) / 2) * (u1 - u0), v0 + ((t + 1) / 2) * (v1 - v0));
  });
}

/** The edge of a block `nu` faces by `nv`, as places from −1 to 1, `fine` to a face, going round it once. */
function outerOf(nu: number, nv: number, fine = 1): [number, number][] {
  const out: [number, number][] = [];
  const [n, m] = [nu * fine, nv * fine];
  for (let k = 0; k < n; k++) out.push([(k / n) * 2 - 1, -1]);
  for (let k = 0; k < m; k++) out.push([1, (k / m) * 2 - 1]);
  for (let k = 0; k < n; k++) out.push([1 - (k / n) * 2, 1]);
  for (let k = 0; k < m; k++) out.push([-1, 1 - (k / m) * 2]);
  return out;
}

/** One flat side of a solid, facing out of it: `n`, and how far along that it is from nought. */
export interface Cut {
  readonly n: V3;
  readonly d: number;
}
/**
 * A mesh with a hole through it: what of it is inside a solid of flat sides taken away, by its faces being cut along each side in turn. What
 * is outside a side is kept, and what is inside goes on to the next.
 */
export function without({ positions: p, normals: n, uvs, indices }: Mesh, solid: readonly Cut[]): Mesh {
  const floats = 8;
  const corner = (v: number): number[] => [...p.slice(v * 3, v * 3 + 3), ...n.slice(v * 3, v * 3 + 3), uvs[v * 2] ?? 0, uvs[v * 2 + 1] ?? 0]; // prettier-ignore
  const m = new Making();
  for (let v = 0; v < p.length / 3; v++) m.corner(...split(corner(v)));
  const over = ({ n: way, d }: Cut, q: readonly number[]) => way[0] * q[0] + way[1] * q[1] + way[2] * q[2] - d;
  for (let t = 0; t < indices.length; t += 3) {
    const face = [indices[t], indices[t + 1], indices[t + 2]];
    let left = face.map(corner);
    // most are nowhere near it, and stay as they are
    if (solid.some((side) => left.every((q) => over(side, q) >= 0))) {
      m.face(face[0], face[1], face[2]);
      continue;
    }
    for (const side of solid) {
      const [kept, on]: number[][][] = [[], []];
      left.forEach((q, k) => {
        const next = left[(k + 1) % left.length],
          [a, b] = [over(side, q), over(side, next)];
        (a >= 0 ? kept : on).push(q);
        if (a >= 0 === b >= 0) return;
        const across = Array.from({ length: floats }, (_, i) => q[i] + (next[i] - q[i]) * (a / (a - b)));
        kept.push(across);
        on.push(across);
      });
      const made = kept.map((q) => m.corner(...split(q)));
      for (let k = 1; k + 1 < made.length; k++) m.face(made[0], made[k], made[k + 1]);
      left = on;
      if (left.length < 3) break;
    }
  }
  return m.done();
}
/** A corner's numbers, as `Making` takes them. */
const split = ([x, y, z, a, b, c, u, v]: readonly number[]): [V3, V3, number, number] => [
  [x, y, z],
  unit([a, b, c]),
  u,
  v,
];

/** A mesh being made: its corners with their facings, and its faces, each turned to look the way its corners do. */
export class Making {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly uv: number[] = [];
  private readonly i: number[] = [];
  corner(p: V3, n: V3, u = 0, v = 0): number {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    return this.p.length / 3 - 1;
  }
  face(a: number, b: number, c: number): void {
    const { p, n } = this;
    const at = (k: number): V3 => [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]];
    const [q, r, s] = [at(a), at(b), at(c)];
    const f = cross([r[0] - q[0], r[1] - q[1], r[2] - q[2]], [s[0] - q[0], s[1] - q[1], s[2] - q[2]]);
    if (Math.hypot(...f) < 1e-9) return;
    let way = 0;
    for (const k of [a, b, c]) way += f[0] * n[k * 3] + f[1] * n[k * 3 + 1] + f[2] * n[k * 3 + 2];
    if (way >= 0) this.i.push(a, b, c);
    else this.i.push(a, c, b);
  }
  quad(a: number, b: number, c: number, d: number): void {
    this.face(a, b, c);
    this.face(a, c, d);
  }
  done(): Mesh {
    return {
      positions: new Float32Array(this.p),
      normals: new Float32Array(this.n),
      uvs: new Float32Array(this.uv),
      indices: new Uint32Array(this.i),
    };
  }
}

/**
 * The left side's place as it is on `side` (1 the left and −1 the right), `grow` proud of the skin, facing out or in.
 */
function placed(loft: Loft, x: number, a: number, side: number, grow: number, inward: boolean): [V3, V3] {
  const p = loft.at(x, a),
    n = loft.facing(x, a);
  // the two sides meet along the roof and the belly, and are lit as one there
  if (a < 1e-6 || a > Math.PI - 1e-6) n[1] = 0;
  const f = unit(n),
    way = inward ? -1 : 1;
  return [
    [p[0] + f[0] * grow, (p[1] + f[1] * grow) * side, p[2] + f[2] * grow],
    [f[0] * way, f[1] * side * way, f[2] * way],
  ];
}

/**
 * The skin over a net, both sides of it, with its openings cut out at `open` times their size; `grow` proud of the hull,
 * and facing in if it is a lining.
 */
export function skinOver(net: Net, holes: readonly Opening[], grow = 0, inward = false, open = 1): Mesh {
  const m = new Making();
  const [nu, nv] = [sum(net.along, net.along.length), sum(net.round, net.round.length)];
  const blocks = holes.map(({ block: [i0, i1, j0, j1] }) => [
    sum(net.along, i0),
    sum(net.along, i1),
    sum(net.round, j0),
    sum(net.round, j1),
  ]);
  for (const side of [1, -1]) {
    const grid: number[] = [];
    for (let u = 0; u <= nu; u++)
      for (let v = 0; v <= nv; v++) grid.push(m.corner(...placed(net.loft, ...netted(net, u, v), side, grow, inward)));
    const at = (u: number, v: number) => grid[u * (nv + 1) + v];
    for (let u = 0; u < nu; u++)
      for (let v = 0; v < nv; v++)
        if (!blocks.some(([u0, u1, v0, v1]) => u >= u0 && u < u1 && v >= v0 && v < v1))
          m.quad(at(u, v), at(u + 1, v), at(u + 1, v + 1), at(u, v + 1));
    holes.forEach((hole, h) => {
      const [u0, u1, v0, v1] = blocks[h];
      const outer = outerOf(u1 - u0, v1 - v0).map(([p, q]) =>
        at(Math.round(u0 + ((p + 1) / 2) * (u1 - u0)), Math.round(v0 + ((q + 1) / 2) * (v1 - v0))),
      );
      const inner = edgeOf(net, hole, open).map(([x, a]) => m.corner(...placed(net.loft, x, a, side, grow, inward)));
      const [n, k2] = [outer.length, inner.length];
      for (let k = 0; k < n; k++) {
        const [a, b] = [outer[k], outer[(k + 1) % n]],
          [p, q, r] = [inner[k * 2], inner[k * 2 + 1], inner[(k * 2 + 2) % k2]];
        m.face(a, p, q);
        m.face(a, q, b);
        m.face(b, q, r);
      }
    });
  }
  return m.done();
}

/**
 * What fills an opening, `grow` proud of the skin (under nought, set back in it), in rings drawn in to its middle, on
 * both sides, as many as it is curved. Its uvs are nought in the middle of it and one from there at its rim.
 */
export function paneIn(net: Net, hole: Opening, grow: number, size: number, inner: readonly number[]): Mesh {
  const m = new Making();
  for (const side of [1, -1]) {
    const rings = [1, ...inner].map((s) =>
      edgeOf(net, hole, s * size).map(([x, a], k, all) => {
        const turn = (k / all.length) * Math.PI * 2;
        return m.corner(...placed(net.loft, x, a, side, grow, false), Math.cos(turn) * s, Math.sin(turn) * s);
      }),
    );
    const n = rings[0].length;
    for (let r = 0; r + 1 < rings.length; r++)
      for (let k = 0; k < n; k++)
        m.quad(rings[r][k], rings[r][(k + 1) % n], rings[r + 1][(k + 1) % n], rings[r + 1][k]);
    const [x, a] = edgeOf(net, hole, 0)[0],
      mid = m.corner(...placed(net.loft, x, a, side, grow, false), 0, 0);
    for (let k = 0; k < n; k++) m.face(rings[inner.length][k], rings[inner.length][(k + 1) % n], mid);
  }
  return m.done();
}

/**
 * A seal round an opening: a strip from `inner` to `outer` times its size, standing `proud` of the skin, and drawn down
 * into the opening by `deep`, if by anything. With `lip` it has an edge of its own all round it, and without it slopes
 * up from the skin, for one too low for an edge to be seen.
 */
export function sealOf(
  net: Net,
  hole: Opening,
  inner: number,
  outer: number,
  proud: number,
  deep: number,
  lip = true,
): Mesh {
  const m = new Making();
  for (const side of [1, -1]) {
    const ring = (size: number, grow: number) =>
      edgeOf(net, hole, size).map(([x, a]) => placed(net.loft, x, a, side, grow, false));
    const [a, b, c, d] = [
      ring(outer, -0.004),
      ring(lip ? outer - 0.006 : outer, lip ? proud : -0.001),
      ring(inner, proud),
      ring(inner, -deep),
    ];
    const n = a.length;
    const strip = (p: [V3, V3][], q: [V3, V3][], lit: (k: number) => V3, every = 1) => {
      const from = p.map(([at], k) => m.corner(at, lit(k))),
        to = q.map(([at], k) => m.corner(at, lit(k)));
      for (let k = 0; k < n; k += every) m.quad(from[k], from[(k + every) % n], to[(k + every) % n], to[k]);
    };
    if (lip) strip(a, b, (k) => b[k][1]);
    strip(b, c, (k) => b[k][1]);
    if (!deep) continue;
    // the reveal, facing the middle of the opening, in lengths twice the seal's, since it is in the shade behind it
    const mid = c.reduce<V3>((s, [p]) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]);
    strip(c, d, (k) => unit([mid[0] - c[k][0][0], mid[1] - c[k][0][1], mid[2] - c[k][0][2]]), 2);
  }
  return m.done();
}

/**
 * A mesh made about nought seated on a skin: its Z out from it, its X along the hull, `lift` clear of it, turned about
 * its own Z by `turn`; on the left, or with `side` −1 on the right.
 */
export function seated(mesh: Mesh, loft: Loft, x: number, a: number, side = 1, lift = 0, turn = 0): Mesh {
  const [at, z] = placed(loft, x, a, side, lift, false);
  const along = Math.abs(z[0]) > 0.999 ? ([0, 1, 0] as V3) : ([1, 0, 0] as V3);
  const y0 = unit(cross(z, along)),
    x0 = cross(y0, z);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const X: V3 = [x0[0] * c + y0[0] * s, x0[1] * c + y0[1] * s, x0[2] * c + y0[2] * s],
    Y: V3 = [y0[0] * c - x0[0] * s, y0[1] * c - x0[1] * s, y0[2] * c - x0[2] * s];
  const turned = (v: Float32Array, k: number, by: V3): V3 => [
    X[0] * v[k] + Y[0] * v[k + 1] + z[0] * v[k + 2] + by[0],
    X[1] * v[k] + Y[1] * v[k + 1] + z[1] * v[k + 2] + by[1],
    X[2] * v[k] + Y[2] * v[k + 1] + z[2] * v[k + 2] + by[2],
  ];
  const positions = new Float32Array(mesh.positions.length),
    normals = new Float32Array(mesh.normals.length);
  for (let k = 0; k < positions.length; k += 3) {
    positions.set(turned(mesh.positions, k, at), k);
    normals.set(turned(mesh.normals, k, [0, 0, 0]), k);
  }
  return { ...mesh, positions, normals };
}

/** An aerofoil's outline: how far along the chord, and how much of its half thickness it has there. */
const FOIL: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.025, 0.42],
  [0.1, 0.74],
  [0.28, 1],
  [0.5, 0.9],
  [0.75, 0.52],
  [1, 0.07],
];
/** A section of a wing: its leading edge, its chord and how thick it is, and how far its nose is turned up. */
interface WingSection {
  readonly at: V3;
  readonly chord: number;
  readonly thick: number;
  readonly twist?: number;
}
/** A wing through its sections, its chord running aft (−X) from each leading edge, and as thick the way `up` points. */
export function wing(sections: readonly WingSection[], up: V3, crease = 0.6): Mesh {
  const ribs = sections.map(({ at, chord, thick, twist = 0 }) => {
    const [c, s] = [Math.cos(twist), Math.sin(twist)];
    const back: V3 = [-c - up[0] * s, -up[1] * s, -up[2] * s],
      rise: V3 = [up[0] * c - s, up[1] * c, up[2] * c];
    const point = (t: number, h: number): V3 => [0, 1, 2].map((k) => at[k] + back[k] * chord * t + rise[k] * h) as V3;
    return [
      ...FOIL.map(([t, h]) => point(t, (h * thick) / 2)),
      ...FOIL.slice(1)
        .reverse()
        .map(([t, h]) => point(t, (-h * thick) / 2)),
    ];
  });
  return outward(skin(ribs, crease));
}

/** A closed mesh, turned inside out if it is so already: told by whether what it holds is more than nothing. */
export function outward(mesh: Mesh): Mesh {
  const { positions: p, indices } = mesh;
  let holds = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
    holds +=
      p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) +
      p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) +
      p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  if (holds >= 0) return mesh;
  const turned = indices.slice();
  for (let t = 0; t < turned.length; t += 3) [turned[t + 1], turned[t + 2]] = [turned[t + 2], turned[t + 1]];
  return { ...mesh, normals: mesh.normals.map((n) => -n), indices: turned };
}

/**
 * A tube through these points, smooth between them, `steps` lengths of it. Its corners are its own, so that it can be
 * given a finish.
 */
export function pipe(
  points: readonly V3[],
  r: number,
  steps = points.length * 3,
  sides = 8,
  taper?: (t: number) => number,
): Mesh {
  const path = points.length > 2 ? resample(catmullRom([...points]), steps + 1) : [...points];
  const { positions, normals, uvs, indices } = mergeMeshes([
    sweep(path, { profile: circle(r, sides), caps: true, ...(taper ? { taper } : {}) }),
  ]);
  return { positions, normals, uvs, indices };
}
