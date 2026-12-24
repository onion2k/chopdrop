/**
 * The helicopter: a light rescue machine of the sort of a Hughes 500, made of lofted skins, tubes and small parts, in
 * its own frame. X is ahead, Y to the left and Z up, with the skids' base at nought. Its rotors, its skids and its
 * reach are what the game plays by (`HELICOPTER.size`); the rest is drawn to look like a machine that is worked hard.
 * Its lines are in `heli-lines.ts`.
 *
 * It comes as a few meshes, one for each thing it is made of: the painted skin, everything bare (steel, rubber, lamps),
 * the cabin, the glass, and what turns, at rest and as it is seen when it turns too fast to be. What differs over one
 * of them rides on its corners (`Finish`). Nothing here draws.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { SURFACE_VERTEX } from 'artshape-render/mesh/types';
import { HELICOPTER } from './helicopter';
import {
  Making,
  paneIn,
  pipe,
  sealOf,
  seated,
  skinOver,
  wing,
  without,
  type Cut,
  type Loft,
  type Net,
  type Opening,
} from './heli-form';
import { HELI_LAMPS } from './heli-lamps';
import { BLADE, BOOM, DOGHOUSE, EXHAUST, HOIST, HULL, LINES, LOUVRE, SKID, STRUTS, TAIL_BLADE } from './heli-lines';
import { both, finished, join, put, shop, type Finish, type V2, type V3 } from './shapes';

/* ---------------------------------------------------------------- the net over the hull */

const { back, split, front, pillar, foot, sill, head } = LINES;
/** A place on a line of the net: at `x`, as high as `z`. */
const on = (x: number, z: number): [number, number] => [x, HULL.angleAt(x, z)];
const roof = (x: number): [number, number] => [x, 0];
const belly = (x: number): [number, number] => [x, Math.PI];
/**
 * The net over the hull: columns from the boom to the tip of the nose, and rows from the roof over the windows' heads,
 * the sills and the doors' feet to the belly.
 */
const NET: Net = {
  loft: HULL,
  columns: [
    [roof(-2.12), [-2.12, 0.8], [-2.12, 1.6], [-2.12, 2.35], belly(-2.12)],
    [roof(-1.5), on(-1.5, 2.16), on(-1.5, 1.6), on(-1.5, 1.22), belly(-1.5)],
    [
      roof(back + 0.1),
      on(back + 0.12, head - 0.01),
      on(back, sill + 0.06),
      on(back + 0.24, foot + 0.03),
      belly(back + 0.3),
    ],
    [roof(split), on(split, head), on(split, sill), on(split, foot), belly(split)],
    [roof(pillar + 0.12), on(pillar, head), on(front, sill), on(front - 0.05, foot), belly(front - 0.1)],
    [roof(1.76), [1.77, 0.86], on(1.82, 1.22), on(1.78, 0.9), belly(1.72)],
    [roof(2.02), [2.02, 0.84], on(2.02, 1.2), on(2.02, 1.05), belly(2.02)],
    [roof(2.075), [2.075, 0.8], [2.075, 1.5], [2.075, 2.3], belly(2.075)],
  ],
  along: [5, 5, 7, 8, 7, 3, 3],
  round: [5, 6, 4, 5],
};
/**
 * The screens reach from the front doors' posts to the very nose, one each side of the post down its middle; under them
 * the chin's; and a strip of the roof over each of the crew.
 */
const WINDSCREEN: Opening = { block: [4, 7, 0, 2], part: [-0.955, 0.93, -0.945, 0.93], square: 8 };
const FRONT_DOOR: Opening = { block: [3, 4, 1, 2], part: [-0.84, 0.87, -0.9, 0.86], square: 5 };
const REAR_DOOR: Opening = { block: [2, 3, 1, 2], part: [-0.8, 0.86, -0.9, 0.86], square: 4 };
const CHIN: Opening = { block: [4, 7, 2, 3], part: [-0.5, 0.86, -0.78, 0.78], square: 5 };
const OVERHEAD: Opening = { block: [3, 4, 0, 1], part: [0.12, 0.86, -0.6, 0.8], square: 5 };
const DARK = [CHIN, OVERHEAD];
const WINDOWS = [WINDSCREEN, FRONT_DOOR, REAR_DOOR, ...DARK];

/* ---------------------------------------------------------------- what it is made of */

const { box, rod, turned, plate } = shop();
/** The colour the bare group is, which every finish on it is told against. */
export const BARE = 0.5;
const linear = (hex: number): V3 =>
  [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => (c / 255) ** 2.2 / BARE) as V3;
/** The bare group's roughness, likewise. */
export const BARE_ROUGH = 0.5;
const of = (hex: number, rough: number, metal = 0, more: Finish = {}): Finish => ({
  tint: linear(hex),
  rough: rough / BARE_ROUGH,
  metal,
  ...more,
});
const STEEL = of(0x8a8780, 0.42, 0.85, { edge: 0.4 });
const ALLOY = of(0xa3a19a, 0.5, 0.7, { edge: 0.3 });
const DARK_STEEL = of(0x4c4a47, 0.5, 0.7, { edge: 0.7 });
const BLACK_PAINT = of(0x26272a, 0.55, 0, { edge: 0.8 });
const RUBBER = of(0x1a1a1b, 0.85, 0, { edge: 0 });
const GRIP_TAPE = of(0x202021, 0.98, 0, { edge: 0.3 });
const BURNT = of(0x5a4c42, 0.7, 0.55, { edge: 0.4 });
const VOID = of(0x060606, 1, 0, { edge: 0 });
const LINING = of(0x3a3b3b, 0.95, 0, { edge: 0 });
const SEAT = of(0x24272b, 0.95, 0, { edge: 0 });
const YELLOW = of(0xa8791a, 0.6, 0, { edge: 0.8 });

const bare = (f: Finish, ...m: Mesh[]): Mesh => finished(join(...m), f);
/** A thing made about nought, seated on both sides of a skin at the place where it is at `x` and as high as `z`. */
const onSides = (make: (side: 1 | -1) => Mesh, loft: Loft, x: number, z: number, lift = 0, turn = 0): Mesh =>
  both((side) => seated(make(side), loft, x, loft.angleAt(x, z), side, lift, turn * side));

/** A lofted skin whole, with no openings: `n` faces along and `m` round each side, from angle `from` to `to`. */
function wrapped(loft: Loft, xs: readonly number[], from: number, to: number, m: number, grow = 0): Mesh {
  const net: Net = {
    loft,
    columns: xs.map((x) => [[x, from] as const, [x, to] as const]),
    along: xs.slice(1).map(() => 1),
    round: [m],
  };
  return skinOver(net, [], grow);
}
const spread = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

/* ---------------------------------------------------------------- the painted skin */

const size = HELICOPTER.size;
const [TX, TY, TZ] = size.tailRotorAt;

/**
 * The tail: a fin swept back over the end of the boom with a small plane across its top, a plate at each end of that,
 * and a fin swept down under it for the tail to be knocked on.
 */
function fins(): Mesh {
  const upper = wing(
    [
      { at: [-5.38, 0, 2.36], chord: 0.86, thick: 0.1 },
      { at: [-5.5, 0, 2.52], chord: 0.8, thick: 0.095 },
      { at: [-5.72, 0, 2.82], chord: 0.68, thick: 0.08 },
      { at: [-5.94, 0, 3.12], chord: 0.58, thick: 0.068 },
      { at: [-6.08, 0, 3.32], chord: 0.51, thick: 0.06 },
      { at: [-6.12, 0, 3.37], chord: 0.42, thick: 0.03 },
    ],
    [0, 1, 0],
  );
  const lower = wing(
    [
      { at: [-5.52, 0, 2.42], chord: 0.72, thick: 0.095 },
      { at: [-5.68, 0, 2.2], chord: 0.62, thick: 0.085 },
      { at: [-5.94, 0, 1.86], chord: 0.48, thick: 0.065 },
      { at: [-6.17, 0, 1.56], chord: 0.36, thick: 0.05 },
      { at: [-6.25, 0, 1.5], chord: 0.24, thick: 0.025 },
    ],
    [0, 1, 0],
  );
  const across = wing(
    [-0.97, -0.94, -0.5, 0, 0.5, 0.94, 0.97].map((y) => ({
      at: [-6.1 - Math.abs(y) * 0.06, y, 3.33] as V3,
      chord: 0.46 - Math.abs(y) * 0.08,
      thick: Math.abs(y) > 0.95 ? 0.03 : 0.062,
    })),
    [0, 0, 1],
  );
  const ends = both((side) =>
    wing(
      [
        { at: [-6.27, side * 1.0, 3.12], chord: 0.24, thick: 0.01 },
        { at: [-6.22, side * 0.995, 3.14], chord: 0.31, thick: 0.024 },
        { at: [-6.14, side * 0.97, 3.33], chord: 0.42, thick: 0.028 },
        { at: [-6.25, side * 0.985, 3.5], chord: 0.35, thick: 0.024 },
        { at: [-6.31, side * 0.99, 3.53], chord: 0.26, thick: 0.01 },
      ],
      [0, 1, 0],
    ),
  );
  return join(upper, lower, across, ends);
}

/** The lip of a loft's open end, a round edge along its section from one angle to another. */
function lip(loft: Loft, x: number, reach: number, r: number, steps = 18): Mesh {
  return pipe(
    spread(-reach, reach, steps).map((a) => loft.at(x, a)),
    r,
    24,
    6,
  );
}

/**
 * Everything painted: the egg with its windows cut in it, the fairing on its roof, the boom and its fins, and the
 * doors' frames that stand a little proud of it.
 */
export function painted(): Mesh {
  const hull = without(skinOver(NET, WINDOWS), bore());
  const house = wrapped(
    DOGHOUSE,
    [0.52, 0.47, 0.38, 0.26, 0.1, -0.08, -0.28, -0.5, -0.74, -1.0, -1.25, -1.5, -1.7, -1.88, -2.0],
    0,
    1.95,
    13,
  );
  const boom = wrapped(BOOM, [...spread(-1.72, -5.95, 12), -6.2, -6.3, -6.345, -6.375, -6.393], 0, Math.PI, 11);
  // the collar the tail is bolted on by; the joints along the boom are in its paint
  const ring = (x: number, wide: number, proud: number) =>
    wrapped(BOOM, [x - wide, x - wide + 0.004, x + wide - 0.004, x + wide], 0, Math.PI, 11, proud);
  const frames = join(...[FRONT_DOOR, REAR_DOOR].map((w) => sealOf(NET, w, 1.018, 1.14, 0.011, 0)));
  return shaded(
    join(
      finished(hull, { edge: 0 }),
      finished(house, { edge: 0 }),
      finished(lip(DOGHOUSE, 0.52, 1.72, 0.026), { edge: 0, wear: 0.2 }),
      finished(boom, { edge: 0 }),
      finished(ring(-2.2, 0.06, 0.013), { edge: 0, wear: 0.1 }),
      finished(frames, { edge: 0, wear: 0.08 }),
      finished(louvre(), { edge: 0, wear: 0.06 }),
      worn(fins()),
    ),
  );
}

/**
 * The louvre in the engine's door, pressed out of the skin and painted with it: slats that run along the hull, each leaning out over the
 * gap under it, so that the rain is shed and what is seen from over them and from behind is paint.
 */
function louvre(): Mesh {
  const { x, z, long, tall, slats } = LOUVRE;
  const each = tall / slats;
  const parts = [-1, 1].flatMap((end) => [
    box(long + 0.03, 0.014, 0.022, 0, 0, (end * tall) / 2, 0),
    box(0.014, tall, 0.022, 0, (end * long) / 2, 0, 0),
  ]);
  for (let k = 0; k < slats; k++)
    parts.push(put(box(long, each * 0.98, 0.005, 0), [0, (k + 0.5) * each - tall / 2, 0.011], [-0.42, 0, 0]));
  return seated(join(...parts), HULL, x, HULL.angleAt(x, z), 1, 0.004);
}

/** The bore of the exhaust, which the skin is cut away for: a prism of flat sides about as wide as the pipe is within its shroud, and as deep as it. */
function bore(): Cut[] {
  const { at, down, out, deep, oval, wide } = EXHAUST,
    [c, s] = [Math.cos(down), Math.sin(down)];
  const sides = 10;
  const cuts: Cut[] = [];
  for (let k = 0; k < sides; k++) {
    const a = ((k + 0.5) / sides) * Math.PI * 2,
      [y, up] = [Math.cos(a), Math.sin(a)];
    // out from the middle of it, by its height and by its width, which is the more
    const way: V3 = [-s * up, y / oval, c * up],
      l = Math.hypot(...way);
    const n = way.map((v) => v / l) as V3;
    cuts.push({ n, d: n[0] * at[0] + n[2] * at[2] + (wide + 0.002) / l });
  }
  const end: V3 = [c, 0, s];
  cuts.push({ n: end, d: end[0] * at[0] + end[2] * at[2] - out + deep });
  return cuts;
}

/**
 * A mesh with how much of the sky each place on it sees, worked out from the hull, its fairing and the boom it stands
 * near: looked for a little way out along each corner's facing, three times, each further. What is shut in is grimed as
 * well, since nobody can reach it with a cloth.
 */
function shaded(mesh: Mesh): Mesh {
  const { positions: p, normals: n, surface } = mesh;
  for (let v = 0; v < p.length / 3; v++) {
    let shut = 0;
    for (const [far, share] of [
      [0.05, 0.3],
      [0.16, 0.35],
      [0.4, 0.35],
    ] as const) {
      const [x, y, z] = [
        p[v * 3] + n[v * 3] * far,
        p[v * 3 + 1] + n[v * 3 + 1] * far,
        p[v * 3 + 2] + n[v * 3 + 2] * far,
      ];
      const clear = Math.min(HULL.outside(x, y, z), DOGHOUSE.outside(x, y, z), BOOM.outside(x, y, z));
      shut += share * Math.min(1, Math.max(0, 1 - (clear + 0.02) / far));
    }
    const o = v * SURFACE_VERTEX;
    surface![o + 3] *= 1 - 0.8 * shut;
    if (surface![o + 4] < 0.3) surface![o + 4] -= shut * 0.55;
  }
  return mesh;
}

/** The fins' leading edges and tips, worn by the weather. */
function worn(mesh: Mesh): Mesh {
  const n = mesh.positions.length / 3,
    out = finished(mesh, { edge: 0 });
  for (let v = 0; v < n; v++) {
    const [nx] = [mesh.normals[v * 3]];
    out.surface![v * SURFACE_VERTEX + 4] = Math.max(0, nx) ** 2 * 0.36;
  }
  return out;
}

/* ---------------------------------------------------------------- what is bare */

/**
 * The skids: long and thin, turned up at the toe, on four struts faired like wings that come out low on the egg's
 * flanks and sweep down to them. They are drawn by themselves, because what they cast is too thin for a shadow map and
 * is worked out in the light (`matter/rotor-shade.ts`).
 */
export function skids(): Mesh {
  const r = SKID.thick,
    y = SKID.out;
  const tube = both((s) =>
    join(
      pipe(
        [
          [-1.84, s * y, r + 0.05],
          [-1.7, s * y, r + 0.005],
          [-1.5, s * y, r],
          [-1.35, s * y, r],
        ],
        r,
        4,
        10,
      ),
      pipe(
        [
          [-1.35, s * y, r],
          [1.3, s * y, r],
        ],
        r,
        1,
        10,
      ),
      pipe(
        [
          [1.3, s * y, r],
          [1.42, s * y, r],
          [1.72, s * y, r + 0.035],
          [1.98, s * (y - 0.01), r + 0.17],
          [2.14, s * (y - 0.02), r + 0.36],
        ],
        r,
        10,
        10,
      ),
    ),
  );
  const shoes = both((s) =>
    join(...[-1.2, -0.3, 0.45, 1.2].map((x) => put(box(0.5, 0.085, 0.022, 0), [x, s * y, 0.011]))),
  );
  const legs = both((s) =>
    join(
      ...STRUTS.map(({ top, foot }) => {
        const lie: V3 = [0, foot[2] - top[2], top[1] - foot[1]],
          l = Math.hypot(...lie);
        return wing(
          [
            [0, 0.33, 0.095],
            [0.12, 0.245, 0.08],
            [0.35, 0.19, 0.068],
            [0.65, 0.16, 0.058],
            [0.9, 0.14, 0.052],
            [1, 0.11, 0.046],
          ].map(([t, chord, thick]) => {
            // bowed out a little on its way down, as a leg with a load on it is
            const bow = Math.sin(t * Math.PI) * 0.035;
            return {
              at: [
                top[0] + (foot[0] - top[0]) * t + chord * 0.4,
                s * (top[1] + (foot[1] - top[1]) * t + bow),
                top[2] + (foot[2] - top[2]) * t + bow,
              ] as V3,
              chord,
              thick,
            };
          }),
          [0, (-s * lie[1]) / l, -lie[2] / l],
          0.5,
        );
      }),
    ),
  );
  const cuffs = both((s) =>
    join(
      ...STRUTS.map(({ foot: [x] }) =>
        join(
          put(rod(r + 0.016, [-0.085, 0, 0], [0.085, 0, 0], 12), [x - 0.01, s * y, r + 0.016]),
          rod(0.03, [x - 0.01, s * (y - 0.03), 0.16], [x - 0.01, s * y, r + 0.02], 7),
        ),
      ),
    ),
  );
  // a step on each front strut and each rear one, taped so a boot does not slip
  const steps = (x: number, z: number, lift: number, thick: number, w: number) =>
    both((s) => put(box(w, 0.15, thick, 0), [x, s * 0.965, z + lift]));
  const plugs = both((s) =>
    put(
      turned(
        [
          [0, -0.01],
          [r + 0.005, -0.01],
          [r + 0.005, 0.025],
          [0, 0.036],
        ],
        10,
      ),
      [2.14, s * (y - 0.02), r + 0.36],
      [0, 0.62, 0],
    ),
  );
  return shaded(
    join(
      bare(of(0x2b2d30, 0.55, 0.15, { edge: 0, open: (_x, _y, z) => 0.6 + Math.min(0.4, z * 1.2) }), tube),
      bare(of(0x86827a, 0.45, 0.9, { edge: 0.6 }), shoes),
      bare(of(0x202225, 0.62, 0, { edge: 0.5 }), legs),
      bare(DARK_STEEL, cuffs),
      bare(of(0x3d3c39, 0.55, 0.5), steps(1.0, 0.34, 0, 0.022, 0.26), steps(-0.62, 0.34, 0, 0.022, 0.24)),
      bare(GRIP_TAPE, steps(1.0, 0.34, 0.013, 0.006, 0.23), steps(-0.62, 0.34, 0.013, 0.006, 0.21)),
      bare(RUBBER, plugs),
    ),
  );
}

/** A mesh made wider across Y. */
function widened(mesh: Mesh, by: number): Mesh {
  const positions = mesh.positions.slice(),
    normals = mesh.normals.slice();
  for (let k = 0; k < positions.length; k += 3) {
    positions[k + 1] *= by;
    const [x, y, z] = [normals[k], normals[k + 1] / by, normals[k + 2]],
      l = Math.hypot(x, y, z) || 1;
    normals.set([x / l, y / l, z / l], k);
  }
  return { ...mesh, positions, normals };
}

/**
 * The exhaust: one burnt pipe, wider than it is tall, out of the very back of the egg under the boom, and the shroud round its foot. It is
 * a pipe and not a cup: the inside goes in as far as the turbine, brown with heat at the lip and nothing at all by the end.
 */
function exhaust(): Mesh {
  const { out, wide, deep, down, oval: across } = EXHAUST;
  const at: V3 = [...EXHAUST.at];
  const oval = (points: V2[], sides = 24) =>
    put(widened(turned(points, sides), across), at, [0, -Math.PI / 2 - down, 0]);
  const pipeOut = oval([
    [0.132, 0.1],
    [0.134, 0.38],
    [0.139, 0.52],
    [wide - 0.003, out - 0.012],
    [wide, out - 0.004],
  ]);
  const edge = oval([
    [wide, out - 0.004],
    [wide - 0.002, out],
    [wide - 0.014, out],
    [wide - 0.017, out - 0.006],
  ]);
  /** How much light gets so far in, in metres. */
  const reaches = (far: number) => Math.max(0, 1 - far / 0.42) ** 2;
  const within = finished(
    oval([0.006, 0.08, 0.2, 0.43, deep].map((far): V2 => [wide - 0.017 - Math.min(far, 0.3) * 0.05, out - far])),
    { rough: 2, edge: 0 },
  );
  const floor = bare(
    of(0, 1, 0, { edge: 0, open: 0 }),
    oval([
      [0.12, out - deep],
      [0, out - deep],
    ]),
  );
  const { positions: p, surface } = within;
  for (let v = 0; v < p.length / 3; v++) {
    const far = out + (p[v * 3] - at[0]) * Math.cos(down) + (p[v * 3 + 2] - at[2]) * Math.sin(down),
      lit = reaches(far);
    surface!.set([0.24 * lit, 0.14 * lit, 0.09 * lit, lit * 0.8], v * SURFACE_VERTEX);
  }
  const shroud = oval([
    [0.19, 0.12],
    [0.186, 0.34],
    [0.176, 0.4],
    [0.158, 0.405],
    [0.134, 0.37],
  ]);
  return join(
    dyedBy(pipeOut, BURNT, ([x]) => heat(x)),
    bare(of(0x80766a, 0.55, 0.6, { edge: 0 }), edge),
    within,
    floor,
    bare(of(0x3b3530, 0.6, 0.6, { edge: 0.4 }), shroud),
  );
}
/** How a pipe is coloured by its heat along it: straw, then brown with a little blue in it, then dark with soot by the lip. */
function heat(x: number): V3 {
  const t = Math.min(1, Math.max(0, (-x - 1.9) / 0.3));
  const at: V3[] = [
    [0.16, 0.14, 0.12],
    [0.15, 0.112, 0.08],
    [0.095, 0.078, 0.076],
    [0.06, 0.049, 0.043],
    [0.04, 0.033, 0.029],
  ];
  const s = t * (at.length - 1.001),
    i = Math.floor(s),
    k = s - i;
  return at[i].map((c, j) => (c + (at[i + 1][j] - c) * k) / BARE) as V3;
}
/** A finish whose colour goes by where on the thing it is. */
function dyedBy(mesh: Mesh, f: Finish, tint: (p: V3) => V3): Mesh {
  const out = finished(mesh, f);
  for (let v = 0; v < mesh.positions.length / 3; v++)
    out.surface!.set(
      tint([mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]]),
      v * SURFACE_VERTEX,
    );
  return out;
}

/**
 * What stands still round the mast: its foot on the fairing, the swashplate's lower ring, the servos that tip it, and
 * the scissors.
 */
function mastFoot(): Mesh {
  const parts: Mesh[] = [];
  const foot = turned(
    [
      [0.24, 2.745],
      [0.235, 2.79],
      [0.19, 2.81],
      [0.12, 2.82],
    ],
    20,
  );
  const ring = turned(
    [
      [0.09, 2.875],
      [0.185, 2.875],
      [0.195, 2.887],
      [0.195, 2.908],
      [0.185, 2.92],
      [0.09, 2.92],
    ],
    24,
  );
  for (let k = 0; k < 3; k++) {
    const a = 0.5 + (k * Math.PI * 2) / 3,
      [c, s] = [Math.cos(a), Math.sin(a)];
    parts.push(
      bare(ALLOY, rod(0.024, [c * 0.28, s * 0.28, 2.7], [c * 0.265, s * 0.265, 2.83], 9)),
      bare(STEEL, rod(0.011, [c * 0.265, s * 0.265, 2.82], [c * 0.195, s * 0.195, 2.9], 7)),
      bare(DARK_STEEL, put(box(0.045, 0.034, 0.045, 0), [c * 0.2, s * 0.2, 2.897], [0, 0, a])),
    );
  }
  parts.push(
    bare(of(0x6b6963, 0.5, 0.5, { edge: 0.7 }), foot),
    bare(STEEL, ring),
    bare(
      DARK_STEEL,
      rod(0.01, [-0.15, 0.06, 2.81], [-0.23, 0.05, 2.86], 6),
      rod(0.01, [-0.23, 0.05, 2.86], [-0.17, 0.0, 2.9], 6),
    ),
  );
  return join(...parts);
}

/**
 * The engine's mouth in the front of the roof's fairing: dark within, with a screen of wires over it to keep out what
 * flies about.
 */
function intake(): Mesh {
  const x = 0.46,
    m = new Making(),
    n = 16,
    reach = 1.75;
  const mid = m.corner([x, 0, 2.48], [1, 0, 0]);
  const edge = spread(-reach, reach, n).map((a) => m.corner(DOGHOUSE.at(x, a), [1, 0, 0]));
  for (let k = 0; k < n; k++) m.face(mid, edge[k], edge[k + 1]);
  const wires: Mesh[] = [];
  for (const a of spread(-1.2, 1.2, 6)) {
    const [, y, z] = DOGHOUSE.at(x + 0.025, a);
    wires.push(rod(0.0055, [x + 0.025, y, HULL.at(x, 0)[2] - 0.05], [x + 0.025, y, z], 3));
  }
  for (const z of [2.53, 2.6]) wires.push(rod(0.0055, [x + 0.025, -0.33, z], [x + 0.025, 0.33, z], 3));
  return join(bare(VOID, m.done()), bare(of(0x55534d, 0.5, 0.7, { edge: 0 }), ...wires));
}

/** The tail rotor's gearbox on the end of the boom, and the tube the tail is knocked on. */
function tailGear(): Mesh {
  const gearbox = join(
    put(
      turned(
        [
          [0, -0.13],
          [0.066, -0.125],
          [0.088, -0.06],
          [0.09, 0.05],
          [0.074, 0.1],
          [0.052, 0.112],
          [0.05, 0.19],
          [0, 0.19],
        ],
        16,
      ),
      [TX, 0.045, TZ],
      [-Math.PI / 2, 0, 0],
    ),
    put(
      turned(
        [
          [0, 0.0],
          [0.04, 0.0],
          [0.04, 0.03],
          [0, 0.03],
        ],
        12,
      ),
      [TX, 0.03, TZ + 0.07],
    ),
  );
  const shaft = put(rod(0.027, [0, 0, 0], [0, TY - 0.2, 0], 10), [TX, 0.18, TZ]);
  const stinger = join(
    pipe(
      [
        [-6.3, 0, 1.66],
        [-6.36, 0, 1.55],
        [-6.45, 0, 1.51],
      ],
      0.02,
      6,
      7,
    ),
    put(box(0.07, 0.045, 0.018, 0), [-6.44, 0, 1.495]),
  );
  return join(bare(of(0x5b5953, 0.5, 0.6, { edge: 0.6 }), gearbox), bare(STEEL, shaft), bare(DARK_STEEL, stinger));
}

/** The hoist on its arm over the right rear door, with its hook drawn up. */
function hoist(): Mesh {
  const x = HOIST[0] - 0.02,
    y = HOIST[1],
    z = HOIST[2] + 0.16;
  // the plate each of its three legs is bolted down on
  const foot = (dx: number, up: number, w: number) =>
    seated(box(w, w * 0.8, 0.022, 0), HULL, x + dx, HULL.angleAt(x + dx, up), -1);
  return join(
    bare(of(0x3a3b3c, 0.5, 0.4, { edge: 0.15 }), foot(0, 2.3, 0.17), foot(0.215, 2.215, 0.1), foot(-0.2, 2.215, 0.1)),
    bare(
      of(0x2f3134, 0.55, 0.1),
      pipe(
        [
          [x, -0.5, 2.24],
          [x, -0.74, 2.42],
          [x, y + 0.02, z + 0.075],
        ],
        0.036,
        8,
        9,
      ),
      rod(0.02, [x + 0.24, -0.62, 2.2], [x + 0.03, y + 0.06, z + 0.05], 6),
      rod(0.02, [x - 0.22, -0.62, 2.2], [x - 0.03, y + 0.06, z + 0.05], 6),
    ),
    bare(
      of(0x55585a, 0.42, 0.2, { edge: 0.9 }),
      put(
        turned(
          [
            [0, -0.17],
            [0.072, -0.17],
            [0.086, -0.15],
            [0.086, 0.09],
            [0.072, 0.11],
            [0, 0.11],
          ],
          16,
        ),
        [x + 0.02, y, z],
        [0, Math.PI / 2, 0],
      ),
    ),
    bare(
      DARK_STEEL,
      put(
        turned(
          [
            [0, 0],
            [0.096, 0],
            [0.096, 0.03],
            [0, 0.03],
          ],
          16,
        ),
        [x - 0.09, y, z],
        [0, Math.PI / 2, 0],
      ),
      put(box(0.1, 0.08, 0.1, 0.02), [x + 0.02, y, z - 0.1]),
    ),
    bare(
      STEEL,
      rod(0.005, [x + 0.02, y, z - 0.15], [x + 0.02, y, z - 0.3], 5),
      pipe(
        [
          [x + 0.02, y, z - 0.3],
          [x + 0.05, y, z - 0.345],
          [x + 0.02, y, z - 0.385],
          [x - 0.015, y, z - 0.355],
        ],
        0.01,
        6,
        5,
      ),
    ),
    bare(
      YELLOW,
      put(
        turned(
          [
            [0, -0.02],
            [0.024, -0.02],
            [0.024, 0.02],
            [0, 0.02],
          ],
          10,
        ),
        [x + 0.02, y, z - 0.29],
      ),
    ),
  );
}

/** Under the belly: the cargo hook on its swing, the searchlight under the nose, and what aerials hang there. */
function belowDecks(): Mesh {
  const hook = join(
    bare(
      DARK_STEEL,
      ...(
        [
          [0.26, 0.22],
          [-0.26, 0.22],
          [0.26, -0.22],
          [-0.26, -0.22],
        ] as const
      ).map(([x, y]) => rod(0.011, [x, y, 0.59], [0, 0, 0.34], 6)),
    ),
    bare(
      STEEL,
      box(0.1, 0.064, 0.11, 0.018, 0, 0, 0.3),
      pipe(
        [
          [0.0, 0, 0.255],
          [0.04, 0, 0.215],
          [0.018, 0, 0.17],
          [-0.027, 0, 0.19],
        ],
        0.012,
        6,
        5,
      ),
    ),
  );
  const [lx, ly, lz] = [1.36, 0, 0.47],
    tip: V3 = [0, Math.PI / 2 + 0.3, 0];
  const light = join(
    bare(
      BLACK_PAINT,
      put(
        turned(
          [
            [0, -0.17],
            [0.07, -0.16],
            [0.112, -0.08],
            [0.125, 0.0],
            [0.13, 0.09],
            [0.118, 0.096],
          ],
          20,
        ),
        [lx, ly, lz],
        tip,
      ),
      ...[-0.045].map((z) =>
        put(
          turned(
            [
              [0.12, z],
              [0.136, z + 0.004],
              [0.136, z + 0.012],
              [0.12, z + 0.016],
            ],
            20,
          ),
          [lx, ly, lz],
          tip,
        ),
      ),
    ),
    bare(
      DARK_STEEL,
      ...[1, -1].map((s) => rod(0.014, [lx, s * 0.14, lz], [lx - 0.02, s * 0.12, 0.66], 7)),
      box(0.12, 0.3, 0.03, 0.01, lx - 0.02, 0, 0.645),
    ),
  );
  const blades = bare(of(0xb7b3a8, 0.6), blade3([-0.62, 0.12, 0.64], -1, 0.16), blade3([-2.62, 0, 1.95], -1, 0.16));
  return join(hook, light, blades);
}
/** An aerial like a small fin, standing up or hanging down from a place. */
function blade3([x, y, z]: V3, way: 1 | -1, tall: number): Mesh {
  return wing(
    [
      { at: [x + 0.09, y, z - way * 0.03], chord: 0.17, thick: 0.022 },
      { at: [x + 0.02, y, z + way * tall * 0.8], chord: 0.1, thick: 0.014 },
      { at: [x, y, z + way * tall], chord: 0.07, thick: 0.01 },
    ],
    [0, 1, 0],
  );
}

/** Aerials, wire cutters, the pitot, handles, hinges, and the strip down the middle of the screens. */
function fittings(): Mesh {
  const parts: Mesh[] = [];
  const top = (x: number) => BOOM.at(x, 0)[2];
  parts.push(
    bare(of(0xb7b3a8, 0.6), blade3([-2.75, 0, top(-2.75)], 1, 0.22)),
    bare(
      of(0x1f2022, 0.7),
      // behind the reach of the blades, which droop to less than it stands
      rod(0.006, [-4.62, 0, top(-4.62)], [-4.88, 0, 3.02], 5),
      rod(0.017, [-4.62, 0, top(-4.62) - 0.02], [-4.64, 0, top(-4.62) + 0.07], 8),
      rod(0.005, [0.3, -0.42, 2.42], [0.08, -0.46, 2.94], 5),
      rod(0.014, [0.3, -0.42, 2.4], [0.285, -0.423, 2.46], 7),
    ),
    bare(
      of(0xc4c0b4, 0.6),
      put(
        turned(
          [
            [0.07, 0],
            [0.066, 0.02],
            [0, 0.034],
          ],
          14,
        ),
        [-3.2, 0.0, top(-3.2) - 0.004],
      ),
      put(
        turned(
          [
            [0.055, 0],
            [0.05, 0.018],
            [0, 0.026],
          ],
          12,
        ),
        [-1.3, 0, DOGHOUSE.at(-1.3, 0)[2] - 0.002],
      ),
    ),
    // the wire cutters over the screens and under the nose
    bare(
      BLACK_PAINT,
      plate(
        [
          [0.78, 2.38],
          [1.12, 2.25],
          [1.14, 2.28],
          [1.0, 2.4],
          [0.95, 2.5],
          [0.925, 2.495],
        ],
        0.018,
        0.005,
      ),
      plate(
        [
          [1.84, 0.84],
          [1.7, 0.75],
          [1.64, 0.5],
          [1.69, 0.5],
        ],
        0.018,
        0.005,
      ),
    ),
    bare(
      STEEL,
      rod(0.011, [2.0, -0.16, 0.99], [2.28, -0.16, 0.975], 6),
      rod(0.011, [2.0, 0.16, 0.99], [2.28, 0.16, 0.975], 6),
    ),
    bare(
      BLACK_PAINT,
      pipe(
        spread(0.98, 2.06, 9).map((x): V3 => {
          const [px, , pz] = HULL.at(x, 0),
            f = HULL.facing(x, 0);
          return [px + f[0] * 0.004, 0, pz + f[2] * 0.004];
        }),
        0.012,
        13,
        5,
      ),
    ),
  );
  // a handle by the back edge of each door, and hinges down the front of each
  const handle = () => join(box(0.11, 0.026, 0.02, 0, 0, 0, 0.012), box(0.15, 0.045, 0.006, 0, 0, 0, 0.002));
  const hinge = () => box(0.075, 0.034, 0.03, 0, 0, 0, 0.008);
  parts.push(
    bare(BLACK_PAINT, onSides(handle, HULL, split + 0.14, sill - 0.1), onSides(handle, HULL, back + 0.2, sill - 0.06)),
    bare(
      DARK_STEEL,
      onSides(hinge, HULL, front + 0.04, 1.06),
      onSides(hinge, HULL, front - 0.14, 1.62),
      onSides(hinge, HULL, split + 0.0, 1.0),
      onSides(hinge, HULL, split + 0.0, 2.02),
    ),
  );
  // latches down the engine's doors
  for (const [x, z] of [
    [-1.12, 1.0],
    [-1.16, 1.42],
    [-1.5, 1.72],
  ] as const)
    parts.push(
      bare(
        STEEL,
        onSides(() => box(0.05, 0.028, 0.014, 0, 0, 0, 0.005), HULL, x, z),
      ),
    );
  // wicks along the back of the tail's plane, which the air's own charge leaves by
  parts.push(
    bare(
      BLACK_PAINT,
      both((s) =>
        join(...[0.35, 0.62, 0.86].map((y) => rod(0.004, [-6.5 - y * 0.02, s * y, 3.33], [-6.64, s * y, 3.32], 4))),
      ),
    ),
  );
  return join(...parts);
}

/** What is dark behind the louvre's slats, a hair over the skin. */
const behindLouvre = (): Mesh =>
  seated(
    bare(VOID, box(LOUVRE.long - 0.01, LOUVRE.tall - 0.01, 0.004, 0)),
    HULL,
    LOUVRE.x,
    HULL.angleAt(LOUVRE.x, LOUVRE.z),
    1,
    0.004,
  );

/**
 * The seals round the windows, and the thickness of the skin within them, which is seen across the cabin through the
 * far ones.
 */
function seals(): Mesh {
  return bare(
    RUBBER,
    ...WINDOWS.map((w) =>
      sealOf(
        NET,
        w,
        0.985,
        w === WINDSCREEN ? 1.012 : 1.024,
        0.005,
        w === OVERHEAD ? 0 : w === CHIN ? 0.09 : 0.04,
        false,
      ),
    ),
  );
}

/**
 * One who flies it: a helmet with its dark visor down and its microphone, a neck, shoulders, arms forward to what they
 * fly by, a life vest, and a harness.
 */
function crew(x: number, y: number, pilot: boolean): Mesh {
  const suit = of(pilot ? 0x2c3a4a : 0x8a3a12, 0.95, 0, { edge: 0, glow: 0.012 });
  const [hx, hz] = [x + 0.03, 1.755];
  const limb = (side: 1 | -1) =>
    pipe(
      [
        [x - 0.02, y + side * 0.2, 1.52],
        [x + 0.1, y + side * 0.25, 1.24],
        [x + 0.4, y + side * 0.14, 1.2],
      ],
      0.058,
      4,
      5,
    );
  return put(
    join(
      bare(
        of(pilot ? 0xd6d2c6 : 0xb8461a, 0.3, 0, { edge: 0, glow: 0.01 }),
        ballAt([hx - 0.02, y, hz + 0.015], [0.148, 0.128, 0.142], 14, 7),
        // the cups over the ears
        both((e) => put(ballAt([0, 0, 0], [0.05, 0.026, 0.06], 7, 3), [hx - 0.01, y + e * 0.122, hz - 0.03])),
      ),
      // the visor, down over the eyes: the front of a ball a little larger than the helmet's
      bare(of(0x0a0b0d, 0.08, 0, { edge: 0, glow: 0.1 }), visor(hx - 0.02, y, hz + 0.015)),
      bare(
        of(0x8a5a44, 0.7, 0, { edge: 0, glow: 0.02 }),
        ballAt([hx + 0.02, y, hz - 0.075], [0.09, 0.075, 0.075], 7, 3),
        rod(0.055, [hx - 0.045, y, hz - 0.24], [hx - 0.03, y, hz - 0.09], 5),
      ),
      bare(BLACK_PAINT, rod(0.007, [hx + 0.02, y + 0.12, hz - 0.06], [hx + 0.125, y + 0.03, hz - 0.095], 4)),
      bare(
        suit,
        ballAt([x - 0.03, y, 1.42], [0.13, 0.235, 0.17]),
        ballAt([x - 0.02, y, 1.2], [0.15, 0.18, 0.27], 8, 4),
        limb(1),
        limb(-1),
      ),
      bare(
        of(0x1e1f21, 0.9, 0, { edge: 0 }),
        ...[1, -1].map((e) => ballAt([x + 0.42, y + e * 0.13, 1.2], [0.055, 0.04, 0.045], 5, 2)),
      ),
      bare(
        of(pilot ? 0xb07a12 : 0xb8b020, 0.85, 0, { edge: 0, glow: 0.012 }),
        ballAt([x + 0.005, y, 1.36], [0.15, 0.175, 0.185]),
      ),
      bare(
        of(0x111213, 0.9, 0, { edge: 0 }),
        ...[1, -1].map((e) =>
          pipe(
            [
              [x - 0.06, y + e * 0.1, 1.6],
              [x + 0.1, y + e * 0.085, 1.51],
              [x + 0.16, y + e * 0.05, 1.32],
            ],
            0.013,
            3,
            3,
          ),
        ),
      ),
    ),
    [0, 0, 0.13],
  );
}
/** The front of a ball round a helmet's middle, from the brow to the cheeks. */
function visor(x: number, y: number, z: number): Mesh {
  const m = new Making(),
    [rx, ry, rz] = [0.158, 0.137, 0.146];
  const rows = spread(-0.42, 0.42, 4).map((up) =>
    spread(-1.25, 1.25, 10).map((a) => {
      const [c, s, h] = [Math.cos(a) * Math.cos(up), Math.sin(a) * Math.cos(up), Math.sin(up)],
        l = Math.hypot(c / rx, s / ry, h / rz);
      return m.corner([x + c * rx, y + s * ry, z + h * rz], [c / rx / l, s / ry / l, h / rz / l]);
    }),
  );
  for (let j = 0; j + 1 < rows.length; j++)
    for (let k = 0; k < 10; k++) m.quad(rows[j][k], rows[j][k + 1], rows[j + 1][k + 1], rows[j + 1][k]);
  return m.done();
}
/** A smooth ball about a place, as far across each way as it is told. */
function ballAt([x, y, z]: V3, [rx, ry, rz]: V3, round = 9, tall = 5): Mesh {
  const m = new Making();
  const rows = spread(-Math.PI / 2, Math.PI / 2, tall).map((up) =>
    spread(0, Math.PI * 2, round).map((a) => {
      const [c, s, h] = [Math.cos(a) * Math.cos(up), Math.sin(a) * Math.cos(up), Math.sin(up)],
        l = Math.hypot(c / rx, s / ry, h / rz);
      return m.corner([x + c * rx, y + s * ry, z + h * rz], [c / rx / l, s / ry / l, h / rz / l]);
    }),
  );
  for (let j = 0; j < tall; j++)
    for (let k = 0; k < round; k++) m.quad(rows[j][k], rows[j][k + 1], rows[j + 1][k + 1], rows[j + 1][k]);
  return m.done();
}

/**
 * What is seen through the glass: the lining, floor and bulkhead, the seats and who is in them, and the panel on its
 * stalk, whose dials are lit. It is drawn by itself, being shut away from most of the sky.
 */
export function cabin(): Mesh {
  return dimmed(within(), 0.5);
}
/** A mesh that so much less of the sky gets to. */
function dimmed(mesh: Mesh, by: number): Mesh {
  for (let o = 3; o < mesh.surface!.length; o += SURFACE_VERTEX) mesh.surface![o] *= by;
  return mesh;
}
function within(): Mesh {
  const seat = (x: number, y: number) =>
    put(
      join(
        box(0.46, 0.44, 0.14, 0.05, x + 0.14, y, 0.9),
        put(box(0.12, 0.42, 0.66, 0.05), [x - 0.18, y, 1.28], [0, -0.14, 0]),
      ),
      [0, 0, 0.12],
    );
  // the panel, leaning back to be read, with its instruments let into the face the crew see
  const lean: V3 = [0, 0.35, 0];
  const onPanel = (...parts: Mesh[]) => put(join(...parts), [1.6, 0, 1.3], lean);
  const round = (y: number, z: number, r: number) =>
    put(
      turned(
        [
          [0, 0.012],
          [r, 0.01],
          [r, 0],
        ],
        12,
      ),
      [-0.1, y, z],
      [0, -Math.PI / 2, 0],
    );
  const face = (y: number, z: number, w: number, h: number) => box(0.006, w, h, 0, -0.102, y, z);
  return join(
    lining(),
    bare(LINING, deck(0.8, -0.86, 1.72), bulkhead(BULKHEAD), box(0.1, 1.14, 0.3, 0, 0.1, 0, 0.97)),
    bare(
      SEAT,
      seat(0.62, -0.37),
      seat(0.62, 0.37),
      box(0.42, 1.2, 0.14, 0.05, -0.5, 0, 1.0),
      box(0.12, 1.2, 0.62, 0.05, -0.74, 0, 1.38),
    ),
    onPanel(
      bare(
        of(0x1c1d1f, 0.8, 0, { edge: 0 }),
        box(0.2, 0.52, 0.3, 0.05),
        ballAt([-0.01, 0, 0.13], [0.17, 0.31, 0.06], 10, 4),
      ),
      // no shinier than this, since they lean back under a roof that nothing tells the light of, and would be four white rounds with the sky in them
      bare(
        of(0x050607, 0.75, 0, { edge: 0 }),
        ...[-0.19, -0.07].map((y) => round(y, 0.07, 0.052)),
        round(-0.19, -0.06, 0.052),
        round(-0.07, -0.06, 0.052),
      ),
      // the pictures on the two screens, the horizon and the map, and the needles' white
      bare(of(0x2f6fa8, 0.3, 0, { edge: 0, glow: 0.35 }), face(0.13, 0.095, 0.17, 0.05)),
      bare(of(0x7a5230, 0.3, 0, { edge: 0, glow: 0.35 }), face(0.13, 0.045, 0.17, 0.05)),
      bare(of(0x2c5a3a, 0.3, 0, { edge: 0, glow: 0.35 }), face(0.13, -0.065, 0.17, 0.11)),
      bare(
        of(0xd8d4c4, 0.5, 0, { edge: 0, glow: 0.25 }),
        ...[
          [-0.19, 0.07],
          [-0.07, 0.07],
          [-0.19, -0.06],
          [-0.07, -0.06],
        ].map(([y, z], k) => put(box(0.004, 0.006, 0.045, 0), [-0.114, y + 0.01, z + 0.012], [0.6 + k * 1.3, 0, 0])),
      ),
    ),
    bare(
      of(0x1c1d1f, 0.8, 0, { edge: 0 }),
      box(0.3, 0.2, 0.46, 0.05, 1.5, 0, 1.0),
      rod(0.02, [1.1, -0.37, 0.84], [1.06, -0.37, 1.3], 7),
      rod(0.02, [1.1, 0.37, 0.84], [1.06, 0.37, 1.3], 7),
    ),
    crew(0.62, -0.37, true),
    crew(0.62, 0.37, true),
    crew(-0.52, 0.36, false),
  );
}
/** A wall across the cabin at `x`, to the skin all round and seen from ahead. */
function bulkhead(x: number): Mesh {
  const m = new Making(),
    n: V3 = [1, 0, 0],
    mid = m.corner([x, 0, 1.5], n),
    edge = spread(0, Math.PI * 2, 32).map((a) => {
      const [, y, z] = HULL.at(x, a <= Math.PI ? a : Math.PI * 2 - a);
      return m.corner([x, (a <= Math.PI ? y : -y) * 0.96, 1.5 + (z - 1.5) * 0.96], n);
    });
  for (let k = 0; k < 32; k++) m.face(mid, edge[k], edge[k + 1]);
  return m.done();
}
/** The floor, `z` up, from one place along the hull to another and out to the skin. */
function deck(z: number, from: number, to: number): Mesh {
  const m = new Making();
  const rows = spread(from, to, 10).map((x) => {
    const y = HULL.at(x, HULL.angleAt(x, z))[1] * 0.93;
    return [m.corner([x, y, z], [0, 0, 1]), m.corner([x, -y, z], [0, 0, 1])] as const;
  });
  for (let k = 0; k + 1 < rows.length; k++) m.quad(rows[k][0], rows[k][1], rows[k + 1][1], rows[k + 1][0]);
  return m.done();
}
/** Where the cabin ends: the bulkhead between it and the engine. */
const BULKHEAD = -0.84;
/** The inside of the skin, seen across the cabin, with the same openings in it. Behind the bulkhead there is none, or it would be seen up the pipe. */
function lining(): Mesh {
  const coarse: Net = { ...NET, along: [1, 1, 3, 4, 3, 1, 1], round: [2, 3, 2, 2] };
  // it comes in past the reveals, or the back of the paint is seen between the two as a bright line
  const all = skinOver(coarse, WINDOWS, -0.036, true, 0.975);
  return bare(LINING, without(all, [{ n: [1, 0, 0], d: BULKHEAD - 0.02 }]));
}

/**
 * The lamps' lenses, each a small dome of its own coloured glass in a dark ring, the way it looks. What light comes
 * from one is laid over it (`heli-through.ts`).
 */
function lenses(): Mesh {
  return join(
    ...HELI_LAMPS.map(({ at, way: [x, y, z], wide, colour }) => {
      const r = wide / 2,
        // the small ones are a hand across at the most, and are made as plainly as that allows
        big = wide > 0.1,
        round = big ? 14 : 8,
        turn: V3 = y ? [(-Math.PI / 2) * y, 0, 0] : [0, Math.atan2(x, z), 0];
      const glass = turned(
        [
          [r, -r * 0.3],
          // a searchlight's is all but flat, and a small one is a bead
          ...((big
            ? [
                [r * 0.94, r * 0.05],
                [r * 0.6, r * 0.16],
                [0, r * 0.22],
              ]
            : [
                [r * 0.6, r * 0.72],
                [0, r * 0.95],
              ]) as V2[]),
        ],
        round,
      );
      const ring = turned(
        [[r * 1.18, -r * 0.9], [r * 1.18, r * 0.02], ...(big ? ([[r * 0.98, r * 0.1]] as V2[]) : [])],
        round,
      );
      const tint = colour.map((c) => (big ? 0.03 + 0.1 * c : 0.04 + 0.28 * c) / BARE) as V3;
      return put(
        join(finished(glass, { tint, rough: 0.12 / BARE_ROUGH, edge: 0, glow: 0.12 }), bare(BLACK_PAINT, ring)),
        at,
        turn,
      );
    }),
  );
}

/** Everything bare, that does not turn. */
export function bareMetal(): Mesh {
  return shaded(
    join(
      exhaust(),
      mastFoot(),
      intake(),
      tailGear(),
      hoist(),
      belowDecks(),
      fittings(),
      behindLouvre(),
      seals(),
      lenses(),
    ),
  );
}

/**
 * The glass in every opening, set a hair into the skin: the doors' and the screens', which are clear, and the chin's
 * and the roof's, which are smoked.
 */
export function glass(): { clear: Mesh; smoked: Mesh } {
  const panes = (of: readonly Opening[], grow: number) =>
    join(...of.map((w) => paneIn(NET, w, grow, 0.99, w === WINDSCREEN ? [0.66, 0.3] : w === OVERHEAD ? [] : [0.5])));
  return { clear: panes([WINDSCREEN, FRONT_DOOR, REAR_DOOR], -0.003), smoked: panes(DARK, 0) };
}

/* ---------------------------------------------------------------- what turns */

/** How many blades each rotor has. */
export const BLADES = BLADE.count;
const TAIL_BLADES = TAIL_BLADE.count;
const EACH = (Math.PI * 2) / BLADES;

/**
 * What of the rotor's head is round, and so is the same however fast it turns, its middle the hub: the shaft, the
 * swashplate's turning ring, and the cap.
 */
export function rotorCore(): Mesh {
  return join(
    bare(
      STEEL,
      turned(
        [
          [0.05, -0.38],
          [0.05, -0.08],
          [0.082, -0.075],
          [0.082, 0.05],
        ],
        18,
      ),
    ),
    bare(
      DARK_STEEL,
      turned(
        [
          [0.075, -0.175],
          [0.185, -0.175],
          [0.195, -0.166],
          [0.195, -0.144],
          [0.185, -0.135],
          [0.075, -0.135],
        ],
        24,
      ),
    ),
    bare(
      of(0x8d897e, 0.5, 0.2, { edge: 0.9 }),
      turned(
        [
          [0.11, 0.054],
          [0.11, 0.07],
          [0.098, 0.09],
          [0.06, 0.106],
          [0, 0.112],
        ],
        20,
      ),
    ),
  );
}

/**
 * What of the head is not: two thin plates with an arm for each blade, and what holds each blade by, which are only
 * seen as what they are when it turns slowly.
 */
export function rotorArms(): Mesh {
  const parts: Mesh[] = [];
  const star: V2[] = [];
  for (let k = 0; k < BLADES; k++) {
    const a = k * EACH;
    for (const [da, r] of [
      [-0.5, 0.15],
      [-0.24, 0.2],
      [-0.13, 0.31],
      [0.13, 0.31],
      [0.24, 0.2],
      [0.5, 0.15],
    ] as const)
      star.push([Math.cos(a + da) * r, Math.sin(a + da) * r]);
  }
  const flat = (z: number, thick: number) => put(plate(star, thick, 0.005), [0, 0, z], [-Math.PI / 2, 0, 0]);
  parts.push(bare(of(0x6d6a63, 0.45, 0.75, { edge: 0.8 }), flat(0.044, 0.02), flat(-0.044, 0.02)));
  for (let k = 0; k < BLADES; k++) {
    parts.push(
      put(
        join(
          // the pin it flaps on, and the damper beside its arm
          bare(
            DARK_STEEL,
            rod(0.03, [0.275, 0, -0.07], [0.275, 0, 0.07], 8),
            rod(0.024, [0.12, 0.115, 0.0], [0.27, 0.105, 0.0], 7),
            rod(0.011, [0.27, 0.105, 0], [0.42, 0.075, 0], 5),
          ),
          // the rod that turns the blade in its grip, from the ring to the horn
          bare(
            STEEL,
            rod(0.0095, [0.2, -0.075, -0.155], [0.3, -0.12, -0.012], 5),
            rod(0.017, [0.195, -0.073, -0.165], [0.205, -0.078, -0.135], 5),
            rod(0.017, [0.294, -0.117, -0.03], [0.304, -0.121, 0.004], 5),
          ),
        ),
        [0, 0, 0],
        [0, 0, k * EACH],
      ),
    );
  }
  return join(...parts);
}

/**
 * One blade along X from the hub, with the grip and the cuff that hold it: drooping a little to its tip, and twisted
 * flatter to it.
 */
export function blade(): Mesh {
  const R = size.rotorRadius,
    { chord, root } = BLADE;
  // a section either side of each edge of the bands at its tip, which are painted on and do not run into each other
  const at = [
    root,
    0.78,
    1.8,
    2.9,
    ...BLADE.bands.flatMap(({ from }) => [R - from - 0.001, R - from + 0.001]),
    R - 0.012,
  ];
  const sections = at.map((x, k) => {
    const t = (x - root) / (R - root),
      last = k === at.length - 1;
    // its chord runs along −Y from a leading edge on +Y, the way it turns
    return {
      x,
      wide: (k === 0 ? 0.5 : last ? 0.8 : 1) * chord,
      thick: (k === 0 ? 0.045 : 0.03 - 0.008 * t) * (last ? 0.4 : 1),
      droop: -0.15 * t * t,
      twist: 0.17 - 0.13 * t,
    };
  });
  const made = wing(
    // made along Y with its chord along −X, as every wing is, and then turned to lie along X
    sections.map(({ x, wide, thick, droop, twist }) => ({
      at: [wide * 0.3, -x, droop] as V3,
      chord: wide,
      thick,
      twist,
    })),
    [0, 0, 1],
    0.4,
  );
  const lying = put(made, [0, 0, 0], [0, 0, Math.PI / 2]);
  const skinned = dyedBy(lying, of(0x2a2b2e, 0.6, 0, { edge: 0 }), ([x, y]) => {
    let paint: readonly number[] = BLADE.black;
    for (const { from, colour } of BLADE.bands) if (x > R - from) paint = colour;
    const worn = paint === BLADE.black && y > 0.045 ? 2.2 : 1;
    return paint.map((c) => (c * worn) / BARE) as V3;
  });
  // the steel along its leading edge, which the rain and the grit keep bright
  for (let v = 0; v < skinned.positions.length / 3; v++) {
    const lead = skinned.normals[v * 3 + 1];
    if (lead > 0.55 && skinned.positions[v * 3] > 1.0) skinned.surface![v * SURFACE_VERTEX + 4] = 0.7;
  }
  return join(
    skinned,
    bare(
      of(0x5d5b55, 0.45, 0.7, { edge: 0.8 }),
      box(0.3, 0.075, 0.06, 0.016, 0.42, 0, 0),
      box(0.24, 0.12, 0.018, 0, 0.64, 0.004, 0.026),
      box(0.24, 0.12, 0.018, 0, 0.64, 0.004, -0.026),
    ),
    bare(of(0x3c3c3d, 0.6, 0.3), put(box(0.13, 0.036, 0.024, 0), [0.345, -0.085, 0], [0, 0, 0.75])),
  );
}

/**
 * The tail rotor's hub and the roots of its two blades, about its own middle, its axle along Y: the blades are only
 * seen turning.
 */
export function tailHub(): Mesh {
  const parts: Mesh[] = [
    bare(
      DARK_STEEL,
      put(
        turned(
          [
            [0, -0.1],
            [0.036, -0.1],
            [0.05, -0.05],
            [0.05, 0.03],
            [0.034, 0.05],
            [0.03, 0.08],
            [0, 0.09],
          ],
          14,
        ),
        [0, 0, 0],
        [-Math.PI / 2, 0, 0],
      ),
    ),
  ];
  for (let k = 0; k < TAIL_BLADES; k++) {
    const turn: V3 = [0, (k * Math.PI * 2) / TAIL_BLADES, 0];
    parts.push(
      put(
        join(
          bare(
            STEEL,
            rod(0.022, [0.02, 0, 0], [0.13, 0, 0], 8),
            rod(0.007, [0.02, 0.05, 0.045], [0.12, 0.02, 0.05], 5),
          ),
          bare(BLACK_PAINT, box(0.13, 0.026, 0.085, 0.01, 0.17, 0, 0)),
        ),
        [0, 0, 0],
        turn,
      ),
    );
  }
  return join(...parts);
}

/**
 * What is seen of a thing that turns too fast to be seen: for each corner, how much of the time it is there and how
 * light it is, 0 to 1, in the mesh's uvs.
 */
type Seen = readonly [z: number, r: number, share: number, light: number];
/** A shell turned about Z through places up and out from it, each with what is seen there. */
function shell(places: readonly Seen[], round: number): Mesh {
  const m = new Making();
  const rows = places.map(([z, r, share, light], k) => {
    const [a, b] = [places[Math.max(0, k - 1)], places[Math.min(places.length - 1, k + 1)]],
      [dz, dr] = [b[0] - a[0], b[1] - a[1]],
      l = Math.hypot(dz, dr) || 1;
    return spread(0, Math.PI * 2, round).map((t) => {
      const [c, s] = [Math.cos(t), Math.sin(t)];
      return m.corner([c * r, s * r, z], [(c * -dz) / l, (s * -dz) / l, dr / l], share, light);
    });
  });
  for (let j = 0; j + 1 < rows.length; j++)
    for (let k = 0; k < round; k++) m.quad(rows[j][k], rows[j][k + 1], rows[j + 1][k + 1], rows[j + 1][k]);
  return m.done();
}

/**
 * The head's arms, its grips and its rods as they are seen at full speed, about the hub: two thin plates that are
 * nearly there, a paler ring of grips round them, and a cage of rods that is hardly there at all.
 */
export function drum(): Mesh {
  const plateAt = (z: number): Seen[] => [
    [z, 0.1, 0.85, 0.1],
    [z, 0.24, 0.5, 0.09],
    [z, 0.31, 0.3, 0.08],
    [z, 0.36, 0, 0.12],
  ];
  // the pins, the dampers and the grips fill the band the plates end in, and thin outward into the blades' roots
  const grips = (z: number): Seen[] => [
    [z * 0.8, 0.2, 0, 0.1],
    [z, 0.28, 0.38, 0.12],
    [z * 0.8, 0.58, 0.22, 0.1],
    [z * 0.5, 0.78, 0.1, 0.05],
    [z * 0.3, 0.9, 0, 0.04],
  ];
  const rods: Seen[] = [
    [-0.16, 0.205, 0.16, 0.17],
    [-0.09, 0.25, 0.12, 0.16],
    [-0.01, 0.31, 0.08, 0.15],
    [0.01, 0.33, 0, 0.15],
  ];
  return put(
    join(
      shell(rods, 20),
      shell(grips(-0.036), 24),
      shell(plateAt(-0.044), 20),
      shell(plateAt(0.044), 20),
      shell(grips(0.036), 24),
    ),
    [0, 0, size.mastTop],
  );
}

/**
 * The sheet the tail rotor is seen on when it turns, where it is on the tail: what is on it is worked out by its
 * shader.
 */
export function tailDisc(): Mesh {
  const m = new Making(),
    r = size.tailRotorRadius / Math.cos(Math.PI / 16);
  const mid = m.corner([TX, TY, TZ], [0, 1, 0]);
  const edge = spread(0, Math.PI * 2, 16).map((a) =>
    m.corner([TX + Math.cos(a) * r, TY, TZ + Math.sin(a) * r], [0, 1, 0]),
  );
  for (let k = 0; k < 16; k++) m.face(mid, edge[k], edge[k + 1]);
  return m.done();
}
