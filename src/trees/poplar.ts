/**
 * The aspen, which is a poplar: a thin stem that leans a little and never runs quite straight, dark and furrowed at its foot, and boughs that go up from it from low down with
 * their leaves in loose handfuls toward their ends, so that the sky and the stem are seen between them. No two sides of one are alike.
 */
import { seeded } from '../random';
import { POPLAR } from './atlas';
import {
  about,
  add,
  anyWay,
  between,
  built,
  clamp,
  cross,
  dot,
  SHADE,
  sub,
  unit,
  WOOD,
  type Built,
  type Facing,
  type Open,
  type V3,
} from './leaves';

const TOP = 11.9;

const ASPENS: readonly { from: number; wide: number; belly: number; boughs: number; lean: number }[] = [
  { from: 0.9, wide: 2.0, belly: 0.42, boughs: 38, lean: 0.35 },
  { from: 1.5, wide: 1.85, belly: 0.55, boughs: 32, lean: -0.5 },
  { from: 0.7, wide: 2.05, belly: 0.3, boughs: 41, lean: 0.2 },
];

export function poplar(variant: number): Built {
  const of = ASPENS[variant];
  const shape = seeded(401 + variant);
  const [bend, sway] = [shape() * 6, shape() * 6];
  /** The middle of the stem at a height. */
  const stem = (z: number): V3 => [
    of.lean * (Math.max(0, z) / TOP) ** 1.6 + 0.1 * Math.sin(z * 0.55 + bend),
    0.1 * Math.sin(z * 0.7 + sway),
    z,
  ];
  const boughs = Array.from({ length: of.boughs }, (_, k) => {
    const up = (k + shape() * 0.8) / of.boughs;
    const z = of.from + (TOP - 0.9 - of.from) * up;
    const way = k * 2.39996 + about(shape, 0.7);
    // widest a little way up, thin at the top, and any of them longer or shorter than it should be
    const girth = of.wide * Math.min(1, 0.5 + (0.5 * up) / of.belly) * (1 - clamp((up - of.belly) / 1.02) ** 1.3);
    const long = Math.max(0.35, girth * between(shape, 0.5, 1.02) * 1.12);
    const rise = between(shape, 0.55, 1.05) + 0.5 * up;
    const foot = stem(z);
    const out = unit([Math.cos(way), Math.sin(way), rise]);
    const tip = add(foot, out, long);
    return { foot, tip: [tip[0], tip[1], Math.min(tip[2], TOP - 0.35)] as V3, long, hue: between(shape, 3, 12) };
  });
  boughs.push({ foot: stem(TOP - 1.8), tip: stem(TOP - 0.5), long: 1.2, hue: 7 });
  const open: Open = (p) => {
    const s = stem(p[2]);
    const out = Math.hypot(p[0] - s[0], p[1] - s[1]) / of.wide;
    return 0.46 + 0.4 * Math.min(1, out) + (0.22 * p[2]) / TOP;
  };
  return built(0.09, (d, mesh) => {
    const fine = d === WOOD;
    if (mesh.solid || d === SHADE) {
      const path = (fine ? [-0.4, 0.3, 1.4, 3, 5, 7, 9, 11.3] : [-0.4, 1.4, 5, 8, 11.3]).map(stem);
      const girth = path.map((p) => 0.02 + 0.115 * (1 - p[2] / 11.4) + 0.1 * Math.exp(-Math.max(0, p[2]) * 2.4));
      mesh.tube(
        POPLAR.bark,
        path,
        girth,
        fine ? 8 : d === SHADE ? 3 : 5,
        // furrowed and black with moss at its foot, and in the shade of its leaves from there on
        (p) => 0.12 + 0.55 * clamp((p[2] - 0.2) / 2.6) - 0.2 * clamp((p[2] - 4) / 3),
      );
      if (fine)
        for (const { foot, tip } of boughs)
          mesh.tube(POPLAR.bark, [add(foot, [0, 0, 1], -0.1), tip], [0.035, 0.012], 3, () => 0.6);
    }
    if (mesh.solid) return;
    boughs.forEach(({ foot, tip, long, hue }, k) => {
      const r = seeded(451 + variant * 50 + k);
      const way = unit(sub(tip, foot));
      const handfuls = long > 1.1 ? 3 : 2;
      // and here and there one close in, over the stem
      const close = k % 3 === 0 && d !== SHADE ? 1 : 0;
      for (let h = -close; h < handfuls; h++) {
        const t = h < 0 ? 0.1 : handfuls === 3 ? 0.42 + 0.3 * h : 0.5 + 0.45 * h;
        const at = add(foot, way, long * t);
        const size = between(r, 0.42, 0.62) * (0.85 + 0.3 * t);
        const facing: Facing = (p) => {
          const s = stem(p[2]);
          const [mine, all] = [unit(sub(p, at)), unit([p[0] - s[0], p[1] - s[1], 0.35])];
          return unit([mine[0] * 0.5 + all[0] * 0.5, mine[1] * 0.5 + all[1] * 0.5, mine[2] * 0.5 + all[2] * 0.5 + 0.2]);
        };
        for (let q = 0; q < (h < 0 ? 3 : 4 + (k % 2)); q++) {
          const w = anyWay(r);
          const n = unit(add([w[0] * 0.7, w[1] * 0.7, w[2] * 0.7 + 0.45], anyWay(r), 0.7));
          const wish: V3 = [w[0] + way[0] * 0.7, w[1] + way[1] * 0.7, w[2] * 0.5 + way[2] * 0.35 + about(r, 0.5)];
          const along = unit(sub(wish, n.map((c) => c * dot(n, wish)) as V3));
          const card = between(r, 0.72, 1.08);
          mesh.spray({
            cell: POPLAR.sprays[(q + k) % POPLAR.sprays.length],
            root: add(add(at, w, size * between(r, 0.3, 0.9)), along, -card * 0.5),
            along,
            side: cross(along, n),
            long: card,
            wide: card * 0.94,
            droop: [0, 0, -0.16],
            facing,
            open,
            hue: hue + about(r, 3),
            light: r(),
          });
        }
      }
    });
  });
}
