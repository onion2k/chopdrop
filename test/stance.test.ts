/** How the helicopter is drawn from how it is flown: the bob of a hover, and its skids giving under it. */
import { beforeEach, describe, expect, it } from 'vitest';
import { Helicopter, IDLE, type Controls } from '../src/helicopter';
import { STANCE, Stance } from '../src/stance';

const flat = { bounds: { minX: -9000, minY: -9000, maxX: 9000, maxY: 9000 }, heightAt: () => 0 };
let h: Helicopter;
let stance: Stance;
let t = 0;
beforeEach(() => {
  h = new Helicopter(flat);
  stance = new Stance();
  t = 0;
});

/** Flown for so many seconds, `each` told how it is drawn after every step. */
const fly = (seconds: number, controls: Partial<Controls>, each?: () => void, dt = 1 / 60, calm = false) => {
  for (let k = 0; k < Math.round(seconds / dt); k++) {
    t += dt;
    h.step(dt, { ...IDLE, ...controls });
    if (h.touched) stance.touch(h.touchDown);
    stance.step(h, t, calm);
    each?.();
  }
};
const pose = () => stance.pose;

describe('the hover', () => {
  it('is seen to breathe, by little and slowly, while the height it is flown at does not move at all', () => {
    h.place(0, 0, 30, 1);
    let [lo, hi, rocks, fastest] = [0, 0, 0, 0];
    let was = NaN;
    fly(60, {}, () => {
      expect(h.z).toBe(30);
      const up = pose().z - h.z;
      lo = Math.min(lo, up);
      hi = Math.max(hi, up);
      rocks = Math.max(rocks, Math.abs(pose().pitch), Math.abs(pose().roll));
      if (!Number.isNaN(was)) fastest = Math.max(fastest, Math.abs(up - was) * 60);
      was = up;
    });
    expect(hi).toBeGreaterThan(0.04);
    expect(lo).toBeLessThan(-0.04);
    expect(Math.max(hi, -lo)).toBeLessThanOrEqual(STANCE.bob);
    expect(rocks).toBeGreaterThan(0.006);
    expect(rocks).toBeLessThan(Math.PI / 180);
    expect(fastest).toBeLessThan(0.12);
  });

  it('does not where less motion is asked for, nor at speed, nor on the ground', () => {
    h.place(0, 0, 30, 1);
    fly(5, {}, () => expect([pose().z, pose().pitch, pose().roll]).toEqual([30, 0, 0]), 1 / 60, true);
    fly(4, { forward: 1 });
    fly(4, { forward: 1 }, () => expect([pose().z, pose().pitch, pose().roll]).toEqual([h.z, h.pitch, h.roll]));
    h.place(0, 0, 0, 1);
    fly(5, {}, () => expect([pose().z, pose().pitch, pose().roll]).toEqual([0, 0, 0]));
  });

  it('never puts the skids lower than they are flown to within half a metre of the ground', () => {
    h.place(0, 0, 0.4, 1);
    fly(20, {}, () => expect(pose().z).toBe(h.z));
  });

  it('breathes low over water, which it hangs over and does not stand on', () => {
    h = new Helicopter({ ...flat, surfaceAt: () => 0 });
    h.place(0, 0, 0, 0);
    let most = 0;
    fly(20, {}, () => (most = Math.max(most, Math.abs(pose().z - h.z))));
    expect(most).toBeGreaterThan(0.01);
  });
});

describe('the skids', () => {
  it('are as they always were with the helicopter at rest on them', () => {
    fly(8, {});
    expect(pose().lift).toBeCloseTo(0, 5);
    expect([pose().x, pose().y, pose().z]).toEqual([h.x, h.y, 0]);
  });

  it('give as it lands: the body sinks past where it hung, comes back up some, and settles where it stands', () => {
    h.place(0, 0, 8, 0);
    fly(1, { lift: -1 });
    while (!h.landed) fly(1 / 60, { lift: -1 });
    const lifts: number[] = [pose().lift];
    fly(4, {}, () => lifts.push(pose().lift));
    const low = lifts.findIndex((v, k) => k > 0 && lifts[k + 1] > v);
    expect(lifts[0]).toBeGreaterThan(0.03);
    expect(low / 60).toBeLessThan(0.3);
    expect(lifts[0] - lifts[low]).toBeGreaterThan(0.03);
    expect(Math.max(...lifts.slice(low))).toBeGreaterThan(lifts[low] + 0.005);
    expect(lifts.at(-1)).toBeCloseTo(0, 2);
  });

  it('are drawn out before it leaves the ground, as the rotor comes to pull', () => {
    fly(3, {});
    let before = 0;
    for (let k = 0; k < 120 && h.landed; k++) {
      before = pose().lift;
      fly(1 / 60, { lift: 1 });
    }
    expect(h.landed).toBe(false);
    expect(before).toBeGreaterThan(0.01);
    fly(2, { lift: 1 });
    expect(pose().lift).toBeCloseTo(STANCE.drawn, 3);
  });

  it('never give more than they have, however hard and often it is set down', () => {
    fly(1, {});
    for (let k = 0; k < 40; k++) {
      stance.touch(12);
      fly(0.1, {}, () => {
        expect(pose().lift).toBeGreaterThan(-STANCE.most);
        expect(pose().lift).toBeLessThan(0.35);
      });
    }
  });
});

describe('both', () => {
  it('go from frame to frame with no jump, and come to the same at 30, 60 and 144 frames a second', () => {
    const ends = [30, 60, 144].map((rate) => {
      h = new Helicopter(flat);
      h.place(0, 0, 0, 0);
      stance = new Stance();
      t = 0;
      let was = NaN;
      const smooth = () => {
        const up = pose().z - h.z + pose().lift;
        if (!Number.isNaN(was))
          expect(Math.abs(up - was), `${rate} a second, at ${t.toFixed(2)} s`).toBeLessThan(3.5 / rate);
        was = up;
      };
      fly(1, {}, smooth, 1 / rate);
      fly(2, { lift: 1 }, smooth, 1 / rate);
      fly(3, {}, smooth, 1 / rate);
      fly(6, { lift: -1 }, smooth, 1 / rate);
      return pose().lift;
    });
    for (const end of ends) expect(end).toBeCloseTo(ends[1], 3);
  });

  it('hold still while the game does, and are where they would stand when its time has been jumped over', () => {
    h.place(0, 0, 20, 0);
    fly(3, {});
    const held = { ...pose() };
    for (let k = 0; k < 50; k++) stance.step(h, t, false);
    expect(pose()).toEqual(held);
    h.place(0, 0, 0, 0);
    h.thrust = 0;
    stance.touch(3);
    stance.step(h, t + 30, false);
    expect(pose().lift).toBe(0);
  });
});
