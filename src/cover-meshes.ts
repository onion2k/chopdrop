/**
 * The shapes of what covers the ground, made by code once at load: the plants, which are cards cut from one sheet
 * (`undergrowth-images.ts`), and the stones, logs and sticks, which are solid. All of them stand on the ground at the origin,
 * z up, about a metre across, and lie in one buffer of vertices.
 *
 * Each is made three times, for close by, for further off and for as far as it is seen, in fewer pieces each time and from the same
 * throws, so that what stands in for a plant as it is flown away from stands where it did, as tall and the same way round.
 *
 * A vertex is twelve numbers: its place and how far the air moves it, 0 to 1; which way it faces, a plant's as the whole
 * plant does and not as the card does, and how open to the sky it is; where it is on the sheet; and two of its own: for a card,
 * a number its whole strip has, and nought, or `WHOLE` for one that no plant is without; for what is solid, how far along it and what it is of, 1 for stone and 2 for wood.
 */
import { seeded, type Random } from './random';
import { SHEET } from './undergrowth-images';

export const VERTEX = 12;
/** The steepest a plant's foot goes with the ground, as a rise over a run: past it a patch of them would be drawn out down a cliff. */
export const SHEAR = 1;
/** What a corner is of, less than the half by which a plant is told: a strip that is in every plant of its shape, and never a dead one. */
const WHOLE = 0.25;

type V3 = readonly [number, number, number];
const { cos, sin, PI, max, min, sqrt } = Math;
const unit = (v: V3): V3 => {
  const l = 1 / max(1e-9, sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]));
  return [v[0] * l, v[1] * l, v[2] * l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** One shape's part of the buffers. */
export interface Shape {
  first: number;
  count: number;
}

export class Shapes {
  readonly vertices: number[] = [];
  readonly indices: number[] = [];
  private from = 0;

  get next(): number {
    return this.vertices.length / VERTEX;
  }

  vertex(p: V3, bend: number, n: V3, open: number, u: number, v: number, a = 0, b = 0): number {
    this.vertices.push(p[0], p[1], p[2], bend, n[0], n[1], n[2], open, u, v, a, b);
    return this.next - 1;
  }

  /** What has been put in since the last one, as a shape. */
  done(): Shape {
    const first = this.from;
    this.from = this.indices.length;
    return { first, count: this.from - first };
  }

  /**
   * A strip of a card along `spine`, `wide` across at each of its points, cut from `name`'s part of the sheet, whose foot is
   * at the first of them. `across` is the way its width runs; `faces` which way the plant faces there; and `own` a number of its
   * own, 0 to 1, by which one plant's strips are longer, dead or gone where another's of the same shape are not.
   */
  strip(
    name: keyof typeof SHEET,
    spine: readonly V3[],
    wide: (t: number) => number,
    across: V3,
    faces: (p: V3) => V3,
    open: (t: number) => number,
    own: number,
    bend: (p: V3) => number,
  ): void {
    const [x, y, w, h] = SHEET[name];
    const last = spine.length - 1;
    let before = -1;
    spine.forEach((p, i) => {
      const t = i / last;
      const at = this.next;
      const broad = wide(t);
      for (const s of [-0.5, 0.5]) {
        const q: V3 = [p[0] + across[0] * s * broad, p[1] + across[1] * s * broad, p[2] + across[2] * s * broad];
        this.vertex(q, bend(q), unit(faces(q)), open(t), x + w * (0.5 + s * 0.98), y + h * (0.99 - 0.98 * t), own);
      }
      if (before >= 0) this.indices.push(before, before + 1, at, before + 1, at + 1, at);
      before = at;
    });
  }
}

/** Points along an arc from the origin's height `z` out along `a`: rising at `rise`, falling by `fall` radians by its end. */
function arc(a: number, from: number, z: number, long: number, rise: number, fall: number, parts: number): V3[] {
  const out: V3[] = [];
  let [r, h] = [from, z];
  for (let i = 0; i <= parts; i++) {
    out.push([cos(a) * r, sin(a) * r, h]);
    const e = rise - (fall * (i + 0.5)) / parts;
    r += (cos(e) * long) / parts;
    h += (sin(e) * long) / parts;
  }
  return out;
}

/** Which way a plant faces at a place: out from a point under its middle. */
const outward =
  (under: number) =>
  (p: V3): V3 => [p[0], p[1], p[2] + under];
const byHeight =
  (top: number) =>
  (p: V3): number =>
    min(1, max(0, p[2] / top)) ** 1.5;
const sideways = (a: number): V3 => [-sin(a), cos(a), 0];

/** How finely a shape is made: 0 close by, 1 further off, 2 as far as it is seen. */
export type Fine = 0 | 1 | 2;

/** Fronds from one root, no two as long, the inner of them standing and the outer falling over. */
function fern(m: Shapes, next: Random, fine: Fine): Shape {
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.9 * next()) / n) * 2 * PI;
    const inner = i % 3 === 0;
    const long = 0.5 + 0.48 * next();
    const [rise, own] = [next(), next()];
    if (fine === 2 && i % 2) continue;
    m.strip(
      'fern',
      arc(a, 0.03, 0.02, long, inner ? 1.35 : 0.85 + 0.35 * rise, inner ? 1.2 : 1.45, [4, 2, 1][fine]),
      () => 0.26 * (0.75 + 0.35 * long) * (fine === 2 ? 1.5 : 1),
      sideways(a),
      outward(0.8),
      (t) => 0.25 + 0.75 * t,
      own,
      byHeight(0.6),
    );
  }
  return m.done();
}

/**
 * Fronds held out flat on stalks, some of them over the others, and the outer ones bowed to the ground. Each comes up by itself from a root that runs along under
 * all of them, and faces where it likes: all of them out from the one place were a star, seen from over it.
 */
function bracken(m: Shapes, next: Random, fine: Fine): Shape {
  const n = 8;
  for (let i = 0; i < n; i++) {
    const about = ((i + 0.8 * next()) / n) * 2 * PI;
    const a = about + 2.4 * (next() - 0.5);
    const high = i % 2 ? 0.05 + 0.12 * next() : 0.2 + 0.3 * next();
    const [from, off] = [0.02, 0.32 * sqrt(next())];
    const by = ([x, y, z]: V3): V3 => [x + cos(about) * off, y + sin(about) * off, z];
    const long = 0.5 + 0.24 * next();
    const own = next();
    const wide = 0.42 + 0.14 * next();
    if (fine === 2 && i % 3 === 2) continue;
    m.strip(
      'bracken',
      arc(a, from, high, long, 0.85, i % 2 ? 1.75 : 1.4, [3, 2, 1][fine]).map(by),
      () => wide * (fine === 2 ? 1.2 : 1),
      sideways(a),
      outward(0.5),
      (t) => 0.22 + 0.45 * high * 2 + 0.33 * t,
      own,
      byHeight(0.8),
    );
    if (fine === 0 && high > 0.15)
      m.strip(
        'sword',
        [by([-0.08 * cos(a), -0.08 * sin(a), 0]), by([cos(a) * (from + 0.02), sin(a) * (from + 0.02), high + 0.03])],
        () => 0.02,
        sideways(a),
        outward(0.5),
        () => 0.3,
        own,
        byHeight(0.8),
      );
  }
  return m.done();
}

/** Canes that arch over from all about its middle and make a mound. */
function bramble(m: Shapes, next: Random, fine: Fine): Shape {
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + next();
    const r = 0.5 * sqrt((i + 0.5) / n);
    const from = a + (next() - 0.5) * 4;
    const [x, y] = [cos(from) * r * 0.8, sin(from) * r * 0.8];
    const [long, turned, own] = [0.55 + 0.34 * next(), next(), next()];
    if (fine === 2 && i % 2) continue;
    const spine = arc(a, 0, 0.0, long, 1.2 - r * 0.9, 1.45, [3, 1, 1][fine]).map((p): V3 => [p[0] + x, p[1] + y, p[2]]);
    m.strip(
      'bramble',
      spine,
      () => (fine === 2 ? 0.6 : 0.42),
      sideways(a + (turned - 0.5) * 1.6),
      outward(0.4),
      (t) => 0.1 + 0.9 * t,
      own,
      byHeight(0.65),
    );
  }
  return m.done();
}

/**
 * Cards of small leaves heaped about some middles, each heap a place, how large it is, how many cards, and how high off the ground it is held; no two
 * of a size, with sprigs thrown out of the heap.
 */
function heap(
  m: Shapes,
  next: Random,
  fine: Fine,
  heaps: readonly (readonly [x: number, y: number, big: number, cards: number, held?: number])[],
  high: number,
  sprigs: number,
): Shape {
  for (const [hx, hy, big, cards, held = 0] of heaps)
    for (let i = 0; i < cards; i++) {
      const a = i * 2.4 + next();
      const up = 0.15 + 0.8 * next();
      const out = sqrt(1 - up * up);
      const size = (0.34 + 0.28 * next()) * big;
      const middle: V3 = [
        hx + cos(a) * out * 0.26 * big,
        hy + sin(a) * out * 0.26 * big,
        held + 0.02 + up * high * big,
      ];
      const lean = 0.35 + 0.85 * up + 0.5 * (next() - 0.5);
      const along: V3 = [-cos(a) * sin(lean) * 0.8, -sin(a) * sin(lean) * 0.8, cos(lean)];
      const [turned, broad, own] = [next(), next(), next()];
      if ((fine === 1 && i % 3 === 2) || (fine === 2 && i % 5 > 1)) continue;
      // a few cards made much larger are seen for what they are, a plate or two, wherever they lie along a slope
      const more = [1, 1.2, 1.4][fine];
      // the two that are left of a heap by then are all there is to set it down on the ground
      const foot = fine === 2 && held < 0.1;
      const spine = [-0.5, 0.5].map((t): V3 => {
        const z = middle[2] + along[2] * t * size;
        return [
          middle[0] + along[0] * t * size * more,
          middle[1] + along[1] * t * size * more,
          max(-0.02, foot && t < 0 ? min(0.02, z) : z),
        ];
      });
      m.strip(
        'bush',
        spine,
        () => size * (0.9 + 0.5 * broad) * more,
        sideways(a + (turned - 0.5) * 1.3),
        outward(0.4),
        (t) => 0.06 + 0.94 * max(up * 0.6, t) * min(1, 0.3 + 0.9 * up + 0.9 * held),
        own,
        byHeight(0.7),
      );
    }
  for (let i = 0; i < sprigs; i++) {
    const a = i * 2.4 + next();
    const from = heaps[i % heaps.length];
    const [long, rise, wide, turned, own] = [next(), next(), next(), next(), next()];
    if (fine === 2) continue;
    const reach = (0.36 + 0.26 * long) * (from[4] === undefined ? 1 : 0.62);
    const spine = arc(a, 0.05, 0.08 + (from[4] ?? 0), reach, 1.4 - 0.7 * rise, 0.5, fine ? 1 : 2).map((p): V3 => [
      p[0] + from[0],
      p[1] + from[1],
      p[2],
    ]);
    m.strip(
      'bramble',
      spine,
      () => (0.22 + 0.08 * wide) * (from[4] === undefined ? 1 : 0.62),
      sideways(a + 1.2 * (turned - 0.5)),
      outward(0.3),
      (t) => 0.25 + 0.75 * t,
      own,
      byHeight(0.7),
    );
  }
  return m.done();
}

const bush = (m: Shapes, next: Random, fine: Fine): Shape =>
  heap(
    m,
    next,
    fine,
    [
      [0.05, 0, 1, 9],
      [-0.27, 0.16, 0.72, 6],
      [0.16, -0.28, 0.62, 5],
    ],
    0.4,
    8,
  );

/** A shrub taller than a man: some heads of leaf held up over each other, the highest in the midst of them and the rest down to the ground about it. */
const shrub = (m: Shapes, next: Random, fine: Fine): Shape =>
  heap(
    m,
    next,
    fine,
    [
      [0.03, 0.02, 0.62, 12, 0.3],
      [-0.25, 0.12, 0.52, 9, 0.06],
      [0.2, 0.21, 0.5, 8, 0.1],
      [0.12, -0.25, 0.54, 9, 0.04],
      [-0.14, -0.2, 0.42, 6, 0.24],
      [0.27, -0.03, 0.36, 5, 0.02],
    ],
    0.56,
    9,
  );

/** Heather and what else grows close to the ground on poor land: low heaps run into one another. */
const heather = (m: Shapes, next: Random, fine: Fine): Shape =>
  heap(
    m,
    next,
    fine,
    [
      [0.16, 0.1, 0.8, 6],
      [-0.24, 0.14, 0.7, 6],
      [0.04, -0.26, 0.66, 6],
    ],
    0.3,
    0,
  );

/** How many sides a tuft's dome has. */
const DOME = [7, 6, 5] as const;

/**
 * The heart of a tuft from over it: a low dome of dead blades gone every way, which its standing ones fall away from, and which from far off is all there is
 * of it. Its rim is ragged and in the shade of the rest, which is what sets it down on the ground.
 */
function mound(
  m: Shapes,
  x: number,
  y: number,
  turn: number,
  round: number,
  high: number,
  own: number,
  fine: Fine,
): void {
  const [left, top, w, h] = SHEET.mound;
  const sides = DOME[fine];
  const heart = m.vertex(
    [x, y, high],
    byHeight(0.6)([0, 0, high]),
    [0, 0, 1],
    fine === 2 ? 0.7 : 0.5,
    left + w / 2,
    top + h / 2,
    own,
    WHOLE,
  );
  for (let k = 0; k < sides; k++) {
    const a = turn + (k * 2 * PI) / sides;
    const [c, s] = [cos(a), sin(a)];
    // out past the last of its blades, or its corners would be seen
    const out = round / cos(PI / sides);
    m.vertex(
      [x + c * out, y + s * out, -0.05],
      0,
      unit([c * 0.8, s * 0.8, 0.8]),
      fine === 2 ? 0.45 : 0.25,
      left + w * (0.5 + 0.49 * c),
      top + h * (0.5 + 0.49 * s),
      own,
      WHOLE,
    );
    m.indices.push(heart, heart + 1 + k, heart + 1 + ((k + 1) % sides));
  }
}

/** Locks of long grass out of one foot, the first of them nearly upright and the rest falling away all round; from far off only two, for its top against what is behind. */
function locks(
  m: Shapes,
  next: Random,
  fine: Fine,
  x: number,
  y: number,
  many: number,
  long: number,
  foot: number,
): void {
  for (let i = 0; i < many; i++) {
    const a = i * 2.4 + 0.9 * next();
    const [longer, rise, own, wide, at, off] = [next(), next(), next(), next(), next() * 2 * PI, next()];
    if ((fine === 1 && i % 5 > 2) || (fine === 2 && i > 1)) continue;
    const inner = i % 3 === 0;
    const out = foot * sqrt(off);
    m.strip(
      'tuft',
      arc(
        a,
        0,
        -0.05,
        long * (0.72 + 0.45 * longer),
        inner ? 1.35 + 0.15 * rise : 0.92 + 0.28 * rise,
        inner ? 0.55 : 1.45,
        fine ? 1 : 2,
      ).map((p): V3 => [p[0] + x + cos(at) * out, p[1] + y + sin(at) * out, p[2]]),
      () => long * (0.46 + 0.18 * wide) * [1, 1.3, 1.5][fine],
      sideways(a + 0.9 * (rise - 0.5)),
      outward(1),
      (t) => 0.2 + 0.8 * t ** 0.7,
      own,
      byHeight(0.55),
    );
  }
}

/** A patch of rough grass, as cattle leave it: tussocks of all heights run together, falling out from each other, with the short grass seen between them. */
function sward(m: Shapes, next: Random, fine: Fine): Shape {
  const tufts = [
    [0.06, 0.02, 1, 10],
    [0.62, 0.18, 0.66, 7],
    [-0.28, 0.55, 0.84, 9],
    [-0.6, -0.26, 0.56, 7],
    [0.18, -0.6, 0.76, 8],
  ] as const;
  for (const [x, y, big, cards] of tufts) {
    mound(
      m,
      x,
      y,
      next() * 6,
      big * (fine === 2 ? 0.38 : 0.27 + 0.08 * next()),
      big * (fine === 2 ? 0.19 : 0.15),
      next(),
      fine,
    );
    locks(m, next, fine, x, y, cards, big * 0.62, 0.12 * big);
  }
  return m.done();
}

/** A tuft of long grass grown up out of its own dead leaves: blades from a foot as wide as a dinner plate, falling away all round. */
function tussock(m: Shapes, next: Random, fine: Fine): Shape {
  mound(m, 0, 0, next() * 6, fine === 2 ? 0.42 : 0.32, fine === 2 ? 0.22 : 0.17, 0.5, fine);
  locks(m, next, fine, 0, 0, 13, 0.76, 0.16);
  return m.done();
}

/**
 * A stand of bracken: its fronds held out flat at one height, over and between each other, so that it is a floor of leaf from over it with no plant
 * to be told from the next, and bowed to the ground all round its edge.
 */
function brake(m: Shapes, next: Random, fine: Fine): Shape {
  const crowns = 15;
  for (let c = 0; c < crowns; c++) {
    const r = 0.42 * sqrt((c + 0.3) / crowns);
    const about = c * 2.4 + 0.7 * next();
    const [x, y] = [cos(about) * r, sin(about) * r];
    const edge = r > 0.31;
    const high = (edge ? 0.09 : 0.18) + 0.1 * next();
    const turn = next() * 6;
    for (let i = 0; i < 3; i++) {
      // every way there is and not out from the middle, which from over it made one great star of the whole of it
      const a = turn + ((i + 0.6 * next()) / 3) * 2 * PI;
      const [long, own, wide, rise] = [0.17 + 0.09 * next(), next(), next(), next()];
      if (fine === 2 && (c + i) % 3) continue;
      const spine = arc(a, 0, high, long, 0.45 + 0.4 * rise, edge ? 1.95 : 1.15, fine ? 1 : 2);
      m.strip(
        'bracken',
        spine.map((p): V3 => [p[0] + x, p[1] + y, max(0.015, p[2])]),
        () => (0.14 + 0.05 * wide) * [1, 1.15, 1.7][fine],
        sideways(a),
        outward(0.7),
        (t) => (edge ? 0.3 : 0.45) + 0.35 * t + 0.2 * rise,
        own,
        byHeight(0.34),
      );
    }
  }
  return m.done();
}

/** Rushes: a stand of them, straight and close at the foot, the outer ones leaning out. */
function rush(m: Shapes, next: Random, fine: Fine): Shape {
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + next();
    const r = 0.26 * sqrt(i / n);
    const [long, turned, own] = [next(), next(), next()];
    if ((fine === 1 && i % 2) || (fine === 2 && i % 4)) continue;
    const turn = a + 1.2 * (turned - 0.5);
    m.strip(
      'rush',
      arc(a, r, -0.16, 0.9 + 0.3 * long, 1.54 - 0.5 * r, 0.15 + 0.7 * r, [2, 1, 1][fine]),
      () => 0.34 * [1, 1.3, 1.8][fine],
      sideways(turn),
      outward(1.2),
      (t) => 0.2 + 0.8 * t,
      own,
      byHeight(0.9),
    );
  }
  return m.done();
}

/** Low leaves in a patch with no middle to it: runners lying every way over one another, close on one side and straggling on the other. */
function creeper(m: Shapes, next: Random, fine: Fine): Shape {
  for (let i = 0; i < 8; i++) {
    const r = 0.7 * (i / 8) ** 0.7;
    const at = 0.6 + 2.1 * next();
    const from: V3 = [cos(at) * r - 0.1, sin(at) * r * 0.75 - 0.2, 0];
    const a = next() * 2 * PI;
    const long = 0.6 + 0.45 * next();
    const wide = 0.42 + 0.2 * next();
    const [open, own] = [0.6 + 0.4 * next(), next()];
    const z = 0.02 + 0.008 * i;
    if (fine === 2 && i % 2) continue;
    const spine = (fine ? [-0.5, 0.5] : [-0.5, 0, 0.5]).map((t): V3 => [
      from[0] + cos(a) * t * long,
      from[1] + sin(a) * t * long,
      z + (t === 0 ? 0.06 : 0),
    ]);
    m.strip(
      'creeper',
      spine,
      () => wide,
      sideways(a),
      () => [0, 0, 1],
      () => open,
      own,
      () => 0.05,
    );
  }
  return m.done();
}

function dock(m: Shapes, next: Random, fine: Fine): Shape {
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4 + 0.9 * next();
    const k = i / 8;
    const [long, own] = [0.26 + 0.24 * next(), next()];
    if (fine === 2 && i % 2) continue;
    m.strip(
      'dock',
      arc(a, 0.02, 0.01, long, 0.6 + 0.7 * k, 1.2, fine ? 1 : 3),
      () => 0.36 * long + 0.02,
      sideways(a),
      outward(0.3),
      (t) => 0.3 + 0.7 * t,
      own,
      byHeight(0.4),
    );
  }
  return m.done();
}

/** A rosette of swords, as a screw pine's or a flax's: each its own shape and not cut from the sheet. */
function swords(m: Shapes, next: Random, fine: Fine): Shape {
  const n = 18;
  const parts = [4, 2, 1][fine];
  const [x, y, w, h] = SHEET.sword;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + 0.4 * next();
    const k = i / n;
    const [long, own] = [0.6 + 0.44 * next(), next()];
    if (fine === 2 && i % 2) continue;
    const spine = arc(a, 0.03, 0.02 + 0.12 * k, long, 0.35 + 1.0 * k, 1.35 - 0.7 * k, parts);
    const across = sideways(a);
    let before = -1;
    spine.forEach((p, j) => {
      const t = j / parts;
      const wide = [0.052, 0.064, 0.054, 0.033, 0.002][t * 4];
      const at = m.next;
      for (const s of [-1, 0, 1]) {
        // folded along its middle
        const q: V3 = [
          p[0] + across[0] * s * wide,
          p[1] + across[1] * s * wide,
          p[2] + (s === 0 ? -0.018 * (1 - t) : 0),
        ];
        const n0 = unit([cos(a) * 0.4 + across[0] * s * -0.5, sin(a) * 0.4 + across[1] * s * -0.5, 0.85]);
        m.vertex(
          q,
          min(1, q[2] / 0.9) ** 2 * 0.4,
          n0,
          0.15 + 0.85 * t,
          x + w * (0.05 + 0.9 * t),
          y + h * (0.5 + 0.42 * s),
          own,
        );
      }
      if (before >= 0)
        for (const s of [0, 1]) m.indices.push(before + s, before + s + 1, at + s, before + s + 1, at + s + 1, at + s);
      before = at;
    });
  }
  return m.done();
}

/** A young tree: a thin stem, and sprigs from the lower third of it to its head. */
function sapling(m: Shapes, next: Random, fine: Fine): Shape {
  const top = 1.55;
  for (const a of fine === 2 ? [0] : [0, PI / 2])
    m.strip(
      'twig',
      [
        [0, 0, 0],
        [0.02, 0, top * 0.55],
        [0.05, 0.02, top],
      ],
      () => 0.4,
      [cos(a), sin(a), 0],
      outward(0.5),
      () => 0.5,
      0.5,
      byHeight(top),
    );
  for (let i = 0; i < 16; i++) {
    const k = i / 16;
    const a = i * 2.4 + 0.7 * next();
    const [long, own] = [0.8 + 0.4 * next(), next()];
    if (fine === 2 && i % 2) continue;
    m.strip(
      'bramble',
      arc(a, 0.02, top * (0.22 + 0.62 * k), 0.52 * long * (1.15 - 0.5 * k), 1.05, 0.7, fine ? 1 : 2),
      () => 0.36 * (1.2 - 0.5 * k) * (fine === 2 ? 1.4 : 1),
      sideways(a),
      outward(-0.2),
      (t) => 0.3 + 0.4 * k + 0.3 * t,
      own,
      byHeight(top),
    );
  }
  return m.done();
}

/** A bough or a trunk lying along x, a metre long: it tapers, wanders and has the stubs of what grew from it. */
function log(m: Shapes, next: Random, fine: Fine, thick: number): Shape {
  const [rings, sides] = [
    [6, 8],
    [4, 5],
    [2, 4],
  ][fine];
  const limb = (from: V3, along: V3, long: number, r0: number, r1: number, parts: number, about: number) => {
    const side = unit(cross(along, Math.abs(along[2]) > 0.8 ? [1, 0, 0] : [0, 0, 1]));
    const up = cross(side, along);
    const wander = [next() * 6, next() * 6];
    const first = m.next;
    for (let i = 0; i <= parts; i++) {
      const t = i / parts;
      const r = r0 + (r1 - r0) * t;
      const off = [sin(t * 4 + wander[0]) * thick * 0.5 * t, sin(t * 3 + wander[1]) * thick * 0.5 * t];
      for (let s = 0; s <= about; s++) {
        const a = (s / about) * 2 * PI;
        const knot = 1 + 0.16 * sin(a * 3 + t * 9 + wander[0]) + 0.1 * sin(a * 5 - t * 14);
        const d: V3 = [
          side[0] * cos(a) + up[0] * sin(a),
          side[1] * cos(a) + up[1] * sin(a),
          side[2] * cos(a) + up[2] * sin(a),
        ];
        const p: V3 = [0, 1, 2].map(
          (c) => from[c] + along[c] * long * t + side[c] * off[0] + up[c] * off[1] + d[c] * r * knot,
        ) as unknown as V3;
        m.vertex(p, 0, d, 0.35 + 0.65 * max(0, d[2] * 0.6 + 0.4), t * long, s / about, long, 2);
      }
    }
    const row = about + 1;
    for (let i = 0; i < parts; i++)
      for (let s = 0; s < about; s++) {
        const k = first + i * row + s;
        m.indices.push(k, k + row, k + 1, k + 1, k + row, k + row + 1);
      }
    // its broken ends
    for (const [i, s0] of [
      [0, -1],
      [parts, 1],
    ] as const) {
      const c = m.vertex(
        [0, 1, 2].map((q) => from[q] + along[q] * long * (i / parts)) as unknown as V3,
        0,
        [along[0] * s0, along[1] * s0, along[2] * s0],
        0.8,
        0,
        0.5,
        long,
        3,
      );
      const base = m.next;
      for (let s = 0; s <= about; s++) {
        const o = (first + i * row + s) * VERTEX;
        m.vertex(
          [m.vertices[o], m.vertices[o + 1], m.vertices[o + 2]],
          0,
          [along[0] * s0, along[1] * s0, along[2] * s0],
          0.8,
          0.5,
          0.5,
          long,
          3,
        );
      }
      for (let s = 0; s < about; s++)
        if (s0 > 0) m.indices.push(c, base + s, base + s + 1);
        else m.indices.push(c, base + s + 1, base + s);
    }
  };
  limb([-0.5, 0, thick * 0.55], [1, 0, 0], 1, thick, thick * 0.55, rings, sides);
  for (let i = 0; i < 2 - fine; i++)
    limb(
      [-0.2 + 0.4 * i, 0, thick * 0.8],
      unit([0.5, i ? 0.7 : -0.8, 0.2 + 0.2 * next()]),
      0.12 + 0.12 * next(),
      thick * 0.3,
      thick * 0.14,
      2,
      5,
    );
  return m.done();
}

/** Sticks let fall: a few thin limbs over each other. */
function sticks(m: Shapes, next: Random, fine: Fine): Shape {
  const PARTS = 4;
  /** One of them, from a place out along `a`, no straighter than it grew, thinner to its end. */
  const stick = (x: number, y: number, z: number, a: number, long: number, thick: number, seen: boolean) => {
    const first = m.next;
    for (let j = 0; j <= PARTS; j++) {
      const r = thick * (1 - (0.6 * j) / PARTS);
      for (let s = 0; s < 3; s++) {
        const b = (s / 3) * 2 * PI + 0.5;
        const d: V3 = [-sin(a) * cos(b), cos(a) * cos(b), sin(b)];
        if (seen) m.vertex([x + d[0] * r, y + d[1] * r, z + d[2] * r], 0, d, 0.7, (j / PARTS) * long, s / 3, long, 2);
      }
      a += (next() - 0.5) * 0.42;
      x += (cos(a) * long) / PARTS;
      y += (sin(a) * long) / PARTS;
    }
    if (!seen) return;
    for (let j = 0; j < PARTS; j++)
      for (let s = 0; s < 3; s++) {
        const [k, o] = [first + j * 3, (s + 1) % 3];
        m.indices.push(k + s, k + 3 + s, k + o, k + o, k + 3 + s, k + 3 + o);
      }
  };
  for (let i = 0; i < 4; i++) {
    const a = next() * 2 * PI;
    const [x, y] = [(next() - 0.5) * 1.3, (next() - 0.5) * 1.3];
    const long = 0.25 + 0.75 * next() ** 1.6;
    const r = 0.007 + 0.013 * long * next();
    const z = 0.02 + 0.012 * i;
    stick(x, y, z, a, long, r, fine === 0 || i < 3);
    // the longer of them forked
    if (long > 0.45)
      stick(
        x + cos(a) * long * 0.4,
        y + sin(a) * long * 0.4,
        z,
        a + (next() < 0.5 ? 0.7 : -0.7),
        long * 0.45,
        r * 0.6,
        fine === 0,
      );
  }
  return m.done();
}

/** A ball of triangles, each cut in four `times` over. */
function ball(times: number): { points: V3[]; faces: number[] } {
  const g = (1 + sqrt(5)) / 2;
  const points: V3[] = (
    [
      [-1, g, 0],
      [1, g, 0],
      [-1, -g, 0],
      [1, -g, 0],
      [0, -1, g],
      [0, 1, g],
      [0, -1, -g],
      [0, 1, -g],
      [g, 0, -1],
      [g, 0, 1],
      [-g, 0, -1],
      [-g, 0, 1],
    ] as V3[]
  ).map(unit);
  let faces = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2,
    3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ];
  for (let n = 0; n < times; n++) {
    const made = new Map<number, number>();
    const half = (a: number, b: number) => {
      const key = min(a, b) * 65536 + max(a, b);
      let k = made.get(key);
      if (k === undefined) {
        k = points.push(unit(mix(points[a], points[b], 0.5))) - 1;
        made.set(key, k);
      }
      return k;
    };
    const out: number[] = [];
    for (let i = 0; i < faces.length; i += 3) {
      const [a, b, c] = [faces[i], faces[i + 1], faces[i + 2]];
      const [d, e, f] = [half(a, b), half(b, c), half(c, a)];
      out.push(a, d, f, b, e, d, c, f, e, d, e, f);
    }
    faces = out;
  }
  return { points, faces };
}

/** What a stone is cut to: planes at a distance from its middle, some of them beds that lie one way. */
interface Cut {
  n: V3;
  d: number;
}
function cuts(next: Random): Cut[] {
  const bed = unit([next() - 0.5, next() - 0.5, 1.2]);
  const out: Cut[] = [
    { n: bed, d: 0.62 + 0.16 * next() },
    { n: [-bed[0], -bed[1], -bed[2]], d: 0.7 },
  ];
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4 + next();
    const z = -0.55 + 1.3 * next();
    const r = sqrt(max(0, 1 - z * z));
    out.push({ n: unit([cos(a) * r, sin(a) * r, z]), d: 0.7 + 0.32 * next() });
  }
  return out;
}

/** A stone about a metre across, its middle at the origin: a ball cut by planes whose edges are worn, and faces that are not quite flat. */
function stone(
  m: Shapes,
  form: readonly Cut[],
  times: number,
  at: V3 = [0, 0, 0],
  size = 0.5,
  squash: V3 = [1, 0.84, 0.68],
  worn = 26,
): void {
  const { points, faces } = ball(times);
  const first = m.next;
  for (const p of points) {
    // the nearest plane along this way out, and those nearly as near, by how near
    let sum = 0;
    const n: [number, number, number] = [0, 0, 0];
    let r = 0;
    for (const c of form) {
      const w =
        ((p[0] * c.n[0] + p[1] * c.n[1] + p[2] * c.n[2]) / c.d) ** worn *
        (p[0] * c.n[0] + p[1] * c.n[1] + p[2] * c.n[2] > 0 ? 1 : 0);
      sum += w;
      r += w;
      for (let k = 0; k < 3; k++) n[k] += w * c.n[k];
    }
    r = 1 / max(1e-6, r) ** (1 / worn);
    r *= 1 + 0.045 * sin(p[0] * 7 + form[2].d * 40) * sin(p[1] * 6 + p[2] * 5);
    n[0] /= sum;
    n[1] /= sum;
    n[2] /= sum;
    const nn = unit([n[0] / squash[0], n[1] / squash[1], n[2] / squash[2]]);
    const q: V3 = [
      at[0] + p[0] * r * size * squash[0],
      at[1] + p[1] * r * size * squash[1],
      at[2] + p[2] * r * size * squash[2],
    ];
    m.vertex(q, 0, nn, 1, 0, 0, 2 * size, 1);
  }
  for (const f of faces) m.indices.push(first + f);
}

/** Small stones lying about each other: one or two the size of a fist or a head and chips all round them, further off the smaller. */
function pebbles(m: Shapes, next: Random, fine: Fine): Shape {
  const heart: V3 = [(next() - 0.5) * 0.4, (next() - 0.5) * 0.4, 0];
  for (let i = 0; i < 9; i++) {
    const a = next() * 2 * PI;
    const size = i < 2 ? 0.07 + 0.055 * next() : 0.018 + 0.05 * next() ** 2;
    const r = (i < 2 ? 0.14 : 0.1 + 0.5 * next() ** 0.8) * (1 + next() * 0.3);
    const form = cuts(next);
    const squash: V3 = [1, 0.55 + 0.4 * next(), 0.45 + 0.3 * next()];
    if (i >= [9, 5, 2][fine]) continue;
    stone(m, form, 0, [heart[0] + cos(a) * r, heart[1] + sin(a) * r, size * 0.1], size, squash, 20);
  }
  return m.done();
}

/** How many different stones there are. */
export const STONES = 5;

/**
 * What a plant is in the sun's map: a plain lump, how wide and how high each is, and well inside its leaves, or those that are in it are black; what lies
 * flat throws nothing there.
 */
const LUMPS = {
  fern: [0.3, 0.18],
  bracken: [0.36, 0.2],
  bramble: [0.4, 0.2],
  bush: [0.3, 0.32],
  heather: [0.36, 0.14],
  tussock: [0.22, 0.24],
  sward: [0.6, 0.1],
  rush: [0.24, 0.8],
  creeper: null,
  dock: [0.2, 0.12],
  swords: [0.4, 0.3],
  sapling: [0.4, 1.2],
  brake: [0.36, 0.12],
  shrub: [0.27, 0.56],
} as const satisfies Record<PlantShape, readonly [number, number] | null>;

/** Those whose shadow has light in it: a few small lumps apart from one another, where one whole lump lay on the grass as a black hole. */
const LOOSE: ReadonlySet<string> = new Set(['shrub', 'bush', 'bramble']);

const MADE = {
  fern,
  bracken,
  bramble,
  bush,
  heather,
  tussock,
  sward,
  rush,
  creeper,
  dock,
  swords,
  sapling,
  brake,
  shrub,
  log: (m, next, fine) => log(m, next, fine, 0.075),
  bough: (m, next, fine) => log(m, next, fine, 0.035),
  sticks,
  pebbles,
} satisfies Record<string, (m: Shapes, next: Random, fine: Fine) => Shape>;

/** Every shape there is, the plants first, in the order they are kept and drawn. */
export const PLANT_SHAPES: readonly PlantShape[] = [
  'fern',
  'bracken',
  'bramble',
  'bush',
  'heather',
  'tussock',
  'sward',
  'rush',
  'creeper',
  'dock',
  'swords',
  'sapling',
  'brake',
  'shrub',
];
export const SHAPES: readonly CoverShape[] = [
  ...PLANT_SHAPES,
  'log',
  'bough',
  'sticks',
  'pebbles',
  ...Array.from({ length: STONES }, (_, i) => `stone${i}` as CoverShape),
];
/** Where each is among them. */
export const SHAPE = Object.fromEntries(SHAPES.map((s, i) => [s, i])) as Record<CoverShape, number>;

/**
 * How large a shape a metre across is: how high its top is over its foot, and how far it reaches from its middle; and the ball about `HEART`
 * of a metre up that holds all of it, whichever way it is turned and however steep the ground it is on.
 */
export interface Extent {
  top: number;
  round: number;
  ball: number;
}
export const HEART = 0.4;
/** The least and the most a thing is stretched upward. */
export const TALL = { low: 0.6, high: 1.45 };

export interface CoverShapes {
  vertices: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
  /** By the place of the shape in `SHAPES`: as it is close by, further off, and as far as it is seen. */
  fine: readonly (readonly [Shape, Shape, Shape])[];
  /** The same, as each is in the sun's map: a lump for a plant, and what is solid as it is far off; no corners for what throws nothing there. */
  shade: readonly Shape[];
  extents: readonly Extent[];
}

export function coverShapes(): CoverShapes {
  const m = new Shapes();
  const nothing: Shape = { first: 0, count: 0 };
  const next = seeded(23);
  const forms = Array.from({ length: STONES }, () => cuts(next));
  const fine = SHAPES.map((name, k) => {
    const at = (f: Fine): Shape => {
      if (name in MADE) return MADE[name as keyof typeof MADE](m, seeded(23 + 7 * k), f);
      stone(m, forms[k - SHAPE.stone0], 2 - f);
      return m.done();
    };
    return [at(0), at(1), at(2)] as const;
  });
  const extents = fine.map((of, k) => {
    const out = { top: 0, round: 0, ball: 0 };
    // a plant's strips are some of them longer than its size, and it is drawn down a slope with the ground
    const [longer, steep] = k < PLANT_SHAPES.length ? [1.14, SHEAR] : [1, 0];
    for (const { first, count } of of)
      for (let i = first; i < first + count; i++) {
        const o = m.indices[i] * VERTEX;
        const z = m.vertices[o + 2],
          r = Math.hypot(m.vertices[o], m.vertices[o + 1]);
        out.top = max(out.top, z);
        out.round = max(out.round, r);
        for (const tall of [TALL.low, TALL.high])
          for (const falls of [-steep, steep])
            out.ball = max(out.ball, Math.hypot(r * longer, (z * tall + r * falls) * longer - HEART));
      }
    return out;
  });
  const shade = SHAPES.map((name, k) => {
    if (!(name in LUMPS)) return name === 'sticks' || name === 'pebbles' ? nothing : fine[k][1];
    const lump = LUMPS[name as PlantShape];
    if (!lump) return nothing;
    const [wide, high] = lump;
    if (!LOOSE.has(name)) stone(m, cuts(next), 0, [0, 0, high * 0.5], 1, [wide, wide, high * 0.5], 4);
    else
      for (let j = 0; j < 4; j++) {
        const a = 2 * Math.PI * ((j + 0.6 * next()) / 4),
          off = wide * (0.62 + 0.3 * next()),
          r = wide * (0.38 + 0.16 * next()),
          z = high * (0.35 + 0.45 * next());
        stone(m, cuts(next), 0, [off * Math.cos(a), off * Math.sin(a), z], 1, [r, r, min(z, 0.3 * high)], 4);
      }
    return m.done();
  });
  return { vertices: new Float32Array(m.vertices), indices: new Uint32Array(m.indices), fine, shade, extents };
}

export type PlantShape =
  | 'fern'
  | 'bracken'
  | 'bramble'
  | 'bush'
  | 'heather'
  | 'tussock'
  | 'sward'
  | 'rush'
  | 'creeper'
  | 'dock'
  | 'swords'
  | 'sapling'
  | 'brake'
  | 'shrub';
export type CoverShape = PlantShape | 'log' | 'bough' | 'sticks' | 'pebbles' | `stone${0 | 1 | 2 | 3 | 4}`;
