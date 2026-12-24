/** The bush: a shrub of many stems from one root, leathery leaves all over it to the ground, wider than it is tall and never quite round. */
import { seeded } from '../random';
import { BUSH } from './atlas';
import {
  about,
  add,
  anyWay,
  between,
  built,
  clamp,
  cross,
  dot,
  sub,
  unit,
  type Built,
  type Facing,
  type Open,
  type V3,
} from './leaves';

export function bush(variant: number): Built {
  const shape = seeded(601 + variant);
  // the lumps it grows in, the tallest in the middle
  const lumps = Array.from({ length: variant ? 5 : 7 }, (_, k) => {
    const a = k * 2.39996 + about(shape, 0.5);
    const out = k === 0 ? 0.15 : between(shape, 0.62, 1.0);
    const size = between(shape, 0.55, 0.78);
    return {
      at: [Math.cos(a) * out, Math.sin(a) * out, k === 0 ? 1.12 : between(shape, 0.42, 0.86)] as V3,
      size,
      hue: between(shape, 2, 8),
    };
  });
  const open: Open = (p) => {
    const out = Math.hypot(p[0], p[1]) / 1.7;
    return 0.14 + 0.86 * clamp(Math.max(p[2] / 1.7, out * 0.55 + p[2] * 0.25)) ** 1.3;
  };
  return built(0.1, (_, mesh) => {
    if (mesh.solid) return;
    const r = seeded(651 + variant);
    for (const { at, size, hue } of lumps) {
      const facing: Facing = (p) => {
        const [mine, all] = [unit(sub(p, at)), unit([p[0], p[1], p[2] + 0.1])];
        return unit([mine[0] * 0.5 + all[0] * 0.5, mine[1] * 0.5 + all[1] * 0.5, mine[2] * 0.5 + all[2] * 0.5 + 0.3]);
      };
      const count = 22;
      for (let k = 0; k < count; k++) {
        const z = 1 - (1.45 * (k + 0.5)) / count;
        const a = k * 2.39996 + r();
        const s = Math.sqrt(Math.max(0, 1 - z * z));
        const w = unit([s * Math.cos(a) + about(r, 0.3), s * Math.sin(a) + about(r, 0.3), z + about(r, 0.2)]);
        const n = unit(add([w[0], w[1], w[2] + 0.35], anyWay(r), 0.7));
        const wish: V3 = [w[0] + about(r, 0.7), w[1] + about(r, 0.7), w[2] * 0.4 + 0.2 + about(r, 0.5)];
        const along = unit(sub(wish, n.map((c) => c * dot(n, wish)) as V3));
        const long = between(r, 0.55, 0.85);
        const middle = add(at, w, size * between(r, 0.5, 0.95));
        if (middle[2] < 0.12) continue;
        mesh.spray({
          cell: BUSH.sprays[k % BUSH.sprays.length],
          root: add(middle, along, -long * 0.5),
          along,
          side: cross(along, n),
          long,
          wide: long * 0.95,
          droop: [0, 0, -0.12],
          facing,
          open,
          hue: hue + about(r, 3),
          light: r(),
        });
      }
    }
  });
}
