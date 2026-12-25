/**
 * How well a level was flown: a gold, a silver or a bronze, by the time it took, or for a fire by how many buckets of water, since the time
 * of a fire hangs on where the last ember is. A medal is worked out from what is kept and never kept itself, so times flown before there
 * were any have theirs, and one moved is moved for everyone. Without it a time says nothing of whether it was a good one.
 */
import type { LevelKind } from './mission';

export const MEDALS = ['gold', 'silver', 'bronze'] as const;
export type Medal = (typeof MEDALS)[number];

/** The most seconds a level may take for each medal. */
export type Par = Readonly<Record<Medal, number>>;

/** The most buckets a fire may take for each: any fire put out has a bronze. */
export const BUCKETS: Par = { gold: 1, silver: 2, bronze: Infinity };

/** What of a level its medals are worked out from. */
interface Judged {
  kind: LevelKind;
  par?: Par;
}

const COUNTED = ['no', 'One', 'Two'];

/** What `level` is judged against, and what of the flight is: nothing for a level with no times set, or a fire whose buckets are not known. */
function judged(level: Judged, seconds: number, buckets: number | null): { par: Par; score: number } | null {
  if (level.kind === 'fire') return buckets === null ? null : { par: BUCKETS, score: buckets };
  return level.par ? { par: level.par, score: seconds } : null;
}

/** The medal for `level` done in `seconds`, or, for a fire, with `buckets` of water; null for slower than any. */
export function medalOf(level: Judged, seconds: number, buckets: number | null = null): Medal | null {
  const by = judged(level, seconds, buckets);
  return (by && MEDALS.find((medal) => by.score <= by.par[medal])) ?? null;
}

/** How far off the next medal up is, in words: "4 s to gold", or "One bucket for gold"; nothing for a gold, or a level with none to have. */
export function toNext(level: Judged, seconds: number, buckets: number | null = null): string {
  const by = judged(level, seconds, buckets);
  const next = by && [...MEDALS].reverse().find((medal) => by.score > by.par[medal]);
  // the nearest one missed, which is the next above what was won
  if (!by || !next) return '';
  if (level.kind === 'fire') return `${COUNTED[by.par[next]]} bucket${by.par[next] === 1 ? '' : 's'} for ${next}`;
  return `${Math.ceil(by.score - by.par[next])} s to ${next}`;
}
