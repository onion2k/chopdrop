/** What a thumb on a stick asks for, the same on glass and on a gamepad. */

/**
 * A push from −1 to 1 made gentle near the middle, where a thumb is putting right a small error, and still all of it at
 * the end. For the axes that aim, the turn and the slide; the speed is left in proportion.
 */
export function soften(push: number): number {
  return push * (0.6 + 0.4 * push * push);
}
