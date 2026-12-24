/**
 * The ground's colour, as pictures: the island seen from straight above, painted from what each of its triangles is made of, how steep and how
 * high it lies, how wet it is, and what stands over it.
 *
 * Drawn a flat colour a surface, the land was a patchwork: grass met sand along the sides of its triangles, and that edge was the first thing
 * seen of it. Here the squares' colours are blurred into one another and read back through a little noise, so that one kind of ground runs into
 * the next raggedly, as it does. The open country is what grows on it (`growth.ts`): grass, straw, heath and bracken in beds of their own, each of its
 * own colour to its edge. Over that go dry and lush patches the size of a field, lusher in a hollow and worn to the earth on a steep; gravel below
 * the cliffs and along the rivers; tufts; a grain a texel across; a dark wet edge round the water; the brown floor of a wood; and a ring at the foot of
 * each tree.
 *
 * The renderer wears a texture by where in the world a thing is, folding it every `span`, and a texture is at most 1,024 across, so the island is
 * four of them, a quarter each, a texel three-quarters of a metre. Each carries `border` texels past its own edges, so that at the line between two
 * of them, and in the smaller pictures the distance is drawn from, both have the same ground. The picture is a colour about mid-grey, doubled and
 * multiplied by its group's own, and so each quarter's group is painted half the brightest there is in it. Its fourth channel is how shut in a place
 * is, by the trees over it and by the hollow it lies in: less of the sky's light gets there, and what falls from the trees stays.
 *
 * Beside them goes one picture more, of what each place is made of (`KINDS`), by which `matter/land.ts` knows which close detail to lay there. Stone
 * is painted here in its own colour, by where it is, and under snow is the stone that lies there; the snow itself is that shader's own to colour.
 *
 * It is the thing without its picture: arrays, worked out from the island and nothing else, with no chance in it. `toImages` is the browser's part.
 */
import { GROWTHS, growthOf, type Growth, type GrowthKind } from './growth';
import { boxBlur, chamfer } from './heightfield';
import { SURFACE, TREE_STRIDE, type Island } from './island';
import { hash01, inTile, noiseTile } from './noise';
import type { Waters } from './water';

type Rgb = [number, number, number];

/** A colour written as it is seen, in the linear light the renderer lights. */
const seen = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => (c / 255) ** 2.2) as Rgb;

/**
 * What each kind of ground is, in full light and before anything is done to it. They are the colours of the things
 * themselves and not of how they look in the sun, and are darker and greyer than they are remembered: grass gives back a
 * twelfth of the light that falls on it, and dry sand a half.
 */
export const GROUND: Readonly<Record<number, Rgb>> = {
  [SURFACE.none]: seen(0xa3936a),
  [SURFACE.sand]: seen(0xb3a080),
  [SURFACE.grass]: seen(0x50553a),
  [SURFACE.meadow]: seen(0x5f6246),
  [SURFACE.forest]: seen(0x3f4130),
  [SURFACE.gully]: seen(0x484c34),
  // the stone itself, which is another colour by where it is (`STONE`): of what the snow lies on as well, since snow is the shader's own (`matter/land.ts`)
  [SURFACE.rock]: seen(0x6d675d),
  [SURFACE.snow]: seen(0x6d675d),
  [SURFACE.dirt]: seen(0x685a47),
};

/** What grows in the open, each as it looks from over it. They are a good half as light again each from the next, or a hillside of them is one lawn. */
export const GROWN: Readonly<Record<GrowthKind, Rgb>> = {
  green: seen(0x4c5436),
  straw: seen(0x6d6b4b),
  heath: seen(0x433d34),
  bracken: seen(0x574a37),
};

/** Stone by where it is: pale and cold on the heights, brown and dark where the sea throws, and grey green with lichen where a little of it stands out of the grass. */
export const STONE = { high: seen(0x6e6f71), sea: seen(0x5f574c), knoll: seen(0x626356) };

/**
 * The bed of the water, painted as it looks from over it and not as it is: its own sand or silt, `pale` of the way to as bright as
 * it is dry, where the water is thin, and darker with every metre, by `falls` of them for the sea's to lose two thirds and half as many
 * for fresh water's, until it is the colour the water over it comes to. The renderer smooths the edges of things before it draws
 * the water, by mixing in what is behind them, so a bright bed is a bright line round everything seen against the deep. The sea's is
 * drawn down to `depth`, and under that a flat floor in its colour.
 */
export const BED = {
  sea: seen(0x1f6076),
  fresh: seen(0x2b322a),
  silt: seen(0x6e6248),
  /** What a river has carried down and dropped where it meets the sea, a bar of it `reach` metres from where its water is the sea's, the end of the channel with it, as if the water over it were so much of what it is, and `over` as much again as bright where that is deep. */
  bar: { colour: seen(0x978a6c), reach: 40, shoaled: 0.25, over: 0.9 },
  pale: 0.85,
  falls: 5,
  depth: 13,
};

/** The pictures: how many texels a side, and how many of those lie past the quarter's own edge on every side. */
export const GROUND_MAP = { side: 1024, border: 8 } as const;

/**
 * What a place may be of, as `GroundMap.kinds` has it: a share of each of these in its four bytes, and what is left over is snow. They are
 * shares and not the number of a kind, since numbers do not blend: when they were one number, rock at one and sand at nought, half way between
 * the two was grass, and every cliff had a lime green foot and every snow field a fringe of blades.
 */
export const KINDS = { green: 0, earth: 1, sand: 2, stone: 3 } as const;
const SNOW = 4;

/** How much of each a surface is. Anything that grows is green, and what it grows in is said by its colour. */
const MADE_OF: Readonly<Record<number, number>> = {
  [SURFACE.none]: KINDS.sand,
  [SURFACE.sand]: KINDS.sand,
  [SURFACE.grass]: KINDS.green,
  [SURFACE.meadow]: KINDS.green,
  [SURFACE.forest]: KINDS.green,
  [SURFACE.gully]: KINDS.green,
  [SURFACE.rock]: KINDS.stone,
  [SURFACE.snow]: SNOW,
  [SURFACE.dirt]: KINDS.earth,
};

/** How it is painted, lengths in metres. */
const PAINT = {
  /** How far the open country is the colour of what grows on it, and what grows under trees and in a gully, which is less of it and darker. */
  grown: { open: 1, shut: 0.6 },
  /**
   * Fields that are drier or lusher than the rest: how far across, and what the driest does to each colour over the lushest. None on the
   * heights. And in a hollow, where the wet gathers, how much of each colour goes, which on a crest comes back.
   */
  field: {
    across: 95,
    least: [0.82, 0.9, 0.84] as Rgb,
    more: [0.36, 0.2, 0.26] as Rgb,
    below: 95,
    hollow: [0.36, 0.16, 0.34] as Rgb,
  },
  /** What is steep is worn: from the first of these slopes, rise over run, to the second, the grass gives way to the earth it stands in. */
  worn: { from: 0.42, to: 0.85, most: 0.75 },
  /** Wet from this far over the water to as far, and how much of its colour that takes. */
  wet: { from: 1.1, to: 0.15, takes: [0.42, 0.44, 0.46] as Rgb },
  /** Stone is as the heights have it between these two, over the sea; it is the sea's below the third, so many squares off; and is a knoll's where less than so much of so many squares about is stone. */
  stone: { high: [55, 105], low: 46, near: 14, knoll: { round: 9, most: 0.5 } },
  /** What a cliff lets fall: from what slope, how many squares down from it, and on how gentle a slope it comes to rest. */
  scree: { from: 0.95, steps: 14, rests: 0.75, each: 0.16 },
  /** The edge of fresh water: gravel in some reaches, more on the inside of a bend, and grass to the water's edge in the rest, which is so many metres to a wave of it; and the band of wet gravel all along, so far over the water. */
  bank: { across: 34, wet: 0.5 },
  /** How far the edge between two kinds of ground wanders. */
  wander: 7,
  /** How far, in squares, the edge between two growths is broken up besides. */
  ragged: 2.2,
  /**
   * The shade under a tree: how far out from its foot, for how wide its crown is, how much of the light it takes where it is all of it, and how much of
   * all of it one tree is. What falls from trees lies where there is a wood of them: by how much of the land is under crowns, so many squares of the shade's about
   * and twice over, from this much of it to this. One tree has grass to its foot.
   */
  shade: { reach: 0.95, takes: 0.5, cell: 1.5, each: 0.7, floor: { round: 3, from: 0.3, to: 0.75 } },
  /** The floor of a wood, brown and dark with what falls on it: how far it is the colour of the ground. */
  floor: 0.4,
  /** The ring at each tree's foot where the grass is worn: how far out for a tree of a scale of one, how much of the light it takes, and how much of a wood's floor it is. */
  foot: { reach: 0.8, takes: 0.4, shut: 0.4 },
  /** Where feet have been: whole to this share of how far out it goes, and how ragged the edge of it is, in metres. */
  trodden: { whole: 0.6, ragged: 1.6 },
  /** How shut in a place is by the land itself, by how far it lies under the mean of the squares this many round it, and by how many metres of that is all. */
  hollow: [
    { round: 2, deep: 1.7, dark: 0.3 },
    { round: 9, deep: 7, dark: 0.34 },
  ],
};
/** What falls under trees and lies there. */
const LITTER = seen(0x453a2c);
/** What is under the grass, and what a river leaves at its edge. */
const SOIL = seen(0x6b5b49);
const SHINGLE = seen(0x77715f);
const WASHED = seen(0x3f3c33);

/** What stands on the land and marks it, which the picture is told and does not know. */
export interface Marks {
  /** How far from its axis a tree of each kind reaches, at a size of one, in the order the island's trees name their kinds by. */
  crowns?: readonly number[];
  /** Places feet have worn to the earth, each so far out from its middle. */
  trodden?: readonly Place[];
  /** Places that are plain grass about so far out, whatever else would have grown there, for what is to be seen lying on them. */
  grazed?: readonly Place[];
}
interface Place {
  readonly x: number;
  readonly y: number;
  readonly reach: number;
}
/** How wide a crown is said to be that nothing is told of. */
const CROWN = 4.6;

/**
 * The fourth byte of a place that is not shut in at all, and how much less it is where one is altogether. It never comes near to nought: some
 * browsers multiply a picture's colour by its fourth channel and divide it out again on its way to the GPU, whatever they are asked, and
 * at nought that leaves black.
 */
export const OPEN = 255,
  SHUT = 127;

/** A quarter's picture: four bytes a texel, and what its group is painted. */
export interface GroundLayer {
  data: Uint8ClampedArray<ArrayBuffer>;
  albedo: Rgb;
}

export interface GroundMap {
  /** The quarters: south-west, south-east, north-west and north-east. */
  layers: GroundLayer[];
  /** How many metres of the world a picture covers before it comes round again. */
  span: number;
  /** What the whole island is made of, in one picture as large as a quarter's, of `KINDS`, and how many metres of the world that covers. */
  kinds: Uint8ClampedArray<ArrayBuffer>;
  across: number;
  /** What grows on it. */
  growth: Growth;
}

/** Which quarter of the island a place is in, 0 to 3, as `GroundMap.layers` has them. */
export function quarterOf(bounds: Island['bounds'], x: number, y: number): number {
  return (x >= (bounds.minX + bounds.maxX) / 2 ? 1 : 0) + (y >= (bounds.minY + bounds.maxY) / 2 ? 2 : 0);
}

const smooth = (from: number, to: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

/** What each square is: its colour in three grids, softened over the squares beside it; what it is made of in four; how shut in it is by the land round it; and what grows there. */
interface Squares {
  colour: [Float32Array, Float32Array, Float32Array];
  /** The same before it was softened, by which one growth stops where the next begins, and how much of each square is grown. */
  plain: [Float32Array, Float32Array, Float32Array];
  grown: Float32Array;
  made: [Float32Array, Float32Array, Float32Array, Float32Array];
  hollow: Float32Array;
  growth: Growth;
  /** Which of these it is, or nothing; and how high the fresh water stands that one at the edge of it is by. */
  kind: Uint8Array;
  brim: Float32Array;
  /** How far each is from fresh water. */
  fresh: Float32Array;
}
/** A square whose bed lies too deep, and all round it, for anything but the deep's own colour to be seen; one as deep beside one that is not; and one at the edge of fresh water. */
const [DEEP, SHELVES, EDGE] = [1, 3, 2];

function squaresOf(
  island: Island,
  waters: Pick<Waters, 'surfaceAt'>,
  wide: Float32Array,
  fine: Float32Array,
  grazed: readonly Place[],
): Squares {
  const { terrain, surface, seaLevel } = island;
  const { cols, cell, originX, originY, heights } = terrain;
  const n = cols - 1;
  const grid = () => new Float32Array(n * n);
  const colour: Squares['colour'] = [grid(), grid(), grid()];
  const made: Squares['made'] = [grid(), grid(), grid(), grid()];
  const middle = grid();
  const level = grid();
  const slopes = grid();
  /** How far each is from fresh water; how much of what is about it is sea, stone and fresh water; and what has come down on it from the cliffs. */
  const fresh = grid();
  const [salt, stony, watery] = [grid(), grid(), grid()];
  const kind = new Uint8Array(n * n);
  const brim = grid();
  const { field, worn, wet, stone, bank, grown } = PAINT;
  for (let j = 0, q = 0; j < n; j++)
    for (let i = 0; i < n; i++, q++) {
      const k = j * cols + i;
      const [h00, h10, h01, h11] = [heights[k], heights[k + 1], heights[k + cols], heights[k + cols + 1]];
      middle[q] = (h00 + h10 + h01 + h11) / 4;
      slopes[q] = Math.hypot(h10 + h11 - h00 - h01, h01 + h11 - h00 - h10) / (2 * cell);
      level[q] = waters.surfaceAt(originX + (i + 0.5) * cell, originY + (j + 0.5) * cell);
      const sweet = level[q] > seaLevel;
      fresh[q] = sweet ? 0 : FELT;
      watery[q] = sweet ? 1 : 0;
      salt[q] = !sweet && middle[q] < seaLevel ? 1 : 0;
      const of = surface[2 * q];
      stony[q] = of === SURFACE.rock || of === SURFACE.snow ? 1 : 0;
    }
  chamfer(fresh, n, n, cell);
  const room = grid();
  boxBlur(salt, room, n, n, stone.near, 1);
  boxBlur(stony, room, n, n, stone.knoll.round, 1);
  boxBlur(watery, room, n, n, 5, 1);
  const hollow = hollowsOf(middle, n);
  const growth = growthOf(island, fresh, hollow, slopes, wide, fine);
  for (const { x, y, reach } of grazed) {
    const [left, foot] = [Math.floor((x - reach - originX) / cell), Math.floor((y - reach - originY) / cell)];
    const across = Math.ceil((2 * reach) / cell) + 1;
    for (let j = Math.max(0, foot); j < Math.min(n, foot + across); j++)
      for (let i = Math.max(0, left); i < Math.min(n, left + across); i++) {
        const [sx, sy] = [originX + (i + 0.5) * cell, originY + (j + 0.5) * cell];
        const kept = smooth(0.55, 0.8, Math.hypot(sx - x, sy - y) / reach + 0.2 * fine[inTile(sx, sy, 0.3)]);
        for (const kind of GROWTHS) growth.of[kind][j * n + i] *= kept;
        growth.of.green[j * n + i] += 1 - kept;
        growth.scrub[j * n + i] *= kept;
      }
  }
  const { green: grass, straw, heath, bracken } = growth.of;
  const fallen = fallenOf(terrain, slopes, grid());
  const c: Rgb = [0, 0, 0];
  /** What is being painted, `share` of the way to `to`. */
  const toward = (to: Rgb, share: number) => {
    for (let m = 0; m < 3; m++) c[m] += (to[m] - c[m]) * share;
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const q = j * n + i;
      const z = middle[q] - seaLevel;
      const own = level[q];
      const under = own - middle[q];
      if (under > BED.depth && own === seaLevel) {
        kind[q] = DEEP;
        for (let m = 0; m < 3; m++) colour[m][q] = BED.sea[m];
        made[KINDS.sand][q] = 1;
        continue;
      }
      const one = surface[2 * q];
      const other = surface[2 * q + 1];
      for (let m = 0; m < 3; m++) c[m] = (GROUND[one][m] + GROUND[other][m]) / 2;
      let snowy = 0;
      if (MADE_OF[one] !== SNOW) made[MADE_OF[one]][q] += 0.5;
      else snowy += 0.5;
      if (MADE_OF[other] !== SNOW) made[MADE_OF[other]][q] += 0.5;
      else snowy += 0.5;
      const x = originX + (i + 0.5) * cell;
      const y = originY + (j + 0.5) * cell;
      const rocky = made[KINDS.stone][q] + snowy;
      if (rocky > 0) {
        // the heights' stone, the sea's and a knoll's, each as far as it is where that one is found
        const high = smooth(stone.high[0], stone.high[1], z);
        const low = smooth(0.02, 0.22, salt[q]) * smooth(stone.low, stone.low - 18, z);
        const knoll = smooth(stone.knoll.most, 0.1, stony[q]) * (1 - high) * (1 - low);
        toward(STONE.high, high * rocky);
        toward(STONE.sea, low * rocky);
        toward(STONE.knoll, knoll * 0.8 * rocky);
      }
      const green = made[KINDS.green][q];
      if (z > 1 && green > 0) {
        const shut = one === SURFACE.forest || one === SURFACE.gully ? grown.shut : grown.open;
        const [g, s, h, b] = [grass[q], straw[q], heath[q], bracken[q]];
        for (let m = 0; m < 3; m++) {
          const all = g * GROWN.green[m] + s * GROWN.straw[m] + h * GROWN.heath[m] + b * GROWN.bracken[m];
          c[m] += (all - c[m]) * shut * green;
        }
        const dry = 0.5 + 0.5 * wide[inTile(-y, x + 300, (field.across * 8) / 256)];
        const lush = Math.max(-0.6, hollow[q]);
        if (z < field.below)
          for (let m = 0; m < 3; m++)
            c[m] *= 1 + ((field.least[m] + field.more[m] * dry) * (1 - field.hollow[m] * lush) - 1) * green;
        // the steeper it is and the more it stands proud, the less has held on it
        const off =
          worn.most *
          green *
          smooth(
            worn.from,
            worn.to,
            slopes[q] + 0.3 * wide[inTile(y, -x, (17 * 8) / 256)] + 0.12 * (dry - 0.5) - 0.2 * hollow[q],
          );
        made[KINDS.green][q] -= off;
        made[KINDS.earth][q] += off;
        toward(SOIL, off * 0.6);
      }
      // what has come down off a cliff, thick at its foot and strewn below that
      if (fallen[q] > 0 && z > 1) {
        const lies = Math.min(1, fallen[q]) * smooth(0.02, 0.4, fallen[q] + 0.5 * fine[inTile(x, y, 1.3)]);
        const left = 1 - made[KINDS.stone][q] - snowy;
        for (const k of [KINDS.green, KINDS.sand]) {
          made[KINDS.earth][q] += made[k][q] * lies;
          made[k][q] *= 1 - lies;
        }
        toward(GROUND[SURFACE.rock], lies * left * 0.8);
      }
      // the edge of fresh water: a bar of gravel on the inside of a bend, and here and there besides, and grass to the water where there is none
      if (fresh[q] < 2.2 * cell) {
        kind[q] = EDGE;
        for (let dj = -2; dj <= 2; dj++)
          for (let di = -2; di <= 2; di++)
            if (i + di >= 0 && i + di < n && j + dj >= 0 && j + dj < n)
              brim[q] = Math.max(brim[q], level[q + dj * n + di]);
        const sandy = made[KINDS.sand][q];
        const lies =
          under > 0
            ? 1
            : smooth(0.35, 0.65, 0.42 + 0.9 * wide[inTile(x, y, (bank.across * 8) / 256)] + 1.6 * (watery[q] - 0.3));
        toward(SHINGLE, sandy * lies);
        toward(GROWN.green, sandy * (1 - lies) * 0.85);
        made[KINDS.sand][q] -= sandy;
        made[KINDS.earth][q] += sandy * lies;
        made[KINDS.green][q] += sandy * (1 - lies);
      }
      const soaked = 1 - smooth(wet.to, wet.from, z);
      for (let m = 0; m < 3; m++) colour[m][q] = c[m] * (1 - wet.takes[m] * soaked);
      if (under > 0) {
        const sweet = own > seaLevel;
        // the bar at a river's mouth, over the last of its channel and the first of the sea
        const bar = sweet
          ? smooth(1.4, 0.5, own - seaLevel)
          : smooth(BED.bar.reach, BED.bar.reach / 2, fresh[q] + 14 * fine[inTile(x, y, 2.1)]);
        const deep = under * (1 - (1 - BED.bar.shoaled) * bar);
        const lit = 1 + BED.bar.over * smooth(1, 4, under);
        const left = Math.exp(-deep / (sweet ? BED.falls / 2 : BED.falls));
        for (let m = 0; m < 3; m++) {
          const bed = sweet ? BED.silt[m] : c[m];
          const pale = (bed + (BED.bar.colour[m] * lit - bed) * bar) * BED.pale;
          colour[m][q] = pale * left + (sweet ? BED.fresh[m] : BED.sea[m]) * (1 - left);
        }
      }
    }
  const plain = colour.map((channel) => channel.slice()) as Squares['plain'];
  // under the water what grows runs out into the sand, and has no edge
  const all = made[KINDS.green].map((green, q) => (middle[q] < level[q] ? 0 : green));
  for (const channel of [...colour, ...made]) boxBlur(channel, room, n, n, 1, 1);
  // only where what is round it is as deep is there nothing to be told of it
  for (let q = n; q < kind.length - n; q++)
    if (kind[q] === DEEP && !(kind[q + 1] & 1 && kind[q + n] & 1 && kind[q - 1] & 1 && kind[q - n] & 1))
      kind[q] = SHELVES;
  return { colour, plain, grown: all, made, hollow, growth, kind, brim, fresh };
}

/** How far off fresh water is felt by what grows, in metres. */
const FELT = 60;

/**
 * What has come down off the cliffs, one being as much as covers a square: every steep square lets some of it down the way the land falls, and
 * it is left all along where the land is gentle enough to hold it, most of it soon. `slopes` are the squares', and it is put into `out`.
 */
function fallenOf({ cols, heights: h }: Island['terrain'], slopes: Float32Array, out: Float32Array): Float32Array {
  const n = cols - 1;
  const { from, steps, rests, each } = PAINT.scree;
  for (let q = 0; q < n * n; q++) {
    if (slopes[q] < from) continue;
    let i = q % n;
    let j = (q / n) | 0;
    let left = each;
    for (let step = 0; step < steps && left > 0.01; step++) {
      const k = j * cols + i;
      const gx = h[k + 1] + h[k + cols + 1] - h[k] - h[k + cols];
      const gy = h[k + cols] + h[k + cols + 1] - h[k] - h[k + 1];
      if (Math.abs(gx) > Math.abs(gy) * 0.4) i -= Math.sign(gx);
      if (Math.abs(gy) > Math.abs(gx) * 0.4) j -= Math.sign(gy);
      if (i < 0 || j < 0 || i >= n || j >= n) break;
      const at = j * n + i;
      if (slopes[at] > rests) continue;
      out[at] += left;
      left *= 0.55 + 0.4 * slopes[at];
    }
  }
  return out;
}

/** How far each square lies in a hollow of the land, 0 to 1, and less than nothing for how far it stands out of it, to -1: `middle` is their heights, `n` a side. */
function hollowsOf(middle: Float32Array, n: number): Float32Array {
  const out = new Float32Array(n * n);
  const round = new Float32Array(n * n);
  const room = new Float32Array(n * n);
  const most = PAINT.hollow.reduce((sum, h) => sum + h.dark, 0);
  for (const { round: reach, deep, dark } of PAINT.hollow) {
    round.set(middle);
    boxBlur(round, room, n, n, reach, 2);
    for (let q = 0; q < out.length; q++)
      out[q] += Math.min(1, Math.max(-1, (round[q] - middle[q]) / deep)) * (dark / most);
  }
  return out;
}

/** How deep in the shade of the trees the ground lies, 0 to 1, on a grid of its own over the island, and how much of a wood's floor it is. */
function treeShade(island: Island, across: number, crowns: readonly number[]) {
  const { bounds, trees, treeCount } = island;
  const { reach, cell, each, floor } = PAINT.shade;
  const side = Math.round(across / cell);
  const [shade, wood] = [new Float32Array(side * side), new Float32Array(side * side)];
  const rough = side >> 1;
  const cover = new Float32Array(rough * rough);
  for (let t = 0; t < treeCount; t++) {
    const o = t * TREE_STRIDE;
    const crown = (crowns[trees[o]] ?? CROWN) * trees[o + 5];
    const r = Math.max(1.4, (reach * crown) / cell);
    const ci = (trees[o + 1] - bounds.minX) / cell - 0.5;
    const cj = (trees[o + 2] - bounds.minY) / cell - 0.5;
    for (let j = Math.max(0, Math.ceil(cj - r)); j <= Math.min(side - 1, cj + r); j++)
      for (let i = Math.max(0, Math.ceil(ci - r)); i <= Math.min(side - 1, ci + r); i++) {
        const k = 1 - Math.hypot(i - ci, j - cj) / r;
        if (k > 0) shade[j * side + i] += k;
      }
    const at = (v: number) => Math.min(rough - 1, Math.max(0, v >> 1));
    cover[at(cj) * rough + at(ci)] += (Math.PI * crown * crown) / (4 * cell * cell);
  }
  boxBlur(cover, new Float32Array(cover.length), rough, rough, floor.round, 2);
  for (let j = 0, o = 0; j < side; j++)
    for (let i = 0; i < side; i++, o++) {
      shade[o] = Math.min(1, each * shade[o]);
      const all = cover[Math.min(rough - 1, j >> 1) * rough + Math.min(rough - 1, i >> 1)];
      if (all > floor.from) wood[o] = smooth(floor.from, floor.to, all) * (0.55 + 0.45 * shade[o]);
    }
  return { shade, wood, side };
}

/** The ground of `island` under `waters`, painted, which is done once, at boot. */
export function groundMap(
  island: Island,
  waters: Pick<Waters, 'surfaceAt'>,
  { crowns = [], trodden = [], grazed = [] }: Marks = {},
): GroundMap {
  const { terrain, bounds, trees, treeCount } = island;
  const { cell, originX, originY } = terrain;
  const n = terrain.cols - 1;
  const [wide, fine] = [noiseTile(41, 8, 3), noiseTile(43, 16, 4)];
  const { colour, plain, grown, made, hollow, growth, kind, brim, fresh } = squaresOf(
    island,
    waters,
    wide,
    fine,
    grazed,
  );
  const [red, green, blue] = colour;
  const [red0, green0, blue0] = plain;
  const grows = made[KINDS.green];
  const across = bounds.maxX - bounds.minX;
  const { side, border } = GROUND_MAP;
  const half = across / 2;
  const span = (half * side) / (side - 2 * border);
  const texel = span / side;
  const shade = treeShade(island, across, crowns);
  // how far off and which way: one tile read twice, a good way apart, which is as good as two
  const away = noiseTile(5, 10, 3);
  const APART = 0x5b75;
  const { takes, cell: shadeCell } = PAINT.shade;
  const { shade: dim, wood } = shade;
  const { floor, foot, wander, ragged, bank } = PAINT;

  /** For each texel of a row or a column of a quarter that starts at `from`, where in the world its middle is. */
  const places = (from: number) =>
    Float64Array.from({ length: side }, (_, t) => {
      const w = (t + 0.5) * texel;
      return w + Math.ceil((from - border * texel - w) / span) * span;
    });

  /** Where along a tile of noise each of those is, for each of the sizes it is read at: worked out here and not in the loop, it is a quarter of that. */
  const READ = [0.76, 1.1, 2.9, 0.41];
  const alongs = (at: Float64Array) => READ.map((size) => Int32Array.from(at, (w) => inTile(w, 0, size)));

  const layers: GroundLayer[] = [];
  const painted = new Float32Array(side * side * 3);
  for (let quarter = 0; quarter < 4; quarter++) {
    const fromX = bounds.minX + (quarter & 1) * half;
    const fromY = bounds.minY + (quarter >> 1) * half;
    const xs = places(fromX);
    const ys = places(fromY);
    const [xNear, xTuft, xWide, xEdge] = alongs(xs);
    const [yNear, yTuft, yWide, yEdge] = alongs(ys);
    const data = new Uint8ClampedArray(side * side * 4);
    for (let tj = 0, o = 0; tj < side; tj++) {
      const y = ys[tj];
      const [nears, tufts, wides, edges] = [yNear[tj] << 8, yTuft[tj] << 8, yWide[tj] << 8, yEdge[tj] << 8];
      const sy = (y - bounds.minY) / shadeCell - 0.5;
      const sj = Math.min(shade.side - 2, Math.max(0, sy | 0));
      const sv = Math.min(1, Math.max(0, sy - sj));
      const grains = Math.floor(y / texel + 0.25);
      for (let ti = 0; ti < side; ti++, o++) {
        const x = xs[ti];
        const near = nears | xNear[ti];
        // where its colour is read from, a little way off, so the edge between two kinds of ground wanders
        const gx = (x + wander * away[near] - originX) / cell - 0.5;
        const gy = (y + wander * away[(near + APART) & 0xffff] - originY) / cell - 0.5;
        const i = Math.min(n - 2, Math.max(0, gx | 0));
        const j = Math.min(n - 2, Math.max(0, gy | 0));
        const u = Math.min(1, Math.max(0, gx - i));
        const v = Math.min(1, Math.max(0, gy - j));
        const q = j * n + i;
        if (kind[q] === DEEP) {
          for (let m = 0; m < 3; m++) painted[3 * o + m] = BED.sea[m];
          data[4 * o + 3] = OPEN;
          continue;
        }
        const a = (1 - u) * (1 - v);
        const b = u * (1 - v);
        const c = (1 - u) * v;
        const d = u * v;
        // the shade under the trees, read the same way off its own finer grid
        const sx = (x - bounds.minX) / shadeCell - 0.5;
        const si = Math.min(shade.side - 2, Math.max(0, sx | 0));
        const su = Math.min(1, Math.max(0, sx - si));
        const s = sj * shade.side + si;
        const e = (1 - su) * (1 - sv);
        const f = su * (1 - sv);
        const g0 = (1 - su) * sv;
        const h = su * sv;
        const t = s + shade.side;
        const under = dim[s] * e + dim[s + 1] * f + dim[t] * g0 + dim[t + 1] * h;
        const fallen = wood[s] * e + wood[s + 1] * f + wood[t] * g0 + wood[t + 1] * h;
        const sunk = hollow[q] * a + hollow[q + 1] * b + hollow[q + n] * c + hollow[q + n + 1] * d;
        // tufts a metre or two across, and a grain of a texel by where it is in the world, the same in both of two quarters
        const tuft = fine[near] + 0.6 * wide[tufts | xTuft[ti]];
        const grain = hash01(Math.floor(x / texel + 0.25), grains, 7) - 0.5;
        const lit =
          (1 + 0.4 * wide[wides | xWide[ti]] + 0.46 * tuft + 0.16 * grain) * (1 - takes * under) * (1 - 0.3 * sunk);
        const litter =
          fallen > 0
            ? floor *
              smooth(0.1, 0.8, fallen + 0.35 * tuft) *
              (grows[q] * a + grows[q + 1] * b + grows[q + n] * c + grows[q + n + 1] * d)
            : 0;
        let r = red[q] * a + red[q + 1] * b + red[q + n] * c + red[q + n + 1] * d;
        let g = green[q] * a + green[q + 1] * b + green[q + n] * c + green[q + n + 1] * d;
        let bl = blue[q] * a + blue[q + 1] * b + blue[q + n] * c + blue[q + n + 1] * d;
        // one growth stops where the next begins, along an edge as ragged as a plant is wide
        const shift = edges | xEdge[ti];
        const own =
          q + (u + ragged * fine[shift] > 0.5 ? 1 : 0) + (v + ragged * fine[(shift + APART) & 0xffff] > 0.5 ? n : 0);
        const crisp = 0.9 * grown[own];
        if (crisp > 0) {
          r += (red0[own] - r) * crisp;
          g += (green0[own] - g) * crisp;
          bl += (blue0[own] - bl) * crisp;
        }
        painted[3 * o] = (r + (LITTER[0] - r) * litter) * lit;
        painted[3 * o + 1] = (g + (LITTER[1] - g) * litter) * lit;
        painted[3 * o + 2] = (bl + (LITTER[2] - bl) * litter) * lit;
        data[4 * o + 3] = OPEN - SHUT * (1 - (1 - 0.92 * fallen) * (1 - 0.6 * Math.max(0, sunk)));
      }
    }
    // the ring at the foot of each tree that stands in this quarter or in the border round it, ragged, by the same grain
    for (let t = 0; t < treeCount; t++) {
      const k = t * TREE_STRIDE;
      const x = trees[k + 1];
      const y = trees[k + 2];
      const r = foot.reach * trees[k + 5];
      const [dx, dy, reach] = [x - fromX, y - fromY, half + border * texel];
      if (dx < -border * texel || dy < -border * texel || dx > reach || dy > reach) continue;
      const [cx, cy, wide] = [Math.floor(x / texel), Math.floor(y / texel), Math.ceil(r / texel)];
      for (let j = cy - wide; j <= cy + wide; j++)
        for (let i = cx - wide; i <= cx + wide; i++) {
          const out = Math.hypot((i + 0.5) * texel - x, (j + 0.5) * texel - y);
          const worn = smooth(1.25, 0.55, out / r + 0.5 * (hash01(i, j, 11) - 0.5));
          if (worn <= 0) continue;
          const o = (((j % side) + side) % side) * side + (((i % side) + side) % side);
          for (let m = 0; m < 3; m++) painted[3 * o + m] *= 1 - foot.takes * worn;
          data[4 * o + 3] = Math.min(data[4 * o + 3], OPEN - SHUT * foot.shut * worn);
        }
    }
    /** Every texel of this quarter whose middle is within `reach` of a place both ways: which it is, and where. */
    const about = (x: number, y: number, reach: number, each: (o: number, tx: number, ty: number) => void) => {
      const past = border * texel;
      const [i0, i1] = [Math.max(x - reach, fromX - past), Math.min(x + reach, fromX + half + past)];
      const [j0, j1] = [Math.max(y - reach, fromY - past), Math.min(y + reach, fromY + half + past)];
      for (let j = Math.ceil(j0 / texel - 0.5); (j + 0.5) * texel < j1; j++)
        for (let i = Math.ceil(i0 / texel - 0.5); (i + 0.5) * texel < i1; i++)
          each(
            (((j % side) + side) % side) * side + (((i % side) + side) % side),
            (i + 0.5) * texel,
            (j + 0.5) * texel,
          );
    };
    const to = (o: number, colour: Rgb, share: number) => {
      for (let m = 0; m < 3; m++) painted[3 * o + m] += (colour[m] - painted[3 * o + m]) * share;
    };
    // the gravel along the edge of a river and a lake, dark with their water, by how high each texel of it stands and not each square
    for (let q = 0; q < kind.length; q++) {
      if (kind[q] !== EDGE) continue;
      about(originX + ((q % n) + 0.5) * cell, originY + (((q / n) | 0) + 0.5) * cell, cell / 2, (o, x, y) => {
        const over = terrain.heightAt(x, y) - brim[q] + 0.8 * fine[inTile(x, y, 0.4)];
        // and only as far from it as a river is wide, or on the flat it would go on to the edge of the squares that are asked
        const near = 1 - fresh[q] / (2.2 * cell);
        to(o, WASHED, 0.6 * smooth(bank.wet, 0.1, over) * smooth(-0.9, -0.2, over) * smooth(0, 0.5, near));
      });
    }
    for (const { x, y, reach } of trodden)
      about(x, y, reach, (o, tx, ty) => {
        const worn = footworn(reach, Math.hypot(tx - x, ty - y), fine[inTile(tx, ty, 0.3)]);
        const own = 1 + 0.5 * fine[inTile(tx, ty, 0.5)];
        to(o, GROUND[SURFACE.dirt].map((v) => v * own) as Rgb, worn);
      });
    const most: Rgb = [0, 0, 0];
    for (let o = 0; o < painted.length; o++) if (painted[o] > most[o % 3]) most[o % 3] = painted[o];
    // half the brightest there is, which the renderer doubles; and never more than a surface can give back
    const albedo = most.map((m) => Math.min(1, m) / 2) as Rgb;
    const scale = albedo.map((m) => 255 / (2 * m));
    for (let o = 0; o < side * side; o++) for (let k = 0; k < 3; k++) data[4 * o + k] = painted[3 * o + k] * scale[k];
    layers.push({ data, albedo });
  }

  // what it is all made of, folded as the quarters are but over the whole of it, its edges wandering with theirs
  const kinds = new Uint8ClampedArray(side * side * 4);
  const step = across / side;
  for (let tj = 0; tj < side; tj++)
    for (let ti = 0; ti < side; ti++) {
      const x = bounds.minX + (ti + 0.5) * step;
      const y = bounds.minY + (tj + 0.5) * step;
      const near = inTile(x, y, 0.76);
      const gx = (x + wander * away[near] - originX) / cell - 0.5;
      const gy = (y + wander * away[(near + APART) & 0xffff] - originY) / cell - 0.5;
      const i = Math.min(n - 2, Math.max(0, gx | 0));
      const j = Math.min(n - 2, Math.max(0, gy | 0));
      const u = Math.min(1, Math.max(0, gx - i));
      const v = Math.min(1, Math.max(0, gy - j));
      const q = j * n + i;
      const o = 4 * (fold(y / across) * side + fold(x / across));
      for (let m = 0; m < 4; m++) {
        const k = made[m];
        kinds[o + m] = 255 * ((k[q] * (1 - u) + k[q + 1] * u) * (1 - v) + (k[q + n] * (1 - u) + k[q + n + 1] * u) * v);
      }
    }
  for (const { x, y, reach } of trodden)
    for (let ty = y - reach; ty < y + reach; ty += step)
      for (let tx = x - reach; tx < x + reach; tx += step) {
        const worn = footworn(reach, Math.hypot(tx - x, ty - y), fine[inTile(tx, ty, 0.3)]);
        const o = 4 * (fold(ty / across) * side + fold(tx / across));
        for (let m = 0; m < 4; m++) kinds[o + m] += ((m === KINDS.earth ? 255 : 0) - kinds[o + m]) * worn;
      }
  return { layers, span, kinds, across, growth };
}

/** How far a place `out` metres from the middle of where feet go, as far as `reach`, is worn to the earth, its edge moved about by `ragged`, −1 to 1. */
const footworn = (reach: number, out: number, ragged: number): number =>
  smooth(reach, PAINT.trodden.whole * reach, out + PAINT.trodden.ragged * ragged);

/** Which texel of a picture that comes round again every one a place so far along it is in. */
const fold = (w: number) => Math.floor((w - Math.floor(w)) * GROUND_MAP.side);

/** The pictures as the renderer takes them: numbers and not colours, so nothing is folded in or corrected on the way. */
export function toImages({ layers }: GroundMap): Promise<ImageBitmap[]> {
  const { side } = GROUND_MAP;
  return Promise.all(
    layers.map(({ data }) =>
      createImageBitmap(new ImageData(data, side, side), {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      }),
    ),
  );
}
