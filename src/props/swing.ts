/**
 * How what hangs under the helicopter swings, the parcel and the bucket alike: about its hook, along what the rotor pulls by and not straight down, late
 * and past where it ends up. It is only looked at, and goes by the game's time.
 */
export const SWING = {
  /** How much of the helicopter's own tilt is what hangs from it pulled aside by, and how soon its swing is spent, of what would stop it dead. */
  follows: 0.75,
  damped: 0.24,
  /** In water that has all its hold on it, how much of that pull is left it, and how soon its swing is spent then. */
  held: { follows: 0.12, damped: 1.6 },
  /** A step in time, in seconds of the game, past which it is not swung through but put where it would hang. */
  jump: 0.25,
} as const;
/** What anything falls by, in metres a second a second. */
const GRAVITY = 9.81;

export class Swing {
  /** How far to the east and to the north its hook is of what hangs from it, for each metre it is long, and how fast that is changing. */
  readonly off = new Float64Array(4);
  /** When it was last stepped, or never. */
  private was = NaN;

  /** Nothing is hanging, so that what is hung next begins from rest. */
  rest(): void {
    this.was = NaN;
  }

  /** Whether anything hangs. */
  get hangs(): boolean {
    return !Number.isNaN(this.was);
  }

  /** How long it is to game time `t` since it was last asked, in seconds; or −1 where that is not to be swung through. */
  since(t: number): number {
    const step = t - this.was;
    this.was = t;
    return step >= 0 && step <= SWING.jump ? step : -1;
  }

  /** On by a `step` that `since` gave, `long` from its hook to its middle, under the helicopter whose frame is `body`, and `held` by water, 0 to 1. */
  follow(body: ArrayLike<number>, long: number, step: number, held = 0): void {
    const follows = SWING.follows + (SWING.held.follows - SWING.follows) * held;
    const damped = SWING.damped + (SWING.held.damped - SWING.damped) * held;
    const { off } = this;
    if (step < 0) {
      off[0] = body[8] * follows;
      off[1] = body[9] * follows;
      off[2] = off[3] = 0;
      return;
    }
    const quick = GRAVITY / long;
    const n = Math.ceil(step * 120);
    for (let k = 0; k < n; k++)
      for (let c = 0; c < 2; c++) {
        off[c + 2] +=
          (((body[8 + c] * follows - off[c]) * quick - 2 * damped * Math.sqrt(quick) * off[c + 2]) * step) / n;
        off[c] += (off[c + 2] * step) / n;
      }
  }
}
