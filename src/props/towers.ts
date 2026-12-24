/**
 * The towers: skeletons of angle iron, painted red and white in bands as a mark for flyers is, each band boarded with slats
 * over its upper bay so that it is seen as a solid thing from far off, and open under them, where the ladder and the
 * landings inside show. One is drawn inside the very block it is solid as, `size` square and `height` tall: its legs, its
 * boards and its bracing stand in the block's own faces, and what stands off them is no more than a hand or two.
 *
 * From far off the gaps between the boards are finer than a pixel, and one frame finds one where the next does not: flown
 * at, a tower would crumble into holes that are elsewhere every few frames. So behind the boards is another set of them,
 * not there from near, that is let down across the gaps as one flies away (`Shutters`).
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { LAMPS, towerLamps } from '../lamps';
import type { Block } from '../solids';
import type { View } from '../view';
import { HUES, painted } from './coats';
import {
  Maker,
  SECTION,
  dice,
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

/** How tall a band of paint is, from the top down, the first red, each of two bays; the small lanterns are where two meet. */
const BAND = LAMPS.tower.every;
const BAY = BAND / 2;
/** The lowest that a board is, over the tower's foot, which is sunk by half of that or more. */
const CLEAR_OF_GROUND = 1.1;
/** How many boards there are to a bay, and how much of its share of it each is tall, the rest being the gap to the next. */
const BOARDS = { bay: 8, tall: 0.7 } as const;
/**
 * How far off, in metres, a gap begins to be closed and is closed: from where it is two of the pixels the scene is drawn with to where it is little more than one. And
 * how far that lets the boards behind it down, which is the gap and a finger's breadth, since they are looked at from above as well.
 */
const SHUT = { from: 100, by: 150, down: (BAY / BOARDS.bay) * (1 - BOARDS.tall) + 0.02 } as const;
/** How far down the boards behind are let, `d` metres off. */
export const shutAt = (d: number): number => SHUT.down * smooth(SHUT.from, SHUT.by, d);

/** The two sorts of tower there are, each boarded, aged and hung with aerials by its own throw of the dice: the second has been let go further. */
const SORTS = [
  { salt: 811, gone: 0.035, loose: 0.07, rust: 0.35 },
  { salt: 947, gone: 0.115, loose: 0.17, rust: 0.6 },
] as const;

/** What every part of a tower is measured by and painted with. */
class Shape {
  readonly h: number;
  /** The heights of its level joints, from the lowest. */
  readonly levels: number[] = [];

  constructor(
    readonly size: number,
    readonly height: number,
  ) {
    this.h = size / 2;
    for (let z = height - 0.08; z > 0.4; z -= BAY) this.levels.push(z);
    this.levels.push(0.25);
    this.levels.reverse();
  }
  /** Whether what is at height z is in a red band. */
  red(z: number): boolean {
    return Math.floor((this.height - Math.min(z, this.height - 0.01)) / BAND) % 2 === 0;
  }
  /** How far under the last level joint a place is. */
  private under(z: number): number {
    const d = ((this.height - z) % BAY) - 0.12;
    return d < 0 ? 0.2 : d;
  }
  paint(isRed: boolean, rust = 0.35, open = 1): Coating {
    return (x, y, z) => {
      const p = isRed
        ? painted(HUES.red, HUES.redWorn, x, y, z, rust, this.under(z))
        : painted(HUES.white, HUES.whiteWorn, x, y, z, rust, this.under(z));
      // splashed from the ground, and grown green at its foot
      const low = smooth(4.5, 0, z);
      return { ...p, c: mix3(p.c, HUES.moss, low * 0.45), open: open * (1 - 0.25 * low) };
    };
  }
  bare(hue: V3, rust = 0.4, open = 1): Coating {
    return (x, y, z) => {
      const p = painted(hue, HUES.rust, x, y, z, rust, this.under(z));
      return { ...p, metal: 0.25, open };
    };
  }
}

/** The boards behind the boards of so many towers, each stood where it is, and let down by how far off it is seen from. */
export class Shutters {
  readonly pool: Float32Array;
  /** How far each is down, and under nought while it is put away. */
  private readonly down: Float32Array;

  constructor(private readonly stood: Float32Array) {
    this.pool = stood.slice();
    this.down = new Float32Array(stood.length / 16).fill(-1);
    for (let k = 0; k < this.down.length; k++) this.hang(k, -1);
  }

  /** Where they are, seen so; and whether that is anywhere else. Makes nothing. */
  step(view: View): boolean {
    const { stood, down } = this;
    let moved = false;
    for (let k = 0; k < down.length; k++) {
      const to = shutAt(view.distance(stood[k * 16 + 12], stood[k * 16 + 13], stood[k * 16 + 14]));
      if (down[k] === Math.fround(to || -1)) continue;
      this.hang(k, to || -1);
      moved = true;
    }
    return moved;
  }

  private hang(k: number, to: number): void {
    const { stood, pool } = this;
    this.down[k] = to;
    // at no size where it stands is how what is not wanted is put away
    for (let o = k * 16; o < k * 16 + 16; o++) pool[o] = to < 0 && o % 16 < 12 ? 0 : stood[o];
    if (to > 0) pool[k * 16 + 14] -= to;
  }
}

/**
 * The skeleton and its boards, which are the tower from any way off, in the two sorts of it, and the boards behind those, for each; what is fixed to it and only seen from near, the same for both; and what
 * its lamps are housed in, which stays on the faces that are flown at whichever way round the rest is stood.
 */
export function towerMeshes({ size, height }: { size: number; height: number }): {
  frames: Mesh[];
  shutters: Mesh[];
  fittings: Mesh;
  lamps: Mesh;
} {
  const shape = new Shape(size, height);
  const made = SORTS.map((_, sort) => frameOf(shape, sort));
  return {
    frames: made.map(({ frame }) => frame),
    shutters: made.map(({ shutter }) => shutter),
    fittings: fittingsOf(shape),
    lamps: lampsOf(shape),
  };
}

/** The skeleton of one sort, its boards and what hangs from it; and the boards behind its boards. */
function frameOf(shape: Shape, sort: number): { frame: Mesh; shutter: Mesh } {
  const { h, height, levels } = shape;
  const { salt, gone, loose, rust: aged } = SORTS[sort];
  const m = new Maker();
  const behind = new Maker();
  const roll = dice(salt);
  const red = (z: number) => shape.red(z);
  const paintAt = (isRed: boolean, rust = 0.35, open = 1) => shape.paint(isRed, rust + aged - 0.35, open);
  const bare = (hue: V3, rust = 0.4, open = 1) => shape.bare(hue, rust, open);

  // ---- the four faces, each made facing out along x and turned
  for (let f = 0; f < 4; f++) {
    const facing = upright([0, 0, 0], (f * Math.PI) / 2);
    m.within(facing, () => {
      // the leg at this face's left corner, an angle with its heel out, heavier in the lower half
      for (let k = 0; k + 1 < levels.length; k++) {
        const [a, b] = [levels[k], levels[k + 1]];
        const wide = a < height / 2 ? 0.4 : 0.32;
        m.bar(SECTION.angle(wide), [h, -h, k ? a : 0], [h, -h, b], [0, 1, 0], paintAt(red((a + b) / 2)), {
          lengths: 2,
        });
      }
      for (let k = 0; k < levels.length; k++) {
        const z = levels[k];
        const colour = red(z - 0.05);
        // the level, an angle with its web in the face
        m.bar(
          SECTION.angle(0.22),
          [h - 0.02, -h + 0.05, z],
          [h - 0.02, h - 0.05, z],
          [0, 0, -1],
          paintAt(colour, 0.5),
          { lengths: 3 },
        );
        // gussets where the bracing meets the legs, and their bolts
        for (const side of [-1, 1]) {
          const [y0, y1] = [side * (h - 0.06), side * (h - 0.72)];
          const at = h + 0.012;
          const [lo, hi] = [Math.max(0.1, z - 0.62), Math.min(height - 0.02, z + 0.42)];
          m.face(
            [
              [at, y0, lo + 0.14],
              [at, y1, z - 0.3],
              [at, y1, z + 0.12],
              [at, y0, hi],
            ],
            paintAt(colour, 0.7),
          );
        }
        if (k + 1 >= levels.length) continue;
        const next = levels[k + 1];
        const mid = (z + next) / 2;
        // two braces across each bay, one before the other
        const boarded = (levels.length - 1 - k) % 2 === 1 && next - z > 2;
        const coat = paintAt(red(mid), 0.35);
        const [y, at] = [h - 0.3, h - 0.06];
        m.bar(SECTION.angle(0.16), [at, -y, z], [at, y, next], [0, 0, -1], coat, { lengths: 2 });
        m.bar(SECTION.angle(0.16), [at - 0.05, y, z], [at - 0.05, -y, next], [0, 0, 1], coat, { lengths: 2 });
        if (!boarded) continue;
        // the boards, with a rail behind them at each end; a few hang loose, and one or two are gone
        const boards = BOARDS.bay;
        const pitch = (next - z) / boards;
        for (let b = 0; b < boards; b++) {
          const luck = roll();
          const foot = z + b * pitch + 0.07;
          // none where the grass would lie wet against them, which also shows the tower standing on its own feet
          if (luck < gone || foot < CLEAR_OF_GROUND) continue;
          const slip = luck < loose + 0.03 ? (luck - loose) * 4 : (roll() - 0.5) * 0.012;
          const shade = 0.86 + roll() * 0.24;
          const old = roll();
          const board: Coating = (x, yy, zz, ...n): Coat => {
            const c = (coat as (...a: number[]) => Coat)(x, yy, zz, ...n);
            const run = noiseAt(yy * 3.1 + old * 40, zz * 0.4, f * 9);
            return {
              ...c,
              c: times(mix3(c.c, HUES.rust, smooth(0.66, 0.86, run) * 0.5), shade),
              wear: (c.wear ?? 0) - 0.1 + old * 0.3,
            };
          };
          const [w, tall] = [2 * (h - 0.36), pitch * BOARDS.tall];
          const [y0, y1] = [-w / 2, w / 2];
          const [z0, z1] = [foot + slip, foot - slip];
          const [out, in_] = [h + 0.03, h - 0.01];
          m.sheet([out, y0, z0], [0, w, z1 - z0], [0, 0, tall], 2, 1, board);
          // a little darker, as a gap is
          behind.within(facing, () =>
            behind.sheet([h - 0.02, y0, z0], [0, w, z1 - z0], [0, 0, tall], 2, 1, (...at) => {
              const c = board(...at);
              return { ...c, c: times(c.c, 0.7) };
            }),
          );
          // and its thickness, seen from under
          m.face(
            [
              [in_, y0, z0],
              [in_, y1, z1],
              [out, y1, z1],
              [out, y0, z0],
            ],
            { c: HUES.rustDark, open: 0.4 },
          );
        }
      }
    });
  }

  const deck: Coating = (x, y, z, _nx, _ny, nz) => {
    const t = mottleAt(x * 1.4, y * 1.4, z);
    return {
      c: times(mix3(HUES.steel, HUES.rust, 0.2 + smooth(0.4, 0.75, t) * 0.5), 0.75 + 0.4 * t),
      rough: 0.85,
      metal: 0.1,
      open: nz < -0.5 ? 0.4 : 0.75,
      wear: 0.05 + t * 0.7,
    };
  };
  for (const z of landings(shape)) {
    const top = z > height - 1;
    const r = h - 0.12;
    // the landing, plate all over at the top and with the ladder's way through it at the others
    if (top) m.block([0, 0, height - 0.06], [2 * r, 2 * r, 0.06], deck, [8, 8, 1], '-z');
    else {
      m.block([-0.75, 0, z - 0.05], [2 * r - 1.5, 2 * r, 0.05], deck, [4, 5, 1]);
      m.block([r - 0.75, -1.3, z - 0.05], [1.5, 2 * r - 2.6, 0.05], deck, [1, 2, 1]);
    }
  }

  // ---- on the top: a kerb
  for (let f = 0; f < 4; f++)
    m.within(upright([0, 0, height], (f * Math.PI) / 2), () => {
      m.bar(SECTION.angle(0.14), [h - 0.02, -h, 0.12], [h - 0.02, h, 0.12], [0, 0, -1], paintAt(true, 0.6), {
        lengths: 2,
      });
    });
  const aerial = (yaw: number, y: number, z: number, tall: number) =>
    m.within(upright([0, 0, 0], yaw), () => {
      m.block([h + 0.2, y, z], [0.13, 0.3, tall], pale, [1, 1, 2]);
      m.bar(
        SECTION.round(0.035, 5),
        [h + 0.09, y, z - 0.25],
        [h + 0.09, y, z + tall + 0.2],
        [1, 0, 0],
        bare(HUES.zinc, 0.3),
        { round: true },
      );
      m.bar(SECTION.round(0.02, 4), [h + 0.18, y + 0.05, z], [h - 0.05, y + 0.2, z - 0.8], [1, 0, 0], cables);
    });
  if (sort === 0) {
    aerial(0, 1.9, height - 2.9, 2);
    aerial((2 * Math.PI) / 4, -2.0, height - 2.7, 1.8);
    aerial(Math.PI, 1.7, height - 3.0, 2.1);
  } else {
    // two close together on one side, with a long whip beside them
    aerial(Math.PI, -1.9, height - 3.1, 2.3);
    aerial(Math.PI, -1.35, height - 2.6, 1.4);
    m.pipe(
      [
        [-h - 0.1, -0.55, height - 3.6],
        [-h - 0.12, -0.55, height - 1.8],
        [-h - 0.2, -0.5, height + 0.36],
      ],
      0.025,
      4,
      bare(HUES.zinc, 0.3),
    );
  }
  // a dish on one leg, hollow toward where it listens, on an arm from the leg, with its horn held out before it
  const dish = height - (sort === 0 ? 8.6 : 15.4);
  m.within({ at: [-h - 0.06, -h + 0.75, dish], x: [0, 1, 0], y: [0, 0, 1], z: [-1, 0, 0] }, () => {
    const face: Coating = (x, y) => {
      const t = mottleAt(x * 3, y * 3, 7);
      return { c: times(mix3(HUES.white, HUES.rust, smooth(0.62, 0.8, t) * 0.4), 0.62 + 0.2 * t), rough: 0.6 };
    };
    m.turned(
      [
        [0.52, 0.14],
        [0.36, 0.05],
        [0.18, 0.01],
        [0, 0],
      ],
      14,
      face,
      true,
    );
    m.turned(
      [
        [0, -0.05],
        [0.2, -0.04],
        [0.38, 0],
        [0.55, 0.1],
        [0.55, 0.15],
        [0.52, 0.14],
      ],
      14,
      bare(HUES.zinc, 0.45),
    );
  });
  m.bar(
    SECTION.round(0.05, 6),
    [-h - 0.05, -h + 0.75, dish],
    [-h + 0.1, -h + 0.2, dish],
    [0, 0, 1],
    bare(HUES.zinc, 0.4),
    { round: true },
  );
  for (const [y, z] of [
    [0.36, 0.3],
    [-0.36, 0.3],
    [0, -0.45],
  ])
    m.bar(
      SECTION.strip(0.02),
      [-h - 0.18, -h + 0.75 + y, dish + z],
      [-h - 0.32, -h + 0.75, dish],
      [0, 1, 0],
      bare(HUES.zinc, 0.3),
    );
  m.block([-h - 0.33, -h + 0.75, dish - 0.06], [0.12, 0.1, 0.12], pale);
  return { frame: m.build(), shutter: behind.build() };
}

/** The heights a tower has a landing at: every band, the top among them. */
const landings = ({ levels }: Shape) => levels.filter((_, k) => (levels.length - 1 - k) % 2 === 0 && k > 1);

const cables: Coating = (x, y, z) => ({ c: times(HUES.black, 0.8 + mottleAt(x, y, z)), rough: 0.7, open: 0.6 });
const pale: Coating = (x, y, z) => {
  const t = mottleAt(x * 2, y * 2, z);
  return { c: times(HUES.white, 0.75 + 0.3 * t), rough: 0.55, wear: -0.5 * t };
};

/** What is fixed to a tower: the bolts, the ladder and its cage, the cables, the rails round the landings and the box at its foot. */
function fittingsOf(shape: Shape): Mesh {
  const { h, height, levels } = shape;
  const near = new Maker();
  const bare = (hue: V3, rust = 0.4, open = 1) => shape.bare(hue, rust, open);
  for (let f = 0; f < 4; f++)
    near.within(upright([0, 0, 0], (f * Math.PI) / 2), () => {
      const bolts: V3[] = levels.flatMap((z) =>
        [-1, 1].flatMap((side): V3[] => [
          [h + 0.012, side * (h - 0.15), z - 0.28],
          [h + 0.012, side * (h - 0.42), z - 0.04],
        ]),
      );
      near.studs(0.035, bolts, [1, 0, 0], bare(HUES.rust, 0.9));
    });
  // ---- inside: the ladder up one face, the pipe the cables run in, and a landing at every band
  const [lx, ly] = [h - 0.75, 0.9];
  const ladder = bare(HUES.zinc, 0.45, 0.75);
  for (const side of [-0.23, 0.23])
    near.bar(SECTION.strip(0.07), [lx, ly + side, 0.2], [lx, ly + side, height - 0.1], [1, 0, 0], ladder, {
      lengths: 14,
    });
  for (let z = 0.5; z < height - 0.2; z += 0.33)
    near.bar(SECTION.strip(0.035), [lx, ly - 0.23, z], [lx, ly + 0.23, z], [0, 0, 1], ladder);
  // its cage, hoops and three straps
  for (let z = 3; z < height - 1; z += 1.4) {
    const hoop = Array.from({ length: 6 }, (_, k): V3 => {
      const a = -Math.PI / 2 + (k / 5) * Math.PI;
      return [lx - 0.1 - Math.cos(a) * 0.62, ly + Math.sin(a) * 0.36, z];
    });
    for (let k = 0; k < 5; k++) near.bar(SECTION.strip(0.05), hoop[k], hoop[k + 1], [0, 0, 1], ladder);
  }
  for (const a of [-0.9, 0, 0.9]) {
    const [x, y] = [lx - 0.1 - Math.cos(a) * 0.62, ly + Math.sin(a) * 0.36];
    near.bar(SECTION.strip(0.05), [x, y, 3], [x, y, height - 1], [Math.sin(a), Math.cos(a), 0], ladder, { lengths: 6 });
  }
  for (const [k, r] of [0.05, 0.035, 0.06, 0.03].entries())
    near.bar(
      SECTION.round(r, 4),
      [lx + 0.25, ly - 0.55 - k * 0.12, 0.2],
      [lx + 0.25, ly - 0.55 - k * 0.12, height - 1.5],
      [1, 0, 0],
      cables,
      { round: true },
    );
  const r = h - 0.12;
  for (const z of landings(shape)) {
    for (const x of [-1.6, 0, 1.6])
      near.bar(
        SECTION.beam(0.12, 0.24),
        [x, -h + 0.1, z - 0.2],
        [x, h - 0.1, z - 0.2],
        [1, 0, 0],
        bare(HUES.steel, 0.6, 0.5),
      );
    if (z > height - 1) continue;
    // a hand rail round it, inside the braces
    for (const up of [0.55, 1.05])
      for (let f = 0; f < 4; f++)
        near.within(upright([0, 0, z], (f * Math.PI) / 2), () =>
          near.bar(SECTION.round(0.022, 3), [r - 0.18, -r + 0.2, up], [r - 0.18, r - 0.2, up], [1, 0, 0], ladder),
        );
  }
  // the box of switches at the foot, and its warning
  near.block([h - 0.32, -1.5, 1.3], [0.28, 0.7, 1], bare(HUES.zinc, 0.35), [1, 2, 2]);
  near.sheet([h - 0.175, -1.68, 1.75], [0, 0.36, 0], [0, 0, 0.32], 2, 2, { c: HUES.yellow, rough: 0.6, wear: 0.15 });
  return near.build();
}

/** What the lamps are housed in: the red lantern on its post in the middle of the top, and the small ones down two faces. */
function lampsOf(shape: Shape): Mesh {
  const { h, height } = shape;
  const near = new Maker();
  const bare = (hue: V3, rust = 0.4, open = 1) => shape.bare(hue, rust, open);
  const { over, top, off, size: bulb } = LAMPS.tower;
  near.within(upright([0, 0, height + over]), () => {
    const cap = -top * 0.45;
    near.bar(SECTION.round(0.05, 6), [0, 0, -over], [0, 0, cap], [1, 0, 0], bare(HUES.zinc, 0.4), { round: true });
    near.turned(
      [
        [top * 0.5, cap],
        [top * 0.52, cap + 0.05],
        [top * 0.4, cap + 0.07],
      ],
      10,
      bare(HUES.zinc, 0.3),
    );
    near.turned(
      [
        [top * 0.38, cap + 0.07],
        [top * 0.42, 0],
        [top * 0.3, top * 0.36],
        [0, top * 0.46],
      ],
      10,
      { c: [0.32, 0.012, 0.008], rough: 0.18 },
      true,
    );
  });
  // small lanterns down the faces that are flown at, where the lamps are lit: a box bolted to the level, and a bead of glass on it
  for (const z of towerLamps(height))
    for (const face of [-1, 1])
      near.within({ at: [face * (h + off), 0, z], x: [0, face, 0], y: [0, 0, 1], z: [face, 0, 0] }, () => {
        near.block([0, 0, -off], [0.26, 0.32, off - bulb * 0.45], bare(HUES.zinc, 0.5), [1, 1, 1], '-z');
        near.turned(
          [
            [bulb * 0.55, -bulb * 0.45],
            [bulb * 0.5, 0],
            [bulb * 0.3, bulb * 0.36],
            [0, bulb * 0.46],
          ],
          7,
          { c: [0.42, 0.4, 0.34], rough: 0.15 },
          true,
        );
      });
  return near.build();
}

/** The concrete a tower's legs stand in: how far each block of it is across, how proud of the ground at its own corner, and how deep it goes. */
const FOOTING = { across: 0.95, proud: 0.34, deep: 1.2 };

/**
 * What a tower stands on: a block of concrete under each leg, as high as the ground is at that corner, for they stand on slopes, and round
 * it all the earth trodden bare by whoever climbs it. `ground` is how high the land is at a place on the island.
 */
export function footings(b: Block, ground: (x: number, y: number) => number, concrete: Maker): void {
  const in_ = b.length / 2 - 0.2;
  const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
  const { across, proud, deep } = FOOTING;
  const salt = Math.round(b.x * 3 + b.y);
  for (const [u, v] of [
    [in_, in_],
    [-in_, in_],
    [-in_, -in_],
    [in_, -in_],
  ]) {
    const [x, y] = [b.x + u * c - v * s, b.y + u * s + v * c];
    const top = Math.max(ground(x, y), b.z) + proud;
    const cast: Coating = (px, py, z, _nx, _ny, nz) => {
      const t = mottleAt(px * 2 + x, py * 2 + salt, z * 2);
      const wet = smooth(-0.1, -proud, z);
      const stone = mix3(HUES.concrete, HUES.moss, smooth(0.4, 0.75, t + wet * 0.2) * 0.65);
      // rust has run out over it from the foot of the leg
      const run = nz > 0.5 ? smooth(0.46, 0.2, Math.hypot(px, py)) * 0.6 : 0;
      return {
        c: times(mix3(mix3(stone, HUES.soil, wet * 0.6), HUES.rust, run * t * 1.4), 0.7 + 0.4 * t),
        rough: 0.95,
        open: 1 - wet * 0.5,
        wear: -0.4,
      };
    };
    concrete.within(upright([x, y, top], b.yaw), () => {
      const [w, slope] = [across / 2, 0.07];
      const ring = (r: number, z: number): V3[] => [
        [r, r, z],
        [-r, r, z],
        [-r, -r, z],
        [r, -r, z],
      ];
      concrete.block([0, 0, -deep], [across, across, deep - slope], cast, [2, 2, 3], '-z+z');
      // its top edges struck off, as they are so that they do not break
      const [low, high] = [ring(w, -slope), ring(w - slope, 0)];
      for (let k = 0; k < 4; k++) concrete.face([low[k], low[(k + 1) % 4], high[(k + 1) % 4], high[k]], cast);
      concrete.sheet([slope - w, slope - w, 0], [across - 2 * slope, 0, 0], [0, across - 2 * slope, 0], 3, 3, cast);
    });
  }
}
