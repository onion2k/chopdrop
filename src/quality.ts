/**
 * The picture stepped down on a machine that cannot keep up: a ladder, each rung taking one more thing away, and a governor
 * that watches how long frames take and steps down a rung when they are slow and stay slow.
 *
 * What a rung takes is what was measured to cost the most and to matter least to flying. First the pixels the scene is drawn with, which
 * are fewer than the screen's on every rung, the picture being made whole over several frames (`settled.ts`): fewer still make it softer as it
 * goes by, and take longer to come clear. Then the light the lamps throw, though not the lamps, the water's finest ripples with the
 * light on its bed, and half of what grows and lies on the ground; and at the last the shadows, with the pixels a sharp screen is shown over one to a point. The
 * haze and the finish of the picture were measured to cost nothing that shows, and so they stay, and the particles stay whatever they cost,
 * since a fire is found by its smoke and somebody waiting by their flare. The shadows go last because a helicopter is set down
 * by its own.
 *
 * It only ever steps down. A game cannot tell a machine that has caught up from one that is only resting, and a picture that
 * flickers between rungs is worse than one a rung too low. A spike, or the gap while the page was hidden, is not a slow
 * machine, so the governor judges on the mean of a window of frames, in which one very long counts for no more than a stall.
 * Such frames are not left out: a machine whose every frame is that long is the one the ladder is most for.
 *
 * Frames that come slowly are not frames that are slow. A browser throttled to thirty a second, or a low-power mode, spaces
 * them out while the machine sits idle between, and stepping down for that takes the picture away for nothing. So it is told
 * two things of each frame, how long it was since the last and how long this one took to draw and have the GPU finish, and
 * steps down only when the player sees too few a second and the drawing is most of what each takes.
 *
 * A phone has a ladder of its own. The rungs are so many pixels to a point of the screen, and a phone's screen has few points and
 * many pixels to each, held close: by a desk's rungs it was drawn one pixel for eight of its own. By its own it is drawn four to a
 * point at the top, which is still fewer in all than a desk's big window, and steps down through more of them, since phones are further apart.
 *
 * A player may choose instead, and then it is not the governor's to change (`Governor.choose`).
 *
 * It is handed the frames' lengths and says which rung; the page applies it, and the game knows nothing of it. The ladder and
 * its governor are Ooergolf's, whose rungs thin its grass.
 */
import type { GameEconomy } from 'artshape-render/game/renderer';

/** How long a frame may take, on the mean, before the picture is too much for the machine: 45 frames a second, which is under what the slowest screens show, at 48. */
export const FRAME_BUDGET_MS = 22;
/** The most a frame counts for: longer than this it is the page hidden, or a stall, or a machine that is slow enough whatever it took. */
const STALL_MS = 100;
/** How long it judges for at the most, by that count, so that a machine at four frames a second is not kept waiting half a minute for each rung. */
const JUDGE_MS = 4000;
/**
 * How much of the time between frames the drawing must take, on the mean, for the machine to be what is slow. Given half its
 * screen's frames, a fast machine is told by the GPU that a frame is done no sooner than the screen's next refresh, and so
 * reads up to 0.59 of the gap, as Ooergolf measured on 11 November 2026; one that misses a refresh by its own drawing reads
 * from there up to the whole. The line is between the two.
 */
const DRAWING_SHARE = 0.65;

/**
 * What the picture is drawn with on a rung: the renderer's economy; the most pixels to a point of the screen that are shown, and that the scene is
 * drawn with; whether the water has its fine ripples, with whatever else of its look is dear, the rings the rain makes among it; and how much of what covers the ground is drawn, and how
 * many of the drops in the air, 0 to 1.
 */
export interface Rung {
  economy: GameEconomy;
  pixels: number;
  drawn: number;
  ripples: boolean;
  cover: number;
  rain: number;
}

/** Everything the renderer can draw, written out so that the browser's tests, which cannot load the renderer, can read the ladder. */
const WHOLE: GameEconomy = {
  cullLights: true,
  points: true,
  shadows: true,
  effects: 1,
  particles: true,
  post: true,
  fog: true,
  occlusion: true,
};

/** The renderer asks its grass to be so thick, and what covers the ground stands in the place of that. */
const rung = (
  pixels: number,
  drawn: number,
  cover: number,
  rain: number,
  less: Partial<GameEconomy> = {},
  ripples = true,
): Rung => ({
  pixels,
  drawn,
  ripples,
  cover,
  rain,
  economy: { ...WHOLE, grass: cover, ...less },
});

/** The rungs, from everything there is down to the cheapest picture that can still be flown by. */
export const RUNGS: readonly Rung[] = [
  rung(1.5, 1.08, 1, 1),
  rung(1.5, 0.85, 1, 0.75),
  rung(1.5, 0.75, 0.5, 0.5, { points: false }, false),
  rung(1, 0.6, 0.25, 0.3, { points: false, shadows: false }, false),
];

/** The same for a phone. None is drawn with less than a half each way of what is shown, under which the leaves come and go. */
export const PHONE_RUNGS: readonly Rung[] = [
  rung(3, 2, 1, 1),
  rung(3, 1.5, 1, 1),
  rung(2, 1.08, 1, 0.75),
  rung(1.5, 0.85, 0.5, 0.5, { points: false }, false),
  rung(1.5, 0.75, 0.25, 0.3, { points: false, shadows: false }, false),
];

/** How many points a phone's screen is the short way, at the most: either way up, since the way it is held is not what it is. */
const PHONE = 500;

/** The ladder for a screen of so many points. */
export function ladderFor(width: number, height: number): readonly Rung[] {
  return Math.min(width, height) <= PHONE ? PHONE_RUNGS : RUNGS;
}

/** What a player may have the picture be: chosen for them as they fly, or held at the best there is, between, or the quickest to draw. */
export const PICTURES = ['auto', 'sharp', 'balanced', 'smooth'] as const;
export type Picture = (typeof PICTURES)[number];

/** How many pixels are shown to a point on `rung`, on a screen that has `screen` of them. */
export function pixelsFor(rung: Readonly<Rung>, screen: number): number {
  return Math.min(screen || 1, rung.pixels);
}

/** How many are drawn each way for each that is shown. */
export function shareFor(rung: Readonly<Rung>, screen: number): number {
  return Math.min(1, rung.drawn / pixelsFor(rung, screen));
}

export class Governor {
  /** Which rung it is on. */
  at: number;
  /** Whether the rung was chosen, and is not the governor's to change. */
  private held: boolean;
  /** How many frames it judges on, and waits after a step before judging again: two seconds at 60, and `JUDGE_MS` if that is sooner. */
  readonly window = 120;
  private gaps = 0;
  private works = 0;
  private seen = 0;

  /** On the first rung of `ladder`, and free to step down; or held on the rung `asked` for, if there is one. */
  constructor(
    asked = NaN,
    readonly ladder: readonly Rung[] = RUNGS,
  ) {
    this.held = !Number.isNaN(asked);
    this.at = this.held ? Math.trunc(Math.max(0, Math.min(ladder.length - 1, asked))) : 0;
  }

  /** The picture as a player would have it: held on a rung, or from the top again and free to step down. */
  choose(picture: Picture): void {
    const last = this.ladder.length - 1;
    this.held = picture !== 'auto';
    this.at = picture === 'smooth' ? last : picture === 'balanced' ? Math.ceil(last / 2) : 0;
    this.gaps = this.works = this.seen = 0;
  }

  get rung(): Rung {
    return this.ladder[this.at];
  }

  /**
   * A frame that came `gap` milliseconds after the last and took `work` to draw and have the GPU finish; whether the
   * rung has just changed. `work` is the last that was measured, which the page samples every few frames.
   */
  frame(gap: number, work: number): boolean {
    if (this.held || this.at === this.ladder.length - 1) return false;
    const counted = Math.min(gap, STALL_MS);
    this.gaps += counted;
    // no longer than the gap: what was being drawn when the page was hidden seems to have taken until it was back
    this.works += Math.min(work, counted);
    if (++this.seen < this.window && this.gaps < JUDGE_MS) return false;
    const mean = this.gaps / this.seen;
    const slow = mean > FRAME_BUDGET_MS && this.works / this.seen >= mean * DRAWING_SHARE;
    this.gaps = this.works = this.seen = 0;
    if (slow) this.at++;
    return slow;
  }
}
