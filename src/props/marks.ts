/**
 * What the game marks its places with, made as things: the hoop that is flown through, steel drums strung on a
 * truss with lamps between them; the flag at a start, stiff with a wire along its top as those at an airfield
 * are; and the gilded plates that go on a structure once it is collected.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { FLAG_LIT, HUES, SHINES, painted } from './coats';
import { stencilOn } from './stencil';
import {
  Maker,
  SECTION,
  add,
  clamp,
  cross,
  mix3,
  mottleAt,
  noiseAt,
  seen,
  smooth,
  sub,
  times,
  unit,
  upright,
  type Coating,
  type V2,
  type V3,
} from './maker';

/**
 * How a hoop is divided: so many drums, each this share of its division and drawn with so many sides; how wide its body is, as a share of the tube it is
 * solid as, and how far its flanges and its ribs stand out from that; and where along each half of it the rib is.
 */
const HOOP = { drums: 16, share: 0.62, sides: 13, body: 0.92, flange: 0.99, rib: 0.97, at: 0.36 };
/**
 * A hoop `radius` to the middle of its tube, which is `tube` in radius, standing in the y–z plane: steel drums strung on a truss, ribbed and
 * flanged as barrels are and painted in turn, with a lamp each way in every gap. `lit` is the one that is wanted.
 */
function hoopMesh(radius: number, tube: number, lit: boolean): Mesh {
  const m = new Maker();
  const at = (a: number, r: number, x: number): V3 => [x, Math.cos(a) * r, Math.sin(a) * r];
  const alloy: Coating = (x, y, z) => {
    const t = mottleAt(x * 2, y * 2, z * 2);
    return {
      c: times(mix3(HUES.zinc, HUES.rust, smooth(0.55, 0.75, t) * 0.6), 0.75 + 0.3 * t),
      rough: 0.5 + 0.3 * t,
      metal: 0.4,
    };
  };
  const { drums, share, sides, body, flange, rib } = HOOP;
  const shines = lit ? SHINES.wanted : SHINES.waiting;
  const each = (Math.PI * 2) / drums;
  /** Half a drum's length, which is straight, and so stands a little in from the hoop's own curve at its middle and out from it at its ends. */
  const half = radius * Math.sin((each * share) / 2);
  const run = radius * Math.cos((each * share) / 2) * 0.5 + radius * 0.5;
  const drum = (p: number) => {
    const a = p * each;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const marked = p % 2 === 0;
    const [hue, worn] = lit
      ? [HUES.yellow, seen(0xb0793a)]
      : marked
        ? [HUES.white, HUES.whiteWorn]
        : [HUES.red, HUES.redWorn];
    const faded = 0.88 + ((p * 7) % 5) * 0.05;
    const edges = [-half, -half * HOOP.at, half * HOOP.at, half];
    const paint: Coating = (x, y, z, _nx, _ny, nz) => {
      // how far under the last rib or flange a place is, down whichever way the drum hangs
      let under = 9;
      for (const e of edges) if ((e - z) * c > -0.01) under = Math.min(under, Math.abs(e - z));
      const [round, own] = [Math.atan2(y, x), p * 13];
      const coat = painted(hue, worn, x + own, y, z, 0.5, 1);
      const streak = noiseAt(Math.cos(round) * 3.4 + own, Math.sin(round) * 3.4, 3);
      const long = 0.15 + 0.9 * streak * Math.abs(c);
      const rust = clamp(smooth(long, 0, under) * smooth(0.4, 0.66, streak) * 0.95 + smooth(0.05, 0, under) * 0.35);
      // the sun has bleached the top of it, and the wet hangs under it
      const [sky, wet] = [smooth(0.2, 1, nz), smooth(-0.2, -1, nz)];
      let k = mix3(coat.c, mix3(worn, HUES.white, 0.35), sky * 0.4);
      k = mix3(mix3(k, HUES.moss, wet * 0.35), HUES.rust, rust);
      const off = half - Math.abs(z);
      return {
        c: times(k, faded),
        rough: 0.6 + 0.3 * rust,
        wear: (coat.wear ?? 0) + rust * 0.3 + sky * 0.05,
        glow: (shines.least + (shines.near - shines.least) * Math.exp(-off / shines.carries)) / shines.lamp,
        open: 1 - 0.2 * smooth(0.08, 0, under),
      };
    };
    m.within({ at: at(a, run, 0), x: [1, 0, 0], y: [0, c, s], z: [0, -s, c] }, () => {
      const [b, f, r] = [tube * body, tube * flange, tube * rib];
      const barrel: V2[] = [
        [0, -half],
        [f, -half],
        [b, 0.06 - half],
      ];
      for (const e of [-half * HOOP.at, half * HOOP.at]) barrel.push([b, e - 0.045], [r, e], [b, e + 0.045]);
      barrel.push([b, half - 0.06], [f, half], [0, half]);
      m.turned(barrel, sides, paint);
      if (p % 3) return;
      // its number, through a card, on the side that is flown at and on the other, the right way up as nearly as it can be
      const up = s >= -0.01 ? 1 : -1;
      const tall = 0.44;
      for (const side of [-1, 1])
        stencilOn(
          m,
          String(p + 1).padStart(2, '0'),
          (along, over) => {
            const turn = (over - tall / 2) / b;
            const n: V3 = [side * Math.cos(turn), up * Math.sin(turn), 0];
            return { at: [n[0] * (b + 0.006), n[1] * (b + 0.006), -side * up * (along - tall * 0.72)], n };
          },
          tall,
          (x, y, z) => ({
            c: seen(marked || lit ? 0x24262a : 0xc6c1b4),
            rough: 0.7,
            wear: mottleAt(x * 3, y * 3, z * 3) * 0.75,
            glow: marked || lit ? 0 : shines.least / shines.lamp,
          }),
        );
    });
  };
  // the truss, made only where it is seen, in the gaps between the drums: four tubes, tied across their middle and laced
  const r = tube * 0.55;
  const chords = [0, 1, 2, 3].map((k) => (k + 0.5) * (Math.PI / 2));
  const chord = (k: number, a: number): V3 => at(a, radius + Math.sin(k) * r, Math.cos(k) * r);
  const tied = (from: V3, to: V3, thick: number) =>
    m.bar(SECTION.round(thick, 3), from, to, [1, 0.1, 0.1], alloy, { round: true });
  for (let p = 0; p < drums; p++) {
    drum(p);
    const [from, to] = [(p + share / 2 - 0.02) * each, (p + 1 - share / 2 + 0.02) * each];
    const middle = (from + to) / 2;
    chords.forEach((k, i) => {
      const next = chords[(i + 1) % 4];
      m.bar(SECTION.round(0.055, 4), chord(k, from), chord(k, to), [1, 0.1, 0.1], alloy, { round: true });
      tied(chord(k, middle), chord(next, middle), 0.03);
      if (i % 2) tied(chord(k, p % 2 ? from : to), chord(next, middle), 0.024);
    });
    // a lamp each way, in a hood of its own
    for (const x of [-1, 1])
      m.within({ at: at(middle, radius, x * r), x: [0, 1, 0], y: [0, 0, x], z: [x, 0, 0] }, () => {
        m.turned(
          [
            [0.15, -0.1],
            [0.18, 0.08],
          ],
          7,
          { c: HUES.black, rough: 0.5 },
        );
        m.turned(
          [
            [0.18, 0.08],
            [0.1, 0.13],
            [0, 0.15],
          ],
          7,
          { c: shines.glass, rough: 0.2, glow: 1 },
          true,
        );
      });
  }
  return m.build();
}

/** The hoops, those that wait and the one that is wanted, which differ in their paint and in how much light they give. */
export const hoopMeshes = (radius: number, tube: number): { waiting: Mesh; wanted: Mesh } => ({
  waiting: hoopMesh(radius, tube, false),
  wanted: hoopMesh(radius, tube, true),
});

/** A start's flag, stood on nought: a pole of `height`, and a cloth of squares `square` across, chequered, hung from its top toward +y. */
export function flagMesh({
  height,
  square,
  columns,
  rows,
  start,
}: {
  height: number;
  square: number;
  columns: number;
  rows: number;
  start: number;
}): Mesh {
  const m = new Maker();
  const pole: Coating = (x, y, z) => {
    const t = mottleAt(x * 4, y * 4, z * 0.8);
    const band = Math.floor(z / 0.75) % 2 === 0;
    return { c: mix3(band ? HUES.white : HUES.red, HUES.rust, smooth(0.5, 0.75, t) * 0.7), rough: 0.55, wear: t * 0.5 };
  };
  m.pipe(
    [
      [0, 0, 0],
      [0, 0, height * 0.5],
      [0, 0, height + 0.08],
    ],
    (k) => [0.075, 0.065, 0.05][k],
    10,
    pole,
    { ends: true },
  );
  m.turned(
    [
      [0.32, 0],
      [0.32, 0.03],
      [0.12, 0.05],
      [0.1, 0.3],
    ],
    12,
    (x, y, z) => ({
      c: mix3(HUES.steel, HUES.rust, smooth(0.35, 0.6, mottleAt(x * 5, y * 5, z * 5))),
      rough: 0.8,
      wear: 0.3,
    }),
  );
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.5;
    m.bar(
      SECTION.round(0.012, 3),
      [0, 0, height * 0.55],
      [Math.cos(a) * 0.75, Math.sin(a) * 0.75, -0.05],
      [0, 0, 1],
      { c: HUES.steel, rough: 0.5 },
      { round: true },
    );
  }
  // the lamp on its top, which finds the flag for whoever flies by night
  m.within(upright([0, 0, height + 0.08]), () =>
    m.turned(
      [
        [0.07, 0],
        [0.085, 0.09],
        [0.05, 0.15],
        [0, 0.17],
      ],
      8,
      { c: [0.95, 0.9, 0.78], rough: 0.2, glow: 1 },
      true,
    ),
  );
  const [wide, tall] = [columns * square, rows * square];
  const y0 = start - square / 2;
  m.bar(
    SECTION.round(0.02, 5),
    [0, 0, height - 0.03],
    [0, y0 + wide, height - 0.03],
    [0, 0, 1],
    { c: HUES.steel, rough: 0.5 },
    { round: true },
  );
  // the cloth, blown a little out of flat and hanging in folds that deepen toward its free end
  const fold = (u: number, v: number) =>
    u * (Math.sin(u * 7.5 + v * 1.6) * 0.16 + Math.sin(u * 13 - v * 2.3 + 1) * 0.06) + u * v * 0.18;
  const cut = 6;
  const [cols, lines] = [columns * cut, rows * cut];
  const point = (i: number, j: number): V3 => {
    const [u, v] = [i / cols, j / lines];
    return [fold(u, v), y0 + u * wide * (1 - 0.03 * v), height - 0.05 - v * tall - u * v * 0.12];
  };
  for (let c = 0; c < columns; c++)
    for (let r = 0; r < rows; r++) {
      const black = (c + r) % 2 === 1;
      const coat: Coating = (x, y, z) => {
        const t = mottleAt(x * 2 + c, y * 2, z * 2);
        const c3 = black ? seen(0x26262a) : seen(0xcfcabd);
        return {
          c: mix3(times(c3, 0.85 + 0.2 * t), HUES.soil, smooth(0.5, 0.85, t) * 0.3),
          rough: 0.9,
          glow: black ? 0 : FLAG_LIT,
        };
      };
      for (const face of [1, -1]) {
        let first = -1;
        for (let j = 0; j <= cut; j++)
          for (let i = 0; i <= cut; i++) {
            const [a, b] = [c * cut + i, r * cut + j];
            const p = point(a, b);
            const du = sub(point(a + 0.5, b), point(a - 0.5, b)),
              dv = sub(point(a, b + 0.5), point(a, b - 0.5));
            const n = times(unit(cross(du, dv)), -face);
            const id = m.corner(add(p, times(n, 0.006)), n, coat);
            if (first < 0) first = id;
          }
        m.stitch(first, cut + 1, cut + 1);
      }
    }
  return m.build();
}

const gilt =
  (salt: number): Coating =>
  (x, y, z) => {
    const t = mottleAt(x * 0.9 + salt, y * 0.9, z * 1.4);
    const run = noiseAt(x * 4 + salt, y * 4, z * 0.4);
    return {
      c: times(mix3(seen(0xd39a30), seen(0x7a5220), smooth(0.4, 0.8, t) * 0.75), 0.7 + 0.45 * run),
      rough: 0.26 + 0.34 * t,
      metal: 0.75,
      // gone brown in runs and patches, as brass does out of doors
      wear: 0.05 + smooth(0.35, 0.8, t) * 0.3 + smooth(0.5, 0.8, run) * 0.3,
      glow: 0.7 + 0.3 * t,
    };
  };

/** The band round the top of a tower that is collected: gilded plate, bolted on in lengths, `size` square inside it and `tall`, stood on nought. */
export function towerGilt(size: number, tall: number, off: number): Mesh {
  const m = new Maker();
  const h = size / 2 + off;
  for (let f = 0; f < 4; f++)
    m.within(upright([0, 0, 0], (f * Math.PI) / 2), () => {
      const n = 3;
      for (let k = 0; k < n; k++) {
        const w = (2 * h) / n;
        const y = -h + (k + 0.5) * w;
        const tip = ((k * 7 + f * 3) % 5) * 0.004;
        m.within({ at: [h - 0.03 + tip, y, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, () => {
          m.block([0, 0, 0], [0.05, w - 0.03, tall], gilt(f * 5 + k), [1, 3, 3], '-x');
          m.studs(
            0.04,
            [-1, 1].flatMap((s) => [0.14, tall / 2, tall - 0.14].map((z): V3 => [0.026, s * (w / 2 - 0.12), z])),
            [1, 0, 0],
            gilt(9),
          );
        });
      }
      for (const z of [0.0, tall - 0.09]) m.block([h + 0.02, 0, z], [0.07, 2 * h + 0.1, 0.09], gilt(f + 20), [1, 4, 1]);
    });
  return m.build();
}
/** The cover over a rail that is collected, `length` along and stood on nought: gilded plate over its outer face and its top. */
export function railGilt(length: number, tall: number): Mesh {
  const m = new Maker();
  const n = Math.round(length / 2.9);
  for (let k = 0; k < n; k++) {
    const w = length / n;
    const x = -length / 2 + (k + 0.5) * w;
    m.block([x, 0, 0], [w - 0.025, 0.2, tall], gilt(k * 3), [3, 1, 2], '-z');
    m.studs(
      0.03,
      [-1, 1].flatMap((s) => [-1, 1].map((q): V3 => [x + s * (w / 2 - 0.1), q * 0.1, tall / 2])),
      [0, 1, 0],
      gilt(7),
    );
  }
  return m.build();
}
