/**
 * How a frame's time is cut into the game's steps. The game is stepped by the time the screen's frames take, whatever
 * that is, so that it keeps time on any of them; but a long step is a coarse one, and a frame that took a twentieth of
 * a second was flown in one stride, the helicopter's turn and the trees' springs worked out from where they were at the
 * start of it. A long frame is taken in steps about as long as every test takes.
 */

/** About the longest step the page takes, in seconds, and just what the tests and every gate step by. */
export const STEP = 1 / 60;

/**
 * How much longer than `STEP` a step may still be. A screen drawn sixty times a second has frames a hair either side of
 * a sixtieth, told to the nearest tenth of a millisecond, and half of them would be cut in two for nothing.
 */
const SLACK = 0.1;

/** How many equal steps a frame of `seconds` is taken in. */
export function stepsIn(seconds: number): number {
  return Math.max(1, Math.ceil(seconds / STEP - SLACK));
}
