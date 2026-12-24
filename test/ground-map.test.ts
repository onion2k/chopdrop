/** The ground's colour and what it is made of, read back out of their pictures as the shader reads them: by where on the island a point is. */
import { describe, expect, it } from 'vitest';
import { PACKAGES, STRUCTURES, theIsland, TREE_KINDS, TREE_SHAPE } from '../src/arena';
import { CLEAR, WATERS } from '../src/clear-water';
import { BED, GROUND_MAP, groundMap, GROWN, KINDS, OPEN, quarterOf, SHUT, STONE } from '../src/ground-map';
import { GROWTHS } from '../src/growth';
import { SURFACE, TREE_STRIDE } from '../src/island';
import { seeded } from '../src/random';
import { NO_WATER, watersOf } from '../src/water';

const island = theIsland();
const waters = watersOf(island);
/** The feet of the towers, and how far out from the middle of each it is worn. */
const TRODDEN = STRUCTURES.filter((s) => s.kind === 'tower').map(({ x, y }) => ({ x, y, reach: 7.5 }));
const marks = {
  crowns: TREE_KINDS.map((kind) => TREE_SHAPE[kind].radius * (kind === 'palm' ? 0.5 : 1)),
  trodden: TRODDEN,
  grazed: PACKAGES.map(({ x, y }) => ({ x, y, reach: 18 })),
};
const map = groundMap(island, waters, marks);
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

/** How shut in a place is, 0 to 1, as the shader has it from a quarter's fourth channel. */
function shutAt(x: number, y: number): number {
  const texel = (v: number) => Math.floor((v / map.span - Math.floor(v / map.span)) * side) % side;
  return (OPEN - map.layers[quarterOf(bounds, x, y)].data[4 * (texel(y) * side + texel(x)) + 3]) / SHUT;
}
/** What a place is made of: a share of each of `KINDS`, and what is left over, which is snow. */
function madeAt(x: number, y: number): [number, number, number, number, number] {
  const texel = (v: number) => Math.floor((v / map.across - Math.floor(v / map.across)) * side) % side;
  const o = 4 * (texel(y) * side + texel(x));
  const [a, b, c, d] = [0, 1, 2, 3].map((k) => map.kinds[o + k] / 255);
  return [a, b, c, d, 1 - a - b - c - d];
}
const SNOW = 4;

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

  it('is the colour of what grows on the open country, of which each has beds of its own', () => {
    const open = squares.filter(
      (s) => (s.kind === SURFACE.grass || s.kind === SURFACE.meadow) && s.up > 0.93 && !s.tree,
    );
    const inland = open.filter((s) => s.z < 90 && s.z > 4);
    for (const g of GROWTHS) {
      const at = (s: (typeof squares)[number]) =>
        map.growth.of[g][
          Math.floor((s.y - terrain.originY) / terrain.cell) * n + Math.floor((s.x - terrain.originX) / terrain.cell)
        ];
      const of = inland.filter((s) => at(s) > 0.97).slice(0, 80);
      expect(of.length, g).toBeGreaterThan(20);
      const got = mean(of);
      for (let k = 0; k < 3; k++) {
        const ratio = got[k] / GROWN[g][k];
        expect(ratio, `${g} ${k}`).toBeGreaterThan(0.7);
        expect(ratio, `${g} ${k}`).toBeLessThan(1.35);
      }
    }
  });

  it('has growths a hillside can be told apart by: straw half as light again as any, heath the darkest, and bracken redder than grass', () => {
    const { green, straw, heath, bracken } = GROWN;
    for (const other of [green, heath, bracken]) expect(sum(straw)).toBeGreaterThan(1.5 * sum(other));
    expect(sum(green)).toBeGreaterThan(1.25 * sum(heath));
    expect(bracken[0] / bracken[1]).toBeGreaterThan(1.5 * (green[0] / green[1]));
    // and none is as blue as a package, which is found by that
    for (const g of GROWTHS) expect(GROWN[g][2]).toBeLessThan(GROWN[g][1]);
  });

  it('has one growth stop where the next begins, and not run into it over the width of a field', () => {
    // along a line across the open country, how much of the change from one growth to another is made in a metre and a half
    let [steps, most] = [0, 0];
    const { of } = map.growth;
    const strawAt = (x: number, y: number) => {
      const [i, j] = [
        Math.floor((x - terrain.originX) / terrain.cell),
        Math.floor((y - terrain.originY) / terrain.cell),
      ];
      return of.straw[j * n + i];
    };
    for (const { x, y } of squares.filter((s) => s.kind === SURFACE.grass && s.up > 0.95 && s.z < 80)) {
      if (Math.abs(strawAt(x - 4.5, y) - strawAt(x + 4.5, y)) < 0.9) continue;
      const line = Array.from({ length: 13 }, (_, k) => sum(patchAt(x - 9 + 1.5 * k, y, 0.4)));
      const all = Math.max(...line) - Math.min(...line);
      let step = 0;
      for (let k = 1; k < line.length; k++) step = Math.max(step, Math.abs(line[k] - line[k - 1]));
      most += step / all;
      steps++;
    }
    expect(steps).toBeGreaterThan(30);
    expect(most / steps).toBeGreaterThan(0.4);
  });

  it('is of a paler, colder stone on the heights than by the sea, whose cliffs are brown', () => {
    const rock = squares.filter((s) => s.kind === SURFACE.rock);
    const salt = (s: (typeof squares)[number]) => {
      for (let a = 0; a < 6.28; a += 0.4)
        if (terrain.heightAt(s.x + 24 * Math.cos(a), s.y + 24 * Math.sin(a)) < seaLevel - 1) return true;
      return false;
    };
    const high = mean(rock.filter((s) => s.z > 105).slice(0, 80));
    const low = mean(rock.filter((s) => s.z < 25 && salt(s)).slice(0, 80));
    expect(sum(high)).toBeGreaterThan(1.15 * sum(low));
    expect(high[2] / high[0]).toBeGreaterThan(1.2 * (low[2] / low[0]));
    expect(STONE.high[2]).toBeGreaterThanOrEqual(STONE.high[1]);
  });

  it('is worn to the earth where it is steep, since little grows there for long', () => {
    const grown = squares.filter((s) => (s.kind === SURFACE.grass || s.kind === SURFACE.forest) && s.z < 90);
    const [steep, level] = [
      grown.filter((s) => s.up < 0.8).slice(0, 80),
      grown.filter((s) => s.up > 0.97).slice(0, 80),
    ];
    expect(steep.length).toBeGreaterThan(20);
    const share = (of: typeof squares, kind: number) => of.reduce((t, s) => t + madeAt(s.x, s.y)[kind], 0) / of.length;
    expect(share(steep, KINDS.earth)).toBeGreaterThan(0.25);
    expect(share(level, KINDS.earth)).toBeLessThan(0.05);
    // and browner for it: more red to its green
    const [was, now] = [mean(level), mean(steep)];
    expect(now[0] / now[1]).toBeGreaterThan(1.02 * (was[0] / was[1]));
  });

  it('is darker under the trees than the same ground in the open', () => {
    const { trees, treeCount } = island;
    let [under, beside, count] = [0, 0, 0];
    for (let t = 0; t < treeCount; t++) {
      const [x, y, scale] = [1, 2, 5].map((k) => trees[t * TREE_STRIDE + k]);
      const grass = (dx: number) => madeAt(x + dx, y)[KINDS.green] > 0.95 && shutAt(x + dx, y) < 0.35;
      if (terrain.heightAt(x, y) < seaLevel + 5 || !grass(1.6 * scale) || !grass(9 * scale)) continue;
      under += sum(patchAt(x + 1.6 * scale, y, 0.7));
      beside += sum(patchAt(x + 9 * scale, y, 0.7));
      count++;
    }
    expect(count).toBeGreaterThan(100);
    expect(under).toBeLessThan(0.93 * beside);
  });

  it('is brown and shut in where crowns meet, and grass to the foot of a tree that stands alone', () => {
    const { trees, treeCount } = island;
    const palm = TREE_KINDS.indexOf('palm');
    const all = Array.from({ length: treeCount }, (_, t) => trees.subarray(t * TREE_STRIDE, (t + 1) * TREE_STRIDE));
    const grass = all.filter(([kind, x, y]) => {
      if (kind === palm || terrain.heightAt(x, y) < seaLevel + 6) return false;
      return madeAt(x + 2, y)[KINDS.green] > 0.95;
    });
    const near = (a: Float32Array) => all.filter((b) => Math.hypot(b[1] - a[1], b[2] - a[2]) < 9).length - 1;
    const [alone, among] = [grass.filter((t) => near(t) === 0), grass.filter((t) => near(t) > 4)];
    expect(alone.length).toBeGreaterThan(20);
    expect(among.length).toBeGreaterThan(20);
    /** How shut in it is under them, off their feet; and at their feet. */
    const under = (of: Float32Array[]) =>
      of.reduce((t, [, x, y, , , scale]) => t + (shutAt(x + 2.2 * scale, y) + shutAt(x - 2.2 * scale, y)) / 2, 0) /
      of.length;
    const foot = (of: Float32Array[]) => of.reduce((t, [, x, y]) => t + shutAt(x, y), 0) / of.length;
    expect(under(among)).toBeGreaterThan(0.6);
    // the shader lays what falls from trees where a place is more than 0.43 shut in
    expect(under(alone)).toBeLessThan(0.3);
    expect(foot(alone)).toBeLessThan(0.45);
    // and the ring its foot is worn in is no more than a little darker than the grass
    const ring = alone.map(([, x, y, , , scale]) => {
      const off = [sum(patchAt(x + 3 * scale, y, 1)), sum(patchAt(x - 3 * scale, y, 1))];
      return sum(patchAt(x, y, 0.4)) / ((off[0] + off[1]) / 2);
    });
    const worn = ring.reduce((t, v) => t + v, 0) / ring.length;
    expect(worn).toBeGreaterThan(0.5);
    expect(worn).toBeLessThan(0.85);
  });

  it('is gravel below a cliff, where what comes off it lies', () => {
    /** Whether a square is a steep one, and how high it is. */
    const steep = new Uint8Array(n * n);
    for (let q = 0; q < n * n; q++) {
      terrain.normalAt(q % n, (q / n) | 0, normal, 0);
      steep[q] = normal[2] < 0.66 ? 1 : 0;
    }
    const high = (i: number, j: number) => terrain.heights[j * terrain.cols + i];
    const shares: [number[], number[]] = [[], []];
    for (let j = 14; j < n - 14; j++)
      for (let i = 14; i < n - 14; i++) {
        const kind = surface[2 * (j * n + i)];
        if (kind !== SURFACE.grass && kind !== SURFACE.meadow && kind !== SURFACE.forest) continue;
        terrain.normalAt(i, j, normal, 0);
        if (normal[2] < 0.93 || high(i, j) < seaLevel + 5) continue;
        let [above, near] = [0, false];
        for (let dj = -8; dj <= 8; dj++)
          for (let di = -8; di <= 8; di++) {
            const q = (j + dj) * n + i + di;
            if (!steep[q]) continue;
            near = true;
            if (Math.max(Math.abs(di), Math.abs(dj)) < 4 && high(i + di, j + dj) > high(i, j) + 5) above++;
          }
        const earth = madeAt(terrain.originX + (i + 0.5) * terrain.cell, terrain.originY + (j + 0.5) * terrain.cell)[
          KINDS.earth
        ];
        if (above > 5) shares[0].push(earth);
        else if (!near) shares[1].push(earth);
      }
    const [below, clear] = shares;
    expect(below.length).toBeGreaterThan(40);
    const share = (of: number[]) => of.reduce((t, v) => t + v, 0) / of.length;
    expect(share(below)).toBeGreaterThan(0.25);
    expect(share(clear)).toBeLessThan(0.06);
  });

  it('is trodden to the earth round the feet of a tower, and grown again by eight metres out', () => {
    for (const { x, y } of TRODDEN) {
      expect(madeAt(x, y)[KINDS.earth]).toBeGreaterThan(0.95);
      expect(madeAt(x + 2.4, y - 1.5)[KINDS.earth]).toBeGreaterThan(0.8);
    }
    const bare = groundMap(island, waters, { ...marks, trodden: [] });
    // nothing past that is any different for it
    let moved = 0;
    for (let q = 0; q < 4; q++)
      for (let o = 0; o < side * side; o++) if (bare.layers[q].data[4 * o] !== map.layers[q].data[4 * o]) moved++;
    // the towers' own ground, in texels of nine sixteenths of a square metre, and nothing if the brightest is where it was
    expect(moved).toBeLessThan((TRODDEN.length * Math.PI * 8 ** 2) / 0.5);
    expect(moved).toBeGreaterThan(TRODDEN.length * 40);
  });

  it('has no edge to what lies under the sea, where weed runs out into sand and is not a blot on it', () => {
    let [most, asked] = [0, 0];
    for (let j = 3; j < n - 3; j++)
      for (let i = 3; i < n - 3; i++) {
        const [one, other] = [surface[2 * (j * n + i)], surface[2 * (j * n + i + 1)]];
        if ((one === SURFACE.sand) === (other === SURFACE.sand)) continue;
        const x = terrain.originX + (i + 1) * terrain.cell;
        const y = terrain.originY + (j + 0.5) * terrain.cell;
        if (terrain.heightAt(x, y) > seaLevel - 1 || terrain.heightAt(x, y) < seaLevel - 4) continue;
        const across = [-1.5, 0, 1.5].map((d) => sum(patchAt(x + d, y, 0.7)));
        most = Math.max(
          most,
          ...[0, 1].map((k) => Math.abs(across[k + 1] - across[k]) / Math.max(across[k], across[k + 1])),
        );
        asked++;
      }
    expect(asked).toBeGreaterThan(5);
    expect(most).toBeLessThan(0.45);
  });

  it('is plain grass round each hidden package, which is found by its blue against that', () => {
    const { of, scrub } = map.growth;
    for (const { x, y } of PACKAGES)
      for (let a = 0; a < 6.28; a += 0.5)
        for (const r of [0, 3, 6]) {
          const i = Math.floor((x + r * Math.cos(a) - terrain.originX) / terrain.cell);
          const j = Math.floor((y + r * Math.sin(a) - terrain.originY) / terrain.cell);
          expect(of.green[j * n + i], `${x}, ${y}`).toBeGreaterThan(0.9);
          expect(scrub[j * n + i]).toBeLessThan(0.1);
        }
  });

  it('has a bar of pale silt where a river meets the sea, as if the water shoaled there', () => {
    /** The bed under so much of the sea, by how far off it is from a river. */
    const bed = (near: boolean) => {
      const out: Rgb = [0, 0, 0];
      let count = 0;
      const step = near ? 1 : 11;
      for (let k = 0, wide = Math.floor(1480 / step); k < wide * wide; k++) {
        const [x, y] = [bounds.minX + 10 + (k % wide) * step, bounds.minY + 10 + Math.floor(k / wide) * step];
        const deep = seaLevel - terrain.heightAt(x, y);
        if (deep < 3 || deep > 5 || waters.surfaceAt(x, y) !== seaLevel) continue;
        const fresh = (r: number) =>
          [0, 1, 2, 3, 4, 5, 6, 7].some(
            (a) =>
              waters.surfaceAt(x + r * Math.cos((a * Math.PI) / 4), y + r * Math.sin((a * Math.PI) / 4)) > seaLevel,
          );
        if (near ? !fresh(24) && !fresh(30) : fresh(20) || fresh(40) || fresh(60) || fresh(80)) continue;
        colourAt(x, y).forEach((v, m) => (out[m] += v));
        count++;
      }
      expect(count).toBeGreaterThan(20);
      return out.map((v) => v / count) as Rgb;
    };
    expect(sum(bed(true))).toBeGreaterThan(1.25 * sum(bed(false)));
  });

  it('runs from one kind into the next, with no line between them', () => {
    // the worst step between two patches of three metres that touch, along lines right across the island
    let worst = 1;
    for (let line = -600; line <= 600; line += 75) {
      let was: Rgb | null = null;
      const rings: [number, number, number][] = [];
      for (let t = 0; t < island.treeCount; t++) {
        const [tx, ty, scale] = [1, 2, 5].map((k) => island.trees[t * TREE_STRIDE + k]);
        if (Math.abs(ty - line) < 6) rings.push([tx, ty, 1.3 * scale + 2.1]);
      }
      for (let x = bounds.minX + 5; x < bounds.maxX - 5; x += 3) {
        // the wet edge of the shore is dark sand by pale, which is a line on any beach
        if (terrain.heightAt(x, line) < seaLevel + 2) {
          was = null;
          continue;
        }
        // and the ring at a tree's foot is meant to be seen
        if (rings.some(([tx, ty, r]) => Math.hypot(tx - x, ty - line) < r)) {
          was = null;
          continue;
        }
        const now = patchAt(x, line, 1.5);
        if (was) worst = Math.max(worst, sum(now) / sum(was), sum(was) / sum(now));
        was = now;
      }
    }
    // what is left is the shade of one tree or a tuft, two and three quarters at the most; painted flat, sand met forest at nine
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
    // and a lake's is silt all the way down, which has the least of blue: what is blue there is the water over it
    expect(BED.fresh.indexOf(Math.min(...BED.fresh))).toBe(2);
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

  it('keeps its fourth channel in the upper half, since a browser may multiply the colour by it and divide it out again', () => {
    for (const { data } of map.layers) {
      let least = 255;
      for (let o = 3; o < data.length; o += 4) least = Math.min(least, data[o]);
      expect(least).toBeGreaterThanOrEqual(OPEN - SHUT);
    }
    // at which a colour comes back to within one step of what it was, whatever it was
    for (let a = OPEN - SHUT; a <= OPEN; a++)
      for (let c = 0; c < 256; c++) {
        const folded = Math.round((c * a) / 255);
        expect(Math.abs(Math.round((folded * 255) / a) - c)).toBeLessThanOrEqual(1);
      }
  });

  it('loses next to nothing off the top', () => {
    for (const { data } of map.layers) {
      let full = 0;
      for (let o = 0; o < data.length; o += 4)
        if (data[o] === 255 || data[o + 1] === 255 || data[o + 2] === 255) full++;
      expect(full / (side * side)).toBeLessThan(0.002);
    }
  });

  it('is the same island painted twice, to the byte, since it draws on no chance', () => {
    const again = groundMap(island, waters, marks);
    expect(again.span).toBe(map.span);
    expect(Buffer.compare(Buffer.from(again.kinds.buffer), Buffer.from(map.kinds.buffer))).toBe(0);
    again.layers.forEach((l, q) => {
      expect(l.albedo).toEqual(map.layers[q].albedo);
      expect(Buffer.compare(Buffer.from(l.data.buffer), Buffer.from(map.layers[q].data.buffer))).toBe(0);
    });
  });
});

describe('what the ground is made of', () => {
  it('is what each place’s surface is of, whichever that is', () => {
    /** Every surface there is, so that a new one is not left to be drawn as snow, which is what is left over. */
    const of: Record<keyof typeof SURFACE, number> = {
      none: KINDS.sand,
      sand: KINDS.sand,
      grass: KINDS.green,
      meadow: KINDS.green,
      forest: KINDS.green,
      gully: KINDS.green,
      rock: KINDS.stone,
      snow: SNOW,
      dirt: KINDS.earth,
    };
    const asked = new Map<number, (typeof of)[keyof typeof of]>(
      Object.entries(SURFACE).map(([name, kind]) => [kind, of[name as keyof typeof SURFACE]]),
    );
    /** For each surface, how much of what it should be each square of it is, where every square within two is to be of the same. */
    const shares = new Map<number, number[]>();
    for (let j = 3; j < n - 3; j++)
      for (let i = 3; i < n - 3; i++) {
        const kind = surface[2 * (j * n + i)];
        const own = asked.get(kind)!;
        let alike = true;
        for (let dj = -2; dj <= 2 && alike; dj++)
          for (let di = -2; di <= 2 && alike; di++) {
            const q = 2 * ((j + dj) * n + i + di);
            alike = asked.get(surface[q]) === own && asked.get(surface[q + 1]) === own;
          }
        if (!alike) continue;
        // a steep is worn to the earth, and the banks of a river are its shingle: each is held of its own
        terrain.normalAt(i, j, normal, 0);
        if (own === KINDS.green && normal[2] < 0.95) continue;
        const x = terrain.originX + (i + 0.5) * terrain.cell;
        const y = terrain.originY + (j + 0.5) * terrain.cell;
        if (!shares.has(kind)) shares.set(kind, []);
        shares.get(kind)!.push(madeAt(x, y)[own]);
      }
    for (const [name, kind] of Object.entries(SURFACE)) {
      const all = shares.get(kind) ?? [];
      expect(all.length, name).toBeGreaterThan(5);
      expect(all.reduce((t, v) => t + v, 0) / all.length, name).toBeGreaterThan(0.85);
    }
  });

  it('has no grass in it where stone meets sand or snow, with none growing near', () => {
    const grows = new Set<number>([SURFACE.grass, SURFACE.meadow, SURFACE.forest, SURFACE.gully]);
    const wide = 5;
    let [met, green] = [0, 0];
    for (let j = wide; j < n - wide; j++)
      for (let i = wide; i < n - wide; i++) {
        const q = j * n + i;
        if (surface[2 * q] !== SURFACE.rock) continue;
        let [other, grown] = [false, false];
        for (let dj = -wide; dj <= wide && !grown; dj++)
          for (let di = -wide; di <= wide; di++) {
            const p = 2 * (q + dj * n + di);
            for (const s of [surface[p], surface[p + 1]]) {
              if (grows.has(s)) grown = true;
              if (Math.max(Math.abs(di), Math.abs(dj)) < 2 && (s === SURFACE.sand || s === SURFACE.snow)) other = true;
            }
          }
        if (!other || grown) continue;
        met++;
        const [x, y] = [terrain.originX + (i + 0.5) * terrain.cell, terrain.originY + (j + 0.5) * terrain.cell];
        green = Math.max(green, madeAt(x, y)[KINDS.green], madeAt(x + 1.4, y - 1.1)[KINDS.green]);
      }
    expect(met).toBeGreaterThan(40);
    expect(green).toBe(0);
  });

  it('is shares, which are never more than the whole', () => {
    let most = 0;
    for (let o = 0; o < map.kinds.length; o += 4)
      most = Math.max(most, map.kinds[o] + map.kinds[o + 1] + map.kinds[o + 2] + map.kinds[o + 3]);
    expect(most).toBeLessThanOrEqual(257);
    expect(map.across).toBe(bounds.maxX - bounds.minX);
  });

  it('is of an island whose sea lies at nought, which the land’s shader and the water’s take it to', () => {
    expect(seaLevel).toBe(0);
  });
});
