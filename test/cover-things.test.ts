/** What stands and lies on the ground: the same each time a place is come back to, none of it hard and high where a helicopter may be set down, and none over what has to be found. */
import { describe, expect, it } from 'vitest';
import { HELICOPTER, HOVER_OVER_WATER } from '../src/helicopter';
import { BARE } from '../src/cover-kept';
import { newSite } from '../src/cover-land';
import { PLANT_SHAPES, SHAPES, TALL } from '../src/cover-meshes';
import { MOST, THING, TOLD, Things, newThing } from '../src/cover-store';
import { CELL, FURTHEST, REACH, ROOM, ceilingAt, fillCell, landmarks, wholeAt } from '../src/cover-things';
import { cornersOf, placed, spread, theGround } from './cover-ground';

const { land, shapes } = theGround();
const { extents } = shapes;
const marks = landmarks(land, extents);
const across = Math.floor((land.squares * land.cell) / CELL.side);

/** Everything on the island, one after another: what a cell holds, and what is seen from far off. */
function* everything(each = 1): Generator<{ things: Things; k: number }> {
  const things = new Things(ROOM);
  for (let j = 0; j < across; j++)
    for (let i = (j * 7) % each; i < across; i += each) {
      const many = fillCell(land, extents, i, j, things, 0);
      for (let k = 0; k < many; k++) yield { things, k };
    }
  for (let k = 0; k < marks.count; k++) yield { things: marks.things, k };
}
const isHard = (shape: number): boolean => shape >= PLANT_SHAPES.length;

describe('a cell of the ground', () => {
  it('holds the same things whenever it is filled, and wherever in the list', () => {
    const [one, other] = [new Things(ROOM), new Things(3 * ROOM)];
    let most = 0;
    for (let k = 0; k < 300; k++) {
      const [i, j] = [Math.floor(spread(k, 0) * across), Math.floor(spread(k, 1) * across)];
      const many = fillCell(land, extents, i, j, one, 0);
      fillCell(land, extents, (i * 7) % across, (j * 5) % across, other, ROOM);
      expect(fillCell(land, extents, i, j, other, 2 * ROOM)).toBe(many);
      expect(other.words.subarray(2 * ROOM * THING, (2 * ROOM + many) * THING)).toEqual(
        one.words.subarray(0, many * THING),
      );
      most = Math.max(most, many);
    }
    expect(most).toBeGreaterThan(20);
    expect(most).toBeLessThanOrEqual(ROOM);
  });

  it('is seen no further than cells are filled, and is stretched no more than it is said to be', () => {
    let furthest = 0;
    const tall = [2, 0];
    for (const { things, k } of everything(5)) {
      const reach = things.told[k * TOLD + 4];
      const up = (((things.words[k * THING + 5] >>> 16) & 255) / 255) * MOST.tall;
      tall[0] = Math.min(tall[0], up);
      tall[1] = Math.max(tall[1], up);
      if (things === marks.things) expect(reach).toBeLessThanOrEqual(FURTHEST);
      else furthest = Math.max(furthest, reach);
    }
    expect(furthest).toBeGreaterThan(REACH * 0.8);
    expect(furthest).toBeLessThanOrEqual(REACH);
    expect(tall[0]).toBeGreaterThan(TALL.low - 0.01);
    expect(tall[1]).toBeLessThan(TALL.high + 0.01);
  });
});

describe('what grows, as somebody flies up to it', () => {
  it('takes a second or more to come, as fast as it can be flown at, and is all there before it is as near as the helicopter', () => {
    let some = 0;
    for (const { things, k } of everything(5)) {
      if (isHard(things.shapes[k])) continue;
      some++;
      const reach = things.told[k * TOLD + 4];
      const whole = wholeAt(reach);
      const name = SHAPES[things.shapes[k]];
      expect((reach - whole) / HELICOPTER.maxSpeed, `${name} seen from ${reach} m`).toBeGreaterThan(1);
      // the camera is no nearer than this to what is under the helicopter
      expect(whole, `${name} seen from ${reach} m`).toBeGreaterThan(12);
    }
    expect(some).toBeGreaterThan(20000);
  });
});

describe('what is hard', () => {
  it('stands no higher than the skids on ground a helicopter may be set down on, nor as high as it hangs over water, by its own corners', () => {
    const s = newSite();
    let [looked, highest, deepest] = [0, 0, 0];
    for (const { things, k } of everything(2)) {
      const shape = things.shapes[k];
      if (!isHard(shape)) continue;
      looked++;
      for (const [x, y, z] of cornersOf(shapes, things, k, 1)) {
        land.at(x, y, s);
        if (s.slope > 0.6) continue;
        if (s.under > 0.05) deepest = Math.max(deepest, z - s.z - s.under);
        else highest = Math.max(highest, z - s.z);
      }
    }
    expect(looked).toBeGreaterThan(10000);
    expect(highest).toBeGreaterThan(0.3);
    expect(highest).toBeLessThan(0.65);
    expect(deepest).toBeLessThan(HOVER_OVER_WATER - 0.2);
  }, 30000);

  it('is allowed the height that every place under it allows', () => {
    const s = newSite();
    for (let k = 0; k < 3000; k++) {
      const [x, y] = [land.originX + 1530 * spread(k, 0), land.originY + 1530 * spread(k, 1)];
      const r = 2 * spread(k, 2);
      const top = ceilingAt(land, x, y, r);
      land.at(x, y, s);
      if (s.slope < 0.6 && s.under <= 0) expect(top - s.z).toBeLessThanOrEqual(0.6 + 1e-6);
      expect(ceilingAt(land, x, y, r)).toBe(top);
      expect(top).toBeLessThanOrEqual(ceilingAt(land, x, y, 0) + 1e-9);
    }
  });
});

describe('the rim of a pool that stands over a drop', () => {
  // the pool at the head of the west falls, whose rim is one row of the land's corners with ten metres of rock under it
  const level = land.waterAt(-384, 36);
  const stones = (function* () {
    for (let k = 0; k < marks.count; k++) {
      const [x, y, z, size] = marks.things.told.subarray(k * TOLD, k * TOLD + 4);
      if (isHard(marks.things.shapes[k]) && Math.abs(x + 387) < 8 && Math.abs(y - 36) < 9) yield { k, x, y, z, size };
    }
  })();
  const here = [...stones].map((s) => {
    let [top, foot] = [-Infinity, Infinity];
    for (const [, , z] of cornersOf(shapes, marks.things, s.k, 0)) [top, foot] = [Math.max(top, z), Math.min(foot, z)];
    return { ...s, top, foot };
  });
  const { terrain } = land.island;
  const round = (x: number, y: number, r: number): number[] =>
    [-r, 0, r].flatMap((dx) => [-r, 0, r].map((dy) => terrain.heightAt(x + dx, y + dy)));
  const atRim = here.filter((s) => Math.abs(s.top - level) < 0.7 && Math.min(...round(s.x, s.y, 3)) < level - 7);

  it('is broken by stones, no two alike, or it was as straight as a tank’s', () => {
    expect(atRim.length).toBeGreaterThan(8);
    expect(atRim.length).toBeLessThan(40);
    expect(new Set(atRim.map((s) => s.size.toFixed(2))).size).toBeGreaterThan(atRim.length - 3);
  });

  it('is dammed where it has a gap, with a stone that goes down to the ground there and shuts the water in', () => {
    // where two corners of the rim are across a square from each other and the land between them is metres under the water
    const [x, y] = [-388.5, 31.5];
    expect(level - terrain.heightAt(x, y)).toBeGreaterThan(4);
    const dam = here.filter((s) => Math.hypot(s.x - x, s.y - y) < 1.2 && s.size > 3);
    expect(dam.length).toBeGreaterThan(0);
    expect(Math.min(...dam.map((s) => s.foot))).toBeLessThan(level - 3);
    expect(Math.max(...dam.map((s) => s.top))).toBeGreaterThan(level + 0.1);
    // on a machine that has fewer of them drawn as well, which goes by their rank
    for (const { k } of dam) expect(marks.things.told[k * TOLD + 5]).toBe(0);
  });

  it('has none of them as high over the water as a helicopter hangs, nor any out in it where a bucket is let down', () => {
    for (const s of atRim) {
      expect(s.top - level).toBeLessThan(0.6);
      expect(Math.max(...round(s.x, s.y, 1), ...round(s.x, s.y, 2)), `${s.x}, ${s.y}`).toBeGreaterThan(level - 1.5);
    }
  });
});

describe('where a player has something to find or to land on', () => {
  it('has nothing over it', () => {
    const kept: [number, number, number][] = [
      ...placed.pads.map((p): [number, number, number] => [p.x, p.y, p.radius + 1]),
      ...placed.packages.map((p): [number, number, number] => [p.x, p.y, 1.5]),
      ...placed.people.map((p): [number, number, number] => [p.x, p.y, 2]),
      ...placed.fires.map((p): [number, number, number] => [p.x, p.y, BARE.fire - 1.5]),
    ];
    // by the squares they are in, or it is every thing against every place
    const near = new Map<string, [number, number, number][]>();
    const key = (x: number, y: number) => `${Math.floor(x / 32)} ${Math.floor(y / 32)}`;
    for (const k of kept)
      for (const dx of [-32, 0, 32])
        for (const dy of [-32, 0, 32]) {
          const at = key(k[0] + dx, k[1] + dy);
          near.set(at, [...(near.get(at) ?? []), k]);
        }
    let close = 0;
    for (const { things, k } of everything()) {
      const [x, y, , size] = things.told.subarray(k * TOLD, k * TOLD + 4);
      const reach = size * extents[things.shapes[k]].round;
      for (const [px, py, round] of near.get(key(x, y)) ?? []) {
        const off = Math.hypot(x - px, y - py) - reach;
        if (off < round + 6) close++;
        expect(off, `${SHAPES[things.shapes[k]]} at ${x}, ${y}`).toBeGreaterThan(round);
      }
    }
    expect(close).toBeGreaterThan(100);
  }, 30000);
});

describe('what is seen from far off', () => {
  it('is all kept, to the far shore of the island, and under the room there is', () => {
    expect(marks.count).toBeGreaterThan(40000);
    expect(marks.count).toBeLessThan(140000 * 0.8);
    const y = Array.from({ length: marks.count }, (_, k) => marks.things.told[k * TOLD + 1]);
    const [least, most] = y.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
    // a list that filled up would lack the last of it
    expect(y.filter((v) => v > most - (most - least) / 10).length).toBeGreaterThan(300);
    expect(most).toBeGreaterThan(400);
  });

  it('is sorted into its blocks, each as low and as high as what is in it', () => {
    const { first, side, low, high, things } = marks;
    expect(first[first.length - 1]).toBe(marks.count);
    for (let q = 0; q < marks.across ** 2; q++)
      for (let k = first[q]; k < first[q + 1]; k++) {
        const [x, y, z] = things.told.subarray(k * TOLD, k * TOLD + 3);
        expect(Math.floor((y - land.originY) / side) * marks.across + Math.floor((x - land.originX) / side)).toBe(q);
        expect(z >= low[q] && z <= high[q]).toBe(true);
      }
  });

  it('is on the hillsides and along the water, and not in the middle of a lake', () => {
    const s = newSite();
    let [deep, banks] = [0, 0];
    for (let k = 0; k < marks.count; k++) {
      land.at(marks.things.told[k * TOLD], marks.things.told[k * TOLD + 1], s);
      if (!isHard(marks.things.shapes[k]) && s.under > 0.55) deep++;
      if (s.fresh < 6) banks++;
    }
    expect(deep).toBe(0);
    expect(banks).toBeGreaterThan(4000);
  });
});

describe('a thing as it is packed', () => {
  it('is read back as it was put, to what the packing can say', () => {
    const things = new Things(2);
    const t = Object.assign(newThing(), { shape: 3, x: 12.5, y: -340.25, z: 61.125, size: 2.5, reach: 230, rank: 0.4 });
    things.put(1, t);
    const o = THING;
    expect([...new Float32Array(things.words.buffer, o * 4, 3)]).toEqual([12.5, -340.25, 61.125]);
    expect(((things.words[o + 3] & 0xffff) / 65535) * 16).toBeCloseTo(2.5, 3);
    expect(((things.words[o + 3] >>> 16) / 65535) * 512).toBeCloseTo(230, 1);
    expect([...things.told.subarray(TOLD, 2 * TOLD)].map((v) => +v.toFixed(3))).toEqual([
      12.5, -340.25, 61.125, 2.5, 230, 0.4,
    ]);
  });
});
