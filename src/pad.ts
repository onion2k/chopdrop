/**
 * A gamepad, as the helicopter's controls: the left stick flies and turns, as the thumb on the glass does; the right
 * slides; the triggers climb and come down, let go of at the hover; and A or B is the bucket. It is handed the pads as
 * the browser lists them and touches nothing of the page, so it is tried headless. Only a pad the browser knows the
 * layout of is flown by: one it does not has its triggers and its sticks anywhere, and some of them rest at the end of
 * their travel, which would fly the helicopter off by itself. Without it a player with a pad has only keys, which are
 * all or nothing.
 */
import type { Controls } from './helicopter';
import { soften } from './stick';

/** What this reads of a gamepad, as the browser gives it. */
export interface PadState {
  readonly index: number;
  readonly connected: boolean;
  readonly mapping: string;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
}

/** How a pad answers, and which of its buttons are which in the standard layout. */
export const PAD = {
  /** How far a stick may sit from its middle and ask for nothing: they seldom come back to it exactly. */
  dead: 0.15,
  /** The same for a trigger. */
  deadTrigger: 0.05,
  /** How far a stick or a trigger must go to be taken for a player picking the pad up, and not a knock to the desk. */
  wake: 0.4,
  /** The triggers: the right climbs, and the left comes down. */
  up: 7,
  down: 6,
  /**
   * The bucket's buttons: the bottom and the right of the four under the thumb. One of them is marked B on an Xbox pad
   * and the other on a Nintendo one, so the words at a fire, which say to press B, are true of both. They are not of a
   * PlayStation pad, which has no letters: the line of help names what is on a pad by where it is.
   */
  bucket: [0, 1] as const,
};

/** What was seen of the pads at a look: whether the one flown by is there, whether one was just picked up, and whether the bucket was just pressed. */
export interface PadSeen {
  here: boolean;
  used: boolean;
  bucket: boolean;
}

export class PadControls {
  /** The pad flown by, as it was at the last look, or null with none picked up, or with that one gone. */
  private pad: PadState | null = null;
  /** For each place in the browser's list: whether its pad was being used at the last look, and its bucket held. Gone when it is. */
  private readonly awake: boolean[] = [];
  private readonly held: boolean[] = [];
  /** What the last look saw, written in place. */
  private readonly seen: PadSeen = { here: false, used: false, bucket: false };

  /**
   * A look at the pads, once a step. The one flown by is the last to be picked up: one wholly at rest at the last look
   * and not at this, by a stick, a trigger or a button, so a pad left leaning on something takes over once and not for
   * ever. When it goes no other takes its place until it is picked up in its turn.
   */
  see(pads: readonly (PadState | null)[]): PadSeen {
    const { seen } = this;
    seen.used = seen.bucket = false;
    const was = this.pad?.index ?? -1;
    this.pad = null;
    let same: PadState | null = null;
    // past the end of the list as well, for the browser cuts it short when the last pad in it goes
    for (let k = 0; k < Math.max(pads.length, this.awake.length); k++) {
      const pad = pads[k];
      if (!pad?.connected || pad.mapping !== 'standard') {
        // as if never seen, for when one is next plugged in there
        this.awake[k] = false;
        this.held[k] = true;
        continue;
      }
      if (pad.index === was) same = pad;
      const awake = isAwake(pad);
      if (awake && !this.awake[k]) {
        seen.used = true;
        this.pad ??= pad;
      }
      this.awake[k] = awake;
      // the first press of all is how the browser comes to show a pad, so one held when it is first seen is not for the bucket
      const held = isPressed(pad, PAD.bucket[0]) || isPressed(pad, PAD.bucket[1]);
      if (held && !(this.held[k] ?? true)) seen.bucket = true;
      this.held[k] = held;
    }
    this.pad ??= same;
    seen.here = this.pad !== null;
    return seen;
  }

  /** The controls as the pad has them, written into `out`, which is returned: nothing, with no pad. */
  read(out: Controls): Controls {
    const { pad } = this;
    out.forward = out.turn = out.lift = out.strafe = 0;
    if (!pad) return out;
    // the left stick's two ways share a dead zone, a circle, as the stick on the glass does, and past it run from nothing to one
    const x = pad.axes[0] ?? 0,
      y = pad.axes[1] ?? 0;
    const push = Math.hypot(x, y);
    if (push > PAD.dead) {
      const scale = Math.min(1, (push - PAD.dead) / (1 - PAD.dead)) / push;
      out.forward = -y * scale || 0;
      out.turn = soften(-x * scale) || 0;
    }
    out.strafe = soften(-past(pad.axes[2] ?? 0, PAD.dead)) || 0;
    out.lift = trigger(pad, PAD.up) - trigger(pad, PAD.down) || 0;
    return out;
  }
}

function isPressed(pad: PadState, button: number): boolean {
  return pad.buttons[button]?.pressed ?? false;
}

/** How far a trigger is pulled, past its dead zone. */
function trigger(pad: PadState, button: number): number {
  return past(pad.buttons[button]?.value ?? 0, PAD.deadTrigger);
}

/** `v` past a dead zone, from nothing at its edge to one at the end, either way. */
function past(v: number, dead: number): number {
  const size = Math.abs(v);
  return size <= dead ? 0 : Math.sign(v) * Math.min(1, (size - dead) / (1 - dead));
}

/** Whether a pad is in use: a stick or a trigger well off its rest, or any button down. */
function isAwake(pad: PadState): boolean {
  for (const axis of pad.axes) if (Math.abs(axis) > PAD.wake) return true;
  for (const button of pad.buttons) if (button.pressed || button.value > PAD.wake) return true;
  return false;
}
