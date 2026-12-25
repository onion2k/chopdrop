import { describe, expect, it } from 'vitest';
import { STRUCTURES, theIsland } from '../src/arena';
import { HELICOPTER, Helicopter, type Controls } from '../src/helicopter';
import { LOAD, Load, loadSolids, type Under } from '../src/load';
import { seeded } from '../src/random';
import { NO_WATER, watersOf } from '../src/water';

const WIDE = { minX: -1e4, minY: -1e4, maxX: 1e4, maxY: 1e4 };
const still = (x = 0, y = 0, z = 30) => ({ x, y, z, vx: 0, vy: 0, vz: 0 });
const under = (heightAt: (this: void, x: number, y: number) => number, water = NO_WATER): Under => ({
  heightAt,
  surfaceAt: () => water,
});

/** A helicopter and its load over `land`, the load hanging still, and both stepped as the game steps them. */
function flying(dt: number, land = under(() => 0), z = 30) {
  const h = new Helicopter({ bounds: WIDE, heightAt: (x, y) => land.heightAt(x, y) });
  h.place(0, 0, z, 0);
  const load = new Load(land);
  h.carry(true);
  load.take(0, 0, z + LOAD.hook - LOAD.line - LOAD.tall, h);
  return {
    h,
    load,
    fly(seconds: number, controls: Controls, each: () => void = () => {}) {
      for (let k = 0; k < Math.round(seconds / dt); k++) {
        h.tugX = load.tugX;
        h.tugY = load.tugY;
        h.step(dt, controls);
        load.step(dt, h);
        each();
      }
    },
  };
}
const lean = ({ h, load }: { h: Helicopter; load: Load }) => Math.hypot(load.x - h.x, load.y - h.y) / LOAD.line;

describe('the load on its line', () => {
  it('hangs straight down and still under a helicopter that hangs still, and does not pull it', () => {
    const f = flying(1 / 60);
    f.fly(5, { forward: 0, turn: 0, lift: 0 });
    expect(lean(f)).toBeLessThan(1e-6);
    expect(f.load.z).toBeCloseTo(30 + LOAD.hook - LOAD.line - LOAD.tall, 3);
    expect([f.h.x, f.h.y, f.h.z]).toEqual([0, 0, 30]);
  });

  for (const rate of [30, 60, 144])
    it(`lags as it is pulled away, swings through as it is stopped, and is spent, at ${rate} frames a second`, () => {
      const f = flying(1 / rate);
      let behind = 0,
        ahead = 0;
      f.fly(8, { forward: 1, turn: 0, lift: 0 }, () => (behind = Math.min(behind, f.load.x - f.h.x)));
      expect(behind / LOAD.line).toBeLessThan(-0.3);
      f.fly(3, { forward: 0, turn: 0, lift: 0 }, () => (ahead = Math.max(ahead, f.load.x - f.h.x)));
      expect(ahead / LOAD.line).toBeGreaterThan(0.3);
      expect(ahead / LOAD.line).toBeLessThan(0.75);
      f.fly(6, { forward: 0, turn: 0, lift: 0 });
      expect(lean(f)).toBeLessThan(0.05);
    });

  it('swings alike at any frame rate, under the same flying', () => {
    // carried round and to and fro by a sum of the time, so that how it is carried is the same to the bit at each
    const swung = (rate: number) => {
      const load = new Load(under(() => -1e3));
      const h = still(0, 0, 30);
      load.take(0, 0, 30 + LOAD.hook - LOAD.line - LOAD.tall, h);
      const at: number[][] = [];
      for (let k = 1; k <= 12 * rate; k++) {
        const t = k / rate;
        [h.x, h.y] = [12 * (1 - Math.cos(t * 0.9)), 6 * (1 - Math.cos(t * 0.7))];
        [h.vx, h.vy] = [12 * 0.9 * Math.sin(t * 0.9), 6 * 0.7 * Math.sin(t * 0.7)];
        load.step(1 / rate, h);
        if (k % (rate / 2) === 0) at.push([load.x - h.x, load.y - h.y]);
      }
      return at;
    };
    const finest = swung(240);
    for (const rate of [30, 60, 144]) {
      const off = swung(rate).map(([x, y], k) => Math.hypot(x - finest[k][0], y - finest[k][1]));
      expect(Math.max(...off), `at ${rate} frames a second`).toBeLessThan(0.1);
    }
  });

  it('pulls back on what carries it, across the ground and never down, and only so hard', () => {
    const f = flying(1 / 60);
    let most = 0;
    f.fly(0.8, { forward: 1, turn: 0, lift: 0 });
    expect(f.load.tugX).toBeLessThan(-0.3);
    f.fly(20, { forward: 1, turn: 1, lift: 0 }, () => (most = Math.max(most, Math.hypot(f.load.tugX, f.load.tugY))));
    expect(most).toBeGreaterThan(1);
    expect(most).toBeLessThanOrEqual(LOAD.tugMost + 1e-9);
    expect(f.h.z).toBe(30);
  });

  it('never pulls harder than its most, however it is thrown about', () => {
    const load = new Load(under(() => -1e3));
    const h = still();
    load.take(0, 0, h.z + LOAD.hook - LOAD.line - LOAD.tall, h);
    let most = 0;
    for (let k = 0; k < 600; k++) {
      h.vx = k % 20 < 10 ? 60 : -60;
      h.x += h.vx / 60;
      load.step(1 / 60, h);
      most = Math.max(most, Math.hypot(load.tugX, load.tugY));
    }
    expect(most).toBeCloseTo(LOAD.tugMost, 6);
  });

  it('is set down with the line slack, stands where it is put, and comes up again', () => {
    const load = new Load(under(() => 0));
    const h = still(0, 0, 10);
    load.take(0, 0, h.z + LOAD.hook - LOAD.line - LOAD.tall, h);
    expect(load.resting).toBe(true);
    load.step(1 / 60, h);
    expect(load.resting).toBe(false);
    const to = (z: number) => {
      h.vz = Math.sign(z - h.z) * 3;
      while (Math.abs(h.z - z) > 0.03) {
        h.z += h.vz / 60;
        load.step(1 / 60, h);
      }
      h.vz = 0;
      for (let k = 0; k < 60; k++) load.step(1 / 60, h);
    };
    to(4);
    expect(load.resting).toBe(true);
    expect(load.z).toBe(0);
    expect(load.speed).toBe(0);
    expect(load.reach).toBeLessThan(LOAD.line - 1);
    expect(Math.hypot(load.tugX, load.tugY)).toBeLessThan(1e-9);
    to(12);
    expect(load.resting).toBe(false);
    expect(load.z).toBeCloseTo(12 + LOAD.hook - LOAD.line - LOAD.tall, 1);
  });

  it('is dragged along the ground it is on, and pulls back harder for it', () => {
    const f = flying(
      1 / 60,
      under(() => 0),
      5,
    );
    f.fly(4, { forward: 0.4, turn: 0, lift: 0 });
    expect(f.load.resting).toBe(true);
    expect(f.load.x).toBeGreaterThan(5);
    expect(f.load.x).toBeLessThan(f.h.x);
    expect(f.load.z).toBe(0);
  });

  it('floats in water, and is not lost under it', () => {
    const load = new Load(under(() => -20, 3));
    const h = still(0, 0, 6);
    load.take(0, 0, 3 - LOAD.floats, h);
    for (let k = 0; k < 120; k++) load.step(1 / 60, h);
    expect(load.z).toBeCloseTo(3 - LOAD.floats, 6);
    expect(load.resting).toBe(true);
    // nor hung under it, by a helicopter put low over it somewhere else
    h.x = 300;
    load.step(1 / 60, h);
    expect(load.z).toBeCloseTo(3 - LOAD.floats, 6);
    expect(load.height).toBeCloseTo(0, 6);
  });

  it('is hung still under a helicopter that has been put somewhere else', () => {
    const load = new Load(under(() => 0));
    const h = still();
    load.take(0, 0, h.z + LOAD.hook - LOAD.line - LOAD.tall, h);
    h.x = 500;
    h.z = 80;
    load.step(1 / 60, h);
    expect([load.x, load.y]).toEqual([500, 0]);
    expect(load.z).toBeCloseTo(80 + LOAD.hook - LOAD.line - LOAD.tall, 9);
    expect(load.speed).toBe(0);
    expect(Math.hypot(load.tugX, load.tugY)).toBe(0);
    // and one hooked from out of the line's reach is hung as well, and not left behind it
    load.take(0, 0, 0, h);
    expect(load.reach).toBeCloseTo(LOAD.line, 9);
  });

  it('let go of, stays where it is and pulls nothing', () => {
    const f = flying(
      1 / 60,
      under(() => 0),
      5,
    );
    f.fly(1, { forward: 0.4, turn: 0, lift: 0 });
    f.load.release();
    const { x, y, z } = f.load;
    f.fly(1, { forward: 1, turn: 0, lift: 0 });
    expect([f.load.x, f.load.y, f.load.z]).toEqual([x, y, z]);
    expect(Math.hypot(f.load.tugX, f.load.tugY)).toBe(0);
  });

  it('knocks off a tower and is never left in one, and says how hard', () => {
    const tower = STRUCTURES.find((b) => b.kind === 'tower')!;
    const solid = loadSolids([tower]);
    const load = new Load(
      under(() => tower.z),
      solid,
    );
    const back = tower.length / 2 + 16;
    const z = tower.z + 12;
    const [c, s] = [Math.cos(tower.yaw), Math.sin(tower.yaw)];
    const h = { ...still(tower.x - c * back, tower.y - s * back, z), vx: c * 12, vy: s * 12 };
    load.take(h.x, h.y, z + LOAD.hook - LOAD.line - LOAD.tall, h);
    let hard = 0;
    // the helicopter stops short, and the load swings on into the face
    for (let k = 0; k < 240; k++) {
      if (k === 60) h.vx = h.vy = 0;
      h.x += h.vx / 60;
      h.y += h.vy / 60;
      load.step(1 / 60, h);
      hard = Math.max(hard, load.knocked);
      expect(solid.inside(load).depth).toBeLessThan(1e-6);
    }
    expect(hard).toBeGreaterThan(1);
  });

  it('caught under something, comes free of it before the line is much too long', () => {
    const deck = { ...STRUCTURES.find((b) => b.kind === 'deck')!, x: 0, y: 0, z: 10, yaw: 0, length: 40, width: 12 };
    const load = new Load(
      under(() => 0),
      loadSolids([deck]),
    );
    const h = still(0, 9, 14);
    load.take(0, 5, 8, h);
    let longest = 0;
    for (let k = 0; k < 600; k++) {
      h.vz = 3;
      h.z += 3 / 60;
      load.step(1 / 60, h);
      longest = Math.max(longest, load.reach);
    }
    expect(longest).toBeLessThan(LOAD.line + LOAD.give + 0.3);
    expect(load.z).toBeGreaterThan(deck.z + deck.height);
    expect(load.snagged).toBe(false);
  });

  it('caught under something on the ground, comes free as well, and hung in the middle of something comes out of it', () => {
    // an arch so low that the crate stands under it, and the ground holds it where the line cannot draw it up
    const slab = {
      ...STRUCTURES.find((b) => b.kind === 'deck')!,
      x: 0,
      y: 0,
      z: 1.9,
      yaw: 0,
      length: 60,
      width: 60,
      height: 1,
    };
    const solid = loadSolids([slab]);
    const load = new Load(
      under(() => 0),
      solid,
    );
    const h = still(0, 0, 6);
    load.take(0, 0, 0, h);
    let longest = 0;
    for (let k = 0; k < 300; k++) {
      h.vz = 3;
      h.z += 3 / 60;
      load.step(1 / 60, h);
      longest = Math.max(longest, load.reach);
    }
    expect(longest).toBeLessThan(LOAD.line + LOAD.give + 0.3);
    expect(load.z).toBeGreaterThan(slab.z + slab.height);
    // put with the slab where the crate would hang: it is said to be caught in it until it is out
    Object.assign(h, still(500, 0, 60));
    load.step(1 / 60, h);
    Object.assign(h, still(0, 0, 8.6));
    load.step(1 / 60, h);
    expect(solid.holds(load)).toBe(true);
    expect(load.snagged).toBe(true);
    for (let k = 0; k < 120; k++) {
      h.vz = 3;
      h.z += 3 / 60;
      load.step(1 / 60, h);
    }
    expect(load.snagged).toBe(false);
  });

  for (const rate of [30, 60, 144])
    it(`is on a line of its length and over the ground, wherever it is flown over the island, at ${rate} frames a second`, () => {
      const { ground, bounds } = theIsland();
      const waters = watersOf(theIsland());
      const land: Under = {
        heightAt: (x, y) => ground.heightAt(x, y),
        surfaceAt: (x, y) => waters.flownAt(x, y),
      };
      const random = seeded(rate);
      let longest = 0,
        dragged = 0;
      for (let go = 0; go < 60; go++) {
        const h = new Helicopter({ bounds, ...land });
        h.carry(true);
        const at = (lo: number, hi: number) => lo + random() * (hi - lo);
        h.placeAbove(
          at(bounds.minX + 60, bounds.maxX - 60),
          at(bounds.minY + 60, bounds.maxY - 60),
          at(1, 30),
          at(-3, 3),
        );
        const load = new Load(land);
        load.take(0, 0, 0, h);
        const controls = { forward: at(-1, 1), turn: at(-1, 1), lift: at(-1, 0.4), strafe: at(-1, 1) };
        for (let k = 0; k < 6 * rate; k++) {
          h.tugX = load.tugX;
          h.tugY = load.tugY;
          h.step(1 / rate, controls);
          load.step(1 / rate, h);
          longest = Math.max(longest, load.reach);
          if (load.resting) dragged++;
          if (!(load.z >= load.floorAt(load.x, load.y))) expect.fail(`under the ground: ${load.z}`);
        }
      }
      expect(dragged).toBeGreaterThan(rate * 5);
      expect(longest).toBeLessThan(LOAD.line + 0.05);
    });
});

describe('the helicopter with a load', () => {
  const run = (loaded: boolean, controls: Controls, seconds: number, z = 60) => {
    const h = new Helicopter({ bounds: WIDE, heightAt: () => 0 });
    h.place(0, 0, z, 0);
    h.carry(loaded);
    for (let k = 0; k < seconds * 60; k++) h.step(1 / 60, controls);
    return h;
  };

  it('goes and climbs slower than without one', () => {
    expect(run(true, { forward: 1, turn: 0, lift: 0 }, 12).speed).toBeCloseTo(HELICOPTER.loaded.speed, 0);
    expect(run(false, { forward: 1, turn: 0, lift: 0 }, 12).speed).toBeCloseTo(HELICOPTER.maxSpeed, 0);
    expect(run(true, { forward: 0, turn: 0, lift: 1 }, 4).vz).toBeCloseTo(HELICOPTER.loaded.climb, 1);
  });

  it('is never landed, and is held clear of the lid of what it carries', () => {
    const h = run(true, { forward: 0, turn: 0, lift: -1 }, 20);
    expect(h.z).toBe(HELICOPTER.loaded.over);
    expect(h.landed).toBe(false);
    expect(h.z).toBeGreaterThan(LOAD.tall);
    // let go of it, it is let down onto the ground
    h.carry(false);
    for (let k = 0; k < 300; k++) h.step(1 / 60, { forward: 0, turn: 0, lift: -1 });
    expect(h.landed).toBe(true);
  });

  it('given one on the ground is up off it, on the same step', () => {
    const h = run(false, { forward: 0, turn: 0, lift: 0 }, 1, 0);
    expect(h.landed).toBe(true);
    h.carry(true);
    expect(h.z).toBe(HELICOPTER.loaded.over);
  });
});
