/** The ground's colour, read back out of its four pictures as the renderer reads them: by where on the island a point is. */
import { describe, expect, it } from 'vitest';
import { theIsland } from '../src/arena';
import { CLEAR, WATERS } from '../src/clear-water';
import { BED, GROUND, GROUND_MAP, groundMap, quarterOf } from '../src/ground-map';
import { SURFACE, TREE_STRIDE } from '../src/island';
import { seeded } from '../src/random';
import { NO_WATER, watersOf } from '../src/water';

const island = theIsland();
const waters = watersOf(island);
const map = groundMap(island, waters);
const { terrain, surface, bounds, seaLevel } = island;
const { side } = GROUND_MAP;
const n = terrain.cols - 1;
type Rgb = [number, number, number];
const sum = (c: readonly number[]) => c[0] + c[1] + c[2];

/** The colour a quarter's picture has at a place, as the shader has it: the texel its world place folds to, about mid-grey, times the group's. */
function colourIn(quarter: number, x: number, y: number): Rgb {
  const { data, albedo } = map.layers[quarter];
  const texel = (v: number) => Math.floor((v / map.span - Math.floor(v / map.span)) * side) % side;
  const o = 4 * (texel(y) * side + texel(x));
  return [0, 1, 2].map((k) => (data[o + k] / 255) * 2 * albedo[k]) as Rgb;
}
const colourAt = (x: number, y: number) => colourIn(quarterOf(bounds, x, y), x, y);
/** The mean of it over a patch `half` either way. */
function patchAt(x: number, y: number, half = 2): Rgb {
  const out: Rgb = [0, 0, 0];
  let n = 0;
  for (let j = -half; j <= half; j += 0.7)
    for (let i = -half; i <= half; i += 0.7, n++) colourAt(x + i, y + j).forEach((v, k) => (out[k] += v));
  return out.map((v) => v / n) as Rgb;
}

/** The kind of ground a square is all of, with every square within two of it, or none if they are not all one. */
function kindRound(i: number, j: number): number {
  const kind = surface[2 * (j * n + i)];
  for (let dj = -2; dj <= 2; dj++)
    for (let di = -2; di <= 2; di++) {
      const q = (j + dj) * n + i + di;
      if (surface[2 * q] !== kind || surface[2 * q + 1] !== kind) return SURFACE.none;
    }
  return kind;
}
const wooded = new Uint8Array(n * n);
for (let t = 0; t < island.treeCount; t++) {
  const i = Math.floor((island.trees[t * TREE_STRIDE + 1] - terrain.originX) / terrain.cell);
  const j = Math.floor((island.trees[t * TREE_STRIDE + 2] - terrain.originY) / terrain.cell);
  for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) wooded[(j + dj) * n + i + di] = 1;
}
const normal = new Float32Array(3);
/** Squares at random over the dry land, with what they are of, how level they are and whether a tree is near. */
const random = seeded(4);
const squares = Array.from({ length: 40_000 }, () => {
  const [i, j] = [3 + Math.floor(random() * (n - 6)), 3 + Math.floor(random() * (n - 6))];
  terrain.normalAt(i, j, normal, 0);
  const x = terrain.originX + (i + 0.5) * terrain.cell;
  const y = terrain.originY + (j + 0.5) * terrain.cell;
  return { x, y, kind: kindRound(i, j), up: normal[2], tree: wooded[j * n + i] === 1, z: terrain.heightAt(x, y) };
}).filter((s) => s.z > seaLevel + 2 && waters.surfaceAt(s.x, s.y) === NO_WATER);
const mean = (of: typeof squares) => {
  const out: Rgb = [0, 0, 0];
  for (const s of of) patchAt(s.x, s.y).forEach((v, k) => (out[k] += v / of.length));
  return out;
};

describe('the ground’s colour', () => {
  it('is four square pictures the renderer takes, each a quarter of the island and a little round it', () => {
    expect(map.layers).toHaveLength(4);
    expect(Math.log2(side) % 1).toBe(0);
    expect(side).toBeLessThanOrEqual(1024);
    for (const { data, albedo } of map.layers) {
      expect(data).toHaveLength(side * side * 4);
      // the renderer doubles the picture about its mid-grey, and no surface gives back more than falls on it
      for (const a of albedo) expect(a).toBeLessThanOrEqual(0.5);
    }
    const half = (bounds.maxX - bounds.minX) / 2;
    expect(map.span).toBeGreaterThan(half + 2 * 4);
    expect(map.span).toBeLessThan(half * 1.05);
  });

  it('is the colour of what each place is of, where it is all one kind, level and open', () => {
    for (const [name, kind] of Object.entries(SURFACE)) {
      if (kind === SURFACE.none) continue;
      const of = squares.filter((s) => s.kind === kind && s.up > 0.9 && !s.tree).slice(0, 60);
      if (of.length < 10) continue;
      const got = mean(of);
      for (let k = 0; k < 3; k++) {
        const ratio = got[k] / GROUND[kind][k];
        expect(ratio, `${name} ${k}`).toBeGreaterThan(0.75);
        expect(ratio, `${name} ${k}`).toBeLessThan(1.3);
      }
    }
  });

  it('is rock where it is steep, whatever grows round it', () => {
    const steep = squares.filter((s) => s.up < 0.62 && s.kind !== SURFACE.snow && s.kind !== SURFACE.rock).slice(0, 80);
    expect(steep.length).toBeGreaterThan(20);
    const got = mean(steep);
    // grass is far greener than it is red, and rock is grey
    expect(got[1] / got[0]).toBeLessThan(1.15);
    expect(GROUND[SURFACE.grass][1] / GROUND[SURFACE.grass][0]).toBeGreaterThan(1.3);
  });

  it('is darker under the trees than the same ground in the open', () => {
    const forest = squares.filter((s) => s.kind === SURFACE.grass && s.up > 0.9);
    const under = forest.filter((s) => s.tree).slice(0, 150);
    const open = forest.filter((s) => !s.tree).slice(0, 150);
    expect(under.length).toBeGreaterThan(50);
    expect(open.length).toBeGreaterThan(50);
    expect(sum(mean(under))).toBeLessThan(0.93 * sum(mean(open)));
  });

  it('runs from one kind into the next, with no line between them', () => {
    // the worst step between two patches of three metres that touch, along lines right across the island
    let worst = 1;
    for (let line = -600; line <= 600; line += 75) {
      let was: Rgb | null = null;
      for (let x = bounds.minX + 5; x < bounds.maxX - 5; x += 3) {
        // the wet edge of the shore is dark sand by pale, which is a line on any beach
        if (terrain.heightAt(x, line) < seaLevel + 2) {
          was = null;
          continue;
        }
        const now = patchAt(x, line, 1.5);
        if (was) worst = Math.max(worst, sum(now) / sum(was), sum(was) / sum(now));
        was = now;
      }
    }
    // what is left is the shade of one tree or a tuft, two and a half at the most; painted flat, sand met forest at nine
    expect(worst).toBeLessThan(3);
  });

  it('is the bed as it looks through the water: sand in the shallows, darker with depth, and the deep’s own colour under the deep', () => {
    /** The mean colour of the bed where the water stands between two depths over it, of the sea or of a lake. */
    const bed = (from: number, to: number, fresh: boolean) => {
      const out: Rgb = [0, 0, 0];
      let n = 0;
      const random = seeded(8);
      for (let k = 0; k < 200_000 && n < 250; k++) {
        const x = bounds.minX + 6 + random() * (bounds.maxX - bounds.minX - 12);
        const y = bounds.minY + 6 + random() * (bounds.maxY - bounds.minY - 12);
        const level = waters.levelAt(x, y);
        const deep = level - terrain.heightAt(x, y);
        if (!(deep >= from && deep < to) || level > seaLevel !== fresh) continue;
        colourAt(x, y).forEach((v, m) => (out[m] += v));
        n++;
      }
      expect(n, `${from} to ${to} m of ${fresh ? 'fresh' : 'salt'} water`).toBeGreaterThan(40);
      return out.map((v) => v / n) as Rgb;
    };
    const down = [bed(0.5, 1.5, false), bed(3, 5, false), bed(7, 9, false), bed(BED.depth - 2, BED.depth, false)];
    // red goes first, as it does through water: each depth has less of it than the one over it
    for (let k = 1; k < down.length; k++) expect(down[k][0]).toBeLessThan(down[k - 1][0]);
    // what is drawn at an edge before the deep is the deep's colour near enough, so that no bright line is left round it
    for (let m = 0; m < 3; m++) expect(Math.abs(down[3][m] - BED.sea[m])).toBeLessThan(0.09);
    expect(sum(down[0])).toBeGreaterThan(1.7 * sum(down[3]));
    // where it is no longer drawn the water hides it, all but a ninth, and what it has come to is the water's own hue
    expect(Math.exp(-BED.depth / CLEAR.clarity)).toBeLessThan(0.15);
    const order = (c: Rgb) => [0, 1, 2].sort((a, b) => c[a] - c[b]);
    expect(order(BED.sea)).toEqual(order(WATERS.sea.deep));
    expect(BED.fresh.indexOf(Math.min(...BED.fresh))).toBe(WATERS.lakes.deep.indexOf(Math.min(...WATERS.lakes.deep)));
    const [thin, thick] = [bed(0.2, 1, true), bed(4, 9, true)];
    expect(thick[0]).toBeLessThan(thin[0]);
    for (let m = 0; m < 3; m++) expect(Math.abs(thick[m] - BED.fresh[m])).toBeLessThan(0.09);
  });

  it('is the same on either side of the line between two quarters, so there is no seam', () => {
    const [mx, my] = [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
    let checked = 0;
    for (let along = -640; along <= 640; along += 11) {
      for (const off of [-3, -0.4, 0.4, 3]) {
        const across: [number, number, number, number][] = [
          [mx + off, my + along, along < 0 ? 0 : 2, along < 0 ? 1 : 3],
          [mx + along, my + off, along < 0 ? 0 : 1, along < 0 ? 2 : 3],
        ];
        for (const [x, y, a, b] of across) {
          const [p, q] = [colourIn(a, x, y), colourIn(b, x, y)];
          // to the rounding of eight bits, which is a share of the brightest there is in each
          for (let k = 0; k < 3; k++) expect(Math.abs(p[k] - q[k]), `${x},${y}`).toBeLessThan(0.012);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(500);
  });

  it('loses next to nothing off the top, and its shade lies about the middle', () => {
    for (const { data } of map.layers) {
      let [full, shade] = [0, 0];
      for (let o = 0; o < data.length; o += 4) {
        if (data[o] === 255 || data[o + 1] === 255 || data[o + 2] === 255) full++;
        shade += data[o + 3];
      }
      expect(full / (side * side)).toBeLessThan(0.002);
      expect(shade / (side * side)).toBeGreaterThan(110);
      expect(shade / (side * side)).toBeLessThan(146);
    }
  });

  it('is the same island painted twice, to the byte, since it draws on no chance', () => {
    const again = groundMap(island, waters);
    expect(again.span).toBe(map.span);
    again.layers.forEach((l, q) => {
      expect(l.albedo).toEqual(map.layers[q].albedo);
      expect(Buffer.compare(Buffer.from(l.data.buffer), Buffer.from(map.layers[q].data.buffer))).toBe(0);
    });
  });
});
