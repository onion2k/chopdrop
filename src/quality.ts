/**
 * The picture stepped down on a machine that cannot keep up: a ladder, each rung taking one more thing away, and a governor
 * that watches how long frames take and steps down a rung when they are slow and stay slow.
 *
 * What a rung takes is what was measured to cost the most and to matter least to flying: the smooth edges, then the pixels a
 * sharp screen has over one to a point, the light the lamps throw, though not the lamps, and the water's finest ripples with the light
 * they throw on its bed, then the shadows. The haze and the
 * finish of the picture were measured to cost nothing that shows, and so they stay, and the particles stay whatever they cost,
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

/** What the picture is drawn with on a rung: the renderer's economy, the most pixels to a point of the screen, and whether the water has its fine ripples. */
export interface Rung {
  economy: GameEconomy;
  pixels: number;
  ripples: boolean;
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

const rung = (pixels: number, less: Partial<GameEconomy>, ripples = true): Rung => ({
  pixels,
  ripples,
  economy: { ...WHOLE, ...less },
});

/** The rungs, from everything there is down to the cheapest picture that can still be flown by. */
export const RUNGS: readonly Rung[] = [
  rung(1.5, {}),
  rung(1.5, { antialias: 'fxaa' }),
  rung(1, { antialias: 'fxaa', points: false }, false),
  rung(0.75, { antialias: 'none', points: false, shadows: false }, false),
];

/** How many pixels are drawn to a point on `rung`, on a screen that has `screen` of them. */
export function pixelsFor(rung: Readonly<Rung>, screen: number): number {
  return Math.min(screen || 1, rung.pixels);
}

export class Governor {
  /** Which rung it is on. */
  at: number;
  /** Whether the rung was chosen, and is not the governor's to change. */
  private readonly held: boolean;
  /** How many frames it judges on, and waits after a step before judging again: two seconds at 60, and `JUDGE_MS` if that is sooner. */
  readonly window = 120;
  private gaps = 0;
  private works = 0;
  private seen = 0;

  /** On the first rung, and free to step down; or held on the rung `asked` for, if there is one. */
  constructor(asked = NaN) {
    this.held = !Number.isNaN(asked);
    this.at = this.held ? Math.trunc(Math.max(0, Math.min(RUNGS.length - 1, asked))) : 0;
  }

  get rung(): Rung {
    return RUNGS[this.at];
  }

  /**
   * A frame that came `gap` milliseconds after the last and took `work` to draw and have the GPU finish; whether the
   * rung has just changed. `work` is the last that was measured, which the page samples every few frames.
   */
  frame(gap: number, work: number): boolean {
    if (this.held || this.at === RUNGS.length - 1) return false;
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
