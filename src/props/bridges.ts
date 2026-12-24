/**
 * The bridges: a road over a gorge on two plate girders, riveted and rusting under what is left of their red paint, with a
 * concrete slab on them, a guard rail along each edge, and cast abutments the ends sit on. One is drawn inside the very
 * blocks it is solid as: the girders stand on the deck's underside and the rails end at its top, to within a hand.
 */
import { LAMPS, railLamps } from '../lamps';
import type { Block } from '../solids';
import { HUES, painted } from './coats';
import { lying } from './laid';
import { stain } from './stains';
import {
  Maker,
  SECTION,
  clamp,
  dice,
  hash3,
  mix3,
  mottleAt,
  noiseAt,
  smooth,
  times,
  upright,
  type Coat,
  type Coating,
  type V3,
} from './maker';

/** Heights over the deck's underside: the top of the girders, the road, and the rail; and how far out from the middle each stands. */
export const ROAD = 2.12;
const SPAN = { girder: 1.72, road: ROAD, rail: 2.72, web: 3.45, flange: 0.56, edge: 4 };
/** How far short of the deck's end each rail stops, and over how much of the last of it the beam is turned down into the road. */
const ENDS = { short: 1.5, down: 1.3 };
/** How much of a deck so long has its rails standing level over it, from one end to the other. */
export const railed = (length: number): number => length - 2 * (ENDS.short + ENDS.down);

export function bridge(deck: Block, steel: Maker, concrete: Maker, stains: Maker): void {
  const L = deck.length;
  const half = L / 2;
  const { girder, road, rail, web, flange, edge } = SPAN;
  const at = upright([deck.x, deck.y, deck.z], deck.yaw);
  const salt = Math.round(deck.x);

  /** Red oxide paint going to rust, worst along the bottom flange and under every joint of the slab. */
  const oxide =
    (open = 1): Coating =>
    (x, y, z, _nx, _ny, nz) => {
      const drip = noiseAt(x * 2.6 + salt, y * 0.4, 1) * noiseAt(x * 0.7 + salt, 4, y * 0.3);
      const p = painted(HUES.red, HUES.redWorn, x + salt, y, z, 0.55, 1.6 - z);
      const rusted = clamp(smooth(0.2, 0.4, drip) * 0.8 + smooth(0.5, 0, z) * 0.7 * noiseAt(x * 1.3, y, z) + 0.12);
      const down = nz < -0.5 ? 0.55 : 1;
      return {
        ...p,
        c: mix3(times(p.c, 0.72), HUES.rust, rusted * 0.85),
        rough: 0.72 + rusted * 0.25,
        wear: (p.wear ?? 0) + rusted * 0.35 - 0.05,
        open: open * down,
      };
    };
  const zinc: Coating = (x, y, z) => {
    const t = mottleAt(x * 1.2 + salt, y, z * 2);
    const streak = noiseAt(x * 4, y, z * 0.5);
    return {
      c: times(mix3(HUES.zinc, HUES.rust, smooth(0.5, 0.78, t) * 0.85), 0.8 + 0.3 * streak),
      rough: 0.55 + 0.35 * t,
      metal: 0.35 * (1 - t),
      wear: t * 0.55,
    };
  };

  steel.within(at, () => {
    const lengths = Math.round(L / 1.9);
    for (const side of [-1, 1]) {
      const y = side * web;
      // the web, seen from without and within, and its flanges
      for (const way of [1, -1]) {
        // `way` out, and then in, which only the river sees
        const facing = side * way;
        const cuts = way > 0 ? lengths * 2 : lengths;
        steel.sheet(
          [facing * half, y + facing * 0.012, 0.03],
          [-facing * L, 0, 0],
          [0, 0, girder - 0.06],
          cuts,
          way > 0 ? 3 : 1,
          oxide(way > 0 ? 1 : 0.55),
        );
      }
      for (const [z, thick, wide] of [
        [0.03, 0.06, flange],
        [girder - 0.03, 0.06, flange],
        [0.075, 0.03, flange * 0.7],
      ])
        steel.bar(SECTION.flat(wide, thick), [-half, y, z], [half, y, z], [0, 1, 0], oxide(z < 0.1 ? 0.9 : 0.6), {
          lengths,
        });
      // the angles that join web to flange, their rivets, and a stiffener every length
      for (const z of [0.12, girder - 0.12])
        steel.bar(
          SECTION.strip(0.16),
          [-half, y + side * 0.03, z],
          [half, y + side * 0.03, z],
          [0, 0, side],
          oxide(0.9),
          { lengths },
        );
      for (let k = 0; k <= lengths; k++) {
        const x = -half + 0.12 + (k / lengths) * (L - 0.24);
        // a plate against the web, and a fin standing out from it
        steel.bar(
          SECTION.strip(0.34),
          [x + 0.05, y + side * 0.026, 0.06],
          [x + 0.05, y + side * 0.026, girder - 0.06],
          [-side, 0, 0],
          oxide(),
          { lengths: 2 },
        );
        steel.bar(
          SECTION.strip(0.2),
          [x, y + side * 0.12, 0.06],
          [x, y + side * 0.12, girder - 0.06],
          [0, 1, 0],
          oxide(0.8),
          { lengths: 2 },
        );
        steel.studs(
          0.03,
          [0.4, 0.86, 1.32].map((z): V3 => [x + 0.13, y + side * 0.03, z]),
          [0, side, 0],
          oxide(),
        );
      }
      const rivets: V3[] = [];
      for (let x = -half + 0.3; x < half; x += 0.8)
        rivets.push([x, y + side * 0.04, 0.12], [x + 0.4, y + side * 0.04, girder - 0.12]);
      for (const p of rivets) steel.studs(0.03, [p], [0, side, 0], oxide());
      // splice plates at the thirds
      for (const x of [-L / 6, L / 6])
        steel.sheet([x + side * 0.45, y + side * 0.045, 0.2], [-side * 0.9, 0, 0], [0, 0, girder - 0.4], 3, 3, oxide());
    }
    // frames across between them, and the bracing along the bottom
    const frames = Math.round(L / 5);
    for (let k = 0; k <= frames; k++) {
      const x = -half + 0.3 + (k / frames) * (L - 0.6);
      const inner = web - 0.05;
      steel.bar(SECTION.beam(0.2, 0.3), [x, -inner, girder - 0.25], [x, inner, girder - 0.25], [1, 0, 0], oxide(0.5), {
        lengths: 2,
      });
      steel.bar(SECTION.angle(0.14), [x, -inner, 0.2], [x, inner, 0.2], [1, 0, 0], oxide(0.6), { lengths: 2 });
      steel.bar(SECTION.angle(0.12), [x, -inner, 0.2], [x, inner, girder - 0.4], [1, 0, 0], oxide(0.5), { lengths: 2 });
      steel.bar(SECTION.angle(0.12), [x + 0.05, inner, 0.2], [x + 0.05, -inner, girder - 0.4], [1, 0, 0], oxide(0.5), {
        lengths: 2,
      });
      if (k === frames) continue;
      const next = -half + 0.3 + ((k + 1) / frames) * (L - 0.6);
      const [a, b] = k % 2 ? [inner, -inner] : [-inner, inner];
      steel.bar(SECTION.angle(0.13), [x, a, 0.14], [next, b, 0.14], [0, 0, 1], oxide(0.6), { lengths: 3 });
    }
    // a pipe slung along one side
    steel.bar(SECTION.round(0.13, 7), [-half, web + 0.36, 0.62], [half, web + 0.36, 0.62], [0, 0, 1], zinc, {
      lengths: lengths * 2,
      round: true,
    });
    for (let x = -half + 1.6; x < half; x += 4.5) {
      steel.bar(SECTION.strip(0.06), [x, web + 0.2, girder - 0.05], [x, web + 0.2, 0.62], [1, 0, 0], zinc);
      steel.bar(SECTION.round(0.16, 8), [x - 0.05, web + 0.36, 0.62], [x + 0.05, web + 0.36, 0.62], [0, 0, 1], zinc, {
        round: true,
      });
    }

    // the guard rails: posts, the corrugated beam on their inner faces, and a pipe along the top
    const lamps = railLamps(L).length;
    // a post at each lamp, and two between
    const posts = lamps * 3;
    const runs = half - ENDS.short;
    /** One post on each bridge has been knocked flat, outward, and the pipe over it bent. */
    const flat = { side: salt % 2 ? 1 : -1, k: 3 * Math.floor(lamps * 0.7) };
    for (const side of [-1, 1]) {
      const y = side * (edge - 0.17);
      for (let k = 0; k < posts; k++) {
        const x = L * ((k + 0.5) / posts - 0.5);
        if (Math.abs(x) > runs - 0.2) continue;
        const lean = (hash3(k, side, salt) - 0.5) * 0.05;
        if (side === flat.side && k === flat.k) {
          steel.bar(
            SECTION.beam(0.1, 0.13),
            [x, y - side * 0.06, road + 0.15],
            [x + 0.5, y + side * 0.16, road + 0.16],
            [0, 0, 1],
            zinc,
            { ends: true },
          );
          continue;
        }
        steel.bar(SECTION.beam(0.1, 0.13), [x, y, road - 0.05], [x + lean, y + lean, rail - 0.04], [1, 0, 0], zinc);
        steel.block([x, y, road + 0.07], [0.24, 0.24, 0.02], zinc, [1, 1, 1], '-z');
      }
      // the lamps' housings on the rail, each a cap of iron with a bead of glass on it, where the lamp is lit
      const { inside, over, size: bulb } = LAMPS.rail;
      for (const x of railLamps(L))
        steel.within(upright([x, side * (edge - inside), rail + over]), () =>
          steel.turned(
            [
              [bulb * 0.75, -over - 0.03],
              [bulb * 0.7, -bulb * 0.45],
              [bulb * 0.5, -bulb * 0.4],
              [bulb * 0.45, bulb * 0.1],
              [bulb * 0.28, bulb * 0.4],
              [0, bulb * 0.48],
            ],
            7,
            (_x, _y, z) => (z > -bulb * 0.42 ? { c: [0.3, 0.29, 0.25], rough: 0.2 } : { c: HUES.zinc, rough: 0.7 }),
          ),
        );
      const rows = lamps * 4;
      const profile: [number, number][] = [
        [0, 0],
        [0.055, 0.04],
        [0.055, 0.09],
        [0.005, 0.15],
        [0.055, 0.21],
        [0.055, 0.26],
        [0, 0.3],
      ];
      const bent = (x: number) =>
        (noiseAt(x * 0.35 + salt, side * 3) - 0.5) * 0.05 -
        smooth(0.62, 0.8, noiseAt(x * 0.22 + 9, side * 5 + salt)) * 0.1;
      for (let p = 0; p + 1 < profile.length; p++) {
        const [[o0, z0], [o1, z1]] = [profile[p], profile[p + 1]];
        const n: V3 = [0, -side * Math.abs(z1 - z0), (o0 - o1) * -1];
        const l = Math.hypot(...n);
        const first: number[] = [];
        for (let k = 0; k <= rows; k++) {
          const x = -runs + (k / rows) * 2 * runs;
          const inY = y - side * 0.08 + side * bent(x);
          // turned down at its ends until its foot is in the road
          const z = road + 0.27 - 0.5 * smooth(runs - ENDS.down, runs + 0.2, Math.abs(x));
          first.push(steel.corner([x, inY - side * o0, z + z0], [0, n[1] / l, n[2] / l], zinc));
          steel.corner([x, inY - side * o1, z + z1], [0, n[1] / l, n[2] / l], zinc);
        }
        for (let k = 0; k < rows; k++) steel.square(first[k], first[k + 1], first[k + 1] + 1, first[k] + 1);
      }
      const top = Array.from({ length: (rows >> 1) + 1 }, (_, k): V3 => {
        const x = (k / (rows >> 1) - 0.5) * 2 * (runs - 0.3);
        const knocked = side === flat.side ? Math.exp(-(((x - L * ((flat.k + 0.5) / posts - 0.5)) / 1.1) ** 2)) : 0;
        const ends = smooth(runs - ENDS.down, runs - 0.3, Math.abs(x));
        return [x, y + side * 0.12 * knocked, rail - 0.02 - 0.09 * knocked - 0.34 * ends];
      });
      steel.pipe(top, 0.035, 5, zinc);
    }
  });

  stains.within(at, () => roadStains(stains, L, salt));

  // ---- the slab, the road on it and its kerbs
  concrete.within(at, () => {
    const cols = Math.round(L / 1.1);
    const top: Coating = (x, y) => {
      const t = mottleAt(x * 0.6 + salt, y * 0.9);
      const fine = noiseAt(x * 0.5, y * 3 + salt);
      // two lines the wheels keep clean, dirt between them and along the kerbs, and what blows on at the ends
      const wheel = Math.exp(-(((Math.abs(y + 0.15) - 0.95) / 0.36) ** 2));
      const dirt = clamp(
        smooth(2.1, 3.5, Math.abs(y)) * 0.95 +
          (1 - wheel) * 0.3 +
          smooth(half - 5, half, Math.abs(x)) * 0.6 +
          (t - 0.5) * 0.9,
      );
      const green = smooth(2.9, 3.6, Math.abs(y)) * smooth(0.4, 0.6, fine);
      const c = mix3(mix3(times(HUES.concrete, 0.72 + wheel * 0.12), HUES.soil, dirt * 0.8), HUES.moss, green * 0.7);
      const oil = Math.exp(-(((y + 0.15) / 0.3) ** 2)) * smooth(0.5, 0.75, noiseAt(x * 0.4 + salt, 8));
      return { c: times(c, 1 - 0.35 * oil), rough: 0.92, wear: -0.4 };
    };
    concrete.sheet([-half, -edge + 0.3, road], [L, 0, 0], [0, 2 * edge - 0.6, 0], cols, 14, top);
    const cast: Coating = (x, y, z, _nx, _ny, nz) => {
      const run = noiseAt(x * 2.3 + salt, y, 0.3) * 0.65 + noiseAt(x * 6 + salt, y, 5) * 0.35;
      const t = mottleAt(x * 0.8, y, z * 2 + salt);
      const down = smooth(road + 0.1, girder, z);
      const c = mix3(
        HUES.concrete,
        HUES.concreteDark,
        clamp(smooth(0.42, 0.68, run) * 0.9 * (0.5 + 0.5 * down) + (t - 0.4) * 0.6),
      );
      const green = nz > 0.5 ? smooth(0.45, 0.65, t) * 0.7 : 0;
      return { c: times(mix3(c, HUES.moss, green), 0.92), rough: 0.93, wear: -0.3, open: nz < -0.5 ? 0.45 : 1 };
    };
    for (const side of [-1, 1]) {
      // the kerb, and the slab's edge under it, stained in runs
      const y = side * (edge - 0.17);
      concrete.sheet([-half, y - 0.17, road + 0.09], [L, 0, 0], [0, 0.34, 0], cols, 1, cast);
      concrete.sheet(
        side < 0 ? [-half, -edge, girder] : [half, edge, girder],
        [side < 0 ? L : -L, 0, 0],
        [0, 0, road + 0.09 - girder],
        cols * 2,
        1,
        cast,
      );
      concrete.sheet(
        side < 0 ? [half, -edge + 0.34, road] : [-half, edge - 0.34, road],
        [side < 0 ? -L : L, 0, 0],
        [0, 0, 0.09],
        cols,
        1,
        (x, yy) => ({ c: mix3(HUES.concreteDark, HUES.soil, noiseAt(x, yy)), rough: 0.95, open: 0.7 }),
      );
    }
    concrete.sheet([-half, edge, girder], [L, 0, 0], [0, -2 * edge, 0], cols >> 1, 2, cast);
    for (const x of [-1, 1])
      concrete.sheet([x * half, x * -edge, girder], [0, x * 2 * edge, 0], [0, 0, road - girder], 8, 1, cast);
  });
}

/** What lies on the road and runs down the slab's edges. */
function roadStains(m: Maker, L: number, salt: number): void {
  const { edge, road, girder } = SPAN;
  const up: V3 = [0, 0, 1];
  const roll = dice(salt + 41);
  for (const side of [-1, 1]) {
    stain(m, 'drift', [-L / 2, side * (edge - 0.36), road + 0.012], [L, 0, 0], [0, -side * 1.5, 0], up, {
      from: roll(),
      long: L / 7,
    });
    // down the slab's edge, and on over the girder under it
    stain(
      m,
      'runs',
      [-L / 2, side * (edge + 0.008), road + 0.09],
      [L, 0, 0],
      [0, 0, girder - road - 0.1],
      [0, side, 0],
      { from: roll(), long: L / 5 },
    );
  }
  // what has washed down off the slope at each end, thinning out along the road
  for (const e of [-1, 1])
    for (const [long, strong] of [
      [5.2, 0.85],
      [2.6, 0.8],
    ])
      stain(
        m,
        'drift',
        [(e * L) / 2, -e * (edge - 0.36), road + 0.016],
        [0, e * 2 * (edge - 0.36), 0],
        [-e * long, 0, 0],
        up,
        { from: roll(), long: 1.1, coat: lying(strong) },
      );
  for (let k = 0; k < 9; k++) {
    const wide = 0.5 + roll();
    stain(
      m,
      k % 2 ? 'drips' : 'oil',
      [(roll() - 0.5) * L * 0.9, (roll() - 0.5) * 3, road + 0.014],
      [wide * 1.6, 0, 0],
      [0, wide, 0],
      up,
      { coat: lying(0.4 + 0.6 * roll()) },
    );
  }
}

/** What an abutment is cast in: panels so wide and so tall, no two quite in line, by so much between the furthest out and the furthest in. */
const PANEL = { wide: 2.4, tall: 1.25, uneven: 0.016 };

/** An abutment: a wall cast in lifts, stained in runs from its top, with a coping the deck sits on. */
export function abutment(b: Block, m: Maker, stains: Maker): void {
  const [w, d, h] = [b.length, b.width, b.height];
  const salt = Math.round(b.x * 3 + b.y);
  stains.within(upright([b.x, b.y, b.z], b.yaw), () => {
    const roll = dice(salt + 17);
    const [top, out] = [h - 0.45, 0.012];
    for (const s of [-1, 1]) {
      const deep = 3 + roll() * 2.5;
      stain(stains, 'runs', [-w / 2, s * (d / 2 + out), top], [w, 0, 0], [0, 0, -deep], [0, s, 0], {
        from: roll(),
        long: w / 6,
      });
      stain(stains, 'runs', [s * (w / 2 + out), -d / 2, top], [0, d, 0], [0, 0, -deep], [s, 0, 0], {
        from: roll(),
        long: d / 6,
      });
    }
  });
  m.within(upright([b.x, b.y, b.z], b.yaw), () => {
    const top = h - 0.45;
    /** A panel of a wall: `s` is how far along the wall a place is, and `shade` how pale the panel came out of its shuttering. */
    const cast =
      (alongX: boolean, shade: number): Coating =>
      (x, y, z) => {
        const s = alongX ? x : y;
        const from = h - z;
        // what has run down from the top: broad stains and fine ones, each as long as it likes, wider the further down it is
        const spread = 1 - 0.07 * Math.min(6, from);
        const broad = noiseAt(s * 0.8 * spread + salt, 3) * smooth(7.5 * noiseAt(s * 1.1 + salt, 9) + 1, 0, from);
        const lime = smooth(0.72, 0.85, noiseAt(s * 3.1 + salt, 17)) * smooth(4, 0.5, from) * 0.4;
        const t = mottleAt(s * 0.5, z * 0.5, salt);
        let c = mix3(HUES.concrete, HUES.concreteDark, clamp(broad * 1.1 + (t - 0.45) * 0.9));
        c = mix3(c, [0.42, 0.4, 0.36], lime);
        c = mix3(c, HUES.moss, smooth(0.5, 0.75, t) * smooth(h * 0.75, 0, z) * 0.85);
        // damp up from the ground it stands in
        c = mix3(c, times(HUES.concreteDark, 0.7), smooth(2.6, 0.2, z + (t - 0.5) * 3) * 0.6);
        return { c: times(c, shade), rough: 0.93, wear: -0.35, open: 1 - 0.35 * smooth(1.2, 0, from) };
      };
    const seam: Coat = { c: times(HUES.concreteDark, 0.55), rough: 1, open: 0.5 };
    const roll = dice(salt + 63);
    /** A wall `long` from `from` the way of `u`, facing `n`: cast in panels, each a little in or out of the next, with a dark line between but where they are flush. */
    const wall = (from: V3, u: V3, long: number, n: V3, alongX: boolean) => {
      const place = (s: number, z: number, out: number): V3 => [
        from[0] + u[0] * s + n[0] * out,
        from[1] + u[1] * s + n[1] * out,
        z,
      ];
      m.sheet(place(0, 0, -0.014), times(u, long), [0, 0, top], 1, 1, seam);
      const [cols, rows] = [Math.max(1, Math.round(long / PANEL.wide)), Math.ceil(top / PANEL.tall)];
      const wide = long / cols;
      const gap = () => (roll() < 0.27 ? 0 : 0.004 + 0.008 * roll());
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const [s0, s1] = [i * wide + (i ? gap() : 0), (i + 1) * wide - (i + 1 < cols ? gap() : 0)];
          const [z0, z1] = [j * PANEL.tall + (j ? gap() : 0), Math.min(top, (j + 1) * PANEL.tall - gap())];
          const out = (roll() - 0.5) * PANEL.uneven;
          m.sheet(place(s0, z0, out), times(u, s1 - s0), [0, 0, z1 - z0], 4, 2, cast(alongX, 0.72 + 0.28 * roll()));
        }
    };
    wall([-w / 2, -d / 2, 0], [1, 0, 0], w, [0, -1, 0], true);
    wall([w / 2, d / 2, 0], [-1, 0, 0], w, [0, 1, 0], true);
    wall([w / 2, -d / 2, 0], [0, 1, 0], d, [1, 0, 0], false);
    wall([-w / 2, d / 2, 0], [0, -1, 0], d, [-1, 0, 0], false);
    // the coping, a hand proud
    const cap: Coating = (x, y, z, _nx, _ny, nz) => {
      const t = mottleAt(x * 0.9 + salt, y * 0.9, z);
      return {
        c: times(mix3(HUES.concrete, nz > 0.5 ? HUES.moss : HUES.concreteDark, smooth(0.4, 0.7, t) * 0.8), 0.9),
        rough: 0.93,
        wear: -0.3,
        open: nz < -0.5 ? 0.4 : 1,
      };
    };
    m.block([0, 0, top], [w + 0.24, d + 0.24, h - top - 0.01], cap, [Math.round(w), Math.round(d), 1]);
  });
}
