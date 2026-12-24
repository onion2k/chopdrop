/**
 * The ground's colour, as pictures: the island seen from straight above, painted from what each of its triangles is made
 * of, how steep and how high it lies, how wet it is, and what stands over it.
 *
 * Drawn a flat colour a surface, the land was a patchwork: grass met sand along the sides of triangles eight metres long,
 * and that edge was the first thing seen of it. Here the squares' colours are blurred into one another and read back
 * through a little noise, so that one kind of ground runs into the next raggedly, as it does. Over that go dry and lush
 * patches the size of a field, tufts, a grain a texel across, rock wherever it is too steep to hold soil, a dark wet edge
 * round the water, and the shade that stays under a wood, where the sun's own shadow does not reach.
 *
 * The renderer wears a texture by where in the world a thing is, folding it every `span`, and a texture is at most 1,024
 * across, so the island is four of them, a quarter each, a texel three-quarters of a metre. Each carries `border` texels
 * past its own edges, so that at the line between two of them, and in the smaller pictures the distance is drawn from,
 * both have the same ground. The picture is a colour about mid-grey, doubled and multiplied by its group's own, and so
 * each quarter's group is painted half the brightest there is in it. Its fourth channel is the grain as light and shade.
 *
 * It is the thing without its picture: arrays, worked out from the island and nothing else, with no chance in it.
 * `toImages` is the browser's part.
 */
import { boxBlur } from './heightfield';
import { SURFACE, TREE_STRIDE, type Island } from './island';
import { fbm, hash01 } from './noise';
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
  [SURFACE.sand]: seen(0xc9b68c),
  [SURFACE.grass]: seen(0x586a38),
  [SURFACE.meadow]: seen(0x7b8449),
  [SURFACE.forest]: seen(0x424f2b),
  [SURFACE.gully]: seen(0x4f5e35),
  [SURFACE.rock]: seen(0x7d766d),
  [SURFACE.snow]: seen(0xd2d8de),
  [SURFACE.dirt]: seen(0x7f6a50),
};

/**
 * The bed of the water, painted as it looks from over it and not as it is: its own sand or silt, `pale` of the way to as bright as
 * it is dry, where the water is thin, and darker with every metre, by `falls` of them for the sea's to lose two thirds and half as many
 * for fresh water's, until it is the colour the water over it comes to. The renderer smooths the edges of things before it draws
 * the water, by mixing in what is behind them, so a bright bed is a bright line round everything seen against the deep. The sea's is
 * drawn down to `depth`, and under that a flat floor in its colour.
 */
export const BED = {
  sea: seen(0x1f6076),
  fresh: seen(0x28625c),
  silt: seen(0x9a8a62),
  pale: 0.85,
  falls: 7,
  depth: 13,
};

/** The pictures: how many texels a side, and how many of those lie past the quarter's own edge on every side. */
export const GROUND_MAP = { side: 1024, border: 8 } as const;

/** How it is painted, lengths in metres. */
const PAINT = {
  /** Fields that are drier or lusher than the rest: how far across, and what the driest does to each colour over the lushest. None on the heights. */
  field: { across: 95, least: [0.82, 0.92, 0.95] as Rgb, more: [0.4, 0.16, 0.02] as Rgb, below: 95 },
  /** Rock comes through from the first of these slopes, rise over run, to the second, and lies in beds so thick. */
  rock: { from: 0.62, to: 1.05, bed: 2.6, most: 0.9 },
  /** Wet from this far over the sea and under it, and how much of its colour that takes. */
  wet: { from: 1.1, to: 0.15, takes: [0.42, 0.44, 0.46] as Rgb },
  /** How far the edge between two kinds of ground wanders. */
  wander: 7,
  /** The shade under a tree of no scale but one: how far out from its foot, and how much of the light it takes where it is all of it. */
  shade: { reach: 4.6, takes: 0.5, cell: 1.5, each: 0.8 },
};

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
}

/** Which quarter of the island a place is in, 0 to 3, as `GroundMap.layers` has them. */
export function quarterOf(bounds: Island['bounds'], x: number, y: number): number {
  return (x >= (bounds.minX + bounds.maxX) / 2 ? 1 : 0) + (y >= (bounds.minY + bounds.maxY) / 2 ? 2 : 0);
}

const smooth = (from: number, to: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

/**
 * A square of noise whose edges meet, so that four million texels each cost a look-up and not a sum of octaves: with the
 * noise itself in the loop the ground took four times as long to paint as the island to build.
 */
const TILE = 256;
const TILE_MASK = TILE - 1;
function noiseTile(seed: number, period: number, octaves: number): Float32Array {
  const out = new Float32Array(TILE * TILE);
  for (let j = 0; j < TILE; j++)
    for (let i = 0; i < TILE; i++) {
      const [u, v] = [i / TILE, j / TILE];
      // the noise and the noise a tile before it, faded from one to the other across the tile
      const at = (a: number, b: number) => fbm((u + a) * period, (v + b) * period, seed, octaves);
      out[j * TILE + i] = (at(0, 0) * (1 - u) + at(-1, 0) * u) * (1 - v) + (at(0, -1) * (1 - u) + at(-1, -1) * u) * v;
    }
  return out;
}
/** Where in a tile a place is, a cell of it being `cell` metres. */
const inTile = (x: number, y: number, cell: number) =>
  ((Math.floor(y / cell) & TILE_MASK) << 8) | (Math.floor(x / cell) & TILE_MASK);

/** Every square's own colour, three grids of them, softened over the squares beside it. */
function squareColours(island: Island, waters: Pick<Waters, 'surfaceAt'>): [Float32Array, Float32Array, Float32Array] {
  const { terrain, surface, seaLevel } = island;
  const { cols, cell, originX, originY, heights } = terrain;
  const n = cols - 1;
  const out: [Float32Array, Float32Array, Float32Array] = [
    new Float32Array(n * n),
    new Float32Array(n * n),
    new Float32Array(n * n),
  ];
  const { field, rock, wet } = PAINT;
  const stone = GROUND[SURFACE.rock];
  const c: Rgb = [0, 0, 0];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const q = j * n + i;
      const k = j * cols + i;
      const [one, other] = [GROUND[surface[2 * q]], GROUND[surface[2 * q + 1]]];
      for (let m = 0; m < 3; m++) c[m] = (one[m] + other[m]) / 2;
      const [h00, h10, h01, h11] = [heights[k], heights[k + 1], heights[k + cols], heights[k + cols + 1]];
      const z = (h00 + h10 + h01 + h11) / 4 - seaLevel;
      const x = originX + (i + 0.5) * cell;
      const y = originY + (j + 0.5) * cell;
      if (z > 1) {
        if (z < field.below) {
          const dry = 0.5 + 0.5 * fbm(x / field.across, y / field.across, 31, 3);
          for (let m = 0; m < 3; m++) c[m] *= field.least[m] + field.more[m] * dry;
        }
        if (surface[2 * q] !== SURFACE.snow) {
          const slope = Math.hypot(h10 + h11 - h00 - h01, h01 + h11 - h00 - h10) / (2 * cell);
          const bare = rock.most * smooth(rock.from, rock.to, slope + 0.16 * fbm(x / 9, y / 9, 21, 2));
          const bed = 0.82 + 0.3 * hash01(Math.floor((z + 2 * fbm(x / 40, y / 40, 8, 2)) / rock.bed), 3, 5);
          for (let m = 0; m < 3; m++) c[m] += (stone[m] * bed - c[m]) * bare;
        }
      }
      const soaked = 1 - smooth(wet.to, wet.from, z);
      for (let m = 0; m < 3; m++) out[m][q] = c[m] * (1 - wet.takes[m] * soaked);
      const level = waters.surfaceAt(x, y);
      const under = level - seaLevel - z;
      if (under > 0) {
        const fresh = level > seaLevel;
        const [own, deep] = fresh ? [BED.silt, BED.fresh] : [c, BED.sea];
        const left = Math.exp(-under / (fresh ? BED.falls / 2 : BED.falls));
        for (let m = 0; m < 3; m++) out[m][q] = own[m] * BED.pale * left + deep[m] * (1 - left);
      }
    }
  const room = new Float32Array(n * n);
  for (const channel of out) boxBlur(channel, room, n, n, 1, 1);
  return out;
}

/** How deep in the shade of the trees the ground lies, 0 to 1, on a grid of its own over the island. */
function treeShade(island: Island, across: number): { grid: Float32Array; side: number } {
  const { bounds, trees, treeCount } = island;
  const { reach, cell, each } = PAINT.shade;
  const side = Math.round(across / cell);
  const grid = new Float32Array(side * side);
  for (let t = 0; t < treeCount; t++) {
    const o = t * TREE_STRIDE;
    const r = (reach * trees[o + 5]) / cell;
    const ci = (trees[o + 1] - bounds.minX) / cell - 0.5;
    const cj = (trees[o + 2] - bounds.minY) / cell - 0.5;
    for (let j = Math.max(0, Math.ceil(cj - r)); j <= Math.min(side - 1, cj + r); j++)
      for (let i = Math.max(0, Math.ceil(ci - r)); i <= Math.min(side - 1, ci + r); i++) {
        const k = 1 - Math.hypot(i - ci, j - cj) / r;
        if (k > 0) grid[j * side + i] = Math.min(1, grid[j * side + i] + each * k);
      }
  }
  return { grid, side };
}

/** The ground of `island` under `waters`, painted. It takes about as long as building the land did, and is done once, at boot. */
export function groundMap(island: Island, waters: Pick<Waters, 'surfaceAt'>): GroundMap {
  const { terrain, bounds } = island;
  const { cell, originX, originY } = terrain;
  const squares = terrain.cols - 1;
  const [red, green, blue] = squareColours(island, waters);
  const across = bounds.maxX - bounds.minX;
  const { side, border } = GROUND_MAP;
  const half = across / 2;
  const span = (half * side) / (side - 2 * border);
  const texel = span / side;
  const shade = treeShade(island, across);
  const [wide, fine] = [noiseTile(41, 8, 3), noiseTile(43, 16, 4)];
  const [awayX, awayY] = [noiseTile(5, 10, 3), noiseTile(9, 10, 3)];
  const { takes, cell: shadeCell } = PAINT.shade;

  /** For each texel of a row or a column of a quarter that starts at `from`, where in the world its middle is. */
  const places = (from: number) =>
    Float64Array.from({ length: side }, (_, t) => {
      const w = (t + 0.5) * texel;
      return w + Math.ceil((from - border * texel - w) / span) * span;
    });

  const layers: GroundLayer[] = [];
  const painted = new Float32Array(side * side * 3);
  for (let quarter = 0; quarter < 4; quarter++) {
    const xs = places(bounds.minX + (quarter & 1) * half);
    const ys = places(bounds.minY + (quarter >> 1) * half);
    const data = new Uint8ClampedArray(side * side * 4);
    const most: Rgb = [0, 0, 0];
    for (let tj = 0; tj < side; tj++) {
      const y = ys[tj];
      for (let ti = 0; ti < side; ti++) {
        const x = xs[ti];
        const near = inTile(x, y, 0.76);
        // where its colour is read from, a little way off, so the edge between two kinds of ground wanders
        const gx = (x + PAINT.wander * awayX[near] - originX) / cell - 0.5;
        const gy = (y + PAINT.wander * awayY[near] - originY) / cell - 0.5;
        const i = Math.min(squares - 2, Math.max(0, gx | 0));
        const j = Math.min(squares - 2, Math.max(0, gy | 0));
        const u = Math.min(1, Math.max(0, gx - i));
        const v = Math.min(1, Math.max(0, gy - j));
        const q = j * squares + i;
        const [a, b, c, d] = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
        // the shade under the trees, read the same way off its own finer grid
        const sx = (x - bounds.minX) / shadeCell - 0.5;
        const sy = (y - bounds.minY) / shadeCell - 0.5;
        const si = Math.min(shade.side - 2, Math.max(0, sx | 0));
        const sj = Math.min(shade.side - 2, Math.max(0, sy | 0));
        const su = Math.min(1, Math.max(0, sx - si));
        const sv = Math.min(1, Math.max(0, sy - sj));
        const s = sj * shade.side + si;
        const under =
          (shade.grid[s] * (1 - su) + shade.grid[s + 1] * su) * (1 - sv) +
          (shade.grid[s + shade.side] * (1 - su) + shade.grid[s + shade.side + 1] * su) * sv;
        // tufts a metre or two across, and a grain of a texel by where it is in the world, the same in both of two quarters
        const tuft = fine[near] + 0.6 * wide[inTile(x, y, 1.1)];
        const grain = hash01(Math.floor(x / texel + 0.25), Math.floor(y / texel + 0.25), 7) - 0.5;
        const lit = (1 + 0.36 * wide[inTile(x, y, 2.9)] + 0.95 * tuft + 0.2 * grain) * (1 - takes * under);
        const o = tj * side + ti;
        const r = (red[q] * a + red[q + 1] * b + red[q + squares] * c + red[q + squares + 1] * d) * lit;
        const g = (green[q] * a + green[q + 1] * b + green[q + squares] * c + green[q + squares + 1] * d) * lit;
        const bl = (blue[q] * a + blue[q + 1] * b + blue[q + squares] * c + blue[q + squares + 1] * d) * lit;
        painted[3 * o] = r;
        painted[3 * o + 1] = g;
        painted[3 * o + 2] = bl;
        data[4 * o + 3] = (0.5 + 0.7 * tuft) * 255;
        if (r > most[0]) most[0] = r;
        if (g > most[1]) most[1] = g;
        if (bl > most[2]) most[2] = bl;
      }
    }
    // half the brightest there is, which the renderer doubles; and never more than a surface can give back
    const albedo = most.map((m) => Math.min(1, m) / 2) as Rgb;
    const scale = albedo.map((m) => 255 / (2 * m));
    for (let o = 0; o < side * side; o++) for (let k = 0; k < 3; k++) data[4 * o + k] = painted[3 * o + k] * scale[k];
    layers.push({ data, albedo });
  }
  return { layers, span };
}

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
