/**
 * A gamepad as the helicopter's controls, headless, fed pads made of numbers as the browser gives them: the left stick
 * flies and turns, the right slides, the triggers climb and come down, and A or B is the bucket, told once a press. A
 * stick at rest asks for exactly nothing, whatever its drift, and wakes nothing.
 */
import { describe, expect, it } from 'vitest';
import type { Controls } from '../src/helicopter';
import { PAD, PadControls, type PadState } from '../src/pad';

/** A pad with a standard layout: its sticks, its triggers, and the buttons held down by their number. */
function pad(
  sticks: [number, number, number, number] = [0, 0, 0, 0],
  { up = 0, down = 0, held = [] as number[], index = 0, mapping = 'standard', connected = true } = {},
): PadState {
  const buttons = Array.from({ length: 17 }, (_, k) => {
    // by number, as the browser has them: 7 is the right trigger and 6 the left
    const value = k === 7 ? up : k === 6 ? down : held.includes(k) ? 1 : 0;
    return { pressed: value > 0.5, value };
  });
  return { index, mapping, connected, axes: sticks, buttons };
}
/** What a pad asks for held so, once it has been picked up, as only one that has is flown by. */
const read = (...args: Parameters<typeof pad>): Controls => {
  const p = new PadControls();
  p.see([pad([0, 0, 0, 0], { held: [9] })]);
  p.see([pad(...args)]);
  return p.read({ forward: 9, turn: 9, lift: 9, strafe: 9 });
};
const NOTHING = { forward: 0, turn: 0, lift: 0, strafe: 0 };

describe('a gamepad', () => {
  it('flies and turns by the left stick, slides by the right, and climbs and comes down by the triggers', () => {
    // a stick pushed up or left reads −1, as the browser has it
    expect(read([0, -1, 0, 0])).toEqual({ ...NOTHING, forward: 1 });
    expect(read([0, 1, 0, 0])).toEqual({ ...NOTHING, forward: -1 });
    expect(read([-1, 0, 0, 0])).toEqual({ ...NOTHING, turn: 1 });
    expect(read([1, 0, 0, 0])).toEqual({ ...NOTHING, turn: -1 });
    expect(read([0, 0, -1, 0])).toEqual({ ...NOTHING, strafe: 1 });
    expect(read([0, 0, 1, 0])).toEqual({ ...NOTHING, strafe: -1 });
    expect(read(undefined, { up: 1 })).toEqual({ ...NOTHING, lift: 1 });
    expect(read(undefined, { down: 1 })).toEqual({ ...NOTHING, lift: -1 });
    // the right stick's other way is not a control
    expect(read([0, 0, 0, -1])).toEqual(NOTHING);
  });

  it('asks for exactly nothing at rest, drifting inside its dead zone, or with both triggers held', () => {
    expect(read()).toEqual(NOTHING);
    // a worn stick rests a tenth of its travel off its middle
    expect(read([0.1, 0, 0.1, 0])).toEqual(NOTHING);
    expect(read([0.07, -0.07, -0.1, 0.1])).toEqual(NOTHING);
    expect(read(undefined, { up: 0.04 })).toEqual(NOTHING);
    expect(read(undefined, { up: 1, down: 1 })).toEqual(NOTHING);
  });

  it('comes on from nothing at the edge of the dead zone, more the further it is pushed, and never past all of it', () => {
    expect(read([0, -(PAD.dead + 0.001), 0, 0]).forward).toBeLessThan(0.01);
    let last = 0;
    for (let push = PAD.dead + 0.05; push <= 1; push += 0.05) {
      const { forward } = read([0, -push, 0, 0]);
      expect(forward).toBeGreaterThan(last);
      last = forward;
    }
    for (const sticks of [
      [1, 1, 1, 1],
      [-1, -1, -1, -1],
      [-1, 1, -1, 1],
    ] as const)
      for (const v of Object.values(read([...sticks], { up: 1 }))) expect(Math.abs(v as number)).toBeLessThanOrEqual(1);
    // half a trigger is about half a climb
    expect(read(undefined, { up: 0.5 }).lift).toBeCloseTo(0.5, 1);
  });

  it('turns and slides gently near the middle, about a third of the way at half a push, and all the way at the end', () => {
    const half = PAD.dead + (1 - PAD.dead) / 2;
    expect(read([0, -half, 0, 0]).forward).toBeCloseTo(0.5, 9);
    expect(read([-half, 0, 0, 0]).turn).toBeCloseTo(0.35, 2);
    expect(read([0, 0, -half, 0]).strafe).toBeCloseTo(0.35, 2);
  });

  it('flies, turns, slides and climbs all at once', () => {
    // the left stick in its corner, which a round one stops short of: as far each way, and the turn gentler for it
    const all = read([-1, -1, -1, 0], { up: 1 });
    expect(all.forward).toBeCloseTo(Math.SQRT1_2, 3);
    expect(all.turn).toBeCloseTo(0.566, 3);
    expect([all.strafe, all.lift]).toEqual([1, 1]);
  });

  it('says it is being used when a stick, a trigger or any button is moved, and not for a stick at rest', () => {
    const used = (...args: Parameters<typeof pad>) => new PadControls().see([pad(...args)]).used;
    expect(used()).toBe(false);
    // a knock to the desk moves a stick a quarter of its way, and flies nothing until the pad is picked up
    expect(used([0, -0.25, 0.25, 0])).toBe(false);
    expect(read([0, -0.25, 0, 0]).forward).toBeGreaterThan(0);
    expect(used(undefined, { up: 0.04 })).toBe(false);
    expect(used([0, -0.5, 0, 0])).toBe(true);
    expect(used([0, -0.8, 0, 0])).toBe(true);
    expect(used([0, 0, 0.8, 0])).toBe(true);
    expect(used(undefined, { up: 0.8 })).toBe(true);
    expect(used(undefined, { held: [9] })).toBe(true);
  });

  it('tells the bucket once a press, by A or by B, and not for a press that was held as the pad was first seen', () => {
    for (const button of PAD.bucket) {
      const p = new PadControls();
      // the press that wakes a pad is how a browser comes to show it, and is not one for the bucket
      expect(p.see([pad(undefined, { held: [button] })]).bucket).toBe(false);
      expect(p.see([pad()]).bucket).toBe(false);
      expect(p.see([pad(undefined, { held: [button] })]).bucket).toBe(true);
      expect(p.see([pad(undefined, { held: [button] })]).bucket).toBe(false);
      p.see([pad()]);
      expect(p.see([pad(undefined, { held: [button] })]).bucket).toBe(true);
    }
    const p = new PadControls();
    p.see([pad()]);
    expect(p.see([pad(undefined, { held: [2, 3, 9] })]).bucket).toBe(false);
  });

  it('passes over a pad whose layout is not the standard one, an empty place, and one unplugged', () => {
    const p = new PadControls();
    const odd = pad([-1, -1, -1, -1], { mapping: '' });
    expect(p.see([null, odd, pad([0, -1, 0, 0], { connected: false })])).toEqual({
      here: false,
      used: false,
      bucket: false,
    });
    expect(p.read({ forward: 9, turn: 9, lift: 9 })).toEqual(NOTHING);
    // and flies by the good one beyond them
    expect(p.see([null, odd, pad([0, -1, 0, 0], { index: 2 })])).toMatchObject({ here: true, used: true });
    expect(p.read({ forward: 9, turn: 9, lift: 9 }).forward).toBe(1);
  });

  it('asks for nothing once it is unplugged, however it was held', () => {
    const p = new PadControls();
    p.see([pad([0, -1, 1, 0], { up: 1 })]);
    expect(p.see([null])).toEqual({ here: false, used: false, bucket: false });
    expect(p.read({ forward: 9, turn: 9, lift: 9 })).toEqual(NOTHING);
  });

  it('plugged in again is as one never seen: its waking press is not the bucket’s, and a stick held picks it up', () => {
    // the browser leaves an empty place where a pad was, or, with none after it, a shorter list
    for (const gone of [[null], []]) {
      const p = new PadControls();
      p.see([pad([0, -1, 0, 0])]);
      p.see(gone);
      expect(p.see([pad([0, -1, 0, 0], { held: [0] })]), `gone as ${JSON.stringify(gone)}`).toEqual({
        here: true,
        used: true,
        bucket: false,
      });
      expect(p.read({ forward: 9, turn: 9, lift: 9 }).forward).toBe(1);
    }
  });

  it('unplugged as it is flown, does not hand over to another that nobody has picked up, though it leans on something', () => {
    const p = new PadControls();
    const leaning = pad([0, 0.8, 0, 0]);
    p.see([leaning, pad(undefined, { index: 1 })]);
    p.see([leaning, pad([0, -1, 0, 0], { index: 1 })]);
    expect(p.read({ forward: 9, turn: 9, lift: 9 }).forward).toBe(1);
    expect(p.see([leaning, null])).toEqual({ here: false, used: false, bucket: false });
    expect(p.read({ forward: 9, turn: 9, lift: 9 })).toEqual(NOTHING);
    // let go of and pushed, it is picked up
    p.see([pad(), null]);
    expect(p.see([leaning, null])).toMatchObject({ here: true, used: true });
    expect(p.read({ forward: 9, turn: 9, lift: 9 }).forward).toBeLessThan(0);
  });

  it('is picked up once by a stick left leaning on something, and again only once it has been let go of', () => {
    const p = new PadControls();
    expect(p.see([pad([0, -1, 0, 0])]).used).toBe(true);
    expect(p.see([pad([0, -1, 0, 0])]).used).toBe(false);
    expect(p.see([pad([0, -0.9, 0, 0])]).used).toBe(false);
    p.see([pad()]);
    expect(p.see([pad([0, -1, 0, 0])]).used).toBe(true);
  });

  it('is flown by the pad last picked up, when there are two', () => {
    const p = new PadControls();
    const [still, pushed] = [pad(), pad([0, -1, 0, 0], { index: 1 })];
    // at the look it is picked up at, and at every one after
    for (let look = 0; look < 3; look++) {
      p.see([still, pushed]);
      expect(p.read({ forward: 0, turn: 0, lift: 0 }).forward).toBe(1);
    }
    p.see([pad([0, 1, 0, 0]), pad(undefined, { index: 1 })]);
    expect(p.read({ forward: 0, turn: 0, lift: 0 }).forward).toBe(-1);
    // put down, it is still the one
    p.see([pad(), pad(undefined, { index: 1 })]);
    expect(p.read({ forward: 9, turn: 9, lift: 9 })).toEqual(NOTHING);
  });
});
