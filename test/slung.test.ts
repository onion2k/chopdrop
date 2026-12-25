/** The slung delivery: hooked by a hover over the crate, flown on its line, and done when it stands where it is wanted. */
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/arena';
import { Autopilot } from '../src/autopilot';
import { HELICOPTER } from '../src/helicopter';
import { LOAD } from '../src/load';
import { HOOK, SETDOWN, crateOn, inHook, isDown, loadFor, type Step } from '../src/mission';
import { Game, type GameEvents } from '../src/game';
import { Progress } from '../src/progress';
import { seeded } from '../src/random';
import { DT } from './helpers';

const ID = 'down-to-the-beach';
const level = LEVELS.find((l) => l.id === ID)!;
const [hook, setdown] = level.steps as { kind: string; pad: number }[];
const HOVER = { forward: 0, turn: 0, lift: 0 };

function newGame(progress?: Progress) {
  const told: string[] = [];
  const events: GameEvents = {
    started: (id) => told.push(`started ${id}`),
    loaded: (pad) => told.push(`loaded ${pad}`),
    delivered: (pad) => told.push(`delivered ${pad}`),
    abandoned: (id) => told.push(`abandoned ${id}`),
    finished: (id) => told.push(`finished ${id}`),
    knocked: () => told.push('knocked'),
  };
  const game = new Game({ random: seeded(1), events, progress });
  const crate = crateOn(game.island.pads[hook.pad], { x: 0, y: 0, z: 0 });
  const run = (seconds: number, controls = HOVER) => {
    for (let k = 0; k < Math.round(seconds / DT); k++) game.step(DT, controls);
  };
  return { game, told, crate, run };
}
/** One with the crate hooked, and the helicopter hovering over its pad. */
function hooked(progress?: Progress) {
  const g = newGame(progress);
  g.game.moveToStart(ID);
  g.run(HOOK.hold + 0.1);
  expect(g.game.mission.level?.id).toBe(ID);
  return g;
}
/** Put over the pad it is wanted on, the crate hanging still over it. */
function overPad(g: ReturnType<typeof newGame>, aside = 0) {
  const pad = g.game.island.pads[setdown.pad];
  g.game.helicopter.placeAbove(pad.x + aside, pad.y, 12, 0);
  g.run(0.5);
}

describe('the slung delivery', () => {
  it('is one level of its own: hooked on one pad, set down on another, with nothing between', () => {
    expect(level.steps.map((s) => s.kind)).toEqual(['hook', 'setdown']);
    expect(LEVELS.filter((l) => l.steps.some((s) => s.kind === 'hook'))).toEqual([level]);
    expect(level.kind).toBe('delivery');
    expect(level.par).toBeDefined();
    // the window is out of reach of a landing, and within the line's reach at its furthest corner
    expect(HOOK.low).toBeGreaterThanOrEqual(HELICOPTER.loaded.over);
    expect(Math.hypot(HOOK.reach, HOOK.high + LOAD.hook - LOAD.tall)).toBeLessThan(LOAD.line);
  });

  it('is hooked by a hover held in the window over the crate, and not from outside it', () => {
    const { game, crate, run, told } = newGame();
    const h = game.helicopter;
    for (const [across, up] of [
      [HOOK.reach + 0.3, 4],
      [0, HOOK.high + 0.5],
      [0, HOOK.low - 0.5],
    ]) {
      h.place(crate.x + across, crate.y, crate.z + up, 0);
      expect(inHook(h, crate)).toBe(false);
      run(HOOK.hold * 2);
      expect(told).toEqual([]);
      expect(game.starts.hooking).toBe(null);
    }
    // landed on the pad beside it is nothing
    h.place(crate.x + 4, crate.y, 0, 0);
    run(3);
    expect(told).toEqual([]);
    h.place(crate.x + HOOK.reach - 0.2, crate.y, crate.z + 4, 0);
    run(HOOK.hold - 0.1);
    expect(game.starts.hooking?.id).toBe(ID);
    expect(told).toEqual([]);
    run(0.2);
    expect(told).toEqual([`started ${ID}`, `loaded ${hook.pad}`]);
    expect(game.load.hooked).toBe(true);
    expect(h.loaded).toBe(true);
  });

  it('comes up off its pad from where it stood, and hangs under the helicopter', () => {
    const { game, crate, run } = hooked();
    expect([game.load.x, game.load.y]).toEqual([crate.x, crate.y]);
    expect(game.load.z).toBeCloseTo(crate.z, 4);
    run(3, { forward: 0, turn: 0, lift: 1 });
    expect(game.load.resting).toBe(false);
    expect(game.load.z).toBeGreaterThan(crate.z + 5);
    expect(game.load.reach).toBeCloseTo(LOAD.line, 1);
  });

  it('is delivered once the crate has stood still on the pad for a while, lets go, and the helicopter flies on unladen', () => {
    const g = hooked();
    const { game, run, told } = g;
    overPad(g);
    run(3);
    // hung over the pad is not down on it
    expect(told).not.toContain(`delivered ${setdown.pad}`);
    while (!game.load.resting) run(DT, { forward: 0, turn: 0, lift: -0.3 });
    run(loadFor(setdown as Step) / 2);
    expect(game.mission.loading).toBeGreaterThan(0);
    expect(told).not.toContain(`delivered ${setdown.pad}`);
    run(loadFor(setdown as Step));
    expect(told.slice(-2)).toEqual([`delivered ${setdown.pad}`, `finished ${ID}`]);
    expect(game.load.hooked).toBe(false);
    expect(game.helicopter.loaded).toBe(false);
    expect(game.last).toMatchObject({ id: ID, clean: true });
    run(6, { forward: 0, turn: 0, lift: -1 });
    expect(game.helicopter.landed).toBe(true);
  });

  it('is not delivered beside the pad, nor while it is dragged, and comes up again', () => {
    const g = hooked();
    const { game, run, told } = g;
    const pad = game.island.pads[setdown.pad];
    overPad(g, pad.radius + 5);
    run(4, { forward: 0, turn: 0, lift: -0.5 });
    run(4);
    expect(game.load.resting).toBe(true);
    expect(isDown(game.load, pad)).toBe(false);
    expect(told).not.toContain(`delivered ${setdown.pad}`);
    run(3, { forward: 0, turn: 0, lift: 1 });
    expect(game.load.resting).toBe(false);
    expect(game.mission.level?.id).toBe(ID);
    const at = { x: pad.x, y: pad.y, z: pad.z, resting: true, speed: 0 };
    expect(isDown(at, pad)).toBe(true);
    expect(isDown({ ...at, speed: SETDOWN.slow + 0.1 }, pad)).toBe(false);
    // a walking pace is not still
    expect(isDown({ ...at, speed: 1 }, pad)).toBe(false);
    expect(isDown({ ...at, resting: false }, pad)).toBe(false);
    expect(isDown({ ...at, z: pad.z - 1 }, pad)).toBe(false);
  });

  it('is put back by giving it up, by going home, by starting again and by another level begun', () => {
    const off: [string, (game: Game) => void][] = [
      ['given up', (game) => game.abandon()],
      ['home', (game) => game.home()],
      ['again', (game) => game.again()],
      ['another', (game) => game.begin('ring-trial')],
    ];
    for (const [how, undo] of off) {
      const { game, run } = hooked();
      run(2, { forward: 1, turn: 0, lift: 1 });
      undo(game);
      expect(game.load.hooked, how).toBe(false);
      expect(game.helicopter.loaded, how).toBe(false);
      expect([game.helicopter.tugX, game.helicopter.tugY], how).toEqual([0, 0]);
      expect(game.mission.slung, how).toBe(false);
    }
    // home is landed, and not held off the ground by what it had
    const { game } = hooked();
    game.home();
    expect(game.helicopter.landed).toBe(true);
  });

  it('begun from anywhere, hangs under the helicopter there', () => {
    const { game, run } = newGame();
    game.begin(ID);
    expect(game.load.hooked).toBe(true);
    run(1, { forward: 0, turn: 0, lift: 1 });
    expect(Math.hypot(game.load.x - game.helicopter.x, game.load.y - game.helicopter.y)).toBeLessThan(1);
  });

  it('has the bucket in while the crate is on the hook, and it cannot be put out', () => {
    const { game } = newGame();
    game.setBucket(true);
    game.begin(ID);
    expect(game.bucket.out).toBe(false);
    game.toggleBucket();
    expect(game.bucket.out).toBe(false);
    game.setBucket(true);
    expect(game.bucket.out).toBe(false);
    game.abandon();
    game.setBucket(true);
    expect(game.bucket.out).toBe(true);
  });

  it('knocked against a tower, is told and costs the ribbon', () => {
    const { game, told, run } = hooked();
    const tower = game.solids.blocks.find((b) => b.kind === 'tower')!;
    // the helicopter over its top, clear of it, and the crate on its line swung into it
    const out = Math.max(tower.length, tower.width) / 2 + 6;
    game.helicopter.place(tower.x - out, tower.y, tower.z + tower.height + 5, 0);
    run(0.5);
    expect(told).not.toContain('knocked');
    run(1.5, { forward: 1, turn: 0, lift: 0 });
    expect(told).toContain('knocked');
    overPad({ game, told, run, crate: { x: 0, y: 0, z: 0 } });
    run(4, { forward: 0, turn: 0, lift: -0.5 });
    run(2);
    expect(game.last).toMatchObject({ id: ID, clean: false });
  });

  it('is flown by the autopilot, clean, and for a silver', () => {
    const progress = new Progress();
    const { game, told } = newGame(progress);
    const pilot = new Autopilot(game);
    pilot.wanted = ID;
    for (let k = 0; k < 60 * 180 && !game.last; k++) pilot.step(DT);
    expect(game.last).toMatchObject({ id: ID, clean: true, medal: 'silver' });
    expect(told).toEqual([`started ${ID}`, `loaded ${hook.pad}`, `delivered ${setdown.pad}`, `finished ${ID}`]);
  });
});
