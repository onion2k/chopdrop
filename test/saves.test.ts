/**
 * Saves from every shape the game has ever written, kept in `test/saves`, all still loading and playing. A player's
 * save outlives the code that wrote it. The first is the template's stub's, a bank of points from a game no longer
 * here, written under the same key: it loads as a fresh start, and is never refused.
 *
 * A save whose shape is new needs a file here. The last test sees to that: it fails when the game writes a field no
 * file in the corpus has.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/arena';
import { Game } from '../src/game';
import { checkInvariants } from '../src/invariants';
import { Progress, memoryStore } from '../src/progress';
import { seeded } from '../src/random';
import { DT } from './helpers';

const DIR = new URL('saves/', import.meta.url);
const files = readdirSync(DIR)
  .filter((f) => f.endsWith('.json'))
  .sort();
const read = (file: string) => readFileSync(new URL(file, DIR), 'utf8');

/**
 * What each save held of the times flown on the first flight, which are set aside, and not shown as the best on this one:
 * all there were in a save from before the helicopter flew by its tilt.
 */
const EARLIER: Record<string, Record<string, number>> = {
  '01-first.json': {},
  '02-best-times.json': { 'first-delivery': 38.4, 'over-the-water': 61.25 },
  '03-collected.json': { 'first-delivery': 38.4 },
  '04-found.json': { 'first-delivery': 38.4 },
  // the beach rescue was retired for the boat rescue: its time is kept, as any level the game does not list is
  '05-retired-level.json': { 'first-delivery': 38.4, 'beach-rescue': 37.5 },
  '06-handling.json': { 'first-delivery': 17.4, 'ring-trial': 25.8 },
  '07-picture.json': { 'first-delivery': 17.4 },
  '08-sound.json': { 'first-delivery': 17.4 },
  '09-medals.json': { 'first-delivery': 17.4 },
};

/** The best time on each level as the helicopter flies now, which is what is shown: none in a save from before it did. */
const KEPT: Record<string, Record<string, number>> = {
  '01-first.json': {},
  '02-best-times.json': {},
  '03-collected.json': {},
  '04-found.json': {},
  '05-retired-level.json': {},
  '06-handling.json': { 'first-delivery': 31.2 },
  '07-picture.json': { 'first-delivery': 31.2 },
  '08-sound.json': { 'first-delivery': 31.2 },
  '09-medals.json': { 'first-delivery': 15.2, 'west-lake-fire': 40 },
};

/** What each save held of the structures collected, in order: none for a shape from before there were any. */
const COLLECTED: Record<string, string[]> = {
  '01-first.json': [],
  '02-best-times.json': [],
  '03-collected.json': ['gorge-bridge', 'shoulder-towers', 'from-a-later-game'],
  '04-found.json': ['gorge-bridge'],
  '05-retired-level.json': ['gorge-bridge'],
  '06-handling.json': ['gorge-bridge'],
  '07-picture.json': ['gorge-bridge'],
  '08-sound.json': ['gorge-bridge'],
  '09-medals.json': ['gorge-bridge'],
};

/** What each save held of the packages found, in order: none for a shape from before there were any. */
const FOUND: Record<string, string[]> = {
  '01-first.json': [],
  '02-best-times.json': [],
  '03-collected.json': [],
  '04-found.json': ['east-wood', 'west-shore-wood', 'from-a-later-game'],
  '05-retired-level.json': ['east-wood'],
  '06-handling.json': ['east-wood'],
  '07-picture.json': ['east-wood'],
  '08-sound.json': ['east-wood'],
  '09-medals.json': ['east-wood'],
};

describe('saves from every shape the game has written', () => {
  it('has a file for every shape, oldest first', () => {
    expect(files).toEqual(Object.keys(KEPT).sort());
  });

  for (const file of files) {
    describe(file, () => {
      it('loads, refusing nothing, with its times kept, and those from before the flight changed set aside', () => {
        const p = new Progress(memoryStore(read(file)));
        expect(p.refused).toBeNull();
        expect(Object.fromEntries(p.best)).toEqual(KEPT[file]);
        expect(Object.fromEntries(p.earlier)).toEqual(EARLIER[file]);
        expect(p.collected).toEqual(COLLECTED[file]);
        expect(p.found).toEqual(FOUND[file]);
        // chosen for them in a save from before there was a choice
        expect(p.picture).toBe(file >= '07' ? 'sharp' : 'auto');
        // on, in a save from before there was any
        expect(p.sound).toBe(file >= '08' ? 'quiet' : 'medium');
        // none in a save from before either was counted
        expect(Object.fromEntries(p.buckets)).toEqual(file >= '09' ? { 'west-lake-fire': 2 } : {});
        expect(p.clean).toEqual(file >= '09' ? ['first-delivery', 'from-a-later-game'] : []);
      });

      it('plays on from where it left off, every level it opens, and breaks no rule', () => {
        const progress = new Progress(memoryStore(read(file)));
        const game = new Game({ random: seeded(7), progress });
        game.begin(game.levels[0].id);
        for (let f = 0; f < 300; f++) game.step(DT, { forward: 1, turn: 0.3, lift: 1 });
        expect(checkInvariants(game)).toEqual([]);
      });

      it('marks what it had collected as collected in the game', () => {
        const game = new Game({ random: seeded(7), progress: new Progress(memoryStore(read(file))) });
        for (const id of COLLECTED[file]) expect(game.collection.has(id), id).toBe(true);
      });

      it('marks what it had found as found in the game', () => {
        const game = new Game({ random: seeded(7), progress: new Progress(memoryStore(read(file))) });
        for (const id of FOUND[file]) expect(game.finds.has(id), id).toBe(true);
      });

      it('comes back as it went, written again in the shape of today', () => {
        const store = memoryStore(read(file));
        const before = new Progress(store);
        expect(store.json, 'loading alone must not write').toBe(read(file));
        before.persist();
        const after = new Progress(memoryStore(store.json));
        expect(Object.fromEntries(after.best)).toEqual(KEPT[file]);
        expect(Object.fromEntries(after.earlier)).toEqual(EARLIER[file]);
        expect(after.collected).toEqual(COLLECTED[file]);
        expect(after.found).toEqual(FOUND[file]);
        expect(after.picture).toBe(before.picture);
        expect(after.sound).toBe(before.sound);
        expect(after.buckets).toEqual(before.buckets);
        expect(after.clean).toEqual(before.clean);
      });
    });
  }

  it('keeps the time of the retired beach rescue, which no level has now, through a game played and saved on', () => {
    expect(LEVELS.some((l) => l.id === 'beach-rescue')).toBe(false);
    const store = memoryStore(read('05-retired-level.json'));
    const progress = new Progress(store);
    expect(progress.earlier.get('beach-rescue')).toBe(37.5);
    const game = new Game({ random: seeded(7), progress });
    expect(game.levels.map((l) => l.id)).not.toContain('beach-rescue');
    progress.record('over-the-water', 61.25);
    progress.persist();
    const again = new Progress(memoryStore(store.json));
    expect(again.refused).toBeNull();
    expect(Object.fromEntries(again.best)).toEqual({ 'over-the-water': 61.25 });
    expect(Object.fromEntries(again.earlier)).toEqual({ 'first-delivery': 38.4, 'beach-rescue': 37.5 });
  });

  it('has the shape the game writes now: a new field means a new file here', () => {
    const progress = new Progress(memoryStore());
    progress.record(LEVELS[0].id, 40);
    progress.collect('gorge-bridge');
    progress.find('east-wood');
    const now = Object.keys(progress.toJSON()).sort();
    const newest = Object.keys(JSON.parse(read(files[files.length - 1])) as object).sort();
    expect(newest, 'add a save in the new shape to test/saves').toEqual(now);
  });
});
