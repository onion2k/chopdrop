/**
 * What must stay bounded over a long game, and the tool that watches it. The run itself is too long for a unit test
 * (`npm run leaks` does that), so what is tested here is the measuring: that the sizes are read off the game
 * properly, and that the thing which decides what is growing says so when it is, and holds its tongue when it is not.
 */
import { describe, expect, it } from 'vitest';
import { WATCH, grew, leakRun, sizes, trouble } from '../scripts/leaks';
import { COLLECTIBLES, FIRES, LEVELS, PACKAGES } from '../src/arena';
import { PATCH } from '../src/fire';
import { Game } from '../src/game';
import { RINGS } from '../src/mission';
import { Progress, SAVE, memoryStore } from '../src/progress';
import { SWAY } from '../src/sway';
import { DT, newGame, thickestWood } from './helpers';

describe('what must stay bounded', () => {
  it('reads the sizes off a game, and has a ceiling for every one', () => {
    const { game } = newGame();
    const now = sizes(game);
    for (const key of ['trees moving', 'best times kept', 'rings solid', 'heap MB']) {
      expect(Object.keys(now), `${key} measured`).toContain(key);
      expect(Number.isFinite(now[key])).toBe(true);
      expect(Object.keys(WATCH), `a ceiling for ${key}`).toContain(key);
    }
    expect(WATCH['trees moving']!.ceiling).toBe(SWAY.capacity);
    // the rings the solids hold are the two start rings at rest, and there is room for no more than a level may have
    expect(now['rings solid']).toBe(2);
    expect(WATCH['rings solid']!.ceiling).toBe(RINGS.capacity);
    game.begin('up-the-valley');
    expect(sizes(game)['rings solid']).toBe(10);
    game.abandon();
    // hovering low over a wood, the trees moving are counted
    const wood = thickestWood();
    game.helicopter.placeAbove(wood.x, wood.y, 4, 0);
    for (let f = 0; f < 60; f++) game.step(DT, { forward: 0, turn: 0, lift: 0.25 });
    expect(sizes(game)['trees moving']).toBeGreaterThan(20);
    // and a level done, its time kept, is counted, under a ceiling of the levels and a save's worth more
    game.progress.record('first-delivery', 40);
    expect(sizes(game)['best times kept']).toBe(1);
    expect(WATCH['best times kept']!.ceiling).toBe(LEVELS.length + SAVE.kept);
    // and the times set aside that a save brought, which is cut short at its own limit
    const back = memoryStore(JSON.stringify({ best: { 'first-delivery': 17, 'ring-trial': 26 } }));
    expect(sizes(new Game({ progress: new Progress(back) }))['earlier times kept']).toBe(2);
    expect(WATCH['earlier times kept']!.ceiling).toBe(SAVE.kept);
    // and a structure collected is counted, under a ceiling of the structures there are and a save's worth more
    expect(sizes(game)['structures collected']).toBe(0);
    game.progress.collect('gorge-bridge');
    expect(sizes(game)['structures collected']).toBe(1);
    expect(WATCH['structures collected']!.ceiling).toBe(COLLECTIBLES.length + SAVE.kept);
    // and a package found is counted, under a ceiling of the ten there are and a save's worth more
    expect(sizes(game)['packages found']).toBe(0);
    game.progress.find('east-wood');
    expect(sizes(game)['packages found']).toBe(1);
    expect(WATCH['packages found']!.ceiling).toBe(PACKAGES.length + SAVE.kept);
    expect(trouble({ 'packages found': [PACKAGES.length + SAVE.kept + 1] }).join('\n')).toMatch(
      /packages found went to/,
    );
    expect(trouble({ 'structures collected': [COLLECTIBLES.length + SAVE.kept + 1] }).join('\n')).toMatch(
      /structures collected went to/,
    );
  });

  it('counts the patches burning of each fire, under a ceiling of the patches it has', () => {
    const { game } = newGame();
    for (const place of FIRES) {
      const key = `patches burning, ${place.id}`;
      expect(sizes(game)[key], key).toBe(place.lit);
      expect(WATCH[key]!.ceiling, key).toBe(place.patches.length);
      // all of them burning is the most there can be, and is no trouble
      game.fire(place.id).states.fill(PATCH.burning);
      game.fire(place.id).burning = place.patches.length;
      expect(sizes(game)[key], key).toBe(place.patches.length);
      expect(trouble({ [key]: [place.patches.length] })).toEqual([]);
      expect(trouble({ [key]: [place.patches.length + 1] }).join('\n')).toMatch(/went to/);
    }
  });

  it('knows a size that grows from one that wanders', () => {
    expect(grew([10, 10, 10, 10, 10, 10, 10, 10, 10])).toBe(false);
    expect(grew([10, 12, 9, 11, 10, 12, 9, 11, 10])).toBe(false);
    expect(grew([0, 20, 40, 60, 50, 50, 50, 50, 50]), 'filled up early and settled').toBe(false);
    expect(grew([10, 20, 30, 40, 50, 60, 70, 80, 90]), 'creeping all the way through').toBe(true);
    expect(grew([1, 2, 3]), 'too short to say').toBe(false);
  });

  it('reports a size over its ceiling, and a steady one still climbing', () => {
    expect(trouble({ 'trees moving': [10, 10, 10] })).toEqual([]);
    expect(trouble({ 'trees moving': [10, 10_000, 10] }).join('\n')).toMatch(/trees moving went to 10000/);
    expect(trouble({ 'heap MB': [10, 40, 70, 100, 130, 160, 190, 220, 250] }).join('\n')).toMatch(/grew all the way/);
  });

  it('plays a short game through, the levels in turn from home, sampling once a game minute', () => {
    const run = leakRun({ seed: 1, minutes: 2 });
    expect(run.problems).toEqual([]);
    expect(run.samples['trees moving']).toHaveLength(2);
    expect(run.samples['heap MB']).toHaveLength(2);
  });
});
