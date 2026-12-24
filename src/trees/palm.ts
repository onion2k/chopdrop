/**
 * The coconut palm: a ringed stem that leans and curves up to the light, and a head of long fronds, the new ones standing, the old ones
 * hanging, the dead ones brown against the stem. A frond is a rib that arches over under its own weight, with a row of leaflets hanging
 * from either side of it, so it is an open blade from above and a fringe from beside.
 */
import { seeded, type Random } from '../random';
import { PALM, type Cell } from './atlas';
import {
  about,
  add,
  between,
  built,
  clamp,
  cross,
  curve,
  DEAD,
  LEAVES,
  SHADE,
  unit,
  WOOD,
  type Built,
  type Detail,
  type Leaves,
  type V3,
} from './leaves';

/** Where the head of every palm is over its foot: what the game has as its shape. */
const HEAD: V3 = [1.6, 0.4, 7.8];

const PALMS: readonly { fronds: number; dead: number; bend: number; long: number }[] = [
  { fronds: 19, dead: 4, bend: 1, long: 4.7 },
  { fronds: 16, dead: 7, bend: 1.5, long: 4.4 },
  { fronds: 22, dead: 2, bend: 0.5, long: 4.6 },
];

/** How many steps a frond's curve is worked out in, which all the lengths it is cut to go into. */
const FINE = 24;

interface Frond {
  cell: Cell;
  way: number;
  /** How far up it sets out, and how fast it comes over, in radians. */
  rise: number;
  over: number;
  long: number;
  /** How far its leaflets hang from flat, in radians, and how long they are. */
  hang: number;
  wide: number;
  open: number;
  light: number;
  hue: number;
  twist: number;
}

function frond(mesh: Leaves, head: V3, f: Frond, lengths: number): void {
  const out: V3 = [Math.cos(f.way), Math.sin(f.way), 0];
  const side: V3 = [-out[1], out[0], 0];
  let p = add(head, out, 0.1);
  let angle = f.rise;
  // one curve, worked out finely and then cut into as many lengths as are wanted, so that it is where it was with fewer
  const step = f.long / FINE;
  const every = FINE / lengths;
  const rows: { p: V3; way: V3; up: V3 }[] = [];
  for (let k = 0; k <= FINE; k++) {
    const way: V3 = [out[0] * Math.cos(angle), out[1] * Math.cos(angle), Math.sin(angle)];
    if (k % every === 0) rows.push({ p, way, up: unit(cross(way, side)) });
    p = add(p, way, step);
    // most of the bend is past the middle, where it is thin
    angle = Math.max(-1.5, angle - (f.over * (0.5 + (1.1 * (k + 0.5)) / FINE)) / FINE);
  }
  for (const s of [-1, 1]) {
    const hang = f.hang + s * f.twist;
    mesh.strip(
      rows.map(({ p: q, way, up }, k) => {
        const t = k / lengths;
        const flat = add([0, 0, 0], side, s);
        const lay = unit(
          add(add([0, 0, 0], flat, Math.cos(hang)), up[2] < 0 ? ([-up[0], -up[1], -up[2]] as V3) : up, -Math.sin(hang)),
        );
        // the leaflets give at their ends, straight down
        const end = add(add(q, lay, f.wide), [0, 0, 1], -0.14 * f.wide * (1 + t));
        const face = unit(cross(way, lay));
        const n = unit(
          add(face[2] < 0 ? ([-face[0], -face[1], -face[2]] as V3) : face, [out[0] * 0.25, out[1] * 0.25, 0.35]),
        );
        return { near: q, far: end, n, u: f.cell.u + t * f.cell.w };
      }),
      [f.hue + f.cell.v, f.hue + f.cell.v + f.cell.h],
      f.open,
      f.light,
    );
  }
}

export function palm(variant: number): Built {
  const of = PALMS[variant];
  const list = (r: Random): Frond[] => {
    const out: Frond[] = [];
    const turn = r() * 6;
    for (let k = 0; k < of.fronds; k++) {
      // the youngest first, standing; each after it lower
      const age = (k + 0.5) / of.fronds;
      out.push({
        cell: PALM.fronds[Math.floor(r() * 2.6)],
        way: turn + k * 2.39996 + about(r, 0.25),
        rise: 1.12 - 1.4 * age + about(r, 0.14),
        over: between(r, 1.0, 1.45) + 0.25 * (1 - age),
        long: of.long * between(r, 0.86, 1.06) * (age < 0.12 ? 0.75 : 1),
        hang: 0.42 + 0.7 * age + about(r, 0.16),
        wide: between(r, 0.86, 1.08) * (age < 0.12 ? 0.6 : 1),
        open: 0.95 - 0.5 * age * age,
        light: r(),
        hue: Math.floor(5 + 8 * age * r() + 2 * r()),
        twist: about(r, 0.35),
      });
    }
    for (let k = 0; k < of.dead; k++)
      out.push({
        cell: PALM.dead,
        way: turn + 1 + k * 2.1 + about(r, 0.5),
        rise: between(r, -1.15, -0.6),
        over: between(r, 0.6, 1.1),
        long: between(r, 2.4, 3.4),
        hang: between(r, 0.9, 1.25),
        wide: between(r, 0.5, 0.75),
        open: between(r, 0.5, 0.75),
        light: r(),
        hue: DEAD,
        twist: about(r, 0.3),
      });
    return out;
  };
  const make = (d: Detail, mesh: Leaves): void => {
    const fine = d === WOOD;
    const b = of.bend;
    if (mesh.solid || d === SHADE) {
      const stem = curve(
        [[-0.15 * b, 0, -0.4], [0.02, 0.02, 0.35], [0.12 * b, 0.02, 2.4], [0.55 + 0.1 * b, 0.12, 5.2], HEAD],
        fine ? 3 : 1,
      );
      const girth = stem.map((p) => 0.17 + 0.2 * Math.exp(-Math.max(0, p[2]) * 1.9) - 0.005 * p[2]);
      mesh.tube(PALM.bark, stem, girth, fine ? 8 : d === SHADE ? 3 : 5, (p) => 0.93 - 0.4 * clamp((p[2] - 6.6) / 1.2));
    }
    if (mesh.solid) {
      // the husk about the head, and the nuts under it
      const r = seeded(501 + variant);
      mesh.lump(add(HEAD, [0, 0, 1], 0.05), [0.3, 0.3, 0.5], fine ? 7 : 4, fine ? 4 : 2, 0.55, r);
      if (fine)
        for (let k = 0; k < 7; k++) {
          const a = k * 0.95 + r() * 0.3;
          const at = add(HEAD, [Math.cos(a) * 0.34, Math.sin(a) * 0.34, -0.22 - 0.16 * (k % 2)]);
          mesh.lump(at, [0.13, 0.13, 0.17], 6, 4, 0.7, r);
        }
      return;
    }
    // in fewer lengths the farther off it is, and never in fewer fronds, whose tips are what a palm is known by
    const lengths = d === LEAVES[0] ? 8 : d === LEAVES[1] ? 6 : d === SHADE || d === LEAVES[4] ? 2 : 3;
    for (const f of list(seeded(521 + variant))) frond(mesh, HEAD, f, lengths);
  };
  return built(0.085, make, true);
}
