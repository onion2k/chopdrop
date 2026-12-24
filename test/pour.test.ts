/**
 * A tankful let go: that it leaves the bucket and goes the way the helicopter was going, that the splash is when and where it comes down and not
 * where it was let go, and that the steam is off what it put out, thick and then thin, and off nothing else.
 */
import type { Emit } from 'artshape-render/game/particles';
import { describe, expect, it } from 'vitest';
import { Bursts, DAYLIGHT, longest, type OnSmoke } from '../src/bursts';
import { PATCH } from '../src/fire';
import { KINDS } from '../src/matter/smoke';
import { MM_PER_UNIT } from '../src/metres';
import { POUR, Pour, SPLASH, STEAM, fallTime } from '../src/pour';
import { DROP } from '../src/water';

const DT = 1 / 60;
const PATCHES = [
  { x: 0, y: 0, z: 10 },
  { x: 9, y: 0, z: 12 },
];

/** Frames of a pour from (0, 0, z) going east at `vx`, over ground at `floor`: every burst with the time it was put. */
function poured({ z = 40, vx = 15, floor = 10, seconds = 5, dt = DT, over = (_: number) => floor } = {}) {
  const pour = new Pour(PATCHES, over);
  const out = new Bursts(Pour.room(PATCHES.length));
  const bursts: { t: number; r: Emit }[] = [];
  let count = 0;
  for (let f = 0; f * dt < seconds; f++) {
    const t = f * dt;
    pour.tell(t < DROP.pour, vx * t, 0, z, floor, vx, 0);
    out.begin({ air: [1, 1, 1], dark: 0 });
    count += pour.step(dt, out);
    for (const r of out.records.slice(0, out.used)) bursts.push({ t, r: structuredClone(r) });
  }
  return { bursts, count };
}
const falling = (r: Emit) => r.velocity[2] < 0;

describe('what falls', () => {
  it('leaves the bucket while the game pours, wherever it is by then, and for no longer', () => {
    const { bursts } = poured();
    const down = bursts.filter(({ r }) => falling(r));
    expect(Math.max(...down.map(({ t }) => t))).toBeLessThan(DROP.pour);
    for (const { t, r } of down) {
      expect(r.position[2]).toBe(40);
      // all along the way it has come since the frame before
      expect(r.position[0]).toBeLessThanOrEqual(15 * t + 1e-9);
      expect(r.position[0]).toBeGreaterThanOrEqual(15 * (t - DT) - 1e-9);
    }
    expect(down.reduce((n, { r }) => n + r.count, 0)).toBeCloseTo(
      (POUR.ropes.rate + POUR.drops.rate + POUR.veil.rate) * DROP.pour,
      -2,
    );
  });

  it('goes on the way the helicopter goes, a little less fast', () => {
    for (const { r } of poured({ vx: 20 }).bursts.filter(({ r }) => falling(r) && r.gravity === 1)) {
      expect(r.velocity[0]).toBeCloseTo(20 * POUR.along, 6);
      expect(r.velocity[1]).toBe(0);
    }
  });

  it('is as much whatever the frames are', () => {
    const [fine, coarse] = [poured({ dt: 1 / 120 }), poured({ dt: 1 / 30 })];
    expect(Math.abs(fine.count - coarse.count)).toBeLessThan(0.06 * fine.count);
  });

  it('gets to the ground from as high as a drop puts anything out, before the shortest-lived of it is gone', () => {
    for (const look of [POUR.ropes, POUR.drops])
      expect(fallTime(DROP.high)).toBeLessThan(look.life * (1 - look.lifeSpread));
  });
});

describe('where it comes down', () => {
  /** The renderer’s own steps of a thing that falls: how long it takes, and how far along it has gone. */
  const fall = (height: number, vx: number) => {
    let [x, z, v, t] = [0, height, -POUR.down, 0];
    let along = vx * POUR.along;
    const dt = 1 / 240;
    while (z > 0) {
      const k = Math.exp(-2.4 * 0.15 * dt);
      v = v * k - (9810 / MM_PER_UNIT) * dt;
      along *= k;
      z += v * dt;
      x += along * dt;
      t += dt;
    }
    return { t, x };
  };

  it('is told by a fall that is the renderer’s own, to a fiftieth of a second from any height a drop is let go', () => {
    for (let h = 1; h <= DROP.high; h++) expect(Math.abs(fallTime(h) - fall(h, 0).t), `${h} m`).toBeLessThan(0.02);
  });

  it('is where and when the water itself is there: later the higher, and farther on the faster', () => {
    for (const [z, vx] of [
      [20, 5],
      [40, 15],
      [44, 25],
    ]) {
      const splash = poured({ z, vx }).bursts.filter(({ r }) => !falling(r));
      const { t, x } = fall(z - 10, vx);
      expect(Math.abs(splash[0].t - t), `${z} m at ${vx}`).toBeLessThan(0.1);
      expect(Math.abs(splash[0].r.position[0] - x), `${z} m at ${vx}`).toBeLessThan(1.5);
      // and it goes on along the ground for as long as the pour did
      const last = splash.at(-1)!;
      expect(last.t - splash[0].t).toBeGreaterThan(DROP.pour - 2 * SPLASH.every);
      expect(last.r.position[0] - splash[0].r.position[0]).toBeGreaterThan(0.7 * vx * DROP.pour);
    }
  });

  it('is on the ground there, and not at the height of that under the bucket', () => {
    const splash = poured({ over: (x) => 10 - x / 10 }).bursts.filter(({ r }) => !falling(r));
    for (const { r } of splash) expect(r.position[2]).toBeCloseTo(10 - r.position[0] / 10 + SPLASH.over, 5);
  });
});

describe('the steam', () => {
  /** What rises off patch 0 over `seconds` of the states told, a second at a time. */
  const steam = (states: (t: number) => number, seconds: number, near = true, lit = true, light = DAYLIGHT) => {
    const pour = new Pour(PATCHES);
    const out = new Bursts(Pour.room(PATCHES.length));
    const each = Array.from({ length: seconds }, () => 0);
    const records: Emit[] = [];
    for (let f = 0; f < seconds * 60; f++) {
      out.begin(light);
      each[Math.floor(f / 60)] += pour.boil(0, states(f / 60), DT, near, lit, 1, 0, out);
      records.push(...out.records.slice(0, out.used).map((r) => structuredClone(r)));
    }
    return { each, records };
  };
  const putOut = (t: number) => (t < 2 ? PATCH.burning : PATCH.out);

  it('comes off a patch as it is put out, thick, then a wisp, then none', () => {
    const { each, records } = steam(putOut, 24);
    expect(each[0] + each[1]).toBe(0);
    expect(each[2] + each[3]).toBeGreaterThan(20);
    expect(each[3]).toBeGreaterThan(each[8]);
    expect(each[8] + each[9] + each[10]).toBeGreaterThan(0);
    expect(each[22] + each[23]).toBe(0);
    for (const r of records) {
      expect(Math.max(Math.abs(r.position[0]), Math.abs(r.position[1]))).toBeLessThanOrEqual(PATCH.half);
      expect(r.velocity[2]).toBeGreaterThan(0);
      expect(2 * Math.floor(r.alpha / 2)).toBe(KINDS.smoke);
    }
  });

  it('is paler than any smoke, and off nothing that was out when it was first seen, or burns still, or is far off', () => {
    expect(Math.min(...STEAM.puff.colour)).toBeGreaterThan(0.8);
    for (const state of [PATCH.unburnt, PATCH.burning, PATCH.out])
      expect(steam(() => state, 5).each.reduce((a, b) => a + b)).toBe(0);
    expect(steam(putOut, 5, false).each.reduce((a, b) => a + b)).toBe(0);
  });

  it('is lit red by its fire at night while any of that burns, and in the thick of it, and has the light of the air alone by day and as a wisp off a dead fire', () => {
    const night = { air: [0.1, 0.12, 0.16] as [number, number, number], dark: 1 };
    const off = (lit: boolean, light: Readonly<OnSmoke>) => steam(putOut, 12, true, lit, light).records;
    const wisp = (lit: boolean, light: Readonly<OnSmoke>) => off(lit, light).at(-1)!;
    const [red, { colour: cold, fade }] = [off(false, night)[0].colour, wisp(false, night)];
    for (const c of [red, wisp(true, night).colour, off(true, night)[0].colour])
      expect(c[0]).toBeGreaterThan(1.3 * c[2]);
    expect(cold[2]).toBeGreaterThan(cold[0]);
    // and it does not shine by itself
    for (const pale of [cold, fade!]) pale.forEach((v, c) => expect(v).toBeLessThan(0.65 * night.air[c]));
    expect(wisp(true, DAYLIGHT).colour).toEqual(wisp(false, DAYLIGHT).colour);
    // the water that comes down through its light has some of it too
    for (const look of [POUR.ropes, POUR.drops, POUR.veil, SPLASH.mist, SPLASH.drops]) {
      const out = new Bursts(1);
      out.begin(night);
      const [r, , b] = out.put(look, 0, 0, 0, 0, 0, 0, 1, 0).colour;
      expect(r).toBeGreaterThan(b);
    }
  });

  it('is off it again when it has been lit again and put out again', () => {
    const { each } = steam((t) => (t < 2 || (t >= 5 && t < 6) ? PATCH.burning : PATCH.out), 9);
    expect(each[5]).toBe(0);
    expect(each[6] + each[7]).toBeGreaterThan(15);
  });
});

it('says the most there can be of it, and there is never more, all of it in the room it asks', () => {
  for (const vx of [0, 30]) {
    const { count } = poured({ vx });
    expect(count).toBeLessThanOrEqual(Pour.most(5, 0, DROP.pour));
    expect(count).toBeGreaterThan(0.85 * Pour.most(5, 0, DROP.pour));
  }
  const pour = new Pour(PATCHES);
  const out = new Bursts(Pour.room(PATCHES.length));
  // one long frame in which all of a pour from low down leaves and lands, and both patches go out
  for (let k = 0; k < 2; k++) pour.boil(k, PATCH.burning, DT, true, true, 0, 0, out);
  pour.tell(true, 0, 0, 12, 10, 0, 0);
  pour.step(1, out);
  out.begin({ air: [1, 1, 1], dark: 0 });
  pour.step(1, out);
  for (let k = 0; k < 2; k++) pour.boil(k, PATCH.out, 1, true, true, 0, 0, out);
  expect(out.used).toBeLessThan(out.records.length);
  expect(longest(POUR.ropes)).toBeLessThan(5);
});
