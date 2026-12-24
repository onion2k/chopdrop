/** The falls: which stretches of a river are one, how white the water is where one lands, and the mist that hangs there. */
import { SPRITE_STRIDE } from 'artshape-render/game/particles';
import { describe, expect, it } from 'vitest';
import { theIsland } from '../src/arena';
import { FALLS } from '../src/clear-water';
import {
  BOIL,
  FALLING,
  FALL_MIST,
  FallMist,
  RAPIDS,
  boilAt,
  evened,
  fallsOf,
  landedOf,
  rapidAt,
  rapidsOf,
  whiten,
  type Fall,
} from '../src/falls';
import { riverSheet } from '../src/river-sheet';

const island = theIsland();

/** A river going east, by how high it is at each of its metres. */
const river = (height: (x: number) => number, long = 60, half = 3) => ({
  rivers: [{ points: Float32Array.from(Array.from({ length: long }, (_, x) => [x, 0, height(x), half]).flat()) }],
});
/** Down from `top` over metres 20 to 30, by so much. */
const over = (down: number) => river((x) => 40 - (down * Math.min(10, Math.max(0, x - 20))) / 10);

describe('where the falls are', () => {
  it('is at the foot of each stretch as steep as is white, going the way the river goes', () => {
    const [fall, ...rest] = fallsOf(over(12));
    expect(rest).toHaveLength(0);
    // near enough: how steep it is is taken over so many metres of the way
    expect(Math.abs(fall.x - 30)).toBeLessThanOrEqual(FALLING.over);
    expect(fall.y).toBe(0);
    expect(fall.z).toBeCloseTo(28, 0);
    expect([fall.alongX, fall.alongY]).toEqual([1, 0]);
    expect(fall.drop).toBeCloseTo(12, 0);
    expect(fall.half).toBe(3);
  });

  it('is nowhere on a river that only runs down, nor over a step of a metre or two', () => {
    expect(fallsOf(river((x) => 40 - x * FALLS.slope * 0.8))).toHaveLength(0);
    expect(fallsOf(river((x) => 40 - (x > 20 ? FALLING.least * 0.8 : 0)))).toHaveLength(0);
  });

  it('is one place for a fall with a ledge in it, and two for two falls with a pool between them', () => {
    const steps = (gap: number) =>
      river((x) => 60 - Math.min(8, Math.max(0, x - 10)) - Math.min(8, Math.max(0, x - 18 - gap)));
    expect(fallsOf(steps(1))).toHaveLength(1);
    expect(fallsOf(steps(12))).toHaveLength(2);
  });

  it('is by how high the water is drawn, where it is told: the sheet goes down with the ground and the river’s own points do not', () => {
    const [fall] = fallsOf(over(12), (x) => 40 - 12 * Math.min(1, Math.max(0, (x - 20) / 4)));
    expect(fall.x).toBeLessThanOrEqual(24 + FALLING.over);
    expect(fall.z).toBeCloseTo(28, 1);
  });

  it('is in a good many places on the island, all of them falls of some height', () => {
    const falls = fallsOf(island);
    expect(falls.length).toBeGreaterThan(8);
    for (const f of falls) {
      expect(f.drop).toBeGreaterThanOrEqual(FALLING.least);
      expect(Math.hypot(f.alongX, f.alongY)).toBeCloseTo(1, 5);
    }
  });
});

describe('the broken water between two', () => {
  /** Two steps of four metres down, with so much level water between them. */
  const steps = (gap: number) =>
    river((x) => 60 - Math.min(4, Math.max(0, x - 10)) - Math.min(4, Math.max(0, x - 14 - gap)), 90);

  it('is white from the one to the next where they are near, and is clear where they are not', () => {
    const [rapid, ...rest] = rapidsOf(steps(15));
    expect(rest).toHaveLength(0);
    for (let x = 14; x <= 29; x++) expect(rapidAt([rapid], x, 0, 56), `${x}`).toBe(RAPIDS.froth);
    expect(rapidAt([rapid], 2, 0, 60)).toBe(0);
    expect(rapidAt([rapid], 40, 0, 52)).toBe(0);
    expect(rapidsOf(steps(RAPIDS.apart + 5))).toHaveLength(0);
  });

  it('is from bank to bank and no farther, and not on water over it or under it', () => {
    const rapids = rapidsOf(steps(15));
    expect(rapidAt(rapids, 20, 3, 56)).toBe(RAPIDS.froth);
    expect(rapidAt(rapids, 20, 3 + RAPIDS.past + 0.1, 56)).toBe(0);
    expect(rapidAt(rapids, 20, 0, 62)).toBe(0);
  });

  it('is told with the falls’ own white, and where both are it is the whiter', () => {
    const sheet = { positions: [20, 0, 56, 30, 0, 56], normals: Float32Array.of(0, 0, 1, 0, 0, 1) };
    const fall: Fall = { x: 30, y: 0, z: 56, alongX: 1, alongY: 0, half: 3, drop: 4 };
    whiten(sheet, [fall], 0, rapidsOf(steps(15)));
    expect(sheet.normals[2]).toBeCloseTo(1 + RAPIDS.froth, 5);
    expect(sheet.normals[5]).toBeCloseTo(2, 5);
  });

  it('is on some of the island’s rivers, and on none of them all the way down', () => {
    const rapids = rapidsOf(island);
    expect(rapids.length).toBeGreaterThan(4);
    const points = rapids.reduce((n, r) => n + r.points.length / 3, 0);
    expect(points).toBeLessThan(0.2 * island.rivers.reduce((n, r) => n + r.points.length / 4, 0));
  });
});

describe('the white where one lands', () => {
  const fall: Fall = { x: 0, y: 0, z: 10, alongX: 1, alongY: 0, half: 3, drop: 12 };

  it('is whitest where it lands, thins to nothing within its reach, and goes on downstream and hardly back up', () => {
    expect(boilAt([fall], 0, 0, 10)).toBe(1);
    expect(boilAt([fall], 5, 0, 10)).toBeGreaterThan(boilAt([fall], -5, 0, 10));
    expect(boilAt([fall], (BOIL.most + 2) * (1 + BOIL.on), 0, 10)).toBe(0);
    for (const y of [1, 2, 4]) expect(boilAt([fall], 0, y, 10)).toBeCloseTo(boilAt([fall], 0, -y, 10), 9);
  });

  it('is not on water over it or under it, though it is as near across', () => {
    expect(boilAt([fall], 0, 0, 16)).toBe(0);
    expect(boilAt([fall], 0, 0, 4)).toBe(0);
  });

  it('reaches farther on a sheet whose corners are far apart, by as much, or it was cut off where the river’s sheet meets the sea’s', () => {
    expect(boilAt([fall], 5, 0, 10, 4)).toBeGreaterThan(boilAt([fall], 5, 0, 10));
    expect(boilAt([fall], 0, 3.9, 10, 4)).toBe(1);
    const flat = () => ({ positions: [0, 5, 10], normals: Float32Array.of(0, 0, 1) });
    const [fine, coarse] = [flat(), flat()];
    whiten(fine, [fall]);
    whiten(coarse, [fall], 4);
    expect(coarse.normals[2]).toBeGreaterThan(fine.normals[2]);
  });

  it('is told by how long the sheet’s way up is there, and which way that is is left as it was', () => {
    const sheet = {
      positions: [0, 0, 10, 4, 0, 10, 50, 0, 10],
      normals: Float32Array.of(0.6, 0, 0.8, 0, 0, 1, 0, 0, 1),
    };
    whiten(sheet, [fall]);
    const [a, b, c] = [0, 3, 6].map((o) => sheet.normals.subarray(o, o + 3));
    expect(Math.hypot(...a)).toBeCloseTo(2, 5);
    expect(a[0] / a[2]).toBeCloseTo(0.75, 5);
    expect(Math.hypot(...b)).toBeCloseTo(1 + boilAt([fall], 4, 0, 10), 5);
    expect(Array.from(c)).toEqual([0, 0, 1]);
  });
});

describe('the mist at a fall', () => {
  const at = (x: number, drop = 12): Fall => ({ x, y: 0, z: 10, alongX: 0, alongY: 1, half: 3, drop });
  const FROM = 5;
  const room = () => new Float32Array((FROM + FallMist.sprites) * SPRITE_STRIDE).fill(-7);
  const puff = (d: Float32Array, k: number) => d.subarray((FROM + k) * SPRITE_STRIDE, (FROM + k + 1) * SPRITE_STRIDE);
  /** Which of the falls each place's puffs are at, by how near they are: -1 for a place with nothing in it. */
  const places = (d: Float32Array, falls: Fall[]) =>
    Array.from({ length: FALL_MIST.falls }, (_, slot) => {
      const of = Array.from({ length: FALL_MIST.puffs }, (_, k) => puff(d, slot * FALL_MIST.puffs + k)).filter(
        (p) => p[7] > 0,
      );
      return of.length ? falls.findIndex((f) => Math.hypot(f.x - of[0][0], f.y - of[0][1]) < 12) : -1;
    });

  it('is a few thin puffs at the foot, over the water and drifting on, after whatever else is in the list', () => {
    const [data, falls] = [room(), [at(0)]];
    expect(new FallMist(falls).write(data, FROM, 3, [60, 0, 30])).toBe(FROM + FallMist.sprites);
    // what is before its place in the list is none of its own
    expect(Array.from(data.subarray(0, FROM * SPRITE_STRIDE)).every((v) => v === -7)).toBe(true);
    let seen = 0;
    for (let k = 0; k < FALL_MIST.puffs; k++) {
      const p = puff(data, k);
      expect(Math.hypot(p[0], p[1])).toBeLessThan(8);
      expect(p[2]).toBeGreaterThan(10);
      expect(p[2]).toBeLessThan(10 + 2 * FALL_MIST.rise);
      expect(p[7]).toBeLessThanOrEqual(FALL_MIST.alpha);
      if (p[7] > 0) seen++;
    }
    expect(seen).toBeGreaterThan(FALL_MIST.puffs / 2);
  });

  it('is none with no fall in range, and comes in over a stretch of it, not all at once', () => {
    const thickest = (off: number) => {
      const data = room();
      const n = new FallMist([at(0)]).write(data, FROM, 3, [off, 0, 10]);
      return n === FROM ? 0 : Math.max(...Array.from({ length: FALL_MIST.puffs }, (_, k) => puff(data, k)[7]));
    };
    expect(new FallMist([at(0)]).write(room(), FROM, 3, [FALL_MIST.range + 1, 0, 10])).toBe(FROM);
    expect(new FallMist([]).write(room(), FROM, 3, [0, 0, 0])).toBe(FROM);
    expect(thickest(FALL_MIST.range - 1)).toBeLessThan(0.05 * thickest(100));
    expect(thickest(FALL_MIST.near - 1)).toBeCloseTo(thickest(100), 5);
  });

  it('is at the falls nearest the eye, no more than it has room for, and keeps each in its place while it is in range', () => {
    const falls = [0, 40, 80, 120, 160, 200].map((x) => at(x));
    const mist = new FallMist(falls);
    const data = room();
    mist.write(data, FROM, 3, [0, 0, 10]);
    const first = places(data, falls);
    expect([...first].sort()).toEqual([0, 1, 2, 3]);
    // further on, but with all four in range yet: none is moved for one that has come nearer, or its puffs would change their shapes
    mist.write(data, FROM, 3.01, [200, 0, 10]);
    expect(places(data, falls)).toEqual(first);
    // and out of range of the first of them, its place goes to the nearest that has none, and the others stay
    mist.write(data, FROM, 3.02, [FALL_MIST.range + 5, 0, 10]);
    const after = places(data, falls);
    expect(after).not.toContain(0);
    first.forEach((f, slot) => f !== 0 && expect(after[slot]).toBe(f));
    expect(after[first.indexOf(0)]).toBe(5);
  });

  it('leaves nothing of a fall that has gone out of range in its place', () => {
    const mist = new FallMist([at(0), at(300)]);
    const data = room();
    mist.write(data, FROM, 3, [100, 0, 10]);
    expect(places(data, [at(0), at(300)])).toEqual([0, 1, -1, -1]);
    mist.write(data, FROM, 3, [320, 0, 10]);
    expect(places(data, [at(0), at(300)])).toEqual([-1, 1, -1, -1]);
  });

  it('is the same for the same time, however it was come to, and is in the light there is', () => {
    const [a, b] = [room(), room()];
    const [one, two] = [new FallMist([at(0)]), new FallMist([at(0)])];
    for (const t of [1, 9.5, 77]) one.write(a, FROM, t, [60, 0, 30]);
    two.write(b, FROM, 77, [60, 0, 30]);
    expect(Array.from(a)).toEqual(Array.from(b));
    two.write(b, FROM, 77, [60, 0, 30], { air: [0.5, 0.25, 0.1], dark: 1 });
    [0.5, 0.25, 0.1].forEach((share, c) => expect(puff(b, 0)[4 + c]).toBeCloseTo(puff(a, 0)[4 + c] * share, 5));
  });
});

describe('the foot of a steep part of a sheet', () => {
  /** A strip of a sheet two corners wide, so high at each metre along it. */
  const strip = (heights: number[]) => {
    const positions = heights.flatMap((z, x) => [3 * x, 0, z, 3 * x, 3, z]);
    const indices = heights.slice(1).flatMap((_, x) => [2 * x, 2 * x + 2, 2 * x + 3, 2 * x, 2 * x + 3, 2 * x + 1]);
    return { positions, indices };
  };

  it('is white where it lands and less a step farther out, and is not white over the lip', () => {
    const white = landedOf(strip([10, 10, 10, 6, 0.4, 0, 0, 0, 0, 0]));
    const along = Array.from({ length: 10 }, (_, x) => [white[2 * x], white[2 * x + 1]]);
    // the last bit it comes down is hardly a fall, and is where it lands
    const foot = along.findIndex(([a]) => a > 0);
    expect(foot).toBe(4);
    expect(along[foot]).toEqual([1, 1]);
    expect(along[foot + 1][0]).toBeGreaterThan(0.4);
    expect(along[foot + 1][0]).toBeLessThan(1);
    expect(along[foot + 3]).toEqual([0, 0]);
    expect(Math.max(...landedOf(strip([4, 3.9, 3.8, 3.7, 3.6, 3.5])))).toBe(0);
  });

  it('leaves no fall of the island to end in a hem: what is level beside the foot of one is white', () => {
    const sheet = riverSheet(island, 0.16);
    const white = landedOf(sheet);
    const some = white.filter((v) => v > 0).length;
    expect(some).toBeGreaterThan(60);
    expect(some).toBeLessThan(0.1 * white.length);
  });
});

describe('which way a fall is drawn out', () => {
  const steep = (n: ArrayLike<number>, v: number) => n[v + 2] / Math.hypot(n[v], n[v + 1], n[v + 2]) < 0.94;
  const between = (n: ArrayLike<number>, a: number, m: ArrayLike<number>, b: number) => {
    const off = Math.atan2(n[a + 1], n[a]) - Math.atan2(m[b + 1], m[b]);
    return (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) * 180) / Math.PI;
  };
  /** How far the way a sheet faces turns along each edge of it that is steep at both ends, in degrees, the least first. */
  const turns = ({ normals: n, indices }: ReturnType<typeof riverSheet>) => {
    const found: number[] = [];
    for (let t = 0; t < indices.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [3 * indices[t + k], 3 * indices[t + ((k + 1) % 3)]];
        if (steep(n, a) && steep(n, b)) found.push(between(n, a, n, b));
      }
    return found.sort((a, b) => a - b);
  };

  it('is the way all of it near by goes down, and not that of each fold of the sheet, or its strands meet down the middle as on a feather', () => {
    const sheet = riverSheet(island, 0.16);
    const at = (of: number[], share: number) => of[Math.floor(share * of.length)];
    const before = turns(sheet);
    expect(at(before, 0.97)).toBeGreaterThan(30);
    evened(sheet);
    const after = turns(sheet);
    expect(after).toHaveLength(before.length);
    expect(at(after, 0.9)).toBeLessThan(11);
    expect(at(after, 0.97)).toBeLessThan(24);
  });

  it('is down it still, and hardly anywhere across it: water that turns at the foot of a fall does not fall sideways', () => {
    const sheet = riverSheet(island, 0.16);
    const was = sheet.normals.slice();
    evened(sheet);
    const off: number[] = [];
    for (let v = 0; v < was.length; v += 3) if (steep(was, v)) off.push(between(was, v, sheet.normals, v));
    off.sort((a, b) => a - b);
    expect(off[Math.floor(0.9 * off.length)]).toBeLessThan(25);
    expect(off.filter((d) => d > 60).length / off.length).toBeLessThan(0.02);
  });

  it('leaves how steep it is there, and how white, as they were', () => {
    const sheet = riverSheet(island, 0.16);
    whiten(sheet, fallsOf(island));
    const was = sheet.normals.slice();
    evened(sheet);
    let moved = 0;
    for (let v = 0; v < was.length; v += 3) {
      const [a, b] = [was, sheet.normals].map((n) => [Math.hypot(n[v], n[v + 1]), n[v + 2]]);
      expect(b[0]).toBeCloseTo(a[0], 4);
      expect(b[1]).toBe(a[1]);
      if (Math.hypot(was[v] - sheet.normals[v], was[v + 1] - sheet.normals[v + 1]) > 0.01) moved++;
    }
    expect(moved).toBeGreaterThan(100);
  });

  it('is left alone where the water is all but level, and where there is nothing steep beside it', () => {
    const n = Float32Array.of(0.05, 0.02, 0.998, 0.6, 0, 0.8);
    const sheet = { positions: [25, 0, 40, 25, 80, 40], normals: n.slice() };
    evened(sheet);
    expect([...sheet.normals]).toEqual([...n]);
  });
});
