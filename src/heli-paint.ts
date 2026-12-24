/**
 * The helicopter's paint: its livery, its panel lines and rivets, its dirt and its chips, painted by code at load and
 * laid on it by the shader, under a hard clear coat that gives back the sky and the land. The hull is not unwrapped. It
 * is painted as it is seen from the side, from above and, the egg, from behind and ahead, a centimetre to a texel, in
 * two halves of its length: the egg, and the boom with the tail (`SHEETS` says where on a square of `SPAN` metres each
 * view lies). The shader takes each view for what faces its way, and one into the other between. Both sides of the
 * machine are the same but for the words, which are read forward on each (`WORDS`), and the egg's roof is the same
 * either side of its middle.
 *
 * Each half is two layers of the renderer's reliefs. The first is a relief as any other: the slope of the skin, its
 * height and, in place of the grain, what is painted black. The second is not: how white it is, how dirty (a half is
 * clean, more is grime and less is dust), how far it is chipped, and how far its paint has faded.
 */
import { reliefOf, type Relief } from 'artshape-render/game/surface';
import { HELI_LAMPS } from './heli-lamps';
import { HULL, LINES, boomLineAt, sweepAt } from './heli-lines';
import { HELI_MIRROR } from './heli-mirror';
import { seeded } from './random';
import { swap, swapAll } from './splices';

const SIDE = 512;
const SPAN = 5.12;
type View = 'side' | 'plan' | 'rear' | 'nose';
/**
 * Where each view of a half lies on its square: the metres of the square it takes, across and up, and what of the
 * machine is at its lower left corner. The side is x and z, the plan x and y (of the egg, how far from its middle), and
 * the ends y and z.
 */
interface Sheet {
  readonly view: View;
  readonly at: readonly [across: number, up: number, wide: number, tall: number];
  readonly from: readonly [number, number];
}
const EGG: readonly Sheet[] = [
  { view: 'side', at: [0, 0, 5.12, 2.25], from: [-2.2, 0.52] },
  { view: 'plan', at: [0, 2.25, 5.12, 0.95], from: [-2.2, 0] },
  { view: 'rear', at: [0, 3.2, 1.92, 1.92], from: [-0.96, 0.56] },
  { view: 'nose', at: [2, 3.2, 1.92, 1.92], from: [-0.96, 0.56] },
];
const TAIL: readonly Sheet[] = [
  { view: 'side', at: [0, 0, 5.12, 2.9], from: [-7.1, 1.2] },
  { view: 'plan', at: [0, 2.9, 5.12, 2.22], from: [-7.1, -1.1] },
];
const SHEETS = [EGG, TAIL];
/** The x at which the one ends and the other begins, which is under the boom's collar. */
const MEET = -2.16;

/**
 * The words, white on orange or black on white, each by the box its letters stand in, which the shader turns about on
 * the left side, and how far it leans to lie along the boom.
 */
const WORDS = [
  { text: 'RESCUE', x0: -0.62, x1: 0.62, z: 0.93, tall: 0.17, on: 'black', lean: 0 },
  { text: 'CD-417', x0: -4.42, x1: -3.72, z: 2.236, tall: 0.12, on: 'white', lean: -0.057 },
] as const;

type Pen = OffscreenCanvasRenderingContext2D;
type Point = readonly [number, number];
/** What is drawn of one of the hull's measures on each view of it, in metres. */
type Coat = { readonly ground: number } & { readonly [view in View]?: (g: Pen) => void };

const grey = (v: number, a = 1) => `rgba(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)},${a})`;
function line(g: Pen, wide: number, ...points: readonly Point[]) {
  g.lineWidth = wide;
  g.beginPath();
  points.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
}
function shape(g: Pen, ...points: readonly Point[]) {
  g.beginPath();
  points.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
}
/** A closed line through corners, each rounded by `r`. */
function loop(g: Pen, wide: number, points: readonly Point[], r: number) {
  const n = points.length,
    [a, b] = [points[n - 1], points[0]];
  g.lineWidth = wide;
  g.beginPath();
  g.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  for (let k = 0; k < n; k++) {
    const [p, q] = [points[k], points[(k + 1) % n]];
    g.arcTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, r);
    g.lineTo((p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  g.closePath();
  g.stroke();
}
/** Rivets' heads along a run of places, `every` so far. */
function rivets(g: Pen, points: readonly Point[], every = 0.045, r = 0.0065) {
  g.beginPath();
  for (let i = 0; i + 1 < points.length; i++) {
    const [from, to] = [points[i], points[i + 1]],
      far = Math.hypot(to[0] - from[0], to[1] - from[1]),
      n = Math.max(1, Math.round(far / every));
    for (let k = 0; k <= n; k++) {
      const [x, y] = [from[0] + ((to[0] - from[0]) * k) / n, from[1] + ((to[1] - from[1]) * k) / n];
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, 7);
    }
  }
  g.fill();
}
const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
/**
 * A line given on the side, as it is seen from behind or ahead on the left of the egg: at each x and z, how far out the
 * skin is there.
 */
const round = (points: readonly Point[]): Point[] =>
  points.map(([x, z]) => [Math.abs(HULL.at(x, HULL.angleAt(x, z))[1]), z]);
const mirrored = (points: readonly Point[]): Point[] => points.map(([y, z]) => [-y, z]);
/** The egg's own section at `x`, as it is seen from behind. */
const section = (x: number): Point[] => steps(0, Math.PI, 40).map((a): Point => [HULL.at(x, a)[1], HULL.at(x, a)[2]]);

/** Along the edge of the white, from the nose to the back of the egg, and along the boom from its collar to where it runs out under it, `up` over it. */
const edge = (up: number): Point[] => steps(2.6, MEET, 48).map((x) => [x, sweepAt(x) + up]);
const boomEdge = (up: number): Point[] => steps(MEET, -4.6, 24).map((x) => [x, boomLineAt(x) + up]);

const { joint, back, split, front, pillar, sill, head } = LINES;
/** The outlines of what opens: the front door, the rear door, and the engine's, each a run of corners in x and z. */
const DOORS: readonly (readonly Point[])[] = [
  [
    [split + 0.012, 0.69],
    [front - 0.13, 0.71],
    [front + 0.05, 0.98],
    [front + 0.045, sill],
    [pillar + 0.06, head + 0.075],
    [split + 0.012, head + 0.13],
  ],
  [
    [back + 0.32, 0.73],
    [split - 0.012, 0.69],
    [split - 0.012, head + 0.13],
    [back + 0.06, head + 0.09],
    [back - 0.11, 1.55],
    [back - 0.05, 1.1],
  ],
  [
    [-1.5, 0.3],
    [-1.07, 0.78],
    [-1.05, 1.25],
    [-1.13, 1.7],
    [-2.0, 1.915],
    [-2.6, 1.9],
  ],
];
/** The top of the engine's doors, as it runs round the back. */
const ENGINE_TOP: readonly Point[] = steps(-1.13, -2.05, 12).map((x): Point => [x, 1.7 + ((x + 1.13) / -0.87) * 0.215]);
/**
 * The frames under the skin of the egg and of the boom, along x, whose rivets show and between which it is not quite
 * flat.
 */
const EGG_FRAMES = [1.4, split, -0.99, -1.62, joint + 0.1];
const BOOM_FRAMES = [joint - 0.1, -2.85, -3.55, -4.15, -4.75, -5.42, -5.95];
const FRAMES = [...EGG_FRAMES, ...BOOM_FRAMES];

const COATS: Record<'white' | 'black' | 'dirt' | 'chip' | 'height', Coat> = {
  white: {
    ground: 0,
    side(g) {
      g.fillStyle = grey(1);
      shape(g, ...edge(0), [MEET, 0], [2.6, 0]);
      shape(g, ...boomEdge(0), [-4.6, 0], [MEET, 0]);
      // a thin line of white over the dark one, and a pair of bands round the boom before the tail
      g.strokeStyle = grey(1);
      line(g, 0.018, ...edge(0.066));
      line(g, 0.018, ...boomEdge(0.066));
      shape(g, [-5.2, 1.7], [-4.94, 1.7], [-5.02, 2.6], [-5.28, 2.6]);
      shape(g, [-4.87, 1.7], [-4.79, 1.7], [-4.87, 2.6], [-4.95, 2.6]);
      // the fin's band, raked as the fin is, and the foot of the one under it
      shape(g, [-7, 2.98], [-5.4, 2.7], [-5.4, 2.88], [-7, 3.16]);
      g.fillRect(-7.1, 1.2, 1.4, 0.56);
      words(g, 'white');
    },
    plan(g) {
      g.fillStyle = grey(1);
      g.fillRect(-5.26, -0.17, 0.26, 0.34);
      g.fillRect(-4.93, -0.17, 0.08, 0.34);
    },
  },
  black: {
    ground: 0,
    side(g) {
      g.strokeStyle = g.fillStyle = grey(1);
      line(g, 0.03, ...edge(0.024));
      line(g, 0.03, ...boomEdge(0.024));
      words(g, 'black');
    },
    plan(g) {
      // the line round the tail's plane that is not leant on
      g.strokeStyle = grey(0.8);
      for (const y of [-1, 1]) line(g, 0.012, [-6.2, y * 0.14], [-6.2, y * 0.6], [-6.46, y * 0.6], [-6.46, y * 0.14]);
    },
  },
  dirt: {
    ground: 0.5,
    side(g) {
      const roll = seeded(11);
      // mud and spray thrown up on the belly, thinning as it climbs
      const mud = g.createLinearGradient(0, 0.52, 0, 1.3);
      mud.addColorStop(0, grey(0.95, 0.75));
      mud.addColorStop(0.45, grey(0.8, 0.3));
      mud.addColorStop(1, grey(0.7, 0));
      g.fillStyle = mud;
      g.fillRect(-2.2, 0, 6, 1.35);
      // soot from the exhaust, over the backs of the engine's doors by the pipe and along the boom's flank, and up the fin
      for (const [x, z, long, tall, a] of [
        [-1.98, 1.78, 0.34, 0.3, 0.55],
        [-2.6, 2.02, 1.1, 0.16, 0.7],
        [-3.8, 2.16, 1.4, 0.13, 0.45],
        [-6.0, 2.8, 0.45, 0.6, 0.25],
        [-1.25, 2.2, 0.4, 0.2, 0.35],
      ] as const)
        smudge(g, x, z, long, tall, 1, a);
      // what runs back in the air from every seam, and down from every latch
      for (let k = 0; k < 170; k++) {
        const x = 1.6 - roll() * 8,
          z = x > -2.2 ? 0.6 + roll() * 1.8 : 2.0 + roll() * 0.5;
        streak(
          g,
          x,
          z,
          -(0.15 + roll() * 0.6),
          (roll() - 0.3) * 0.05,
          0.008 + roll() * 0.026,
          roll() < 0.75 ? 0.95 : 0.14,
          0.08 + roll() * 0.2,
        );
      }
      for (const x of FRAMES)
        for (let k = 0; k < 7; k++) {
          const z = x > -2.2 ? 0.75 + roll() * 1.5 : 2.05 + roll() * 0.4;
          streak(g, x - 0.01, z, -(0.06 + roll() * 0.28), 0, 0.012 + roll() * 0.02, 1, 0.2 + roll() * 0.3);
        }
      for (const door of DOORS)
        for (let k = 0; k < door.length; k++) {
          const [a, b] = [door[k], door[(k + 1) % door.length]];
          g.strokeStyle = grey(1, 0.2);
          line(g, 0.04, a, b);
          for (let q = 0; q < 5; q++) {
            const t = roll();
            const [x, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
            streak(g, x, z, -0.04 * roll(), -(0.05 + roll() * 0.22), 0.008 + roll() * 0.012, 1, 0.14 + roll() * 0.22);
          }
        }
      // hands on the handles, and boots under the doors
      for (const [x, z, r, a] of [
        [split + 0.14, 1.12, 0.14, 0.4],
        [back + 0.2, 1.16, 0.14, 0.4],
        [0.75, 0.75, 0.4, 0.4],
        [-0.3, 0.75, 0.4, 0.45],
        [split, 1.0, 0.1, 0.35],
      ] as const)
        smudge(g, x, z, r * 2, r, 0.95, a);
      // oil, from the engine's doors and the fairing's foot
      for (let k = 0; k < 16; k++)
        streak(
          g,
          -0.2 - roll() * 1.7,
          2.36 + roll() * 0.08,
          -(0.05 + roll() * 0.2),
          -(0.1 + roll() * 0.4),
          0.012 + roll() * 0.02,
          1,
          0.25 + roll() * 0.35,
        );
      for (let k = 0; k < 12; k++)
        streak(
          g,
          -1.15 - roll() * 0.7,
          1.5 + roll() * 0.3,
          -(0.04 + roll() * 0.1),
          -(0.12 + roll() * 0.35),
          0.012 + roll() * 0.022,
          1,
          0.3 + roll() * 0.4,
        );
    },
    plan(g) {
      const roll = seeded(23);
      // dust over all that lies flat, oil about the mast, and soot along the boom
      g.fillStyle = grey(0.3, 0.22);
      g.fillRect(-8, -2, 12, 4);
      for (const [x, y, long, wide, a] of [
        [-2.9, 0, 1.0, 0.3, 0.55],
        [-4.2, 0, 1.8, 0.26, 0.4],
        [-6.3, 0, 0.5, 0.5, 0.35],
        [-0.15, 0, 0.7, 0.45, 0.55],
        [-1.2, 0, 1.0, 0.3, 0.5],
        [0.35, 0.2, 0.4, 0.3, 0.3],
      ] as const)
        smudge(g, x, y, long, wide, 1, a);
      for (let k = 0; k < 150; k++) {
        const x = 1.6 - roll() * 8.3,
          y = x > -2.2 ? roll() * 0.85 : (roll() - 0.5) * (x < -6 ? 1.9 : 0.4);
        streak(
          g,
          x,
          y,
          -(0.12 + roll() * 0.6),
          (roll() - 0.5) * 0.05,
          0.008 + roll() * 0.024,
          roll() < 0.7 ? 1 : 0.12,
          0.1 + roll() * 0.25,
        );
      }
      for (const x of FRAMES)
        for (let k = 0; k < 6; k++)
          streak(
            g,
            x - 0.01,
            x > -2.2 ? roll() * 0.8 : (roll() - 0.5) * 0.36,
            -(0.05 + roll() * 0.3),
            0,
            0.012 + roll() * 0.02,
            1,
            0.25 + roll() * 0.3,
          );
    },
    rear(g) {
      const roll = seeded(29);
      const mud = g.createLinearGradient(0, 0.52, 0, 1.3);
      mud.addColorStop(0, grey(0.95, 0.75));
      mud.addColorStop(1, grey(0.7, 0));
      g.fillStyle = mud;
      g.fillRect(-1, 0, 2, 1.35);
      // the soot goes up from the pipe to the boom, more to the side the rotor's air turns it to, and there is little of it under
      for (const [y, z, wide, tall, a] of [
        [0.06, 1.8, 0.36, 0.34, 0.8],
        [0.13, 1.92, 0.3, 0.26, 0.75],
        [0.03, 1.68, 0.3, 0.26, 0.7],
        [-0.05, 1.42, 0.16, 0.24, 0.25],
      ] as const)
        smudge(g, y, z, wide, tall, 1, a);
      for (let k = 0; k < 70; k++) {
        const y = (roll() - 0.5) * 1.5,
          z = 0.9 + roll() * 1.4;
        streak(
          g,
          y,
          z,
          -y * roll() * 0.12,
          -(0.08 + roll() * 0.4),
          0.01 + roll() * 0.022,
          roll() < 0.8 ? 1 : 0.14,
          0.12 + roll() * 0.3,
        );
      }
      // oil weeping from the seam the doors meet at, and blown to one side of it
      for (let k = 0; k < 14; k++)
        streak(
          g,
          0.01 - roll() * 0.07,
          0.95 + roll() * 0.4,
          -(0.01 + roll() * 0.06),
          -(0.1 + roll() * 0.3),
          0.01 + roll() * 0.018,
          1,
          0.16 + roll() * 0.26,
        );
    },
    nose(g) {
      const roll = seeded(31);
      // flies and grit, and the wet run up over it
      for (let k = 0; k < 120; k++)
        smudge(
          g,
          (roll() - 0.5) * 1.6,
          0.6 + roll() * 1.6,
          0.008 + roll() * 0.012,
          0.008 + roll() * 0.012,
          roll() < 0.7 ? 1 : 0.1,
          0.5 + roll() * 0.4,
        );
      smudge(g, 0, 0.75, 0.9, 0.4, 0.9, 0.45);
    },
  },
  chip: {
    ground: 0,
    side(g) {
      const roll = seeded(37);
      g.fillStyle = grey(1);
      const chip = chipper(g, roll);
      // along the doors' feet and edges, by the handles, on the fins' leading edges and round the hull's nose
      for (const door of DOORS)
        for (let k = 0; k < door.length; k++) {
          const [a, b] = [door[k], door[(k + 1) % door.length]];
          for (let q = 0; q < (k === 0 ? 16 : 4); q++) {
            const t = roll();
            chip(
              a[0] + (b[0] - a[0]) * t + (roll() - 0.5) * 0.02,
              a[1] + (b[1] - a[1]) * t + (roll() - 0.5) * 0.03,
              0.004 + roll() ** 4 * 0.013,
            );
          }
        }
      for (let k = 0; k < 22; k++) chip(-2.1 + roll() * 3.9, 0.6 + roll() * 1.8, 0.0035 + roll() ** 5 * 0.012);
      for (let k = 0; k < 24; k++) chip(-2.2 - roll() * 4, 2.0 + roll() * 0.5, 0.0035 + roll() ** 5 * 0.01);
      for (let k = 0; k < 40; k++) {
        const t = roll();
        chip(-5.42 - t * 0.68 - roll() ** 2 * 0.08, 2.42 + t * 0.9, 0.004 + roll() ** 4 * 0.014);
      }
      for (const x of FRAMES)
        for (let k = 0; k < 5; k++)
          chip(
            x + (roll() - 0.5) * 0.03,
            x > -2.2 ? 0.7 + roll() * 1.6 : 2.05 + roll() * 0.4,
            0.0035 + roll() ** 3 * 0.008,
          );
    },
    plan(g) {
      const roll = seeded(41);
      g.fillStyle = grey(1);
      const chip = chipper(g, roll);
      for (let k = 0; k < 90; k++) chip(-6.1 - roll() ** 2 * 0.07, (roll() - 0.5) * 1.9, 0.003 + roll() ** 4 * 0.008);
      for (let k = 0; k < 60; k++) chip(0.9 - roll() * 7.4, (roll() - 0.3) * 0.6, 0.0035 + roll() ** 5 * 0.012);
    },
    rear(g) {
      const roll = seeded(43);
      g.fillStyle = grey(1);
      const chip = chipper(g, roll);
      for (let k = 0; k < 40; k++) chip((roll() - 0.5) * 0.06, 0.6 + roll() * 0.9, 0.0035 + roll() ** 3 * 0.009);
      for (let k = 0; k < 40; k++) chip((roll() - 0.5) * 1.6, 0.7 + roll() * 1.6, 0.0035 + roll() ** 5 * 0.012);
    },
    nose(g) {
      const roll = seeded(47);
      g.fillStyle = grey(1);
      const chip = chipper(g, roll);
      for (let k = 0; k < 90; k++) chip((roll() - 0.5) * 1.3, 0.62 + roll() * 0.7, 0.003 + roll() ** 3 * 0.01);
    },
  },
  height: {
    ground: 0.5,
    side(g) {
      // the skin drawn in along its frames and standing a hair proud between them
      for (let k = 0; k + 1 < BOOM_FRAMES.length; k++) pillow(g, BOOM_FRAMES[k + 1], BOOM_FRAMES[k], 0, 4);
      pillow(g, EGG_FRAMES[3], EGG_FRAMES[2], 0, 4);
      pillow(g, EGG_FRAMES[2], back - 0.02, 0, 4);
      g.strokeStyle = g.fillStyle = grey(0.66);
      for (const x of [-0.99, -1.62, joint + 0.1])
        for (const off of [-0.02, 0.02])
          rivets(g, [
            [x + off, 0.6],
            [x + off, 2.44],
          ]);
      for (const x of BOOM_FRAMES)
        for (const off of [-0.02, 0.02])
          rivets(g, [
            [x + off, 1.9],
            [x + off, 2.52],
          ]);
      // stringers and their rivets: round the back of the egg, along the boom, and down the fins
      const waist: Point[] = [
        [-1.0, 1.98],
        [-1.6, 2.06],
        [-2.1, 2.13],
      ];
      rivets(g, waist);
      rivets(g, [
        [-2.2, 2.2],
        [-6.1, 2.42],
      ]);
      rivets(g, [
        [-5.62, 2.6],
        [-6.16, 3.3],
      ]);
      rivets(g, [
        [-6.1, 2.6],
        [-6.5, 3.3],
      ]);
      rivets(g, [
        [-5.9, 2.2],
        [-6.32, 1.56],
      ]);
      // round the frames of the doors
      rivets(g, [
        [split + 0.05, 0.655],
        [front - 0.12, 0.67],
      ]);
      g.strokeStyle = grey(0.12);
      line(g, 0.011, [-1.62, 1.7], [-1.62, 2.5]);
      for (const x of BOOM_FRAMES) line(g, 0.012, [x, 1.8], [x, 2.6]);
      line(g, 0.01, ...waist.map(([x, z]): Point => [x, z + 0.03]));
      line(g, 0.01, [-2.2, 2.17], [-6.1, 2.39]);
      // the rudder's edge on the fin
      line(g, 0.012, [-6.02, 2.5], [-6.5, 3.34]);
      // the fairing's foot along the roof
      line(g, 0.013, [0.6, 2.44], [-0.4, 2.5], [-1.2, 2.45], [-1.9, 2.35]);
      // the doors, gaped a finger wide
      g.strokeStyle = grey(0);
      g.lineJoin = 'round';
      for (const door of DOORS) {
        loop(g, 0.019, door, 0.16);
        loop(g, 0.019, door, 0.16);
      }
      // the filler's cap and small hatches
      for (const [x, z, r] of [
        [-0.66, 0.9, 0.045],
        [-1.36, 2.24, 0.06],
      ] as const) {
        g.lineWidth = 0.013;
        g.beginPath();
        g.arc(x, z, r, 0, 7);
        g.stroke();
      }
      g.lineWidth = 0.012;
      g.strokeRect(-3.1, 2.15, 0.18, 0.1);
      g.strokeRect(-1.52, 1.86, 0.2, 0.1);
      g.strokeRect(-5.9, 2.34, 0.2, 0.1);
      g.fillStyle = grey(0.66);
      rivets(
        g,
        DOORS[2].slice(1, 5).map(([x, z], k): Point => [x + (k < 3 ? 0.035 : 0), z + (k > 1 ? 0.035 : 0)]),
        0.06,
        0.0075,
      );
    },
    plan(g) {
      for (let k = 0; k + 1 < BOOM_FRAMES.length; k++) pillow(g, BOOM_FRAMES[k + 1], BOOM_FRAMES[k], -2, 2);
      g.fillStyle = grey(0.66);
      for (const x of BOOM_FRAMES)
        for (const off of [-0.02, 0.02])
          rivets(g, [
            [x + off, -0.3],
            [x + off, 0.3],
          ]);
      // the tail plane's ribs and its trailing edge
      for (const y of [-0.9, -0.62, -0.34, 0.34, 0.62, 0.9])
        rivets(
          g,
          [
            [-6.12, y],
            [-6.56, y],
          ],
          0.04,
        );
      for (const x of [-6.2, -6.42])
        rivets(g, [
          [x, -0.95],
          [x, 0.95],
        ]);
      g.strokeStyle = grey(0.12);
      for (const x of BOOM_FRAMES) line(g, 0.012, [x, -0.4], [x, 0.4]);
      line(g, 0.012, [-6.46, -1], [-6.46, 1]);
      // the fairing's panels: across it, and a lid each side of its middle; and the egg's belly under it, which is the
      // same drawing
      for (const x of [0.2, -0.46, -1.1, -1.66]) line(g, 0.013, [x, 0], [x, 0.42]);
      line(g, 0.013, [-0.46, 0.16], [-1.9, 0.09]);
      g.fillStyle = grey(0.7);
      rivets(
        g,
        [
          [-0.46, 0.185],
          [-1.9, 0.115],
        ],
        0.055,
        0.0075,
      );
      for (const x of [0.2, -0.46, -1.1, -1.66])
        rivets(
          g,
          [
            [x - 0.028, 0],
            [x - 0.028, 0.4],
          ],
          0.055,
          0.0075,
        );
      for (const x of [-0.99, -1.62])
        rivets(g, [
          [x, 0.42],
          [x, 0.9],
        ]);
      rivets(g, [
        [1.3, 0.36],
        [-0.9, 0.4],
      ]);
    },
    rear(g) {
      g.fillStyle = grey(0.66);
      const top = round(ENGINE_TOP);
      for (const side of [top, mirrored(top)]) {
        g.strokeStyle = grey(0);
        line(g, 0.019, ...side);
        rivets(
          g,
          side.map(([y, z]): Point => [y, z + 0.04]),
          0.055,
          0.0075,
        );
      }
      // the seam the engine's doors meet at, from the pipe down to the belly, and its rivets either side
      g.strokeStyle = grey(0);
      line(g, 0.02, [0, 0.4], [0, 1.6]);
      for (const y of [-0.04, 0.04])
        rivets(
          g,
          [
            [y, 0.6],
            [y, 1.42],
          ],
          0.055,
          0.0075,
        );
      // the frame behind, and a stiffener across each door
      g.strokeStyle = grey(0.2);
      line(g, 0.011, ...section(-1.62).filter(([, z]) => z > 1.8));
      line(g, 0.011, ...mirrored(section(-1.62)).filter(([, z]) => z > 1.8));
      for (const s of [-1, 1])
        rivets(
          g,
          [
            [s * 0.1, 1.05],
            [s * 0.62, 1.32],
          ],
          0.05,
        );
    },
  },
};

/** What makes one chip in the paint: an uneven spot, of about the size it is asked for. */
function chipper(g: Pen, roll: () => number) {
  return (x: number, z: number, r: number) => {
    g.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2,
        q = r * (0.5 + roll() * 0.7);
      g.lineTo(x + Math.cos(a) * q * 1.3, z + Math.sin(a) * q);
    }
    g.fill();
  };
}

/**
 * Each letter as it is cut from vinyl, a broad stroke on a grid four wide and six tall with its corners taken off:
 * drawn, because no two machines have the same type to set it in.
 */
const LETTERS: Record<string, readonly (readonly number[])[]> = {
  R: [
    [0.6, 0, 0.6, 5.4, 2.7, 5.4, 3.4, 4.7, 3.4, 3.6, 2.7, 2.9, 0.6, 2.9],
    [2, 2.9, 3.4, 0],
  ],
  E: [
    [3.9, 5.4, 0.6, 5.4, 0.6, 0.6, 3.9, 0.6],
    [0.6, 3, 3.4, 3],
  ],
  S: [[3.8, 5.4, 1.3, 5.4, 0.6, 4.7, 0.6, 3.7, 1.3, 3, 2.7, 3, 3.4, 2.3, 3.4, 1.3, 2.7, 0.6, 0.2, 0.6]],
  C: [[3.9, 5.4, 1.3, 5.4, 0.6, 4.7, 0.6, 1.3, 1.3, 0.6, 3.9, 0.6]],
  U: [[0.6, 6, 0.6, 1.3, 1.3, 0.6, 2.7, 0.6, 3.4, 1.3, 3.4, 6]],
  D: [[0.6, 0, 0.6, 5.4, 2.5, 5.4, 3.4, 4.5, 3.4, 1.5, 2.5, 0.6, 0.6, 0.6]],
  '-': [[0.8, 3, 3.2, 3]],
  '4': [[2.8, 0, 2.8, 5.4, 2.4, 5.4, 0.6, 2.2, 0.6, 1.7, 4, 1.7]],
  '1': [[2.4, 0, 2.4, 5.4, 1, 4.5]],
  '7': [[0.2, 5.4, 3.4, 5.4, 3.4, 4.7, 1.7, 0]],
};
/** Every letter of the `words` that are so painted, each in its box, and all of them a grid and a gap wide. */
function words(g: Pen, on: 'white' | 'black') {
  for (const { text, x0, x1, z, tall, on: its } of WORDS) {
    if (its !== on) continue;
    const each = 4.9,
      across = (x1 - x0) / (text.length * each - 0.9),
      up = tall / 6;
    g.save();
    g.translate(x0, z);
    g.scale(across, up);
    g.strokeStyle = grey(1);
    g.lineJoin = 'miter';
    [...text].forEach((letter, k) => {
      for (const stroke of LETTERS[letter]) {
        const points: Point[] = [];
        for (let i = 0; i < stroke.length; i += 2) points.push([stroke[i] + k * each, stroke[i + 1]]);
        line(g, 1.2, ...points);
      }
    });
    g.restore();
  }
}
/** A soft patch, `long` by `tall`, darkest in its middle. */
function smudge(g: Pen, x: number, y: number, long: number, tall: number, v: number, a: number) {
  g.save();
  g.translate(x, y);
  g.scale(long, tall);
  const f = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  f.addColorStop(0, grey(v, a));
  f.addColorStop(0.5, grey(v, a * 0.5));
  f.addColorStop(1, grey(v, 0));
  g.fillStyle = f;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}
/** A streak from (x, y) by (dx, dy), thinning and fading to its end. */
function streak(g: Pen, x: number, y: number, dx: number, dy: number, wide: number, v: number, a: number) {
  const f = g.createLinearGradient(x, y, x + dx, y + dy);
  f.addColorStop(0, grey(v, a));
  f.addColorStop(0.3, grey(v, a * 0.6));
  f.addColorStop(1, grey(v, 0));
  g.fillStyle = f;
  const l = Math.hypot(dx, dy) || 1,
    [px, py] = [(-dy / l) * wide * 0.5, (dx / l) * wide * 0.5];
  shape(
    g,
    [x + px, y + py],
    [x + dx + px * 0.3, y + dy + py * 0.3],
    [x + dx - px * 0.3, y + dy - py * 0.3],
    [x - px, y - py],
  );
}
/** The skin between two frames, a hair prouder in the middle of the bay than at the frames. */
function pillow(g: Pen, x0: number, x1: number, y0: number, y1: number) {
  const f = g.createLinearGradient(x0, 0, x1, 0);
  for (const [t, a] of [
    [0, 0],
    [0.18, 0.62],
    [0.5, 1],
    [0.82, 0.62],
    [1, 0],
  ] as const)
    f.addColorStop(t, grey(0.44 + a * 0.12));
  g.fillStyle = f;
  g.fillRect(x0, y0, x1 - x0 + 0.005, y1 - y0);
}

/**
 * Cloudy noise over a canvas: a few small squares of chance, each stretched over all of it and laid thinly on the last.
 */
function clouded(g: Pen, seed: number, layers: readonly (readonly [cells: number, strength: number])[]) {
  const roll = seeded(seed);
  for (const [cells, strength] of layers) {
    const small = new OffscreenCanvas(cells, cells),
      s = small.getContext('2d', { willReadFrequently: true })!,
      d = s.createImageData(cells, cells);
    for (let k = 0; k < d.data.length; k += 4) {
      const v = roll() * 255;
      d.data[k] = d.data[k + 1] = d.data[k + 2] = v;
      d.data[k + 3] = 255;
    }
    s.putImageData(d, 0, 0);
    g.globalAlpha = strength;
    g.globalCompositeOperation = 'overlay';
    g.imageSmoothingQuality = 'high';
    g.drawImage(small, 0, 0, SIDE, SIDE);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

/** Clouds over the whole of a canvas, as a byte a texel. */
function clouds(g: Pen, seed: number): Uint8ClampedArray {
  g.fillStyle = grey(0.5);
  g.fillRect(0, 0, SIDE, SIDE);
  clouded(g, seed, [
    [8, 0.6],
    [21, 0.4],
    [60, 0.35],
    [170, 0.35],
  ]);
  return g.getImageData(0, 0, SIDE, SIDE).data;
}

/** The four layers of the hull's paint, in the order the shader reads them: each half's relief and then its colours. */
export function hullLayers(): Relief[] {
  const canvas = new OffscreenCanvas(SIDE, SIDE),
    g = canvas.getContext('2d', { willReadFrequently: true })!;
  const per = SIDE / SPAN;
  const out: Relief[] = [];
  // the same clouds of faded colour on both halves, which are never seen side by side
  const fade = clouds(g, 51);
  SHEETS.forEach((sheets, half) => {
    /** One measure of this half, as a byte a texel. */
    const read = (coat: Coat, more?: () => void): Uint8ClampedArray => {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = grey(coat.ground);
      g.fillRect(0, 0, SIDE, SIDE);
      for (const { view, at, from } of sheets) {
        const paint = coat[view];
        if (!paint) continue;
        g.save();
        g.beginPath();
        g.rect(at[0] * per, at[1] * per, at[2] * per, at[3] * per);
        g.clip();
        g.setTransform(per, 0, 0, per, (at[0] - from[0]) * per, (at[1] - from[1]) * per);
        paint(g);
        g.restore();
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      more?.();
      return g.getImageData(0, 0, SIDE, SIDE).data;
    };
    const black = read(COATS.black),
      white = read(COATS.white),
      chip = read(COATS.chip);
    const dirt = read(COATS.dirt, () =>
      clouded(g, 71 + half, [
        [9, 0.07],
        [27, 0.05],
        [90, 0.05],
        [256, 0.05],
      ]),
    );
    const skin = read(COATS.height, () =>
      clouded(g, 91 + half, [
        [7, 0.1],
        [21, 0.07],
      ]),
    );
    const height = new Float32Array(SIDE * SIDE),
      paint = new Uint8Array(SIDE * SIDE * 4);
    for (let k = 0, o = 0; k < height.length; k++, o += 4) {
      height[k] = skin[o] / 255;
      paint[o] = white[o];
      paint[o + 1] = dirt[o];
      paint[o + 2] = chip[o];
      paint[o + 3] = fade[o];
    }
    const relief = reliefOf(SIDE, height, 0.0032);
    for (let o = 0; o < black.length; o += 4) relief.data[o + 3] = black[o];
    out.push(relief, { side: SIDE, data: paint });
  });
  return out;
}

const f = (v: number) => (Number.isInteger(v) ? `${v}.0` : String(v));
/** What is added to a place in a view, in metres, to have where it is on its square. */
const shift = (sheets: readonly Sheet[], view: View) => {
  const { at, from } = sheets.find((s) => s.view === view)!;
  return `vec2f(${f(+(at[0] - from[0]).toFixed(4))}, ${f(+(at[1] - from[1]).toFixed(4))})`;
};

/** The lamps that light the tail and the belly as they flash, and what each is told by. */
const lamp = (when: string, n = 0) => HELI_LAMPS.filter((l) => l.when === when)[n];
const at = (p: readonly number[]) => `vec3f(${p.map(f).join(', ')})`;

/**
 * The shader's part: the hull's paint read at a place on it, and laid over the material the surfaced build has worked
 * out.
 */
const PAINT_WGSL = (first: number) => /* wgsl */ `
struct HullPaint { white: f32, black: f32, dirt: f32, chip: f32, fade: f32, height: f32, push: vec3f };
const HULL_WHITE = vec3f(0.62, 0.6, 0.555);
const HULL_BLACK = vec3f(0.022, 0.023, 0.026);
const HULL_GRIME = vec3f(0.034, 0.029, 0.024);
const HULL_DUST = vec3f(0.24, 0.2, 0.15);
const HULL_PRIMER = vec3f(0.2, 0.21, 0.13);
fn hullTap(uv: vec2f, k: i32, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(reliefs, reliefSampler, uv / ${f(SPAN)}, k, dx / ${f(SPAN)}, dy / ${f(SPAN)}); }
fn hullPaint(p: vec3f, n: vec3f) -> HullPaint {
  let rear = p.x < ${f(MEET)};
  let k = select(${first - 1}, ${first + 1}, rear);
  let dx = dpdx(p); let dy = dpdy(p);
  let up = smoothstep(0.5, 0.82, abs(n.z));
  let on = select(smoothstep(0.52, 0.78, abs(n.x)), 0.0, rear);
  let clean = vec4f(0.5, 0.5, 0.5, 0.0);
  // each view is read only where some of it is seen
  var s0 = clean; var s1 = clean; var t0 = clean; var t1 = clean; var e0 = clean; var e1 = clean;
  if (up < 1.0) {
    let to = select(${shift(EGG, 'side')}, ${shift(TAIL, 'side')}, rear);
    s0 = hullTap(p.xz + to, k, dx.xz, dy.xz); s1 = hullTap(p.xz + to, k + 1, dx.xz, dy.xz);
    // the words are painted to be read from the right, and are turned about where they stand for the left; and lean as what they are on does.
    // Only they: the dirt they lie in is each side's own
${WORDS.map(
  (
    w,
  ) => `    if (abs(n.y) > 0.3 && p.x > ${f(w.x0 - 0.04)} && p.x < ${f(w.x1 + 0.04)} && p.z > ${f(w.z - 0.05)} && p.z < ${f(+(w.z + w.tall + 0.05).toFixed(3))}) {
      let d = p.x - ${f(+((w.x0 + w.x1) / 2).toFixed(3))}; let q = vec2f(p.x - select(0.0, 2.0 * d, n.y > 0.0), p.z - ${f(w.lean)} * d) + to;
      s0.a = hullTap(q, k, dx.xz, dy.xz).a; s1.r = hullTap(q, k + 1, dx.xz, dy.xz).r;
    }`,
).join('\n')}
  }
  if (up > 0.0) {
    let to = select(vec2f(p.x, abs(p.y)) + ${shift(EGG, 'plan')}, p.xy + ${shift(TAIL, 'plan')}, rear);
    t0 = hullTap(to, k, dx.xy, dy.xy); t1 = hullTap(to, k + 1, dx.xy, dy.xy);
  }
  if (on > 0.0) {
    let to = p.yz + select(${shift(EGG, 'rear')}, ${shift(EGG, 'nose')}, p.x > 0.0);
    e0 = hullTap(to, k, dx.yz, dy.yz); e1 = hullTap(to, k + 1, dx.yz, dy.yz);
  }
  // where the white and the black are goes by how far along and how high, all round but on the roof
  let roof = up * step(0.0, n.z);
  if (up >= 1.0 && n.z < 0.0) { let to = p.xz + select(${shift(EGG, 'side')}, ${shift(TAIL, 'side')}, rear); s0.a = hullTap(to, k, dx.xz, dy.xz).a; s1.r = hullTap(to, k + 1, dx.xz, dy.xz).r; }
  let white = mix(s1.r, t1.r, roof); let black = mix(s0.a, t0.a, roof);
  let rest = mix(mix(s1, t1, up), e1, on);
  // under the boom is black with what comes out of the pipe
  let soot = smoothstep(0.1, -0.6, n.z) * smoothstep(-5.6, -2.4, p.x) * smoothstep(-1.7, -2.3, p.x);
  let a = (s0.xy * 2.0 - 1.0) * (1.0 - up) * (1.0 - on);
  let b = (t0.xy * 2.0 - 1.0) * up * (1.0 - on);
  let c = (e0.xy * 2.0 - 1.0) * on;
  let w = fwidth(p.x + p.y + p.z) * 4.0 + 0.06;
  // it is what looks up that the sun has faded
  let fade = mix(0.5, rest.a, smoothstep(-0.2, 0.7, n.z));
  return HullPaint(smoothstep(0.5 - w, 0.5 + w, white), smoothstep(0.5 - w, 0.5 + w, black), mix(rest.g * 2.0 - 1.0, 0.95, soot * 0.7), rest.b, fade, mix(mix(s0.z, t0.z, up), e0.z, on), vec3f(a.x + b.x, b.y * select(sign(p.y), 1.0, rear) + c.x, a.y + c.y));
}
/** What the paint is there: its colour, faded, dusted and grimed, and its primer where it is chipped but not through. */
fn hullColour(orange: vec3f, h: HullPaint) -> vec3f {
  let faded = orange * mix(vec3f(0.92, 0.88, 0.88), vec3f(1.05, 1.1, 1.4), smoothstep(0.2, 0.8, h.fade));
  var c = mix(faded, HULL_WHITE * (0.94 + 0.1 * h.fade), h.white);
  c = mix(c, HULL_BLACK, h.black);
  c = mix(c, HULL_PRIMER, smoothstep(0.2, 0.45, h.chip) * 0.85);
  c = mix(c, HULL_DUST, clamp(-h.dirt, 0.0, 1.0) * 0.3);
  return mix(c, HULL_GRIME, clamp(h.dirt * 1.2, 0.0, 0.88));
}
fn hullLit(lamp: vec3f, p: vec3f, n: vec3f, reach: f32) -> f32 {
  let to = lamp - p; let d2 = dot(to, to);
  return (max(dot(to, n), 0.0) * inverseSqrt(max(d2, 1e-4)) * 0.85 + 0.15) / (1.0 + d2 / (reach * reach));
}
/** What its own lamps throw on it: the strobes at the ends of its tail, the lamps beside them, and the beacons over it and under its belly. */
fn hullLamps(p: vec3f, n: vec3f) -> vec3f {
  let night = 0.06 + 0.94 * ours.flash.w;
  if (p.x < -4.4) {
    let both = hullLit(${at(lamp('strobe').at)}, p, n, 0.55) + hullLit(${at(lamp('strobe', 1).at)}, p, n, 0.55);
    return night * (vec3f(9.0, 9.2, 9.6) * ours.flash.x * both + vec3f(5.0, 0.05, 0.02) * ours.flash.y * hullLit(${at([lamp('beacon').at[0], 0, lamp('beacon').at[2] + 0.12])}, p, n, 0.5)
      + ours.flash.w * (vec3f(0.5, 0.004, 0.002) * hullLit(${at([lamp('steady').at[0], lamp('steady').at[1] + 0.05, lamp('steady').at[2]])}, p, n, 0.16) + vec3f(0.004, 0.4, 0.1) * hullLit(${at([lamp('steady', 1).at[0], lamp('steady', 1).at[1] - 0.05, lamp('steady', 1).at[2]])}, p, n, 0.16)));
  }
  if (p.z > 1.3) { return vec3f(0.0); }
  return night * vec3f(5.0, 0.05, 0.02) * ours.flash.z * hullLit(${at([lamp('beacon', 1).at[0], 0, lamp('beacon', 1).at[2] - 0.12])}, p, n, 0.5);
}
`;

/**
 * How rough the helicopter's lacquer is, by which a shader that draws it among everything else that is made knows it (`matter/weathered.ts`): all of it is given this, what has no lacquer to be
 * seen by it as well, and nothing else is.
 */
export const LACQUER = 0.09;

/**
 * The brightest a lamp or the sun may be seen in the lacquer, for each of the light it gives, by `day` and by `night`. A light here is a point, and a
 * coat this smooth gives a point back thousands of times over, where the sun and the moon are discs and give no more than they are: with nothing to hold
 * it, the moon lay on the flat of the tailplane as a square white blot, brighter than anything there was to fly to.
 */
export const GLINT = { day: 12, night: 0.8 } as const;

/**
 * The surfaced build of the scene's shader with the hull's paint in it, for the groups whose relief is `first`; any
 * other is lit as it was.
 */
export function paintedHull(code: string, first: number): string {
  code = swap(code, 'fn ggx(', `${HELI_MIRROR}${PAINT_WGSL(first)}\nfn ggx(`);
  code = swap(
    code,
    'if (sf.relief.x > 0.5 && sfRungs.relief > 0.5) {',
    `if (sf.relief.x > 0.5 && sf.relief.x < ${f(first - 0.5)} && sfRungs.relief > 0.5) {`,
  );
  code = swap(
    code,
    '  let n = sfN;\n',
    `  var hull = HullPaint(0.0, 0.0, 0.0, 0.0, 0.5, 0.5, vec3f(0.0));
  let isHull = sf.relief.x > ${f(first - 0.5)};
  if (isHull) {
    hull = hullPaint(in.local, normalize(in.sfNormal));
    let own = normalize(normalize(in.sfNormal) + hull.push * sf.relief.z);
    sfN = normalize(in.sfX * own.x + in.sfY * own.y + cross(in.sfX, in.sfY) * own.z);
    sfHeight = hull.height;
    sfGrain = 0.5 + abs(hull.dirt) * 0.9 + hull.black * 0.4;
  }
  let n = sfN;
`,
  );
  code = swap(
    code,
    'in.sfMore.x + (sfHeight - 0.5) * 0.9)',
    'in.sfMore.x + select((sfHeight - 0.5) * 0.9, hull.chip * 1.1 + (abs(hull.dirt) - 0.3) * 0.3, isHull))',
  );
  code = swap(
    code,
    'mix(in.albedo * in.sfTint.rgb * sfGrime * sfHollow, sf.worn.rgb, sfThrough)',
    'mix(select(in.albedo, hullColour(in.albedo, hull), isHull) * in.sfTint.rgb * sfGrime * sfHollow, sf.worn.rgb, sfThrough)',
  );
  // the lacquer lies over the rivets and the dents, and is dull where it is dirty
  code = swap(
    code,
    'let sfCoat = sf.coat * (1.0 - sfThrough);',
    'let sfCoat = sf.coat * (1.0 - sfThrough) * select(1.0, clamp(1.0 - abs(hull.dirt) * 1.3, 0.0, 1.0), isHull);\n  let sfLacquer = normalize(mix(sfFlat, n, select(0.0, 0.55, isHull)));',
  );
  // it is the lacquer that shines and not what is under it: with both, the sky lay over the orange like milk; and what
  // looks down is lit by what is under it, as far as it is not in its shadow
  code = swap(
    code,
    'colour += (pre * (f0 * ab.x + ab.y) + sfMatte * sfRound) * sfOpen;',
    `colour += (pre * (f0 * ab.x + ab.y) * select(1.0, sfThrough, isHull) + sfMatte * select(sfRound, mix(heliBelow(in.world.z - ours.under.w), sfRound, smoothstep(-0.9, 0.35, n.z)), isHull)) * sfOpen;
    if (isHull) { colour += sfMatte * hullLamps(in.local, normalize(in.sfNormal)); }`,
  );
  code = swapAll(code, 'coatSpec(sfFlat,', 'coatSpec(sfLacquer,', 2);
  code = swap(
    code,
    '(sunSpec + sfMatte * DIFFUSE',
    '(sunSpec * select(1.0, max(sfThrough, 0.3), isHull) + sfMatte * DIFFUSE',
  );
  code = swap(
    code,
    'return ggx(n, v, l, ndv, a * a, a * 0.5) * fresnel(vec3f(0.04), max(dot(normalize(l + v), v), 0.0)).x;',
    `return min(ggx(n, v, l, ndv, a * a, a * 0.5) * fresnel(vec3f(0.04), max(dot(normalize(l + v), v), 0.0)).x, mix(${f(GLINT.day)}, ${f(GLINT.night)}, ours.dark));`,
  );
  // the lacquer's own view of the world, with the land in it
  return swap(
    code,
    `let sfSheen = textureSampleLevel(envSpecular, samp, reflect(-v, sfFlat), sf.coatRough * frame.maxLod).rgb;
      colour += sfSheen * fresnel(vec3f(0.04), max(dot(sfFlat, v), 0.0)).x * sfCoat * sfOpen;`,
    `if (isHull) {
        let sfWay = reflect(-v, sfLacquer);
        // the land in it is not let have so much of an edge as the sky is, or the orange has a dark rim all round
        let sfBack = min(0.05 + 0.75 * pow(1.0 - max(dot(sfLacquer, v), 0.0), 5.0), mix(0.35, 0.8, smoothstep(-0.05, 0.15, sfWay.z))) * sfCoat;
        // what the lacquer gives back does not get in to the paint
        colour = colour * (1.0 - sfBack) + heliMirror(sfWay, in.world, sf.coatRough + abs(hull.dirt) * 0.3) * sfBack * occluded * in.sfTint.a;
      } else {
        let sfSheen = textureSampleLevel(envSpecular, samp, reflect(-v, sfFlat), sf.coatRough * frame.maxLod).rgb;
        colour += sfSheen * fresnel(vec3f(0.04), max(dot(sfFlat, v), 0.0)).x * sfCoat * sfOpen;
      }`,
  );
}
