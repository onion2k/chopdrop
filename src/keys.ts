/**
 * A key as a stick. A key is all or nothing, so the smallest nudge a player could give with one was a big one: a tenth
 * of a second of A turned the helicopter 11 degrees, and there was no setting it straight on a pad. Here it comes on
 * over a moment and lets go sooner, so a tap is a nudge, near enough 3 degrees, and a key held is all of it.
 */
export const KEYS = {
  /** How long a key held takes to come all the way on, and how long one let go takes to be off, in seconds. */
  attack: 0.22,
  release: 0.08,
};

/** A pair of keys, one each way, as an axis from −1 to 1. */
export class KeyAxis {
  value = 0;

  /** One step of `dt` seconds with the keys held as `held` says, 1, −1 or 0 for neither or both; where it is after it. */
  step(dt: number, held: number): number {
    // the other way from where it is, it lets go first, at the quicker rate, and comes on in what is left of the step,
    // so it is in the same place however the time is cut
    let left = dt;
    if (held === 0 || held * this.value < 0) {
      const on = Math.abs(this.value);
      const off = left / KEYS.release;
      left = Math.max(0, left - on * KEYS.release);
      this.value = off < on ? Math.sign(this.value) * (on - off) : 0;
    }
    if (held !== 0) this.value = Math.max(-1, Math.min(1, this.value + (held * left) / KEYS.attack));
    return this.value;
  }

  /** Let go of at once: something else has the controls. */
  reset(): void {
    this.value = 0;
  }
}
