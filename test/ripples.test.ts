/** The rings on the water: spreading from under the rotor and from the bucket, by the game's time, out of a pool that is sized once. */
import { RING_FLOATS, RING_SLOTS, packRings } from 'artshape-render/game/clear';
import { describe, expect, it } from 'vitest';
import { CLEAR } from '../src/clear-water';
import { ROTOR_SPRAY } from '../src/effects';
import { RIPPLES, Ripples, type Stirred } from '../src/ripples';

const STEP = 1 / 60;
const still = (over: Partial<Stirred> = {}): Stirred => ({
  x: 10,
  y: -20,
  above: 4,
  thrust: 0.5,
  dipped: false,
  bucketX: 8.5,
  bucketY: -21,
  ...over,
});
/** Stepped from `from` for `seconds`; the time it got to. */
function run(ripples: Ripples, seconds: number, at: Stirred | ((t: number) => Stirred), from = 0, step = STEP): number {
  let t = from;
  for (let k = 0; k < Math.round(seconds / step); k++) {
    t += step;
    ripples.step(t, typeof at === 'function' ? at(t) : at);
  }
  return t;
}
/** All that is handed over: where, how old and how big. The place under the rotor is told as a ring of an age no ring has. */
const told = (r: Ripples) =>
  Array.from({ length: r.count }, (_, k) => {
    const [x, y, age, size] = r.data.subarray(k * RING_FLOATS, (k + 1) * RING_FLOATS);
    return { x, y, age, size };
  });
const rings = (r: Ripples) => told(r).filter((ring) => ring.age >= 0);
const place = (r: Ripples) => told(r).filter((ring) => ring.age < 0);

describe('the rings on the water', () => {
  it('spread from under a rotor low over it, one every half second, and are gone at the end of their life', () => {
    const ripples = new Ripples();
    const t = run(ripples, 10, still());
    const seen = rings(ripples);
    expect(seen.length).toBeGreaterThanOrEqual(Math.floor(RIPPLES.life / RIPPLES.every));
    expect(seen.length).toBeLessThanOrEqual(RIPPLES.rotor);
    for (const r of seen) {
      expect([r.x, r.y]).toEqual([10, -20]);
      expect(r.age).toBeGreaterThanOrEqual(0);
      expect(r.age).toBeLessThan(RIPPLES.life);
    }
    const ages = seen.map((r) => r.age).sort((a, b) => a - b);
    for (let k = 1; k < ages.length; k++) expect(ages[k] - ages[k - 1]).toBeCloseTo(RIPPLES.every, 1);
    // the rotor lifted away, the last of them goes out and is gone
    run(ripples, RIPPLES.life + STEP, still({ above: 60 }), t);
    expect(rings(ripples)).toHaveLength(0);
    // and the place it blew on has settled soon after
    run(ripples, 3, still({ above: 60 }), t + RIPPLES.life + STEP);
    expect(ripples.count).toBe(0);
  });

  it('are none high over the water, where the spray is none, nor over what is not water, and thin on the way up', () => {
    for (const above of [ROTOR_SPRAY.reach + 0.1, 60, Infinity]) {
      const ripples = new Ripples();
      run(ripples, 3, still({ above }));
      expect(ripples.count, `${above}`).toBe(0);
    }
    const size = (above: number, thrust = 0.5) => {
      const ripples = new Ripples();
      run(ripples, 2, still({ above, thrust }));
      return Math.max(...rings(ripples).map((r) => r.size));
    };
    expect(size(12)).toBeLessThan(size(8));
    expect(size(8)).toBeLessThan(size(4));
    // and a rotor pulling hard stirs it more
    expect(size(4, 1)).toBeGreaterThan(size(4, 0.2));
  });

  it('stay where they were made as the helicopter flies on', () => {
    const ripples = new Ripples();
    run(ripples, 2, (t) => still({ x: 20 * t, y: -12 * t }));
    const made = rings(ripples).sort((a, b) => a.x - b.x);
    expect(made.length).toBeGreaterThan(2);
    for (let k = 1; k < made.length; k++) {
      expect(made[k].x - made[k - 1].x).toBeCloseTo(20 * RIPPLES.every, 0);
      expect(made[k].y - made[k - 1].y).toBeCloseTo(-12 * RIPPLES.every, 0);
    }
  });

  it('spread from the bucket too: one as it goes in, and small ones while it is in', () => {
    const ripples = new Ripples();
    const high = still({ above: 60 });
    let t = run(ripples, 1, high);
    expect(ripples.count).toBe(0);
    t = run(ripples, STEP, { ...high, dipped: true }, t);
    expect(rings(ripples)).toHaveLength(1);
    // from where the bucket has swung to, and not from under the rotor
    expect(rings(ripples)[0]).toMatchObject({ x: 8.5, y: -21 });
    const splash = rings(ripples)[0].size;
    run(ripples, 2, { ...high, dipped: true }, t);
    const after = rings(ripples);
    expect(after.length).toBeGreaterThan(1);
    expect(after.length).toBeLessThanOrEqual(RIPPLES.bucket);
    expect(Math.min(...after.map((r) => r.size))).toBeLessThan(splash);
  });

  it('are never more than the renderer takes, the rotor’s never taking the bucket’s room nor the other way about', () => {
    expect(1 + RIPPLES.rotor + RIPPLES.bucket).toBeLessThanOrEqual(RING_SLOTS);
    const ripples = new Ripples();
    const { data } = ripples;
    const taken = new Float32Array(RING_SLOTS * RING_FLOATS);
    let most = 0;
    let t = 0;
    for (let k = 0; k < 4000; k++) {
      t += STEP;
      // dipped and out again as fast as can be, the rotor at its hardest
      ripples.step(t, still({ above: 0, thrust: 1, dipped: k % 2 === 0 }));
      most = Math.max(most, ripples.count);
      expect(packRings(taken, ripples.data, ripples.count)).toBe(ripples.count);
    }
    expect(most).toBeLessThanOrEqual(1 + RIPPLES.rotor + RIPPLES.bucket);
    // every ring of the rotor's last three seconds is there yet, and told by its size, whatever the bucket did
    const blown = rings(ripples).filter((r) => Math.abs(r.size - RIPPLES.blown) < 1e-5);
    expect(blown.length).toBeGreaterThanOrEqual(Math.floor(RIPPLES.life / RIPPLES.every));
    // written in place, never made again
    expect(ripples.data).toBe(data);
  });

  it('keep the bucket’s splash for the whole of its life with the rotor at its hardest, and its small ones after it, each a lap apart', () => {
    const ripples = new Ripples();
    const low = still({ above: 0, thrust: 1 });
    let t = run(ripples, 6, low);
    t = run(ripples, STEP, { ...low, dipped: true }, t);
    run(ripples, RIPPLES.life - 0.1, { ...low, dipped: true }, t);
    const of = (size: number) => rings(ripples).filter((r) => Math.abs(r.size - size) < 1e-5);
    expect(of(RIPPLES.splash)).toHaveLength(1);
    const laps = [...of(RIPPLES.splash), ...of(RIPPLES.small)].map((r) => r.age).sort((a, b) => a - b);
    expect(laps).toHaveLength(RIPPLES.bucket);
    for (let k = 1; k < laps.length; k++) expect(laps[k] - laps[k - 1]).toBeCloseTo(RIPPLES.lap, 1);
    // and room for as many as a life has laps
    expect(RIPPLES.bucket * RIPPLES.lap).toBeGreaterThanOrEqual(RIPPLES.life);
    expect(RIPPLES.rotor * RIPPLES.every).toBeGreaterThanOrEqual(RIPPLES.life);
  });

  it('are the game’s time’s: held with it, and the same however long the steps are', () => {
    const ripples = new Ripples();
    const t = run(ripples, 3, still());
    const was = rings(ripples);
    for (let k = 0; k < 100; k++) ripples.step(t, still());
    expect(rings(ripples)).toEqual(was);
    const coarse = new Ripples();
    run(coarse, 3, still(), 0, 1 / 20);
    expect(rings(coarse)).toHaveLength(rings(ripples).length);
    expect(place(coarse)[0].size).toBeCloseTo(place(ripples)[0].size, 2);
    // a long gap, as when a test steps minutes and draws once, leaves no old ones behind
    ripples.step(t + 600, still({ above: 60 }));
    expect(ripples.count).toBe(0);
  });

  it('last as long as the renderer draws one', () => {
    expect(CLEAR.ringLife).toBe(RIPPLES.life);
  });
});

describe('the place under the rotor', () => {
  it('is told first, under the hub, as rough as the rotor is low and hard, and of an age by which the renderer draws no ring there', () => {
    const rough = (over: Partial<Stirred>) => {
      const ripples = new Ripples();
      run(ripples, 6, still(over));
      const [first] = told(ripples);
      expect(place(ripples)).toEqual([first]);
      expect([first.x, first.y]).toEqual([10, -20]);
      return first.size;
    };
    // as rough as it gets under a rotor that holds the helicopter up, and no rougher under one that lifts it
    expect(rough({ thrust: RIPPLES.hover })).toBeCloseTo(1, 3);
    expect(rough({ thrust: 1 })).toBeCloseTo(1, 3);
    expect(rough({ above: 10 })).toBeCloseTo(0.5, 3);
    expect(rough({ thrust: RIPPLES.hover / 2 })).toBeCloseTo(0.5, 3);
  });

  it('is none where the spray is none, high over the water and over the land', () => {
    for (const above of [ROTOR_SPRAY.reach + 0.1, 60, Infinity]) {
      const ripples = new Ripples();
      run(ripples, 3, still({ above }));
      expect(place(ripples), `${above}`).toHaveLength(0);
    }
  });

  it('is stirred up and settles over a moment and not at once, and is left where it was by a helicopter that has gone', () => {
    const ripples = new Ripples();
    let t = run(ripples, 0.2, still());
    const begun = place(ripples)[0].size;
    expect(begun).toBeGreaterThan(0);
    expect(begun).toBeLessThan(0.5);
    t = run(ripples, 5, still(), t);
    const whole = place(ripples)[0].size;
    // over the bank: the helicopter goes on and the water it blew on stays, and settles
    t = run(ripples, 0.3, still({ x: 40, above: Infinity }), t);
    const [left] = place(ripples);
    expect(left.x).toBeCloseTo(10, 3);
    expect(left.size).toBeLessThan(whole);
    expect(left.size).toBeGreaterThan(0.3 * whole);
    run(ripples, 5, still({ x: 40, above: Infinity }), t);
    expect(place(ripples)).toHaveLength(0);
  });

  it('goes with the helicopter, a little behind it, and begins under it and not where it last was', () => {
    const ripples = new Ripples();
    const t = run(ripples, 4, (at) => still({ x: 20 * at }));
    const behind = 20 * 4 - place(ripples)[0].x;
    expect(behind).toBeGreaterThan(0);
    expect(behind).toBeLessThan(1.5 * 20 * RIPPLES.settles);
    const settled = run(ripples, 8, still({ above: Infinity }), t);
    run(ripples, STEP, still({ x: -300 }), settled);
    expect(place(ripples)[0].x).toBe(-300);
  });
});
