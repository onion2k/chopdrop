/**
 * How the helicopter is drawn from how it is flown: the slow bob of a hover, and the give of its skids as it stands on them, comes down on them and pulls
 * off them. Its height held is held exactly and its landing is a landing, whatever is seen: the game reads none of this, and it goes by the game's
 * time, so a game held still holds it. Without it a hover is a still picture and a landing is a block set down.
 */
import type { HelicopterPose } from './heli-draw';
import { HOVER_OVER_WATER } from './helicopter';

export const STANCE = {
  /** How far it goes up and down at the hover, in metres, and how far it rocks, in radians: the most of each. */
  bob: 0.06,
  rock: 0.013,
  /** What it goes by, in radians a second: slow, and no two in step, so that it is never seen to repeat. */
  rates: { up: [0.93, 1.51], nose: [0.71, 1.27], side: [0.83, 1.39] },
  /** The speeds between which there is less and less of it, and the heights over the ground or the water between which it comes. */
  gone: [2, 8],
  comes: [0.4, 3],
  /**
   * The skids: how much higher the body is with no weight on them, how quick the spring of them is, in radians a second, how soon it is spent, of what
   * would stop it dead, and the furthest the body goes down past where it stands. It is met softly, for a landing on rising ground may be ten times as hard as any other.
   */
  drawn: 0.05,
  quick: 9,
  damped: 0.35,
  most: 0.07,
  /** The fastest coming down that sets it going, in metres a second. */
  hardest: 3,
  /** A step in time, in seconds of the game, past which the spring is not stepped through but is where it would stand. */
  jump: 0.25,
} as const;

/** What of the helicopter, as it is flown, this goes by. */
export interface Stood extends HelicopterPose {
  readonly rotorSpeed: number;
  readonly thrust: number;
  readonly height: number;
  readonly speed: number;
  readonly landed: boolean;
  readonly overWater: boolean;
}

export class Stance {
  /** The helicopter as it is to be drawn, written over in place: where its skids are, and how far its body is `lift`ed off where it stands on them. */
  readonly pose = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    rotor: 0,
    tailRotor: 0,
    rotorSpeed: 0,
    thrust: 0,
    height: 0,
    lift: 0,
  };
  /** How far the body is off where it stands, before that is held to the most it gives, and how fast it is going up. */
  private off = 0;
  private rate = 0;
  /** When it was last stepped, or never. */
  private was = NaN;

  /** The skids have met the ground, coming down so fast: as the game tells it. */
  touch(down: number): void {
    this.rate -= Math.min(STANCE.hardest, down);
  }

  /** How `h` is to be drawn at game time `t`; with no bob where the player would have less motion, `calm`. */
  step(h: Readonly<Stood>, t: number, calm: boolean): Stance['pose'] {
    const S = STANCE;
    const { pose } = this;
    const step = t - this.was;
    this.was = t;
    // with its weight on them they give, and the harder it pulls the less of it there is
    const to = h.landed ? S.drawn * h.thrust : S.drawn;
    if (step >= 0 && step <= S.jump) this.spring(to, step);
    else {
      this.off = to;
      this.rate = 0;
    }
    const over = h.height + (h.overWater ? HOVER_OVER_WATER : 0);
    const bobs = calm || h.landed ? 0 : (1 - eased(S.gone, h.speed)) * eased(S.comes, over);
    pose.x = h.x;
    pose.y = h.y;
    pose.z = h.z + S.bob * bobs * two(S.rates.up, t);
    pose.yaw = h.yaw;
    pose.pitch = h.pitch + S.rock * bobs * two(S.rates.nose, t);
    pose.roll = h.roll + S.rock * bobs * two(S.rates.side, t);
    pose.rotor = h.rotor;
    pose.tailRotor = h.tailRotor;
    pose.rotorSpeed = h.rotorSpeed;
    pose.thrust = h.thrust;
    pose.height = h.height;
    pose.lift = this.off < 0 ? -S.most * Math.tanh(-this.off / S.most) : this.off;
    return pose;
  }

  /** The body on its skids toward `to` for a step, worked out exactly and not a push at a time, so that it is the same however the time is cut. */
  private spring(to: number, step: number): void {
    const { quick, damped } = STANCE;
    const fade = damped * quick;
    const turns = quick * Math.sqrt(1 - damped * damped);
    const [c, s, left] = [Math.cos(turns * step), Math.sin(turns * step), Math.exp(-fade * step)];
    const from = this.off - to;
    const push = (this.rate + fade * from) / turns;
    this.off = to + left * (from * c + push * s);
    this.rate = left * (this.rate * c - ((quick * quick * from + fade * this.rate) / turns) * s);
  }
}

/** Two slow sines together, never past one either way. */
const two = (rates: readonly [number, number], t: number): number =>
  (Math.sin(t * rates[0]) + 0.5 * Math.sin(t * rates[1] + 1)) / 1.5;

/** An easing from nothing at the first to one at the second, flat at each end. */
function eased([from, to]: readonly [number, number], at: number): number {
  const k = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return k * k * (3 - 2 * k);
}
