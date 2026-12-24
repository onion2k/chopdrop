/**
 * The broadleaves: a trunk that goes on up through the crown and throws its limbs off one over another, each curving out and up to lumps of foliage at its own
 * piece of sky. A lump is round on top and flat beneath, and its sprays grow up and out of it from under one another, so that each is light at its end
 * and dark where the next one stands in front of it.
 *
 * There are three sorts. Those of the wood have their crowns up where the light is, over a bare trunk. An oak that stands in the open, or at the edge of a wood, has had light
 * on every side of it, and is clothed nearly to the ground. An ash is tall and narrow, its limbs going up with the sky between them. Which is where is `stands.ts`.
 */
import { seeded, type Random } from '../random';
import { BROADLEAF } from './atlas';
import {
  about,
  add,
  anyWay,
  between,
  built,
  clamp,
  cross,
  curve,
  dot,
  lerp,
  SHADE,
  STICKS,
  sub,
  tapered,
  unit,
  WOOD,
  type Built,
  type Detail,
  type Facing,
  type Leaves,
  type Open,
  type V3,
} from './leaves';

/** A lump of foliage: its middle, how big it is, and its hue. */
interface Lump {
  at: V3;
  size: number;
  hue: number;
}

/** What a crown's shape is: the middle of it, and how far it goes each way. */
interface Crown {
  middle: V3;
  reach: V3;
}

/** A sort of broadleaf: its crown and how many lumps it is of, and how far down the crown they go, 1 for right under it; how high its first limb is, and how far the trunk has leaned by there. */
interface Sort {
  crown: Crown;
  lumps: number;
  down: number;
  fork: number;
  lean: number;
  /** How fast the crown is drawn in under its widest: 2 for a ball, and more for one that comes down like a bell. */
  bell?: number;
  /** How big its lumps are, the least and the most. */
  size?: readonly [number, number];
  /** How much farther out one of them may be than the next, as a share of the crown: a little in a wood, where each has the room the rest leave it, and more in the open. */
  uneven?: number;
  /** Its limbs: how many, how much of the trunk they are thrown off along, and how far out and up from it each has gone where it divides. */
  limbs: { many: number; along: number; out: readonly [number, number]; up: readonly [number, number] };
  /** How far up the crown the trunk can be followed, from its middle, as a share of its reach. */
  leader: number;
}
const WOODLAND = { many: 6, along: 2.1, out: [1.0, 1.9], up: [0.8, 1.6] } as const;
const SPREADING = { many: 8, along: 2.9, out: [1.6, 2.7], up: [0.15, 0.9] } as const;

const SORTS: readonly Sort[] = [
  {
    crown: { middle: [0.1, 0, 5.9], reach: [5.1, 4.8, 4.3] },
    lumps: 21,
    down: 0.62,
    fork: 2.3,
    lean: 0.35,
    limbs: WOODLAND,
    leader: 0.2,
  },
  {
    crown: { middle: [0.3, -0.3, 6.1], reach: [4.5, 5.0, 4.0] },
    lumps: 18,
    down: 0.62,
    fork: 2.9,
    lean: 0.6,
    limbs: WOODLAND,
    leader: 0.3,
  },
  {
    crown: { middle: [-0.2, 0.2, 5.7], reach: [4.8, 4.5, 4.4] },
    lumps: 23,
    down: 0.7,
    fork: 2,
    lean: 0.25,
    limbs: WOODLAND,
    leader: 0.1,
  },
  // the oaks, one round and one that has grown to its better side
  {
    crown: { middle: [0, 0.1, 5.1], reach: [5.0, 4.9, 5.0] },
    lumps: 26,
    down: 0.93,
    bell: 4,
    size: [1.4, 2.05],
    uneven: 0.36,
    fork: 1.5,
    lean: 0.2,
    limbs: SPREADING,
    leader: 0.4,
  },
  {
    crown: { middle: [0.6, -0.2, 4.9], reach: [4.4, 4.9, 5.2] },
    lumps: 26,
    down: 0.9,
    bell: 3,
    size: [1.35, 2.2],
    uneven: 0.4,
    fork: 1.8,
    lean: 0.55,
    limbs: SPREADING,
    leader: 0.25,
  },
  // the ash
  {
    crown: { middle: [0, 0, 5.9], reach: [4.0, 3.7, 4.6] },
    lumps: 27,
    down: 0.8,
    fork: 2.4,
    lean: 0.15,
    size: [0.95, 1.5],
    limbs: { many: 9, along: 4.2, out: [0.7, 1.4], up: [1.0, 1.7] },
    leader: 0.55,
  },
];
/** Which of them are clothed to the ground, and which is tall and narrow; the rest are the wood's. */
export const OAKS = [3, 4] as const;
export const ASH = 5;

/** How open a point is to the sky, nought in the middle of the crown and at its foot to one at its top. */
function openAt({ middle, reach }: Crown, p: V3): number {
  const out = Math.hypot((p[0] - middle[0]) / reach[0], (p[1] - middle[1]) / reach[1], (p[2] - middle[2]) / reach[2]);
  const up = (p[2] - middle[2]) / reach[2];
  return clamp((out - 0.3) * 1.05 + up * 0.3 + 0.08);
}

/** The lumps of a crown, spread evenly over it as far down as it goes, each moved a little and a few of them farther in than the rest. */
function lumpsOf(
  r: Random,
  { crown, lumps, down, bell = 2, size: [least, most] = [1.35, 2.1], uneven = 0.18 }: Sort,
): Lump[] {
  const { middle, reach } = crown;
  const out: Lump[] = [];
  for (let k = 0; k < lumps; k++) {
    const z = 1 - ((k + 0.5) / lumps) * (1 + down);
    const a = k * 2.39996 + about(r, 0.6);
    const s = Math.sqrt(Math.max(0, 1 - Math.abs(z) ** (z < 0 ? bell : 2)));
    const size = between(r, least, most) * (z < -0.2 ? 0.8 : 1);
    // no farther out than leaves room for the lump itself
    const far = k % 6 === 5 ? between(r, 0.7 - 1.4 * uneven, 0.7) : between(r, 1.04 - uneven, 1.04);
    const at: V3 = [
      middle[0] + s * Math.cos(a) * (reach[0] - size) * far,
      middle[1] + s * Math.sin(a) * (reach[1] - size) * far,
      Math.max(size * 0.75, middle[2] + z * (reach[2] - size) * far + about(r, 0.45)),
    ];
    out.push({ at, size, hue: between(r, 4, 11) });
  }
  return out;
}

/** The trunk, the limbs it throws off, and a branch to each lump from the nearest place on any of them. */
function wood(mesh: Leaves, r: Random, lumps: readonly Lump[], of: Sort, d: Detail): void {
  const { crown, fork, lean, limbs, leader } = of;
  const fine = d === WOOD;
  const way = r() * Math.PI * 2;
  const high = crown.middle[2] + crown.reach[2] * leader;
  const open: Open = (p) => 0.8 - 0.6 * clamp((p[2] - fork + 0.6) / 2) * (1 - 0.6 * openAt(crown, p));
  /** The middle of the trunk at a height: over by its lean at the first limb, and wandering back as it goes on. */
  const stem = (z: number): V3 => {
    const up = Math.max(0, z);
    const over = lean * (up < fork ? (up / fork) ** 1.5 : 1 - 0.5 * ((up - fork) / (high - fork)));
    return [
      Math.cos(way) * over + 0.09 * Math.sin(up * 1.3 + way),
      Math.sin(way) * over + 0.09 * Math.sin(up * 1.1 + 2 * way),
      z,
    ];
  };
  /** How thick it is there: spread where it goes into the ground, and thinner with every limb it has thrown off. */
  const girth = (z: number): number =>
    (0.27 + 0.24 * Math.exp(-Math.max(0, z) * 2.2)) * (1 - 0.8 * clamp((z - fork * 0.6) / (high - fork * 0.6)) ** 0.8);
  const levels = fine ? 9 : d === STICKS ? 4 : 3;
  const path = Array.from({ length: levels }, (_, k) => stem(-0.4 + (high + 0.4) * (k / (levels - 1)) ** 1.2));
  mesh.tube(
    BROADLEAF.bark,
    path,
    path.map((p) => girth(p[2])),
    fine ? 9 : d === STICKS ? 5 : 3,
    open,
  );
  const first = r() * Math.PI * 2;
  /** Where a lump may be reached from: the elbow of each limb, and the trunk's own top. */
  const elbows: { at: V3; wide: number }[] = [{ at: stem(high), wide: girth(high) }];
  for (let k = 0; k < limbs.many; k++) {
    const z = fork + limbs.along * ((k + about(r, 0.3)) / limbs.many);
    const [a, from] = [first + k * 2.39996 + about(r, 0.3), stem(z)];
    const [out, up] = [between(r, ...limbs.out), between(r, ...limbs.up)];
    const at = add(from, [Math.cos(a) * out, Math.sin(a) * out, up]);
    const wide = 0.13 * (1 - 0.4 * (k / limbs.many));
    elbows.push({ at, wide: wide * 0.8 });
    // out from the trunk first, and then up to the light
    const bend = add(lerp(from, at, 0.55), [Math.cos(a) * 0.16, Math.sin(a) * 0.16, -0.2 * up]);
    const arm = fine ? curve([from, bend, at], 2) : [from, at];
    mesh.tube(BROADLEAF.bark, arm, tapered(arm.length, wide * 1.3, wide * 0.85), fine ? 6 : 3, open);
  }
  for (const lump of lumps) {
    let knee = elbows[0];
    for (const e of elbows) if (Math.hypot(...sub(e.at, lump.at)) < Math.hypot(...sub(knee.at, lump.at))) knee = e;
    const sag = add(lerp(knee.at, lump.at, 0.55), [about(r, 0.3), about(r, 0.3), -0.24]);
    if (fine)
      mesh.tube(BROADLEAF.bark, [knee.at, sag, lump.at], [Math.min(0.1, knee.wide * 0.9), 0.065, 0.026], 4, open);
    // past where it is drawn round, those that go up into the leaves are not seen, and the rest stop short, for the crown is drawn in there and they are not
    else if (d === STICKS && lump.at[2] < crown.middle[2] + 0.4)
      mesh.tube(BROADLEAF.bark, [knee.at, lerp(knee.at, lump.at, 0.7)], [0.085, 0.04], 3, open);
    if (!fine) continue;
    for (let k = 0; k < 2; k++)
      mesh.tube(
        BROADLEAF.bark,
        [lerp(sag, lump.at, 0.2 + 0.4 * k), add(lump.at, anyWay(r), lump.size * 0.8)],
        [0.036, 0.01],
        3,
        open,
      );
  }
}

/** Which way a crown faces at a point of a lump of it: out from the lump, and some of the way out from the crown, and up a little. */
const facingOf =
  ({ middle, reach }: Crown, at: V3): Facing =>
  (p) => {
    const mine = unit(sub(p, at));
    const all = unit([(p[0] - middle[0]) / reach[0], (p[1] - middle[1]) / reach[1], (p[2] - middle[2]) / reach[2]]);
    return unit([
      mine[0] * 0.62 + all[0] * 0.38,
      mine[1] * 0.62 + all[1] * 0.38,
      mine[2] * 0.62 + all[2] * 0.38 + 0.18,
    ]);
  };

/** How much of the sky a point on a lump sees past the other lumps: less in the clefts between them, which are what the eye tells one from the next by. */
function clear(lumps: readonly Lump[], mine: Lump, p: V3): number {
  let open = 1;
  for (const other of lumps) {
    if (other === mine) continue;
    const near = Math.hypot(...sub(p, other.at)) / other.size;
    // what stands over it shuts out more than what is beside it or under
    const over = other.at[2] > p[2] ? 1 : 0.5;
    open *= 1 - 0.5 * over * clamp((1.4 - near) / 0.8);
  }
  // and the underside of a lump sees the ground
  return Math.max(0.2, open * (0.72 + 0.28 * ((p[2] - mine.at[2]) / mine.size)));
}

/** The leaves of a lump. */
function foliage(mesh: Leaves, r: Random, lump: Lump, lumps: readonly Lump[], crown: Crown): void {
  const { at, size, hue } = lump;
  const facing = facingOf(crown, at);
  const outward = unit(sub(at, crown.middle));
  const open: Open = (p) => (0.4 + 0.6 * openAt(crown, p)) * clear(lumps, lump, p);
  const count = Math.round(27 * (size / 1.7) ** 1.7);
  const turn = r() * 9;
  for (let k = 0; k < count; k++) {
    const z = 1 - (1.8 * (k + 0.5)) / count;
    const a = turn + k * 2.39996;
    const s = Math.sqrt(Math.max(0, 1 - z * z));
    let w = unit([s * Math.cos(a) + about(r, 0.35), s * Math.sin(a) + about(r, 0.35), z + about(r, 0.35)]);
    // those that would look into the crown look out of it
    if (dot(w, outward) < -0.55) w = unit([-w[0] * 0.7, -w[1] * 0.7, Math.abs(w[2])]);
    const n = unit(add(add([w[0] * 0.8, w[1] * 0.8, w[2] * 0.8 + 0.4], anyWay(r), 0.62), outward, 0.1));
    const wish: V3 = [w[0] + about(r, 0.8), w[1] + about(r, 0.8), w[2] * 0.3 + 0.34 + about(r, 0.7)];
    const along = unit(sub(wish, n.map((c) => c * dot(n, wish)) as V3));
    const long = between(r, 1.1, 1.72);
    // round on top and flat beneath, as the leaves of a limb are, which want the light
    const middle = add(
      at,
      [w[0], w[1], w[2] < 0 ? w[2] * 0.5 : w[2] * 0.92],
      size * (k % 4 === 3 ? between(r, 0.42, 0.62) : between(r, 0.74, 1)),
    );
    mesh.spray({
      cell: BROADLEAF.sprays[k % BROADLEAF.sprays.length],
      root: add(middle, along, -long * 0.5),
      along,
      side: cross(along, n),
      long,
      wide: long * 0.96,
      droop: [0, 0, -0.1],
      facing,
      open,
      hue: hue + about(r, 3.5) + w[2] * 1.5,
      light: r(),
    });
  }
}

/** How many sorts there are, by which each is asked for; its foot at the origin, at the size of a tree of scale one. */
export const BROADLEAVES = SORTS.length;
export function broadleaf(variant: number): Built {
  const of = SORTS[variant];
  const lumps = lumpsOf(seeded(101 + variant), of);
  return built(0.07, (d, mesh) => {
    if (mesh.solid || d === SHADE) wood(mesh, seeded(201 + variant), lumps, of, d);
    if (mesh.solid) return;
    mesh.backed = true;
    lumps.forEach((lump, k) => foliage(mesh, seeded(231 + variant * 40 + k), lump, lumps, of.crown));
  });
}
