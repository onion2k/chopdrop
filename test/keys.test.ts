/**
 * A key as a stick, headless: it comes on over a moment and lets go sooner, lets go first when the other key is pressed,
 * and stays inside its range however long it is held or however the time is cut; and what a tap of one does to the
 * helicopter, which is what the easing is for.
 */
import { describe, expect, it } from 'vitest';
import { Helicopter } from '../src/helicopter';
import { KEYS, KeyAxis } from '../src/keys';
import { DT, flatGround } from './helpers';

/** `axis` stepped `seconds` with `held`, in steps of `dt`; where it ends. */
function hold(axis: KeyAxis, held: number, seconds: number, dt = DT): number {
  for (let n = Math.round(seconds / dt); n > 0; n--) axis.step(dt, held);
  return axis.value;
}

describe('a key as a stick', () => {
  it('asks for nothing until it is pressed, and for exactly nothing', () => {
    const axis = new KeyAxis();
    expect(axis.value).toBe(0);
    expect(hold(axis, 0, 1)).toBe(0);
  });

  it('comes on evenly over the attack, to all of it and no further, either way', () => {
    for (const way of [1, -1]) {
      const axis = new KeyAxis();
      hold(axis, way, KEYS.attack / 2, KEYS.attack / 20);
      expect(axis.value).toBeCloseTo(way / 2, 9);
      hold(axis, way, KEYS.attack / 2 + 0.05);
      expect(axis.value).toBe(way);
      expect(hold(axis, way, 5)).toBe(way);
    }
  });

  it('is half on in about a tenth of a second, and half off in a twenty-fifth', () => {
    const axis = new KeyAxis();
    expect(hold(axis, 1, 0.11, 0.01)).toBeCloseTo(0.5, 9);
    hold(axis, 1, 1);
    expect(hold(axis, 0, 0.04, 0.01)).toBeCloseTo(0.5, 9);
  });

  it('lets go over the release, which is quicker, to exactly nothing', () => {
    expect(KEYS.release).toBeLessThan(KEYS.attack);
    for (const way of [1, -1]) {
      const axis = new KeyAxis();
      hold(axis, way, 1);
      hold(axis, 0, KEYS.release / 2, KEYS.release / 10);
      expect(axis.value).toBeCloseTo(way / 2, 9);
      hold(axis, 0, KEYS.release / 2 + 0.02);
      expect(axis.value).toBe(0);
    }
  });

  it('lets go first when the other key is pressed, and only then comes on the other way', () => {
    const axis = new KeyAxis();
    hold(axis, 1, 1);
    // still the first way at half the release, at nothing by the end of it, and all the other way an attack later
    hold(axis, -1, KEYS.release / 2, KEYS.release / 10);
    expect(axis.value).toBeCloseTo(0.5, 9);
    hold(axis, -1, KEYS.release / 2, KEYS.release / 10);
    expect(axis.value).toBeCloseTo(0, 9);
    hold(axis, -1, KEYS.attack + 0.02);
    expect(axis.value).toBe(-1);
  });

  it('goes on from where it is when pressed again before it has let go', () => {
    const axis = new KeyAxis();
    hold(axis, 1, 1);
    axis.step(KEYS.release / 4, 0);
    const partly = axis.value;
    expect(partly).toBeCloseTo(0.75, 9);
    axis.step(DT, 1);
    expect(axis.value).toBeGreaterThan(partly);
  });

  it('is the same however the time is cut, pressed, let go and pressed the other way', () => {
    const at = (cuts: number) => {
      const axis = new KeyAxis();
      hold(axis, 1, 0.1, 0.1 / cuts);
      const pressed = axis.value;
      hold(axis, 0, 0.02, 0.02 / cuts);
      const letGo = axis.value;
      // and the other pressed, through nothing and out the other side in the one stretch of time
      hold(axis, -1, 0.1, 0.1 / cuts);
      return [pressed, letGo, axis.value];
    };
    const whole = at(1);
    expect(whole[1]).toBeGreaterThan(0);
    expect(whole[2]).toBeLessThan(0);
    for (const cuts of [2, 3, 7]) at(cuts).forEach((v, k) => expect(v).toBeCloseTo(whole[k], 9));
  });

  it('is put back to nothing by a reset', () => {
    const axis = new KeyAxis();
    hold(axis, 1, 1);
    axis.reset();
    expect(axis.value).toBe(0);
  });
});

describe('a tap of a key', () => {
  /** What the helicopter has turned, in degrees, and slid, a while after a key was held for `seconds` at the hover. */
  const tapped = (seconds: number, eased: boolean) => {
    const h = new Helicopter(flatGround());
    h.place(0, 0, 20, 0);
    const [turning, sliding] = [new KeyAxis(), new KeyAxis()];
    for (let f = 0; f < 180; f++) {
      const held = f < Math.round(seconds / DT) ? 1 : 0;
      const [turn, strafe] = eased ? [turning.step(DT, held), sliding.step(DT, held)] : [held, held];
      h.step(DT, { forward: 0, turn, lift: 0, strafe });
    }
    return { turned: (h.yaw * 180) / Math.PI, slid: Math.hypot(h.x, h.y) };
  };

  it('turns about 3 degrees in a tenth of a second at the hover, where a key all or nothing would turn 10', () => {
    expect(tapped(0.1, false).turned).toBeCloseTo(9.7, 0);
    expect(tapped(0.1, true).turned).toBeGreaterThan(3);
    expect(tapped(0.1, true).turned).toBeLessThan(4);
  });

  it('slides a hand’s breadth, and held it still turns and slides as far as it is wanted to', () => {
    expect(tapped(0.1, true).slid).toBeLessThan(0.5);
    expect(tapped(1, true).turned).toBeGreaterThan(90);
    // a second of it is seven or eight metres, let go and stopped
    expect(tapped(1, true).slid).toBeGreaterThan(6.5);
    expect(tapped(1, true).slid).toBeLessThan(8.5);
  });
});
