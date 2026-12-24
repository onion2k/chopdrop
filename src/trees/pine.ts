/**
 * The pine, which is a spruce: a straight stem with a ring of boughs every half metre or so, long and hanging low down, short and lifted at the top. A
 * bough goes out and down and lifts again at its tip, and throws a lesser one off to either side, each with its twigs hanging to either side of its own stem like a roof, so
 * that each ring is a skirt that lies over the next, light on its upper side and dark under. Some are missing, some are longer than they should be, and no two rings are alike.
 * A bough of one flat piece was a cut feather. Far off it is the lesser ones that go first, so that a spruce on a ridge keeps all its tiers.
 */
import { seeded } from '../random';
import { PINE } from './atlas';
import {
  about,
  between,
  built,
  clamp,
  SHADE,
  unit,
  WOOD,
  type Built,
  type Facing,
  type Open,
  type Rows,
  type V3,
} from './leaves';

const TOP = 13.1;

const PINES: readonly { from: number; reach: number; full: number; gap: number; droop: number; missing: number }[] = [
  { from: 1.3, reach: 3.35, full: 0.8, gap: 0.5, droop: 0.36, missing: 0.05 },
  { from: 2.3, reach: 2.9, full: 0.7, gap: 0.54, droop: 0.24, missing: 0.14 },
  { from: 0.8, reach: 3.2, full: 0.95, gap: 0.47, droop: 0.46, missing: 0.07 },
];

/** How far the boughs of a pine reach at a height. */
const reachAt = (z: number, from: number, reach: number, full: number): number => {
  const t = clamp((TOP - z) / (TOP - from));
  // the lowest are shaded, and shorter than those over them
  return (0.24 + (reach - 0.24) * t ** full) * (t > 0.88 ? 1 - (t - 0.88) * 2 : 1);
};

/** How a bough's card is cut: narrow at the stem, widest a third of the way out, and coming to its tip. */
const BOUGH: Rows = [
  [0, 0.16],
  [0.34, 0.5],
  [1, 0.24],
];

/** The same of those thrown off to its sides, which are too small for their bend to be seen. */
const SPRIG: Rows = [
  [0, 0.36],
  [1, 0.36],
];
/** Which part of the order the cards go in the boughs themselves have, and the rest is that of what they throw off: they are a third of all there are, and with half of it they are the last to go and half as many again far off as if they had their share. */
const MAIN = 0.5;

export function pine(variant: number): Built {
  const of = PINES[variant];
  const stem = (z: number): V3 => [0.05 * Math.sin(z * 0.6), 0.05 * Math.sin(z * 0.8 + 1), z];
  return built(0.15, (d, mesh) => {
    const fine = d === WOOD;
    if (mesh.solid || d === SHADE) {
      const path = (fine ? [-0.4, 0.35, 1.2, 3, 6, 9, 11.4, 12.9] : [-0.4, 1.2, 6, 12.9]).map(stem);
      const girth = fine ? [0.38, 0.25, 0.2, 0.135, 0.085, 0.05, 0.025, 0.01] : [0.36, 0.2, 0.07, 0.012];
      mesh.tube(
        PINE.bark,
        path,
        girth,
        fine ? 8 : d === SHADE ? 3 : 4,
        (p) => 0.8 - 0.3 * clamp((p[2] - of.from + 0.5) / 2),
      );
    }
    if (mesh.solid) return;
    const r = seeded(301 + variant);
    const facing: Facing = (p) => unit([p[0] * 0.5, p[1] * 0.5, 0.75 * Math.hypot(p[0], p[1]) + 0.35]);
    let turn = r() * 6;
    for (let z = of.from; z < TOP - 0.3; z += of.gap * (0.42 + 0.58 * ((TOP - z) / (TOP - of.from)))) {
      const t = (TOP - z) / (TOP - of.from);
      const reach = reachAt(z, of.from, of.reach, of.full);
      const count = Math.max(4, Math.round(7 * (0.5 + 0.5 * t) + about(r, 1)));
      turn += 1.1 + r();
      // the nearer the stem the less it sees of the sky, for the boughs over it
      const open: Open = (p) =>
        (0.28 + 0.72 * clamp(Math.hypot(p[0], p[1]) / Math.max(0.5, reach)) ** 0.8) * (0.8 + 0.2 * (1 - t));
      for (let k = 0; k < count; k++) {
        const left = r() < of.missing;
        const long = reach * between(r, 0.72, 1.12);
        const way = turn + ((k + about(r, 0.36)) / count) * Math.PI * 2;
        // those at the top reach up, those at the foot go down; and all of them lift at the end
        const slope = 0.6 * (1 - t) ** 1.4 - of.droop * t * 1.25 - 0.12 + about(r, 0.1);
        const lift = 0.1 + 0.16 * t;
        const foot = stem(z + about(r, of.gap * 0.45));
        const [hue, light] = [between(r, 4, 11), r()];
        // one of them starts close in, over the stem, which would be seen as a dark line up the tree between one ring and the next
        const sides = [between(r, 0.08, 0.26), between(r, 0.4, 0.64)];
        const turns = [between(r, 0.42, 0.75), between(r, 0.42, 0.75)];
        const folds = [between(r, 0.6, 1.2), between(r, 0.5, 1.3), between(r, 0.5, 1.3)];
        const cells = [r(), r(), r()].map((c) => PINE.sprays[Math.floor(c * PINE.sprays.length)]);
        const tilt = about(r, 0.12);
        if (left) continue;
        const out: V3 = [Math.cos(way), Math.sin(way), 0];
        const root: V3 = [foot[0] + out[0] * 0.03, foot[1] + out[1] * 0.03, foot[2]];
        const along = unit([out[0], out[1], slope]);
        const rest = { droop: [0, 0, lift] as V3, facing, open, keeps: 'length' as const, under: 0.7 };
        mesh.spray({
          ...rest,
          cell: cells[0],
          root,
          along,
          side: [out[1], -out[0], tilt],
          long,
          wide: clamp(long * 0.64, 0.5, 1.6),
          fold: folds[0],
          hue,
          light,
          rows: BOUGH,
          order: d === SHADE ? [0, 1] : [0, MAIN],
        });
        // their shadow is in the bough's own
        if (d === SHADE) continue;
        // and one to either side, from part of the way along it, lying a little under it, as long as leaves the tip of the bough before them
        sides.forEach((from, n) => {
          const off = way + (n ? -1 : 1) * turns[n];
          const to: V3 = [Math.cos(off), Math.sin(off), 0];
          const at = from * long;
          const side = long * (1 - from) * (0.72 + 0.3 * light);
          mesh.spray({
            ...rest,
            cell: cells[n + 1],
            root: [
              root[0] + along[0] * at,
              root[1] + along[1] * at,
              root[2] + along[2] * at + lift * from * from * long - 0.05,
            ],
            along: unit([to[0], to[1], slope - 0.12]),
            side: [to[1], -to[0], tilt + (n ? -0.25 : 0.25)],
            long: side,
            wide: clamp(side * 0.8, 0.34, 1.3),
            fold: folds[n + 1],
            hue: hue + (n ? 1.5 : -1.5),
            light: clamp(light + (n ? 0.16 : -0.16)),
            rows: SPRIG,
            order: [MAIN, 1],
          });
        });
      }
    }
    // the leader: two little boughs stood on end
    for (const a of [0, 1.6])
      mesh.spray({
        cell: PINE.sprays[0],
        root: [0, 0, TOP - 1.2],
        along: [0, 0, 1],
        side: [Math.cos(a), Math.sin(a), 0],
        long: 1.2,
        wide: 0.6,
        droop: [0, 0, 0],
        facing: (p) => unit([p[0], p[1], 0.6]),
        open: () => 1,
        hue: 8,
        rows: BOUGH,
        keeps: 'length',
        under: 0.8,
        always: true,
      });
  });
}
