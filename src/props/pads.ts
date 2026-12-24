/**
 * The landing pads: old airfield concrete, cast nine slabs to a pad on a bed of stones and no two of them quite alike, stained
 * where helicopters stand, with grit in the joints and cracks that wander. What is left of the paint is worn off its edges first.
 * A lamp's housing is let in at each place where one is lit, and the ground creeps in over the rim. All of them are one mesh, each
 * cast, cracked and worn differently, since they stand still and there are only nine.
 */
import type { Pad } from '../island';
import { LAMPS, padLamps } from '../lamps';
import { HUES } from './coats';
import { lying } from './laid';
import { STOOD_IN, stain, stainRound } from './stains';
import {
  Maker,
  clamp,
  dice,
  mix3,
  mottleAt,
  noiseAt,
  smooth,
  times,
  upright,
  type Coat,
  type Coating,
  type V2,
  type V3,
} from './maker';

/** The paint, as shares of the pad's radius as it was always laid out: the ring's edges, and half the H's height, its bars and the gap between them. */
const PAINT = { outer: 0.9, inner: 0.82, half: 0.5, bar: 0.14, gap: 0.24 };
/** How far in from its edge a line of paint is worn the most, in metres. */
const FRAYED = 0.13;
/** Heights over the slab, each a hair over the last, so that nothing fights for the same place. */
const OVER = { paint: 0.008, line: 0.012, stain: 0.018 };
/** The joints between the slabs run this share of the radius to either side of the middle. */
const JOINT = 0.36;
/** How many sides the pad has, and its ring of paint, which is thin enough for its corners to be seen. */
const SIDES = { slab: 44, ring: 66 };

/** Where parcels are stood on a pad: how far out, as a share of its radius, how it is turned and how big, and whose place each pad's has among what is laid down (`Laid.place`), or none where none ever waits. */
export interface Stood {
  share: number;
  turned: number;
  side: number;
  places: readonly (number | undefined)[];
}

export function padMeshes(
  pads: readonly Pad[],
  thickness: number,
  stains: Maker,
  crates: Readonly<Stood>,
): { slabs: Maker; tufts: Maker } {
  const m = new Maker();
  const grass = new Maker();
  pads.forEach((pad, k) => {
    for (const made of [m, grass, stains]) made.part();
    const frame = upright([pad.x, pad.y, pad.z], pad.yaw);
    m.within(frame, () => slab(m, pad.radius, thickness, k + 1));
    stains.within(frame, () => stained(stains, pad.radius, k + 1, crates, crates.places[k]));
    grass.within(frame, () => tufts(grass, pad.radius, thickness, k + 1));
  });
  return { slabs: m, tufts: grass };
}

/** Which of the nine slabs of a pad `r` across a place is in. */
const castOf = (r: number, x: number, y: number): number => {
  const third = (v: number) => (v < -JOINT * r ? 0 : v < JOINT * r ? 1 : 2);
  return third(x) * 3 + third(y);
};

/** The part of a flat shape that is on one side of a line across x or y: `keep` 1 for what is over `at`, -1 for what is under it. */
function cutAt(shape: readonly V2[], axis: 0 | 1, at: number, keep: 1 | -1): V2[] {
  const out: V2[] = [];
  shape.forEach((p, k) => {
    const q = shape[(k + 1) % shape.length];
    const [dp, dq] = [(p[axis] - at) * keep, (q[axis] - at) * keep];
    if (dp >= 0) out.push(p);
    if (dp > 0 !== dq > 0 && dp !== 0 && dq !== 0) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  });
  return out;
}

function slab(m: Maker, r: number, thick: number, salt: number): void {
  const roll = dice(salt * 131 + 7);
  const tone = 0.86 + roll() * 0.24;
  const age = 0.75 + roll() * 0.5;
  // each slab was cast on another day, and is a little paler or darker, or greyer or browner, than the next
  const casts = Array.from({ length: 9 }, () => ({ tone: 0.86 + roll() * 0.24, warm: (roll() - 0.5) * 0.09 }));
  /** The slab at a place: dark where rubber and oil have been trodden in, streaked by the wash outward, dirty and green toward the rim. */
  const ground = (x: number, y: number, cast = castOf(r, x, y)): V3 => {
    const out = Math.hypot(x, y);
    const a = Math.atan2(y, x);
    const big = mottleAt(x * 0.2 + salt * 9 + cast * 3.1, y * 0.2, salt);
    const small = mottleAt(x * 0.8 + salt * 5, y * 0.8, 4);
    const blown = noiseAt(Math.cos(a) * 9 + salt, Math.sin(a) * 9, out * 0.18);
    const hue = casts[cast];
    let c = times(HUES.concrete, (0.78 + 0.42 * big) * (0.84 + 0.32 * small) * hue.tone);
    c = [c[0] * (1 + hue.warm), c[1], c[2] * (1 - hue.warm)];
    const soot = smooth(6.5, 0.5, out) * smooth(0.36, 0.68, small * 0.6 + big * 0.4) * 0.6;
    c = mix3(c, HUES.concreteDark, clamp(soot + smooth(0.5, 0.78, big) * 0.4));
    // damp and dirt lie along the joints, whichever way the rain finds to run
    const off = Math.min(Math.abs(Math.abs(x) - JOINT * r), Math.abs(Math.abs(y) - JOINT * r));
    const along = smooth(0.42, 0.62, noiseAt(x * 0.7 + salt, y * 0.7, 8));
    c = mix3(c, HUES.concreteDark, smooth(0.7, 0.05, off) * along * 0.55);
    const dirt = clamp(smooth(r * 0.62, r, out + (blown - 0.5) * 5) * 0.85 * age);
    c = mix3(c, HUES.soil, dirt * 0.75);
    c = mix3(c, HUES.moss, smooth(r * 0.86, r, out + (small - 0.5) * 3) * 0.55 * age);
    return times(c, tone);
  };
  const rough = (x: number, y: number) => 0.88 + 0.12 * mottleAt(x, y);
  top(m, r, salt, (x, y, cast) => ({ c: ground(x, y, cast), rough: rough(x, y), wear: -0.3 }));
  side(m, r, thick, salt, ground);
  joints(m, r, salt, ground);
  cracks(m, r, roll, ground);
  paint(m, r, salt, age, ground);
  for (const [k, a] of padLamps().entries())
    m.within(upright([Math.cos(a) * (r - LAMPS.pad.inside), Math.sin(a) * (r - LAMPS.pad.inside), 0], a), () =>
      housing(m, salt + k * 3),
    );
}

/** How far out the rim is one way: its edge has crumbled here and there. */
const rimAt = (r: number, salt: number, a: number): number => {
  const chip = smooth(0.66, 0.85, noiseAt(Math.cos(a) * 7 + salt * 3, Math.sin(a) * 7));
  return r - chip * 0.16 + (noiseAt(Math.cos(a) * 16, Math.sin(a) * 16, salt) - 0.5) * 0.04;
};

/** A ring of corners about the middle, all of one height and lit one way at each, and the ring joined to the one before it. */
function ringed(m: Maker, sides: number, at: (a: number) => V3, n: (a: number) => V3, coat: Coating): number {
  let first = -1;
  for (let s = 0; s <= sides; s++) {
    const a = (s / sides) * Math.PI * 2;
    const i = m.corner(at(a), n(a), coat);
    if (first < 0) first = i;
  }
  return first;
}
const joined = (m: Maker, sides: number, a: number, b: number): void => {
  for (let s = 0; s < sides; s++) m.square(a + s, b + s, b + s + 1, a + s + 1);
};
const UP: V3 = [0, 0, 1];

/** The top, in rings that are closer toward the rim, each piece of them cut where a joint crosses it, so that one slab's colour stops where the next begins. */
function top(m: Maker, r: number, salt: number, coat: (x: number, y: number, cast: number) => Coat): void {
  const shares = [0, 0.16, 0.32, 0.47, 0.61, 0.74, 0.85, 0.94];
  const sides = SIDES.slab;
  const at = (ring: number, s: number): V2 => {
    const a = ((s % sides) / sides) * Math.PI * 2;
    const out = ring < shares.length ? r * shares[ring] : rimAt(r, salt, a) - 0.05;
    return [Math.cos(a) * out, Math.sin(a) * out];
  };
  const j = JOINT * r;
  // corners that neighbours of one slab share are laid down once
  const laid = new Map<number, number>();
  const corner = ([x, y]: V2, cast: number): number => {
    const key = ((Math.round(x * 1000) + 32768) * 65536 + Math.round(y * 1000) + 32768) * 9 + cast;
    const had = laid.get(key);
    if (had !== undefined) return had;
    const i = m.corner([x, y, 0], UP, coat(x, y, cast));
    laid.set(key, i);
    return i;
  };
  for (let ring = 0; ring < shares.length; ring++)
    for (let s = 0; s < sides; s++) {
      const [a, b, c, d] = [at(ring, s), at(ring + 1, s), at(ring + 1, s + 1), at(ring, s + 1)];
      const whole: V2[] = ring === 0 ? [a, b, c] : [a, b, c, d];
      const [x0, x1] = [Math.min(a[0], b[0], c[0], d[0]), Math.max(a[0], b[0], c[0], d[0])];
      const [y0, y1] = [Math.min(a[1], b[1], c[1], d[1]), Math.max(a[1], b[1], c[1], d[1])];
      for (let cast = 0; cast < 9; cast++) {
        const [i, k] = [Math.floor(cast / 3), cast % 3];
        const [left, right, low, high] = [
          i ? (i - 1.5) * 2 * j : -r,
          i < 2 ? (i - 0.5) * 2 * j : r,
          k ? (k - 1.5) * 2 * j : -r,
          k < 2 ? (k - 0.5) * 2 * j : r,
        ];
        if (x1 <= left || x0 >= right || y1 <= low || y0 >= high) continue;
        let piece = whole;
        if (x0 < left) piece = cutAt(piece, 0, left, 1);
        if (x1 > right) piece = cutAt(piece, 0, right, -1);
        if (y0 < low) piece = cutAt(piece, 1, low, 1);
        if (y1 > high) piece = cutAt(piece, 1, high, -1);
        if (piece.length < 3) continue;
        const ends = piece.map((p) => corner(p, cast));
        for (let e = 1; e + 1 < ends.length; e++)
          if (ends[0] !== ends[e] && ends[e] !== ends[e + 1] && ends[0] !== ends[e + 1])
            m.tri(ends[0], ends[e], ends[e + 1]);
      }
    }
}

/** The rounded lip, and the side, darker as it goes down into the soil. */
function side(m: Maker, r: number, thick: number, salt: number, ground: (x: number, y: number) => V3): void {
  const edge: Coating = (x, y, z) => ({
    c: mix3(ground(x, y), HUES.soil, 0.35 + 0.5 * smooth(-0.05, -thick, z)),
    rough: 0.95,
    open: 1 - 0.45 * smooth(0, -thick, z),
    wear: -0.3,
  });
  const rim = (a: number) => rimAt(r, salt, a);
  const slant = (a: number): V3 => [Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0.7];
  const flat = (a: number): V3 => [Math.cos(a), Math.sin(a), 0];
  const ring = (off: number, z: number, n: (a: number) => V3) =>
    ringed(m, SIDES.slab, (a) => [Math.cos(a) * (rim(a) + off), Math.sin(a) * (rim(a) + off), z], n, edge);
  joined(m, SIDES.slab, ring(-0.05, 0, slant), ring(0, -0.05, slant));
  joined(m, SIDES.slab, ring(0, -0.05, flat), ring(0.03, -thick - 0.5, flat));
}

/** What has got into a joint or a crack: grit, damp, and moss where there is enough of it. */
const grit = (x: number, y: number, salt: number): Coat => ({
  c: mix3(times(HUES.concreteDark, 0.42), HUES.moss, smooth(0.45, 0.7, noiseAt(x * 1.7 + salt, y * 1.7)) * 0.6),
  rough: 1,
  wear: -0.5,
  open: 0.75,
});

/**
 * A line on the slab along a path, `wide` across at each point of it, dark down its middle and gone into the slab's own colour at its
 * edges, as much of it there at each point as `there` says.
 */
function scored(
  m: Maker,
  path: readonly V2[],
  z: number,
  wide: (k: number) => number,
  there: (k: number) => number,
  salt: number,
  ground: (x: number, y: number) => V3,
): void {
  const rows: number[] = [];
  path.forEach(([x, y], k) => {
    const [p, q] = [path[Math.max(0, k - 1)], path[Math.min(path.length - 1, k + 1)]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const [nx, ny] = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
    const w = wide(k) / 2;
    const slab: Coat = { c: ground(x, y), rough: 0.95, wear: -0.3 };
    const dark = grit(x, y, salt);
    const share = there(k);
    rows.push(m.corner([x + nx * w, y + ny * w, z], UP, slab));
    m.corner([x, y, z], UP, { ...dark, c: mix3(slab.c, dark.c, share), open: 1 - 0.25 * share });
    m.corner([x - nx * w, y - ny * w, z], UP, slab);
  });
  for (let k = 0; k + 1 < rows.length; k++)
    for (const side of [0, 1]) m.square(rows[k] + side, rows[k] + side + 1, rows[k + 1] + side + 1, rows[k + 1] + side);
}

/** The joints, open and full of grit in some lengths and all but closed in others. */
function joints(m: Maker, r: number, salt: number, ground: (x: number, y: number) => V3): void {
  const n = 26;
  for (const at of [-JOINT * r, JOINT * r])
    for (const across of [0, 1]) {
      const reach = Math.sqrt(r * r - at * at) - 0.03;
      const own = salt * 3 + across * 11 + at;
      const path = Array.from({ length: n + 1 }, (_, k): V2 => {
        const along = -reach + (k / n) * 2 * reach;
        // broken a little to one side or the other along its length, since the edges of the slabs have crumbled
        const to = at + (noiseAt(k * 1.3, own, 5) - 0.5) * 0.03;
        return across ? [to, along] : [along, to];
      });
      const open = (k: number) => smooth(0.28, 0.62, noiseAt(k * 0.42, own));
      scored(
        m,
        path,
        OVER.line,
        (k) => 0.04 + 0.055 * open(k) * noiseAt(k * 1.9, own, 2) * 2,
        (k) => 0.2 + 0.65 * open(k),
        own,
        ground,
      );
    }
}

/** The cracks since: in from the rim or out of a joint, wandering and forking, a hair wide but where a piece has gone out of one. */
function cracks(m: Maker, r: number, roll: () => number, ground: (x: number, y: number) => V3): void {
  const crack = (x: number, y: number, way: number, long: number, wide: number, forks: number) => {
    const path: V2[] = [[x, y]];
    let a = way;
    for (let gone = 0; gone < long;) {
      const step = 0.14 + roll() * 0.24;
      gone += step;
      a += (roll() - 0.5) * 1.7;
      a += (way - a) * 0.35;
      const [px, py] = path[path.length - 1];
      const next: V2 = [px + Math.cos(a) * step, py + Math.sin(a) * step];
      if (Math.hypot(...next) > r - 0.1) break;
      path.push(next);
      if (forks > 0 && roll() < 0.07)
        crack(next[0], next[1], a + (roll() < 0.5 ? 1 : -1) * (0.6 + roll() * 0.6), long * 0.35, wide * 0.7, forks - 1);
    }
    if (path.length < 4) return;
    const last = path.length - 1;
    const thin = (k: number) => Math.min(1, (last - k) / 4) * (1 - (0.6 * k) / last);
    scored(
      m,
      path,
      OVER.line + 0.002,
      (k) => wide * (0.3 + 1.3 * noiseAt(k * 0.8, x * 9, y) ** 2) * (0.3 + 0.7 * thin(k)),
      (k) => (0.35 + 0.6 * noiseAt(k * 0.5, y * 7, x)) * Math.min(1, thin(k) * 1.4),
      x,
      ground,
    );
  };
  const n = 3 + Math.floor(roll() * 4);
  for (let k = 0; k < n; k++) {
    const a = roll() * Math.PI * 2;
    const out = r * (roll() < 0.7 ? 0.97 : 0.4);
    crack(
      Math.cos(a) * out,
      Math.sin(a) * out,
      a + Math.PI + (roll() - 0.5) * 0.9,
      2 + roll() * 6,
      0.03 + roll() * 0.035,
      2,
    );
  }
}

/** The paint, worn through to the concrete most where it is landed on and walked over, and all along its edges, so that no line of it is straight. */
function paint(m: Maker, r: number, salt: number, age: number, ground: (x: number, y: number) => V3): void {
  /** The paint at a place that is `edge` metres in from where it stops. */
  const white = (x: number, y: number, edge: number): Coat => {
    const t = mottleAt(x * 0.8 + salt * 4, y * 0.8, 2);
    const fine = noiseAt(x * 3.1, y * 3.1, salt);
    const out = Math.hypot(x, y);
    const landed = smooth(5, 1.5, Math.abs(Math.abs(y) - 1.3) * 3 + Math.abs(x) * 0.4);
    const worn = 0.36 + (t - 0.45) * 1.9 * age + landed * 0.16 + (fine - 0.5) * 0.35 + (edge < FRAYED / 2 ? 0.36 : 0);
    // grimed the same as the slab is, and thin enough for it to be seen through
    const thin = 0.36 + 0.42 * smooth(0.35, 0.7, t) + 0.25 * smooth(r * 0.7, r * 0.9, out);
    return {
      c: mix3(times(HUES.white, 0.76 + 0.16 * fine), ground(x, y), clamp(thin)),
      rough: 0.78,
      wear: clamp(worn, -0.3, 0.95),
    };
  };
  const { outer, inner, half, bar, gap } = PAINT;
  const middle = (inner + outer) / 2;
  const off = FRAYED / r;
  const bands = [inner, inner + off, middle, outer - off, outer].map((share) =>
    ringed(
      m,
      SIDES.ring,
      (a) => [Math.cos(a) * r * share, Math.sin(a) * r * share, OVER.paint],
      () => UP,
      (x, y) => white(x, y, Math.min(outer - share, share - inner) * r),
    ),
  );
  for (let k = 0; k + 1 < bands.length; k++) joined(m, SIDES.ring, bands[k], bands[k + 1]);
  /** The lines a bar is cut at, from one of its edges to the other, with one just in from each. */
  const cuts = (from: number, to: number): number[] => {
    const [a, b] = [from + FRAYED, to - FRAYED];
    const n = Math.max(1, Math.round((b - a) / 0.6));
    return [from, ...Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n), to];
  };
  const barred = (x0: number, x1: number, y0: number, y1: number) => {
    const [xs, ys] = [cuts(x0, x1), cuts(y0, y1)];
    let first = -1;
    for (const y of ys)
      for (const x of xs) {
        const edge = Math.min(x - x0, x1 - x, y - y0, y1 - y);
        const i = m.corner([x, y, OVER.paint], UP, white(x, y, edge));
        if (first < 0) first = i;
      }
    m.stitch(first, ys.length, xs.length);
  };
  const [h, g, b] = [half * r, gap * r, bar * r];
  barred(-h, h, -g - b, -g);
  barred(-h, h, g, g + b);
  barred(-b / 2, b / 2, -g, g);
}

/** One lamp's housing, let into the slab: a cast ring bolted down, and the bead of green glass on it that is lit by night. */
function housing(m: Maker, salt: number): void {
  const iron: Coating = (x, y, z) => ({
    c: mix3(times(HUES.yellow, 0.5), HUES.rust, smooth(0.25, 0.6, noiseAt(x * 14 + salt, y * 14, z * 9))),
    rough: 0.75,
    wear: 0.35,
  });
  m.turned(
    [
      [0.17, 0],
      [0.16, 0.03],
      [0.09, 0.05],
      [0.075, 0.07],
    ],
    8,
    iron,
  );
  m.turned(
    [
      [0.062, 0.07],
      [0.055, 0.12],
      [0.028, 0.155],
      [0, 0.165],
    ],
    7,
    { c: [0.02, 0.085, 0.035], rough: 0.08 },
    true,
  );
}

/** What has been spilt, scraped and blown onto a pad, over its paint and all. */
/** What has been left on a pad: soil in over its edge, rubber, oil, and the dark under the parcel that waits at `place`, while it does. */
function stained(m: Maker, r: number, salt: number, crates: Readonly<Stood>, place: number | undefined): void {
  const roll = dice(salt * 313 + 5);
  const laid = (
    what: 'oil' | 'drips' | 'scrape' | 'stood',
    x: number,
    y: number,
    wide: number,
    tall: number,
    a: number,
    coat = lying(),
  ) => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const at: V3 = [x - (c * wide - s * tall) / 2, y - (s * wide + c * tall) / 2, OVER.stain];
    stain(m, what, at, [c * wide, s * wide, 0], [-s * tall, c * tall, 0], UP, { coat });
  };
  // soil in over the edge, in two lengths so that it does not come round the same
  stainRound(m, 'drift', r - 0.05, 1.25 + roll() * 0.5, OVER.stain, roll(), 7, 44);
  // a pair of scrapes for each hard landing, along the way the H is landed on, or nearly
  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + (roll() - 0.5) * 0.35 + (roll() < 0.25 ? 0.9 : 0);
    const [x, y] = [(roll() - 0.5) * 5, (roll() - 0.5) * 4];
    const long = 2.5 + roll() * 4.5;
    // one skid is always down before the other, and drags for longer
    for (const side of [-1.15, 1.15]) {
      const slid = (roll() - 0.5) * 2.4;
      const share = 0.45 + roll() * 0.6;
      laid(
        'scrape',
        x + Math.cos(a) * side - Math.sin(a) * slid,
        y + Math.sin(a) * side + Math.cos(a) * slid,
        0.16 + roll() * 0.2,
        long * share,
        a + (roll() - 0.5) * 0.06,
      );
    }
  }
  // oil where an engine has stood over it, some of it old and all but gone, and what has dripped
  for (let k = 0; k < 6; k++) {
    const [a, out] = [roll() * 6.28, roll() * r * 0.62];
    const wide = 0.7 + roll() * 1.5;
    laid(
      k % 2 ? 'drips' : 'oil',
      Math.cos(a) * out,
      Math.sin(a) * out,
      wide,
      wide * (1.1 + roll() * 0.7),
      roll() * 6.28,
      lying(0.35 + 0.65 * roll()),
    );
  }
  if (place === undefined) return;
  const { share, turned, side } = crates;
  laid('stood', r * share, 0, side / STOOD_IN, side / STOOD_IN, turned, lying(1, place));
}

/** The grass round a pad's edge, and what has taken in its joints: blades and not images, a few to a tuft, each bent its own way. */
function tufts(m: Maker, r: number, thick: number, salt: number): void {
  const roll = dice(salt * 977 + 3);
  const [green, straw]: V3[] = [
    [0.075, 0.082, 0.024],
    [0.2, 0.165, 0.075],
  ];
  const tuft = (x: number, y: number, z: number, tall: number, blades: number) => {
    const dry = clamp(mottleAt(x * 0.4 + salt, y * 0.4) * 1.6 - 0.45 + (roll() - 0.5) * 0.4);
    for (let b = 0; b < blades; b++) {
      const a = roll() * Math.PI * 2;
      const l = tall * (0.55 + roll() * 0.7);
      const lean = 0.25 + roll() * 0.6;
      const w = 0.017 + roll() * 0.014;
      const [dx, dy] = [Math.cos(a), Math.sin(a)];
      const [px, py] = [x + dx * 0.05 * roll() + (roll() - 0.5) * 0.12, y + dy * 0.05 + (roll() - 0.5) * 0.12];
      const c = times(mix3(green, straw, clamp(dry + (roll() - 0.5) * 0.5)), 0.75 + roll() * 0.5);
      const n: V3 = [dx * 0.35, dy * 0.35, 0.9];
      const foot = { c: times(c, 0.45), rough: 1 };
      const i = m.corner([px - dy * w, py + dx * w, z], n, foot);
      m.corner([px + dy * w, py - dx * w, z], n, foot);
      const [mx, my, mz] = [px + dx * l * lean * 0.4, py + dy * l * lean * 0.4, z + l * 0.6];
      m.corner([mx - dy * w * 0.8, my + dx * w * 0.8, mz], n, { c, rough: 1 });
      m.corner([mx + dy * w * 0.8, my - dx * w * 0.8, mz], n, { c, rough: 1 });
      m.corner([px + dx * l * lean, py + dy * l * lean, z + l * (1 - lean * 0.35)], n, { c: times(c, 1.25), rough: 1 });
      m.square(i, i + 1, i + 3, i + 2);
      m.tri(i + 2, i + 3, i + 4);
    }
  };
  for (let k = 0; k < 160; k++) {
    const a = roll() * Math.PI * 2;
    const thickHere = noiseAt(Math.cos(a) * 6 + salt * 7, Math.sin(a) * 6);
    if (thickHere < 0.3) continue;
    const out = r + 0.02 + roll() * roll() * 0.9;
    tuft(Math.cos(a) * out, Math.sin(a) * out, -thick - 0.02, 0.32 + 0.42 * thickHere * roll() + 0.1, 5);
  }
}
