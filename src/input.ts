/**
 * The player's hands: the keyboard (W S to fly, A D to turn, Q E to slide, Space
 * and Shift for up and down, with the arrows doing what W A S D do); touch, the
 * stick and the lever in `touch.ts`; and a gamepad, in `pad.ts`; whichever was
 * used last. It turns them into the helicopter's `Controls` and nothing more, so
 * the game never sees a key, a finger or a pad. The bucket is not a control but a
 * press, of B or a pad's button, which it tells the page once, and the page puts
 * the bucket out or takes it in; and so are R, which flies the level again, and M, which turns the sound off and on. Something other than a person, a test say, can
 * hold the controls instead; without that the browser tests could only fly by
 * pressing keys on a clock they do not keep.
 */
import type { Controls } from './helicopter';
import { KeyAxis } from './keys';
import { PadControls } from './pad';
import { TouchControls } from './touch';

/** The keys that fly. No other takes the controls from a finger or a pad: not Esc or R, which a player with a pad has only a key for, nor B or M. */
const FLY = 'w a s d q e arrowup arrowleft arrowdown arrowright shift'.split(' ').concat(' ');

export class Input {
  private down = new Set<string>();
  /**
   * What each key that is down was called as it went down, by its place on the keyboard: with Option down a Mac calls W
   * by another letter as it comes up, and a W let go of by that name would be held for ever.
   */
  private readonly called = new Map<string, string>();
  /** Controls held by something other than a person: read before the keyboard, touch and a pad while it is set. */
  override: Controls | null = null;
  /** How it is being flown: by the keys, by touch or by a gamepad, whichever was used last. A key that flies switches to the keys. */
  by: 'keys' | 'touch' | 'pad' = 'keys';
  /** What a pad took over from, which has the controls back when it is unplugged: on a phone there are no keys to go to. */
  private before: 'keys' | 'touch' = 'keys';
  /** Told once for each press of B, which the page answers by putting the bucket out or taking it in (and not while the panel is up). */
  onBucket: (() => void) | null = null;
  /** Told once for each press of R, which the page answers by putting the level back at its start (and not while the panel is up). */
  onAgain: (() => void) | null = null;
  /** Told once for each press of M, which the page answers by turning the sound off or on, whatever is up. */
  onSound: (() => void) | null = null;
  /** The stick and the lever, which the page feeds fingers to and draws. */
  readonly touch = new TouchControls();
  private readonly pad = new PadControls();
  /** Whether a gamepad has ever been plugged in: until one is, the browser is not asked for them, which makes a list each time. */
  private padSeen = false;
  /** What is asked for, whoever asks it, written in place at each read. */
  private readonly asked: Controls = { forward: 0, turn: 0, lift: 0, strafe: 0 };
  /**
   * The keys that aim, eased, so that a tap of one is a nudge. W and S and the lift are as they are pressed: the
   * helicopter's own gathering of speed makes a nudge of a tap of those.
   */
  private readonly turning = new KeyAxis();
  private readonly sliding = new KeyAxis();

  constructor() {
    addEventListener('keydown', (e) => {
      // a chord with Ctrl or Cmd is the browser's (a bookmark, a search), and not a key held to fly by; and on a Mac
      // the key in one never says that it came up, and would have been held for ever
      if (e.ctrlKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (!this.called.has(e.code)) {
        this.down.add(k);
        if (e.code) this.called.set(e.code, k);
      }
      // a key held goes on being told, which is not a press, but does say that it is down: so one let go of here with
      // Cmd, or pressed under Ctrl, is found again (the last pressed, which is the only one a keyboard repeats)
      if (e.repeat) return;
      if (FLY.includes(k)) this.by = 'keys';
      // the page must not scroll, nor a held key click a button, under a player flying
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      // B alone: Alt with it is the browser's too, and not a bucket
      if (k === 'b' && !e.altKey) this.onBucket?.();
      if (k === 'r' && !e.altKey) this.onAgain?.();
      if (k === 'm' && !e.altKey) this.onSound?.();
    });
    addEventListener('keyup', (e) => {
      // a key let go of while Cmd is down says nothing on a Mac, so with Cmd let go every key is
      if (e.key === 'Meta') return this.letGo();
      this.down.delete(this.called.get(e.code) ?? e.key.toLowerCase());
      this.called.delete(e.code);
    });
    // a key let go of in another window never sends its keyup, and would stay held
    addEventListener('blur', () => this.letGo());
    addEventListener('gamepadconnected', () => (this.padSeen = true));
  }

  /** Every key let go of. */
  private letGo(): void {
    this.down.clear();
    this.called.clear();
  }

  /** Whether either of two keys is held. */
  private is(key: string, other = key): boolean {
    return this.down.has(key) || this.down.has(other);
  }

  /**
   * A look at the gamepads, which tell nothing of themselves and have to be asked: once a step, whether or not the game
   * is held, so that a button pressed behind the panel is seen there and not taken for a press when it goes.
   */
  poll(): void {
    if (!this.padSeen) return;
    const { here, used, bucket } = this.pad.see(navigator.getGamepads());
    if (used) {
      if (this.by !== 'pad') this.before = this.by;
      this.by = 'pad';
    } else if (!here && this.by === 'pad') {
      this.by = this.before;
      // the lever stays where a thumb left it, and would climb with nobody touching it
      this.touch.reset();
    }
    if (bucket) this.onBucket?.();
  }

  /** What is asked for over the next step, which is `dt` seconds long. The same object each time, so nothing is made. */
  read(dt: number): Controls {
    const c = this.asked;
    if (this.override || this.by !== 'keys') {
      // a turn the keys had on is not there to be found when they are next flown by
      this.turning.reset();
      this.sliding.reset();
      if (this.override) return this.override;
      return this.by === 'touch' ? this.touch.read(c) : this.pad.read(c);
    }
    c.forward = (this.is('w', 'arrowup') ? 1 : 0) - (this.is('s', 'arrowdown') ? 1 : 0);
    c.turn = this.turning.step(dt, (this.is('a', 'arrowleft') ? 1 : 0) - (this.is('d', 'arrowright') ? 1 : 0));
    c.lift = (this.is(' ') ? 1 : 0) - (this.is('shift') ? 1 : 0);
    c.strafe = this.sliding.step(dt, (this.is('q') ? 1 : 0) - (this.is('e') ? 1 : 0));
    return c;
  }
}
