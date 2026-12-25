/** The medals: where each begins, how far off the next is, and that the autopilot, which is what they are set by, has a silver. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/arena';
import { BUCKETS, MEDALS, medalOf, toNext } from '../src/medals';

const timed = { kind: 'delivery', par: { gold: 16, silver: 23, bronze: 37 } } as const;
const fire = { kind: 'fire' } as const;

describe('a medal', () => {
  it('is by the time, each up to its own and not a hair past it, and none for slower than a bronze', () => {
    const at = (s: number) => medalOf(timed, s);
    expect([at(5), at(16), at(16.01), at(23), at(23.01), at(37), at(37.01)]).toEqual([
      'gold',
      'gold',
      'silver',
      'silver',
      'bronze',
      'bronze',
      null,
    ]);
  });

  it('is by the buckets for a fire, whatever the time: one, two, more, and none where they are not known', () => {
    expect([1, 2, 3, 9].map((n) => medalOf(fire, 500, n))).toEqual(['gold', 'silver', 'bronze', 'bronze']);
    expect(medalOf(fire, 5)).toBeNull();
    expect(BUCKETS).toEqual({ gold: 1, silver: 2, bronze: Infinity });
  });

  it('says how far the next one up is, rounded so that it is enough, and nothing past a gold', () => {
    expect(toNext(timed, 20)).toBe('4 s to gold');
    expect(toNext(timed, 16.01)).toBe('1 s to gold');
    expect(toNext(timed, 30.2)).toBe('8 s to silver');
    expect(toNext(timed, 50)).toBe('13 s to bronze');
    expect(toNext(timed, 12)).toBe('');
    expect([1, 2, 3, 7].map((n) => toNext(fire, 90, n))).toEqual([
      '',
      'One bucket for gold',
      'Two buckets for silver',
      'Two buckets for silver',
    ]);
    expect(toNext(fire, 90)).toBe('');
  });

  it('is none, and says nothing, for a level with no times set', () => {
    expect(medalOf({ kind: 'rings' }, 1)).toBeNull();
    expect(toNext({ kind: 'rings' }, 1)).toBe('');
  });
});

describe('the medals of the levels', () => {
  const pace = JSON.parse(readFileSync(new URL('../scripts/pace-baseline.json', import.meta.url), 'utf8')) as {
    levels: Record<string, number>;
  };

  it('has times for every level but the fires, in order', () => {
    for (const level of LEVELS) {
      expect(level.par === undefined, level.id).toBe(level.kind === 'fire');
      if (level.par)
        expect(level.par.gold < level.par.silver && level.par.silver < level.par.bronze, level.id).toBe(true);
    }
  });

  it('gives the autopilot a silver on each, with a gold a seventh quicker and a bronze at twice its time, so a change to the flight that spoils them is seen', () => {
    for (const { id, kind, par } of LEVELS) {
      if (!par) continue;
      const seconds = pace.levels[id] * 60;
      expect(medalOf({ kind, par }, seconds), id).toBe('silver');
      MEDALS.forEach((medal, k) =>
        expect(Math.abs(par[medal] / seconds - [0.85, 1.25, 2][k]), `${id} ${medal}`).toBeLessThan(0.06),
      );
    }
  });
});
