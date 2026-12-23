/**
 * How the game paces, played by the autopilot: how many game minutes it
 * takes to fly each level to its end, from home, told the level by name and
 * flying to its start first, over a few seeds, each held to a baseline both
 * ways. The figure is the level's own clock, from its first step done to its
 * end, and not the flight to its start. Quicker is as much a change as slower: a parcel that
 * loads itself is a bug the same as one that never will, and a level made
 * shorter than it was is a level changed.
 *
 * A fire is held by the drops it takes to put out, to the drop, and its time
 * is only told. Its clock starts with the first drop, so it runs for seconds
 * when one drop is enough and minutes when it is not, and small changes to
 * how the helicopter flies carried one fire between 5 s and 161 s.
 *
 * Nothing in the game draws on chance yet, so every seed flies a level the
 * same way and gives the same figure; the seeds are there for when something
 * does, a parcel's pads or the weather, and the median then keeps one odd
 * run from moving it.
 *
 * `pace-check.ts` runs it: `npm run pace` for the figures, `npm run
 * pace:check` to hold them, `-- --update` to write the baseline again.
 */
import { Autopilot } from '../src/autopilot';
import { Game } from '../src/game';
import { seeded } from '../src/random';

const DT = 1 / 60;
/** The cap is on the game's clock from home, flight to the start included: the far fire is put out 410 s in (6.8 min), so seven and a half. */
export const CHECK = { seeds: [1, 2, 3, 4], capMinutes: 7.5 };
/**
 * How far a figure may move from the baseline, as a share of it, before the check fails. The autopilot flies the
 * same way every run and on every seed, so the figure does not wobble at all, and anything that moves it (a quicker
 * helicopter, a longer wait on the pad) is a change to be written down: a fifth, the template's, let a helicopter
 * half as fast again through, at a tenth.
 */
export const TOLERANCE = 0.02;

export interface PaceRun {
  level: string;
  seed: number;
  /** Game minutes on the level's own clock, or the cap if it never got there. */
  minutes: number;
  /** How many times the bucket was emptied over a fire. */
  drops: number;
  finished: boolean;
}

/** What is held: the minutes each level takes that has no fire, and the drops each takes that has one, by name. */
export interface Figures {
  levels: Record<string, number>;
  drops: Record<string, number>;
}

/**
 * One game from a seed, from home, the autopilot told the level named `level`: it flies to the level's start and does it,
 * until the game says that level is done or the time is up. The minutes are the level's own clock.
 */
export function paceRun(level: string, seed: number, capMinutes = CHECK.capMinutes): PaceRun {
  let drops = 0;
  const game = new Game({ random: seeded(seed), events: { dropped: () => drops++ } });
  const pilot = new Autopilot(game);
  pilot.wanted = level;
  const frames = capMinutes * 3600;
  for (let f = 0; f < frames; f++) {
    pilot.step(DT);
    if (game.last?.id === level) return { level, seed, minutes: round(game.last.seconds / 60), drops, finished: true };
  }
  return { level, seed, minutes: capMinutes, drops, finished: false };
}

/** Every level the game has, by its name, in order. */
export function levels(): string[] {
  return new Game().levels.map((level) => level.id);
}

/** Those of them that are fires, held by the drops they take. */
export function fires(): string[] {
  return new Game().levels.filter((level) => level.kind === 'fire').map((level) => level.id);
}

/** What is wrong with the figures against the baseline: a level moved, one with no figure kept, and one kept that is gone. */
export function compare(baseline: Figures, figures: Figures): string[] {
  const out: string[] = [];
  const held = (kept: Record<string, number>, found: Record<string, number>, unit: string, tolerance: number) => {
    for (const [level, now] of Object.entries(found)) {
      const was = kept[level] as number | undefined;
      if (was === undefined) out.push(`${level} has no figure in the baseline`);
      else if (moved(was, now, tolerance)) out.push(`${level} moved: ${was} -> ${now} ${unit}`);
    }
    for (const level of Object.keys(kept))
      if (!(level in found)) out.push(`${level} is in the baseline and is not a level`);
  };
  held(baseline.levels, figures.levels, 'min', TOLERANCE);
  held(baseline.drops, figures.drops, 'drops', 0);
  return out;
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

/** Whether a figure has moved from its baseline beyond the tolerance, either way. */
export function moved(was: number, now: number, tolerance = TOLERANCE): boolean {
  return Math.abs(now - was) > Math.abs(was) * tolerance;
}

export function round(n: number): number {
  return Math.round(n * 100) / 100;
}
