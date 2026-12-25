/**
 * The player's hands, headless: the keys that fly, eased where a tap has to be a nudge; a gamepad, taken up when it is
 * used and put down when a key is pressed or it is unplugged; and the bucket, told to the page once for each press of B, and not
 * for a held key, a chord with it or any other key. The page's own listeners are stood in for by a list, since there is
 * no window here, and the browser's gamepads by numbers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Input } from '../src/input';
import { KEYS } from '../src/keys';
import type { PadState } from '../src/pad';
import { DT } from './helpers';

type Handler = (e: Partial<KeyboardEvent> & { key: string }) => void;
let handlers: Record<string, Handler[] | undefined>;
/** What the browser says is plugged in, and how often it has been asked. */
let pads: (PadState | null)[];
let asked: number;

beforeEach(() => {
  handlers = {};
  pads = [];
  asked = 0;
  vi.stubGlobal('navigator', {
    getGamepads: () => {
      asked++;
      return pads;
    },
  });
  vi.stubGlobal('addEventListener', (type: string, fn: Handler) => (handlers[type] ??= []).push(fn));
});
afterEach(() => vi.unstubAllGlobals());

const press = (key: string, extra: Partial<KeyboardEvent> = {}) => {
  for (const fn of handlers.keydown ?? []) fn({ key, repeat: false, preventDefault: () => {}, ...extra });
};

const release = (key: string, extra: Partial<KeyboardEvent> = {}) => {
  for (const fn of handlers.keyup ?? []) fn({ key, ...extra });
};
const page = (event: string) => {
  for (const fn of handlers[event] ?? []) fn({ key: '' });
};
const STILL = { forward: 0, turn: 0, lift: 0, strafe: 0 };
/** `input` read for `seconds`, a step at a time; the last of it, copied. */
const readFor = (input: Input, seconds: number) => {
  for (let n = Math.round(seconds / DT); n > 1; n--) input.read(DT);
  return { ...input.read(DT) };
};

describe('the keys that fly', () => {
  it('fly, turn, climb and slide, each by its own keys and the arrows by theirs, all of it once held a moment', () => {
    for (const [key, want] of [
      ['w', { forward: 1 }],
      ['ArrowUp', { forward: 1 }],
      ['s', { forward: -1 }],
      ['ArrowDown', { forward: -1 }],
      ['a', { turn: 1 }],
      ['ArrowLeft', { turn: 1 }],
      ['d', { turn: -1 }],
      ['ArrowRight', { turn: -1 }],
      ['q', { strafe: 1 }],
      ['Q', { strafe: 1 }],
      ['e', { strafe: -1 }],
      [' ', { lift: 1 }],
      ['Shift', { lift: -1 }],
    ] as const) {
      const input = new Input();
      press(key);
      expect(readFor(input, KEYS.attack + 0.05), key).toEqual({ ...STILL, ...want });
      release(key);
      expect(readFor(input, KEYS.release + 0.05), `${key} let go`).toEqual(STILL);
    }
  });

  it('turn and slide come on over a moment, and flying and climbing at once, which the helicopter eases itself', () => {
    const input = new Input();
    for (const key of ['w', 'a', 'q', ' ']) press(key);
    const { forward, turn, lift, strafe } = input.read(DT);
    expect([forward, lift]).toEqual([1, 1]);
    for (const eased of [turn, strafe]) {
      expect(eased).toBeGreaterThan(0);
      expect(eased).toBeLessThan(0.1);
    }
  });

  it('come on by the length of the step they are read for', () => {
    const [one, two] = [new Input(), new Input()];
    press('a');
    press('q');
    const { turn, strafe } = { ...one.read(DT) };
    two.read(DT / 2);
    const halves = two.read(DT / 2);
    expect(halves.turn).toBeCloseTo(turn, 9);
    expect(halves.strafe).toBeCloseTo(strafe!, 9);
  });

  it('are let go of though Option has changed their letters since, as a Mac’s does', () => {
    const input = new Input();
    // the key that came down is the key that goes up, whatever it is called by then
    for (const [key, code, called] of [
      ['w', 'KeyW', '∑'],
      ['q', 'KeyQ', 'œ'],
      ['e', 'KeyE', 'Dead'],
      [' ', 'Space', '\u00a0'],
    ]) {
      press(key, { code });
      press('Alt', { code: 'AltLeft' });
      // held, it goes on being told, by its new name, and is not a second key for it
      press(called, { code, repeat: true, altKey: true });
      expect(readFor(input, 0.5), `${key} held under Option`).not.toEqual(STILL);
      release(called, { code });
      release('Alt', { code: 'AltLeft' });
      expect(readFor(input, 0.5), `${key} let go`).toEqual(STILL);
      press(key, { code });
      expect(readFor(input, 0.5), `${key} pressed again`).not.toEqual(STILL);
      release(key, { code });
    }
  });

  it('come back, still held, once Cmd or Ctrl is let go of', () => {
    const input = new Input();
    const told = vi.fn();
    input.onBucket = told;
    // clipped on the way to Space: letting go of Cmd lets go of every key, and the one still held says so again
    press('w', { code: 'KeyW' });
    press('Meta', { code: 'MetaLeft', metaKey: true });
    release('Meta', { code: 'MetaLeft' });
    expect(input.read(DT).forward).toBe(0);
    press('w', { code: 'KeyW', repeat: true });
    expect(input.read(DT).forward).toBe(1);
    release('w', { code: 'KeyW' });
    expect(input.read(DT).forward).toBe(0);
    // caught beside Shift as a turn is begun
    press('d', { code: 'KeyD', ctrlKey: true });
    press('d', { code: 'KeyD', ctrlKey: true, repeat: true });
    expect(readFor(input, 0.5).turn).toBe(0);
    press('d', { code: 'KeyD', repeat: true });
    expect(readFor(input, 0.5).turn).toBe(-1);
    // and a repeat is not a press: not of the bucket, nor by a hand that takes the controls from another
    press('b', { code: 'KeyB', repeat: true });
    expect(told).not.toHaveBeenCalled();
    input.by = 'touch';
    press('d', { code: 'KeyD', repeat: true });
    expect(input.by).toBe('touch');
  });

  it('cancel, the two of a pair held together', () => {
    const input = new Input();
    for (const key of ['w', 's', 'a', 'd', 'q', 'e', ' ', 'Shift']) press(key);
    expect(readFor(input, 1)).toEqual(STILL);
  });

  it('are let go of when the page loses its focus, and by the browser’s own chords, which never say a key came up', () => {
    const input = new Input();
    press('w');
    press('q');
    page('blur');
    expect(readFor(input, 0.5)).toEqual(STILL);
    // Cmd+E and Ctrl+Q are the browser's: neither slides, now or for ever after
    press('e', { metaKey: true });
    press('q', { ctrlKey: true });
    expect(readFor(input, 0.5)).toEqual(STILL);
    // a key let go of while Cmd is held never says so on a Mac, so letting go of Cmd lets go of them all
    press('a');
    release('Meta');
    expect(readFor(input, 0.5)).toEqual(STILL);
  });

  it('are read into one object, so that nothing is made each step', () => {
    const input = new Input();
    const first = input.read(DT);
    press('w');
    expect(input.read(DT)).toBe(first);
    input.by = 'touch';
    expect(input.read(DT)).toBe(first);
  });

  it('leave nothing of themselves behind for another hand to find, nor for the keys when they come back', () => {
    const input = new Input();
    press('a');
    press('q');
    readFor(input, 1);
    input.by = 'touch';
    expect(input.read(DT), 'the stick is not pushed').toEqual(STILL);
    release('a');
    release('q');
    press('w');
    expect(input.read(DT), 'and the turn that was on is not').toEqual({ ...STILL, forward: 1 });
  });

  it('are not read while something else holds the controls', () => {
    const input = new Input();
    press('a');
    readFor(input, 1);
    const held = { forward: 0.5, turn: 0, lift: 0 };
    input.override = held;
    expect(input.read(DT)).toBe(held);
    release('a');
    input.override = null;
    expect(input.read(DT)).toEqual(STILL);
  });
});

describe('a gamepad in the browser', () => {
  const pad = (axes: number[], held: number[] = []): PadState => ({
    index: 0,
    mapping: 'standard',
    connected: true,
    axes,
    buttons: Array.from({ length: 17 }, (_, k) => ({ pressed: held.includes(k), value: held.includes(k) ? 1 : 0 })),
  });
  /** An input with a pad plugged in and lying still. */
  const plugged = () => {
    const input = new Input();
    pads = [pad([0, 0, 0, 0])];
    page('gamepadconnected');
    input.poll();
    return input;
  };

  it('is not asked after until one is plugged in', () => {
    const input = new Input();
    input.poll();
    expect(asked).toBe(0);
    page('gamepadconnected');
    input.poll();
    expect(asked).toBe(1);
  });

  it('takes over when it is used, and not by lying there', () => {
    const input = plugged();
    expect(input.by).toBe('keys');
    pads = [pad([0, -1, -1, 0])];
    input.poll();
    expect(input.by).toBe('pad');
    expect(input.read(DT)).toEqual({ ...STILL, forward: 1, strafe: 1 });
    // let go of, it is still the pad's, and holds still
    pads = [pad([0, 0, 0, 0])];
    input.poll();
    expect(input.by).toBe('pad');
    expect(input.read(DT)).toEqual(STILL);
  });

  it('gives way to a key, and takes over again when it is next used', () => {
    const input = plugged();
    pads = [pad([0, -1, 0, 0])];
    input.poll();
    pads = [pad([0, 0, 0, 0])];
    input.poll();
    press('s');
    input.poll();
    expect(input.by).toBe('keys');
    expect(input.read(DT).forward).toBe(-1);
    pads = [pad([0, -1, 0, 0])];
    input.poll();
    expect(input.read(DT).forward).toBe(1);
  });

  it('is flown on through a key that does not fly: Esc for the panel, which a pad cannot bring up, or B', () => {
    const input = plugged();
    pads = [pad([0, -1, 0, 0])];
    input.poll();
    for (const key of ['Escape', 'Escape', 'b', 'Tab', 'Alt', 'F11']) {
      press(key);
      release(key);
      input.poll();
      expect(input.by, key).toBe('pad');
      expect(input.read(DT).forward, key).toBe(1);
    }
  });

  it('unplugged as it is flown, asks for nothing and goes back to what it took over from', () => {
    for (const before of ['keys', 'touch'] as const) {
      const input = plugged();
      input.by = before;
      // picked up, put down and picked up again, by when it is the pad it takes over from
      for (const axes of [
        [1, -1, 1, 0],
        [0, 0, 0, 0],
        [1, -1, 1, 0],
      ]) {
        pads = [pad(axes)];
        input.poll();
      }
      expect(input.by).toBe('pad');
      for (const gone of [[null], []]) {
        pads = gone;
        input.poll();
        expect(input.by).toBe(before);
        expect(input.read(DT)).toEqual(STILL);
      }
    }
  });

  it('unplugged, gives back a lever at the hover, and not where the thumb had left it', () => {
    const input = plugged();
    input.by = 'touch';
    input.touch.lever = 1;
    expect(input.read(DT).lift).toBe(1);
    pads = [pad([0, -1, 0, 0])];
    input.poll();
    pads = [];
    input.poll();
    expect(input.by).toBe('touch');
    expect(input.read(DT)).toEqual(STILL);
  });

  it('unplugged as something else flies it, changes nothing', () => {
    const input = plugged();
    input.by = 'touch';
    pads = [null];
    input.poll();
    expect(input.by).toBe('touch');
  });

  it('tells the page of the bucket once for each press of A or B', () => {
    const input = plugged();
    const told = vi.fn();
    input.onBucket = told;
    for (const button of [0, 1]) {
      told.mockClear();
      pads = [pad([0, 0, 0, 0], [button])];
      input.poll();
      input.poll();
      expect(told, `button ${button}`).toHaveBeenCalledTimes(1);
      pads = [pad([0, 0, 0, 0])];
      input.poll();
    }
  });

  it('is done without in a browser that has none, which never says one was plugged in', () => {
    vi.stubGlobal('navigator', {});
    const input = new Input();
    expect(() => input.poll()).not.toThrow();
    expect(input.read(DT)).toEqual(STILL);
  });
});

describe('the bucket key', () => {
  it('tells the page once for each press of B, in either case', () => {
    const input = new Input();
    const told = vi.fn();
    input.onBucket = told;
    press('b');
    expect(told).toHaveBeenCalledTimes(1);
    press('B');
    expect(told).toHaveBeenCalledTimes(2);
  });

  it('tells nothing for a held key, a chord with it, or any other key', () => {
    const input = new Input();
    const told = vi.fn();
    input.onBucket = told;
    press('b', { repeat: true });
    press('b', { ctrlKey: true });
    press('b', { metaKey: true });
    press('b', { altKey: true });
    press('w');
    press(' ');
    expect(told).not.toHaveBeenCalled();
  });

  it('is not a control: the keys that fly are as they were, and the press changes none of them', () => {
    const input = new Input();
    input.onBucket = () => {};
    press('w');
    press('b');
    expect(input.read(DT)).toEqual({ ...STILL, forward: 1 });
    expect(input.by).toBe('keys');
  });

  it('does nothing, and does not fail, with nobody listening', () => {
    const input = new Input();
    expect(() => press('b')).not.toThrow();
    expect(input.onBucket).toBeNull();
  });
});

describe('the key that flies a level again', () => {
  it('tells the page once for each press of M, and not for a held key or a chord with it, and the controls stay with the finger', () => {
    const input = new Input();
    input.by = 'touch';
    const told = vi.fn();
    input.onSound = told;
    press('m');
    press('M');
    press('m', { repeat: true });
    press('m', { metaKey: true });
    press('m', { altKey: true });
    press('r');
    expect(told).toHaveBeenCalledTimes(2);
    expect(input.by).toBe('touch');
  });

  it('tells the page once for each press of R, and not for a held key, a chord with it, which reloads the page, or another key', () => {
    const input = new Input();
    const told = vi.fn();
    input.onAgain = told;
    press('r');
    press('R');
    expect(told).toHaveBeenCalledTimes(2);
    press('r', { repeat: true });
    press('r', { ctrlKey: true });
    press('r', { metaKey: true });
    press('r', { altKey: true });
    press('b');
    expect(told).toHaveBeenCalledTimes(2);
  });

  it('does not take the controls from a finger', () => {
    const input = new Input();
    input.by = 'touch';
    press('r');
    expect(input.by).toBe('touch');
  });
});
