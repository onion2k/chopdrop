/** What is left of a tree that has died standing: its trunk, its limbs broken short, and a few bare twigs, grey as driftwood. */
import { seeded, type Random } from '../random';
import { BROADLEAF, PINE, type Foliage } from './atlas';
import {
  about,
  acrossOf,
  add,
  between,
  built,
  curve,
  lerp,
  SHADE,
  tapered,
  unit,
  WHOLE,
  WOOD,
  type Built,
  type Detail,
  type Leaves,
  type V3,
} from './leaves';

/** The least of its twigs a dead tree has, since it has nothing else. */
const LEAST = 0.4;

/** The twigs at the end of a limb, on a card of them. */
function twigs(mesh: Leaves, r: Random, of: Foliage, tip: V3, way: V3, size: number): void {
  const along = unit(add(way, [about(r, 0.5), about(r, 0.5), 0.3]));
  mesh.spray({
    cell: of.twigs,
    root: add(tip, along, -0.15),
    along,
    side: acrossOf(along, r() * 3),
    long: size,
    wide: size,
    droop: [0, 0, -0.1],
    facing: () => unit([along[0], along[1], 0.6]),
    open: () => 0.9,
    hue: 0,
    rows: WHOLE,
    under: 1,
    bare: true,
  });
}

/** A limb and the two that come off it, each with a chance of its own, so that the twigs are at the end of the limb the wood has whichever of them is being built. */
function limb(
  mesh: Leaves,
  seed: number,
  d: Detail,
  from: V3,
  way: V3,
  long: number,
  wide: number,
  left: number,
): void {
  const r = seeded(seed);
  const to = add(from, way, long);
  const fine = d === WOOD;
  const path = curve(
    [from, add(lerp(from, to, 0.5), [about(r, 0.12) * long, about(r, 0.12) * long, about(r, 0.1) * long]), to],
    2,
  );
  if (mesh.solid || d === SHADE)
    mesh.tube(
      BROADLEAF.bark,
      fine ? path : [from, path[2], to],
      tapered(fine ? 5 : 3, wide, wide * 0.3),
      fine ? 5 : 3,
      () => 0.95,
    );
  if (!mesh.solid) twigs(mesh, seeded(seed + 7), BROADLEAF, to, way, between(r, 1.1, 1.9));
  if (left === 0) return;
  for (let k = 0; k < 2; k++) {
    const at = path[2 + Math.floor(r() * 2)];
    const off = unit(add(way, acrossOf(way, r() * 6.3), between(r, 0.6, 1)));
    limb(mesh, seed * 5 + k + 1, d, at, off, long * between(r, 0.4, 0.62), wide * 0.5, left - 1);
  }
}

/** A dead broadleaf, its limbs still up. */
export function snag(): Built {
  return built(LEAST, (d, mesh) => {
    const trunk = curve(
      [
        [0, 0, -0.4],
        [0.05, 0.1, 1.6],
        [0.2, 0.05, 3.6],
        [0.05, 0.25, 5.8],
        [0.3, 0.2, 7.6],
      ],
      2,
    );
    const girth = trunk.map((p) => 0.3 + 0.24 * Math.exp(-Math.max(0, p[2]) * 2.2) - 0.034 * Math.max(0, p[2]));
    if (mesh.solid || d === SHADE) mesh.tube(BROADLEAF.bark, trunk, girth, d === WOOD ? 8 : 5, () => 0.95);
    for (let k = 0; k < 8; k++) {
      const p = trunk[Math.floor(trunk.length * (0.4 + (0.58 * k) / 8))];
      const a = k * 2.39996;
      const way = unit([Math.cos(a), Math.sin(a), 0.45 + 0.65 * ((k * 0.618) % 1)]);
      const long = (1.4 + 1.6 * ((k * 0.382) % 1)) * (1 - 0.05 * k);
      limb(mesh, 720 + k * 40, d, p, way, long, 0.13 - 0.008 * k, 1);
    }
  });
}

/** A dead pine: a pole with the stubs of its boughs down it. */
export function barePine(): Built {
  return built(LEAST, (d, mesh) => {
    const stem: V3[] = [-0.4, 0.4, 3, 7, 10, 12.4].map((z) => [0.05 * Math.sin(z), 0.07 * Math.sin(z * 0.6), z]);
    if (mesh.solid || d === SHADE)
      mesh.tube(PINE.bark, stem, [0.42, 0.3, 0.25, 0.17, 0.1, 0.03], d === WOOD ? 7 : 4, () => 0.95);
    const r = seeded(711);
    const count = 44;
    for (let k = 0; k < count; k++) {
      const z = 2 + (9.6 * (k + r())) / count;
      const a = k * 2.39996;
      const long = between(r, 0.5, 1.9) * (1.1 - z / 14);
      const way = unit([Math.cos(a), Math.sin(a), about(r, 0.35) - 0.1]);
      if (k % 3 === 0 && (mesh.solid || d === SHADE))
        mesh.tube(
          PINE.bark,
          [
            [0, 0, z],
            [way[0] * long * 0.8, way[1] * long * 0.8, z + way[2] * long * 0.8],
          ],
          [0.045, 0.012],
          3,
          () => 0.9,
        );
      const size = long * 1.25;
      const side = acrossOf(way, r() * 3);
      if (mesh.solid) continue;
      mesh.spray({
        cell: PINE.twigs,
        root: [0, 0, z],
        along: way,
        side,
        long: size,
        wide: long,
        droop: [0, 0, -0.15],
        facing: () => unit([way[0], way[1], 0.5]),
        open: () => 0.9,
        hue: 0,
        rows: WHOLE,
        under: 1,
        bare: true,
      });
    }
  });
}
