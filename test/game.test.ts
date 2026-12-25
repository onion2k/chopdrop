import { describe, expect, it, vi } from 'vitest';
import { COLLECTIBLES, FIRES, LEVELS, PACKAGES, RESCUE_SPOTS, theIsland, type Collectible } from '../src/arena';
import { EMBERS, FIRE, PATCH, SPREAD, treesOnPatches } from '../src/fire';
import { Game, KNOCK } from '../src/game';
import { BUCKET } from '../src/bucket';
import { HELICOPTER, HOVER_LIFT, HOVER_OVER_WATER } from '../src/helicopter';
import { checkInvariants } from '../src/invariants';
import { BOARD, BOARD_BESIDE, DELIVERY, RING, RINGS, WINCH, type Gate, type Level, type Ring } from '../src/mission';
import { TREE_STRIDE } from '../src/island';
import { Progress, memoryStore } from '../src/progress';
import { DROP, SCOOP } from '../src/water';
import { seeded } from '../src/random';
import { DT, flyPast, newGame } from './helpers';

const RING_TRIAL = LEVELS.find((l) => l.id === 'ring-trial')!;
const VALLEY = LEVELS.find((l) => l.id === 'up-the-valley')!;
const COURSE = LEVELS.find((l) => l.id === 'under-and-between')!;
const startRing = (level: Level) => level.steps[0] as Ring;

describe('the game', () => {
  it('is the island, the one it is handed or else the one island, and the same one to every game', () => {
    const { game } = newGame();
    expect(game.island).toBe(theIsland());
    expect(newGame(2).game.island).toBe(game.island);
    const other = { ...theIsland() };
    expect(new Game({ island: other, random: seeded(1) }).island).toBe(other);
  });

  it('starts the helicopter landed on the home pad, facing as the pad does', () => {
    const { game } = newGame();
    const home = game.island.pads[0];
    const h = game.helicopter;
    expect([h.x, h.y, h.yaw]).toEqual([home.x, home.y, home.yaw]);
    // the pad's top is the ground under it, held in single precision, and it is flat wide enough to stand on whole
    expect(h.floor).toBeCloseTo(home.z, 4);
    expect(h.landed).toBe(true);
    expect(h.height).toBe(0);
  });

  it('boots flying free: nothing going, nothing last, nothing guided, nothing loading and no pad blocked', () => {
    const { game } = newGame();
    expect(game.mission.level).toBeNull();
    expect(game.last).toBeNull();
    expect(game.guided).toBeNull();
    expect([game.starts.loading, game.starts.blocked]).toEqual([0, -1]);
    expect([game.mission.next, game.mission.time, game.mission.loading]).toEqual([0, 0, 0]);
    expect(game.levels).toBe(LEVELS);
  });

  it('boots with the solids holding the start rings of the two trials and no others', () => {
    const { game } = newGame();
    expect(game.solids.rings).toEqual([startRing(RING_TRIAL), startRing(VALLEY)]);
    expect(game.solids.count).toBe(2);
  });

  it('keeps the helicopter inside the island, drawn in by its reach', () => {
    const { game } = newGame();
    const { bounds } = game.island;
    const r = HELICOPTER.reach;
    expect(game.helicopter.bounds).toEqual({
      minX: bounds.minX + r,
      minY: bounds.minY + r,
      maxX: bounds.maxX - r,
      maxY: bounds.maxY - r,
    });
  });

  it('lets the helicopter rest on the pad, and lift off it, and come down on the land it is over', () => {
    const { game } = newGame();
    const h = game.helicopter;
    const pad = game.island.pads[0];
    for (let f = 0; f < 120; f++) game.step(DT);
    expect(h.landed).toBe(true);
    expect(h.z).toBeCloseTo(pad.z, 4);
    for (let f = 0; f < 90; f++) game.step(DT, { forward: 0, turn: 0, lift: 1 });
    expect(h.height).toBeGreaterThan(8);
    for (let f = 0; f < 240; f++) game.step(DT, { forward: 0, turn: 0, lift: -1 });
    expect(h.landed).toBe(true);
    expect(h.z).toBe(h.floor);
    expect(h.floor).toBeCloseTo(pad.z, 4);
  });

  it('keeps its own time, a step at a time', () => {
    const { game } = newGame();
    for (let f = 0; f < 90; f++) game.step(DT);
    expect(game.t).toBeCloseTo(1.5, 12);
  });

  it('takes its chance from the seed it is given, and never from Math.random', () => {
    const spy = vi.spyOn(Math, 'random');
    try {
      const { game } = newGame(5);
      for (let f = 0; f < 60; f++) game.step(DT);
      const reference = seeded(5);
      for (let k = 0; k < 5; k++) expect(game.random()).toBe(reference());
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

/** `game` stepped `seconds`, nothing held. */
function wait(game: Game, seconds: number) {
  for (let f = 0, n = Math.round(seconds / DT); f < n; f++) game.step(DT);
}

/** The helicopter set down on `pad`, as a landing on it leaves it, and left there `seconds`. */
function sitOn(game: Game, pad: number, seconds: number) {
  const p = game.island.pads[pad];
  game.helicopter.placeAbove(p.x, p.y, 0, p.yaw);
  wait(game, seconds);
}

/** Lifted off and held up `airborne` seconds, so the helicopter has been in the air. */
function liftOff(game: Game, airborne = 1) {
  for (let f = 0, n = Math.round(airborne / DT); f < n; f++) game.step(DT, { forward: 0, turn: 0, lift: 1 });
}

/**
 * A level of pads done as a player does it from free flight: set down on its pickup pad for the load, lifted off for
 * `airborne` seconds, then set down on each pad after in turn and waited on. It is for levels of pads alone.
 */
function deliver(game: Game, id: string, airborne = 1) {
  const level = LEVELS.find((l) => l.id === id)!;
  const pads = level.steps.flatMap((step) => ('pad' in step ? [step.pad] : []));
  sitOn(game, pads[0], DELIVERY.load + 0.2);
  liftOff(game, airborne);
  for (const pad of pads.slice(1)) sitOn(game, pad, DELIVERY.load + 0.2);
}

/** The helicopter set `back` short of an opening on its axis, its middle at the opening's height, facing it. */
function before(game: Game, opening: Ring | Gate, back: number) {
  const [ax, ay] = [Math.cos(opening.yaw), Math.sin(opening.yaw)];
  game.helicopter.place(opening.x - ax * back, opening.y - ay * back, opening.z - HELICOPTER.size.middle, opening.yaw);
}

describe('the levels in play', () => {
  /** A game whose events are written down as they are told, with its save in memory. */
  const played = (json: string | null = null) => {
    const told: string[] = [];
    const store = memoryStore(json);
    const game = new Game({
      random: seeded(1),
      progress: new Progress(store),
      events: {
        started: (id) => told.push(`started ${id}`),
        abandoned: (id) => told.push(`abandoned ${id}`),
        loaded: (pad) => told.push(`loaded ${pad}`),
        delivered: (pad) => told.push(`delivered ${pad}`),
        passed: (ring, of) => told.push(`passed ${ring} ${of}`),
        through: (label) => told.push(`through ${label}`),
        finished: (id, seconds, best) => told.push(`finished ${id} ${seconds.toFixed(2)}${best ? ' best' : ''}`),
      },
    });
    return { game, told, store };
  };

  it('begins a delivery by landing on its pickup pad and staying for the load, and tells it started and then loaded', () => {
    const { game, told } = played();
    sitOn(game, 4, DELIVERY.load - 0.2);
    expect(game.mission.level).toBeNull();
    expect(game.starts.loading).toBeGreaterThan(1);
    expect(told).toEqual([]);
    wait(game, 0.4);
    expect(game.mission.level?.id).toBe('first-delivery');
    expect(told).toEqual(['started first-delivery', 'loaded 4']);
    expect([game.mission.next, game.starts.loading]).toEqual([1, 0]);
  });

  it('runs the clock from the beginning, and not from a lift-off', () => {
    const { game } = played();
    sitOn(game, 4, DELIVERY.load + 0.2);
    expect(game.mission.time).toBeLessThan(0.2);
    wait(game, 1);
    expect(game.mission.time).toBeGreaterThan(1);
    expect(game.helicopter.landed).toBe(true);
  });

  it('does nothing for a landing on a drop pad, or home, with nothing going', () => {
    const { game, told } = played();
    for (const pad of [1, 0, 5, 6]) sitOn(game, pad, 4);
    expect(game.mission.level).toBeNull();
    expect(told).toEqual([]);
  });

  it('goes one level at a time: another level’s crate is landed on and its start ring flown through, and nothing begins', () => {
    const { game, told } = played();
    sitOn(game, 4, DELIVERY.load + 0.2);
    expect(told).toEqual(['started first-delivery', 'loaded 4']);
    for (const pad of [3, 7, 2]) sitOn(game, pad, DELIVERY.load + 2);
    const ring = startRing(RING_TRIAL);
    before(game, ring, 12);
    flyPast(game, ring);
    // it went through the opening, and began nothing
    const across =
      (game.helicopter.x - ring.x) * Math.cos(ring.yaw) + (game.helicopter.y - ring.y) * Math.sin(ring.yaw);
    expect(across).toBeGreaterThan(1);
    expect(game.mission.level?.id).toBe('first-delivery');
    expect(game.mission.next).toBe(1);
    expect(told).toEqual(['started first-delivery', 'loaded 4']);
  });

  it('begins the ring trial by that same flight through its start ring when nothing is going', () => {
    const { game, told } = played();
    before(game, startRing(RING_TRIAL), 12);
    flyPast(game, startRing(RING_TRIAL));
    expect(game.mission.level?.id).toBe('ring-trial');
    expect(told).toEqual(['started ring-trial', 'passed 1 6']);
  });

  it('begins the course by flying between the towers, and tells it through between the towers', () => {
    const { game, told } = played();
    before(game, COURSE.steps[0] as Gate, 14);
    flyPast(game, COURSE.steps[0] as Gate);
    expect(game.mission.level?.id).toBe('under-and-between');
    expect(told).toEqual(['started under-and-between', 'through between the towers']);
  });

  it('begins nothing for a start ring flown through backwards, or flown at and knocked off', () => {
    const { game, told } = played();
    const ring = startRing(RING_TRIAL);
    const [ax, ay] = [Math.cos(ring.yaw), Math.sin(ring.yaw)];
    game.helicopter.place(ring.x + ax * 12, ring.y + ay * 12, ring.z - HELICOPTER.size.middle, ring.yaw + Math.PI);
    flyPast(game, ring);
    expect(told).toEqual([]);
    // at the tube a tube's width to the side, and knocked back
    const side = ring.opening + RING.tube;
    const h = game.helicopter;
    h.place(ring.x - ax * 15 - ay * side, ring.y - ay * 15 + ax * side, ring.z - HELICOPTER.size.middle, ring.yaw);
    let back = false;
    for (let f = 0; f < 120; f++) {
      game.step(DT, { forward: 1, turn: 0, lift: HOVER_LIFT });
      if (h.vx * ax + h.vy * ay < 0) back = true;
      expect(checkInvariants(game), `frame ${f}`).toEqual([]);
    }
    expect(back).toBe(true);
    expect(game.mission.level).toBeNull();
    expect(told).toEqual([]);
  });

  it('begins a level named at once, wherever the helicopter is, and refuses by name a level it does not have', () => {
    const { game, told } = played();
    game.helicopter.placeAbove(-300, 200, 40, 1);
    game.begin('over-the-water');
    expect(game.mission.level?.id).toBe('over-the-water');
    expect(told).toEqual(['started over-the-water', 'loaded 3']);
    expect([game.mission.next, game.mission.time, game.mission.loading]).toEqual([1, 0, 0]);
    expect(() => game.begin('lost-in-the-woods')).toThrow(/no such level: lost-in-the-woods/);
    expect(game.mission.level?.id).toBe('over-the-water');
  });

  it('puts the guide away when any level begins, by name or by landing, and resets what was loading', () => {
    const { game } = played();
    game.guide('mountain-drop');
    game.begin('first-delivery');
    expect(game.guided).toBeNull();
    game.abandon();
    game.guide('over-the-range');
    sitOn(game, 3, 0.5);
    expect(game.starts.loading).toBeGreaterThan(0);
    game.begin('ring-trial');
    expect(game.starts.loading).toBe(0);
    game.abandon();
    game.guide('over-the-range');
    liftOff(game, 0.3);
    sitOn(game, 4, DELIVERY.load + 0.2);
    expect(game.guided).toBeNull();
  });

  it('ends a level with its time kept as the best, last set, the end told, and nothing going', () => {
    const { game, told, store } = played();
    deliver(game, 'first-delivery');
    const seconds = game.last!.seconds;
    expect(game.last).toMatchObject({ id: 'first-delivery', seconds, best: true });
    expect(told.at(-1)).toBe(`finished first-delivery ${seconds.toFixed(2)} best`);
    expect(game.progress.best.get('first-delivery')).toBe(seconds);
    expect(JSON.parse(store.json!)).toMatchObject({ best: { 'first-delivery': seconds }, collected: [], found: [] });
    expect(game.mission.level).toBeNull();
    expect(seconds).toBeGreaterThan(1 + DELIVERY.load);
  });

  it('keeps the best over a slower run, says it was not, and has the level ready to begin again at once', () => {
    const { game, told, store } = played();
    deliver(game, 'first-delivery', 1);
    const first = game.last!.seconds;
    liftOff(game, 0.5);
    deliver(game, 'first-delivery', 4);
    expect(game.last).toMatchObject({ id: 'first-delivery', seconds: expect.any(Number) as number, best: false });
    expect(game.last!.seconds).toBeGreaterThan(first);
    expect(told.at(-1)).toBe(`finished first-delivery ${game.last!.seconds.toFixed(2)}`);
    expect(game.progress.best.get('first-delivery')).toBe(first);
    expect(JSON.parse(store.json!)).toMatchObject({ best: { 'first-delivery': first }, collected: [], found: [] });
    // a faster run lowers it
    liftOff(game, 0.5);
    deliver(game, 'first-delivery', 0.2);
    expect(game.last!.best).toBe(true);
    expect(game.progress.best.get('first-delivery')).toBeLessThan(first);
  });

  it('keeps a level that ends at once, as one of a single step would, without a time and without breaking', () => {
    const one: Level = { id: 'one', name: 'One', kind: 'delivery', steps: [{ kind: 'pickup', pad: 4 }] };
    const store = memoryStore();
    const game = new Game({ random: seeded(1), levels: [one], progress: new Progress(store) });
    game.begin('one');
    expect(game.mission.level).toBeNull();
    expect(game.last).toMatchObject({ id: 'one', seconds: 0, best: false });
    expect(game.progress.best.size).toBe(0);
    expect(store.json).toBeNull();
    expect(checkInvariants(game)).toEqual([]);
  });

  it('blocks the pad a level ended on, which is the pad it was set down on to end it', () => {
    const { game, told } = played();
    deliver(game, 'first-delivery');
    expect(game.starts.blocked).toBe(1);
    expect(told.at(-1)).toMatch(/^finished first-delivery/);
  });

  it('begins no chained level: over the water ends on the pad the mountain drop is loaded from, which begins nothing until it lifts off and lands again', () => {
    const { game, told } = played();
    deliver(game, 'over-the-water');
    expect(game.starts.blocked).toBe(2);
    expect(told.at(-1)).toMatch(/^finished over-the-water/);
    // landed there still, a long while: nothing loads and nothing begins
    wait(game, 6);
    expect(game.mission.level).toBeNull();
    expect(game.starts.loading).toBe(0);
    expect(told.filter((line) => line.startsWith('started'))).toEqual(['started over-the-water']);
    // up, and down on it again
    liftOff(game, 0.5);
    expect(game.starts.blocked).toBe(-1);
    sitOn(game, 2, DELIVERY.load + 0.2);
    expect(game.mission.level?.id).toBe('mountain-drop');
    expect(told.at(-2)).toBe('started mountain-drop');
  });

  it('abandons a level going, told, with nothing going after, the solids at the start rings, and the clock and place gone', () => {
    const { game, told } = played();
    game.begin('up-the-valley');
    game.abandon();
    expect(told).toEqual(['started up-the-valley', 'passed 1 9', 'abandoned up-the-valley']);
    expect(game.mission.level).toBeNull();
    expect([game.mission.next, game.mission.time, game.mission.loading]).toEqual([0, 0, 0]);
    expect(game.solids.rings).toEqual([startRing(RING_TRIAL), startRing(VALLEY)]);
    expect(game.last).toBeNull();
    expect(game.progress.best.size).toBe(0);
  });

  it('puts a parcel that was aboard back when the level is abandoned, and keeps no time', () => {
    const { game } = played();
    sitOn(game, 4, DELIVERY.load + 0.2);
    expect(game.mission.carrying).toBe(true);
    game.abandon();
    expect(game.mission.carrying).toBe(false);
    expect(game.mission.waiting).toBe(-1);
    expect(game.progress.best.size).toBe(0);
  });

  it('blocks the pad it was abandoned on, so the level abandoned on its own pickup pad does not begin again at once', () => {
    const { game, told } = played();
    sitOn(game, 4, DELIVERY.load + 0.2);
    game.abandon();
    expect(game.starts.blocked).toBe(4);
    wait(game, 5);
    expect(game.mission.level).toBeNull();
    expect(told).toEqual(['started first-delivery', 'loaded 4', 'abandoned first-delivery']);
    liftOff(game, 0.5);
    sitOn(game, 4, DELIVERY.load + 0.2);
    expect(game.mission.level?.id).toBe('first-delivery');
  });

  it('abandons nothing with nothing going: nothing told, and what was loading goes on loading', () => {
    const { game, told } = played();
    sitOn(game, 4, 1);
    const loading = game.starts.loading;
    game.abandon();
    expect(told).toEqual([]);
    expect(game.starts.loading).toBe(loading);
    expect(game.starts.blocked).toBe(-1);
  });

  it('shows the way to a level, and to none, and refuses by name a level it does not have', () => {
    const { game } = played();
    game.guide('ring-trial');
    expect(game.guided).toBe(RING_TRIAL);
    game.guide('mountain-drop');
    expect(game.guided?.id).toBe('mountain-drop');
    game.guide(null);
    expect(game.guided).toBeNull();
    expect(() => game.guide('lost-in-the-woods')).toThrow(/no such level: lost-in-the-woods/);
    expect(game.guided).toBeNull();
  });

  it('goes home: landed on the home pad facing as it does, anything going abandoned and told, nothing guided or loading', () => {
    const { game, told } = played();
    game.begin('first-delivery');
    game.guide('ring-trial');
    for (let f = 0; f < 60; f++) game.step(DT, { forward: 1, turn: 0.5, lift: 1 });
    game.home();
    const h = game.helicopter;
    const home = game.island.pads[0];
    expect([h.x, h.y, h.yaw, h.landed]).toEqual([home.x, home.y, home.yaw, true]);
    expect(game.mission.level).toBeNull();
    expect(told.at(-1)).toBe('abandoned first-delivery');
    expect(game.guided).toBeNull();
    expect([game.starts.loading, game.starts.blocked]).toEqual([0, -1]);
    expect(game.solids.rings).toEqual([startRing(RING_TRIAL), startRing(VALLEY)]);
    // and with nothing going, it tells nothing more
    const n = told.length;
    game.home();
    expect(told).toHaveLength(n);
  });

  it('holds only the start rings of the trials while nothing is going, and with a delivery going, and no ring of the course', () => {
    const { game } = played();
    expect(game.solids.count).toBe(2);
    for (const id of ['first-delivery', 'over-the-water']) {
      game.begin(id);
      expect(game.solids.rings, id).toEqual([startRing(RING_TRIAL), startRing(VALLEY)]);
      game.abandon();
    }
    // the course's own rings are solid while it is going, and its openings, which are no rings, never
    game.begin('under-and-between');
    expect(game.solids.rings).toEqual([
      ...COURSE.steps.filter((s) => s.kind === 'ring'),
      startRing(RING_TRIAL),
      startRing(VALLEY),
    ]);
    game.abandon();
    expect(game.solids.rings).toEqual([startRing(RING_TRIAL), startRing(VALLEY)]);
  });

  it('holds the rings of the level going and every other level’s start ring, up to the capacity: ten for the valley', () => {
    const { game } = played();
    game.begin('ring-trial');
    expect(game.solids.rings).toEqual([...RING_TRIAL.steps, startRing(VALLEY)]);
    game.begin('up-the-valley');
    expect(game.solids.rings).toEqual([...VALLEY.steps, startRing(RING_TRIAL)]);
    expect(game.solids.count).toBe(10);
    expect(game.solids.count).toBeLessThanOrEqual(RINGS.capacity);
  });

  it('puts the helicopter at the start of a delivery, landed on its pad, which then loads and begins', () => {
    const { game, told } = played();
    game.moveToStart('over-the-range');
    const pad = game.island.pads[7];
    const h = game.helicopter;
    expect([h.x, h.y, h.landed]).toEqual([pad.x, pad.y, true]);
    expect(game.mission.level).toBeNull();
    expect(told).toEqual([]);
    wait(game, DELIVERY.load + 0.2);
    expect(game.mission.level?.id).toBe('over-the-range');
    expect(told).toEqual(['started over-the-range', 'loaded 7']);
  });

  it.each(['ring-trial', 'up-the-valley', 'under-and-between'])(
    'puts the helicopter 30 back from the opening %s starts with, its middle at the opening’s height, facing it, and flown on it begins',
    (id) => {
      const { game, told } = played();
      game.moveToStart(id);
      const opening = LEVELS.find((l) => l.id === id)!.steps[0] as Ring | Gate;
      const h = game.helicopter;
      const back = (h.x - opening.x) * Math.cos(opening.yaw) + (h.y - opening.y) * Math.sin(opening.yaw);
      const across = -(h.x - opening.x) * Math.sin(opening.yaw) + (h.y - opening.y) * Math.cos(opening.yaw);
      expect(back).toBeCloseTo(-30, 6);
      expect(Math.abs(across)).toBeLessThan(1e-9);
      expect(h.z + HELICOPTER.size.middle).toBeCloseTo(opening.z, 6);
      expect(h.yaw).toBeCloseTo(opening.yaw, 9);
      expect(game.mission.level).toBeNull();
      for (let f = 0; f < 240 && !game.mission.level; f++) game.step(DT, { forward: 1, turn: 0, lift: HOVER_LIFT });
      expect(game.mission.level?.id).toBe(id);
      expect(told[0]).toBe(`started ${id}`);
    },
  );

  it('abandons what is going, told, when the helicopter is put at a start, and blocks nothing there', () => {
    const { game, told } = played();
    game.begin('first-delivery');
    game.moveToStart('first-delivery');
    expect(told.at(-1)).toBe('abandoned first-delivery');
    expect(game.mission.level).toBeNull();
    expect(game.starts.blocked).toBe(-1);
    expect(() => game.moveToStart('lost-in-the-woods')).toThrow(/no such level: lost-in-the-woods/);
  });
});

describe('a clean flight', () => {
  /** The first delivery begun, knocked against a ring's tube or not as it goes, and landed at its end. */
  function delivered(game: Game, knocked: boolean) {
    game.begin('first-delivery');
    if (knocked) game.helicopter.knocked = KNOCK;
    // the knock is told of on the step after it is had, as the helicopter's own step is what has it
    const step = game.helicopter.step.bind(game.helicopter);
    if (knocked)
      game.helicopter.step = (dt, controls) => {
        step(dt, controls);
        game.helicopter.knocked = KNOCK;
        game.helicopter.step = step;
      };
    const pad = game.island.pads[1];
    game.helicopter.placeAbove(pad.x, pad.y, 0, 0);
    for (let f = 0; f < 60 * 6 && game.mission.level; f++) game.step(DT, { forward: 0, turn: 0, lift: -1 });
    expect(game.mission.level).toBeNull();
  }

  it('is a level with no knock from its beginning to its end, kept once, and not lost by a knock on another go', () => {
    const store = memoryStore();
    const game = new Game({ progress: new Progress(store) });
    delivered(game, true);
    expect(game.last!.clean).toBe(false);
    expect(game.progress.clean).toEqual([]);
    delivered(game, false);
    expect(game.last!.clean).toBe(true);
    expect(new Progress(memoryStore(store.json)).clean).toEqual(['first-delivery']);
    delivered(game, true);
    expect(game.last!.clean).toBe(false);
    expect(game.progress.clean).toEqual(['first-delivery']);
    expect(checkInvariants(game)).toEqual([]);
  });

  it('has the medal of its time, told with the end', () => {
    const ends: unknown[] = [];
    const game = new Game({ events: { finished: (...told) => ends.push(told[3]) } });
    delivered(game, false);
    expect(game.last).toMatchObject({ medal: 'gold', next: '', buckets: null });
    expect(ends).toEqual([game.last]);
  });
});

describe('the helicopter and the rings', () => {
  it('knocks the helicopter back off a ring it flies into, and never lets it inside', () => {
    const { game } = newGame();
    const ring = startRing(RING_TRIAL);
    const h = game.helicopter;
    // fifteen short of the ring on its axis, a tube's width to the side, so it flies straight at the tube
    const side = ring.opening + RING.tube;
    const x = ring.x - Math.cos(ring.yaw) * 15 - Math.sin(ring.yaw) * side;
    const y = ring.y - Math.sin(ring.yaw) * 15 + Math.cos(ring.yaw) * side;
    h.placeAbove(x, y, 0, ring.yaw);
    h.z = ring.z - HELICOPTER.size.middle;
    let into = 0;
    let back = false;
    for (let f = 0; f < 120; f++) {
      game.step(DT, { forward: 1, turn: 0, lift: HOVER_LIFT });
      const along = h.vx * Math.cos(ring.yaw) + h.vy * Math.sin(ring.yaw);
      into = Math.max(into, along);
      if (along < 0) back = true;
      expect(checkInvariants(game), `frame ${f}`).toEqual([]);
    }
    expect(into, 'it got up to speed').toBeGreaterThan(10);
    expect(back, 'and was knocked back').toBe(true);
    expect(game.mission.level, 'and did not pass the ring').toBeNull();
  });

  it('tells of a knock once and how hard it was, the harder the faster it was flown in, and of nothing for being held against a tube', () => {
    const struck = (speed: number) => {
      const told: number[] = [];
      const game = new Game({ random: seeded(1), events: { knocked: (hard) => told.push(hard) } });
      const ring = startRing(RING_TRIAL);
      const h = game.helicopter;
      const [ax, ay] = [Math.cos(ring.yaw), Math.sin(ring.yaw)];
      const side = ring.opening + RING.tube;
      h.placeAbove(ring.x - ax * 6 - ay * side, ring.y - ay * 6 + ax * side, 0, ring.yaw);
      h.z = ring.z - HELICOPTER.size.middle;
      h.vx = ax * speed;
      h.vy = ay * speed;
      for (let f = 0; f < 60 && told.length === 0; f++) game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
      expect(told, `at ${speed}`).toHaveLength(1);
      for (let f = 0; f < 30; f++) game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
      expect(told, `at ${speed}, and thrown clear`).toHaveLength(1);
      return told[0];
    };
    const [soft, hard] = [struck(12), struck(24)];
    expect(soft).toBeGreaterThan(KNOCK);
    expect(hard).toBeGreaterThan(1.5 * soft);
    // held against the tube with the stick forward it rolls slowly round it, touching all the while, and that is no knock
    const held: number[] = [];
    let f = 0;
    const pressed = new Game({ random: seeded(1), events: { knocked: () => held.push(f) } });
    const ring = startRing(RING_TRIAL);
    const [ax, ay] = [Math.cos(ring.yaw), Math.sin(ring.yaw)];
    const side = ring.opening + RING.tube;
    pressed.helicopter.placeAbove(ring.x - ax * 6 - ay * side, ring.y - ay * 6 + ax * side, 0, ring.yaw);
    pressed.helicopter.z = ring.z - HELICOPTER.size.middle;
    let touches = 0;
    for (; f < 200; f++) {
      pressed.step(DT, { forward: 1, turn: 0, lift: HOVER_LIFT });
      if (pressed.solids.touched) touches++;
    }
    expect(touches, 'against it for a second and more').toBeGreaterThan(60);
    expect(held.length, 'it was knocked').toBeGreaterThan(0);
    expect(held.length, 'and is not at every touch').toBeLessThan(5);
    // and the land, which is not solid as a tower is, tells of a touch and not of a knock
    const told: number[] = [];
    const game = new Game({ random: seeded(1), events: { knocked: (n) => told.push(n) } });
    game.step(DT, { forward: 0, turn: 0, lift: 1 });
    for (let f = 0; f < 300; f++) game.step(DT, { forward: 0, turn: 0, lift: f < 60 ? 1 : -1 });
    expect(game.helicopter.landed).toBe(true);
    expect(told).toEqual([]);
  });

  it('never knocks the helicopter faster than it can fly, struck at full speed on any part of a tube', () => {
    const { game } = newGame();
    const ring = startRing(RING_TRIAL);
    const h = game.helicopter;
    for (let k = 0; k < 72; k++) {
      // at full speed along the ring's axis, from just behind it, square on to its tube and glancing off it 3 inside
      // and outside its line, where the way off it slants up or down
      const round = ((k % 24) / 24) * Math.PI * 2;
      const line = ring.opening + RING.tube + [0, -3, 3][Math.floor(k / 24)];
      const across = Math.cos(round) * line,
        up = Math.sin(round) * line;
      const [ax, ay] = [Math.cos(ring.yaw), Math.sin(ring.yaw)];
      h.placeAbove(ring.x - ax * 6 - ay * across, ring.y - ay * 6 + ax * across, 0, ring.yaw);
      h.z = ring.z + up - HELICOPTER.size.middle;
      h.vx = ax * HELICOPTER.maxSpeed;
      h.vy = ay * HELICOPTER.maxSpeed;
      h.vz = 0;
      for (let f = 0; f < 30; f++) {
        game.step(DT, { forward: 1, turn: 0, lift: HOVER_LIFT });
        expect(Math.abs(h.vz), `struck at ${k}, frame ${f}`).toBeLessThanOrEqual(HELICOPTER.climbSpeed + 1e-9);
        expect(h.speed, `struck at ${k}, frame ${f}`).toBeLessThanOrEqual(HELICOPTER.maxSpeed + 1e-9);
      }
    }
  });

  it('pushes the helicopter out of a ring it is put inside', () => {
    const { game } = newGame();
    const ring = startRing(RING_TRIAL);
    // its middle on the top of the tube's centre line, as a careless teleport would put it
    game.helicopter.place(ring.x, ring.y, ring.z + ring.opening + RING.tube - HELICOPTER.size.middle, 0);
    expect(checkInvariants(game)).toEqual([]);
  });

  it('is never inside a ring held down at its floor under it, whichever ring it is and from any side', () => {
    const { game } = newGame();
    const h = game.helicopter;
    const random = seeded(7);
    const stopped = new Set<string>();
    for (const level of LEVELS) {
      level.steps.forEach((ring, k) => {
        if (ring.kind !== 'ring') return;
        game.solids.set([ring]);
        for (let run = 0; run < 24; run++) {
          // from 14 off, at a place under the ring's tube, flown and turned as chance has it with the lift held down
          const [across, round] = [(random() - 0.5) * 2 * ring.opening, random() * Math.PI * 2];
          const x = ring.x - Math.sin(ring.yaw) * across,
            y = ring.y + Math.cos(ring.yaw) * across;
          h.placeAbove(x + Math.cos(round) * 14, y + Math.sin(round) * 14, 0, round + Math.PI);
          const controls = {
            forward: 0.3 + 0.7 * random(),
            turn: (random() - 0.5) * 0.5,
            lift: random() < 0.5 ? -1 : 0,
          };
          for (let f = 0; f < 150; f++) {
            // the lift up for a moment, since it has no thrust with its skids on the ground
            h.step(DT, f < 6 ? { ...controls, lift: 1 } : controls);
            const { depth } = game.solids.inside(h);
            expect(depth, `${level.id} ring ${k + 1}, run ${run}, frame ${f}`).toBeLessThanOrEqual(1e-9);
            if (game.solids.touched) stopped.add(`${level.id} ${k + 1}`);
          }
        }
      });
    }
    // and it was the rings it was flown at: the one over the west lake is among those there is no room under
    expect([...stopped]).toContain('up-the-valley 1');
    expect(stopped.size).toBeGreaterThan(4);
  });

  it.each(['the gorge bridge', "the shoulder towers' west tower", "the shoulder towers' east tower"])(
    'rests on the top of %s let down onto it, never inside it and never landed, and pushed on, slides off its edge',
    (name) => {
      const { game } = newGame();
      const block = game.solids.blocks.find((b) => b.name === name)!;
      const h = game.helicopter;
      const { middle, rotorRadius } = HELICOPTER.size;
      const top = block.z + block.height;
      // over its middle, facing across it, let down onto it with the lift held down, every frame checked
      h.place(block.x, block.y, top + rotorRadius - middle + 4, block.yaw + Math.PI / 2);
      for (let f = 0; f < 240; f++) {
        game.step(DT, { forward: 0, turn: 0, lift: -1 });
        expect(checkInvariants(game), `frame ${f}`).toEqual([]);
        expect(h.landed, `frame ${f}`).toBe(false);
      }
      // pressed on its top by the reach of its rotor, and all but still
      expect(h.z + middle - rotorRadius).toBeCloseTo(top, 1);
      expect(Math.abs(h.vz)).toBeLessThan(0.5);
      // flown on across it, off its side, and coming down once it is past the edge: lower than it rested, over ground
      // that is not the block's, which west of the towers rises to meet it higher than their tops
      const rested = h.z;
      let lowest = rested;
      for (let f = 0; f < 300; f++) {
        game.step(DT, { forward: 1, turn: 0, lift: -1 });
        expect(checkInvariants(game), `frame ${f}`).toEqual([]);
        lowest = Math.min(lowest, h.z);
      }
      expect(lowest).toBeLessThan(rested - 1);
      const [c, sn] = [Math.cos(block.yaw), Math.sin(block.yaw)];
      const across = -(h.x - block.x) * sn + (h.y - block.y) * c;
      expect(Math.abs(across)).toBeGreaterThan(block.width / 2 + rotorRadius);
    },
  );

  it('keeps its save in memory unless handed a store, so a game run without a page writes nowhere', () => {
    const game = new Game({ random: seeded(1) });
    deliver(game, 'first-delivery');
    expect(game.progress.best.size).toBe(1);
    expect(new Game({ random: seeded(1) }).progress.best.size).toBe(0);
  });
});

describe('the structures collected, in the game', () => {
  const towers = COLLECTIBLES.find((c) => c.id === 'shoulder-towers')!;
  const gorge = COLLECTIBLES.find((c) => c.id === 'gorge-bridge')!;
  const played = (json: string | null = null) => {
    const told: string[] = [];
    const store = memoryStore(json);
    const game = new Game({
      random: seeded(1),
      progress: new Progress(store),
      events: { collected: (id, n, of) => told.push(`collected ${id} ${n} ${of}`) },
    });
    return { game, told, store };
  };
  const through = (game: Game, c: Collectible) => {
    before(game, c.opening, 15);
    game.step(DT);
    flyPast(game, c.opening);
  };

  it('tells what was collected, how many are collected now and of how many there are, once each', () => {
    const { game, told } = played();
    through(game, towers);
    through(game, gorge);
    through(game, towers);
    expect(told).toEqual(['collected shoulder-towers 1 7', 'collected gorge-bridge 2 7']);
  });

  it('keeps it in the save as it is collected, in order, and not before', () => {
    const { game, store } = played();
    expect(store.json).toBeNull();
    through(game, gorge);
    through(game, towers);
    expect(JSON.parse(store.json!)).toMatchObject({
      best: {},
      collected: ['gorge-bridge', 'shoulder-towers'],
      found: [],
    });
    const again = new Game({ random: seeded(1), progress: new Progress(memoryStore(store.json)) });
    expect(again.collection.count).toBe(2);
    expect(again.collection.has('gorge-bridge')).toBe(true);
  });

  it('counts an id the save brought that the game does not have as no one of the seven', () => {
    const { game, told } = played('{"best":{},"collected":["from-a-later-game"]}');
    through(game, towers);
    expect(told).toEqual(['collected shoulder-towers 1 7']);
  });

  it('collects with nothing going and with a level going, and goes on with the level', () => {
    const { game, told } = played();
    game.begin('ring-trial');
    through(game, towers);
    expect(told).toHaveLength(1);
    expect(game.mission.level?.id).toBe('ring-trial');
    expect(checkInvariants(game)).toEqual([]);
  });

  it.each(['home', 'moveToStart', 'begin'] as const)(
    'forgets where the helicopter was on %s, so a crossing that is only a move is not collected',
    (how) => {
      const { game } = played();
      before(game, towers.opening, 0.5);
      game.step(DT);
      if (how === 'home') game.home();
      else if (how === 'moveToStart') game.moveToStart('first-delivery');
      else game.begin('first-delivery');
      before(game, towers.opening, -0.5);
      game.step(DT);
      expect(game.collection.count).toBe(0);
    },
  );
});

describe('the packages found, in the game', () => {
  const [one, two] = PACKAGES;
  const played = (json: string | null = null) => {
    const told: string[] = [];
    const store = memoryStore(json);
    const game = new Game({
      random: seeded(1),
      progress: new Progress(store),
      events: { found: (id, n, of) => told.push(`found ${id} ${n} ${of}`) },
    });
    return { game, told, store };
  };
  const landAt = (game: Game, p: { x: number; y: number }, away: number) => {
    game.helicopter.place(p.x + away, p.y, 0, 0);
    for (let f = 0; f < 5; f++) game.step(DT);
  };

  it('tells what was found, how many are found now and of how many there are, once each', () => {
    const { game, told } = played();
    landAt(game, one, 5);
    landAt(game, two, 5);
    landAt(game, one, 5);
    expect(told).toEqual([`found ${one.id} 1 10`, `found ${two.id} 2 10`]);
  });

  it('keeps it in the save as it is found, in order, and not before', () => {
    const { game, store } = played();
    expect(store.json).toBeNull();
    landAt(game, two, 2);
    landAt(game, one, 2);
    expect(JSON.parse(store.json!)).toMatchObject({ best: {}, collected: [], found: [two.id, one.id] });
    const again = new Game({ random: seeded(1), progress: new Progress(memoryStore(store.json)) });
    expect(again.finds.count).toBe(2);
    expect(again.finds.has(two.id)).toBe(true);
  });

  it('tells nothing for a package the save had found, nor for one landed 16 m from', () => {
    const { game, told } = played(JSON.stringify({ best: {}, found: [one.id] }));
    landAt(game, one, 2);
    landAt(game, two, 16);
    expect(told).toEqual([]);
  });

  it('counts an id the save brought that the game does not have as no one of the ten', () => {
    const { game, told } = played('{"best":{},"found":["from-a-later-game"]}');
    landAt(game, one, 2);
    expect(told).toEqual([`found ${one.id} 1 10`]);
  });

  it('finds with a level going, and goes on with the level', () => {
    const { game, told } = played();
    game.begin('ring-trial');
    landAt(game, one, 2);
    expect(told).toHaveLength(1);
    expect(game.mission.level?.id).toBe('ring-trial');
    expect(checkInvariants(game)).toEqual([]);
  });
});

describe('a rescue by the winch, in the game', () => {
  const spot = RESCUE_SPOTS.find((r) => r.id === 'ledge-rescue')!;
  const played = () => {
    const told: string[] = [];
    const game = new Game({
      random: seeded(1),
      events: {
        started: (id) => told.push(`started ${id}`),
        abandoned: (id) => told.push(`abandoned ${id}`),
        loaded: (pad) => told.push(`loaded ${pad}`),
        winched: (id) => told.push(`winched ${id}`),
        landed: (pad) => told.push(`landed ${pad}`),
        finished: (id, seconds, best) => told.push(`finished ${id} ${seconds.toFixed(2)}${best ? ' best' : ''}`),
      },
    });
    return { game, told };
  };
  /** The helicopter hovering `up` over the ground at the spot, `across` from it, then stepped `seconds` held there. */
  const hoverOver = (game: Game, seconds: number, up = 10, across = 0) => {
    game.helicopter.placeAbove(spot.x + across, spot.y, up, 0);
    for (let f = 0, n = Math.round(seconds / DT); f < n; f++) game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
  };

  it('begins by holding the window for 3 s, told started then winched, and wants the home pad', () => {
    const { game, told } = played();
    hoverOver(game, WINCH.hold - 0.3);
    expect(game.mission.level).toBeNull();
    expect(told).toEqual([]);
    hoverOver(game, 0.6);
    expect(game.mission.level?.id).toBe('ledge-rescue');
    expect(told).toEqual(['started ledge-rescue', 'winched ledge-rescue']);
    expect([game.mission.target, game.mission.next, game.starts.loading]).toEqual([0, 1, 0]);
    expect(checkInvariants(game)).toEqual([]);
  });

  it('is flown through to the home pad, with its time kept as the best', () => {
    const { game, told } = played();
    hoverOver(game, WINCH.hold + 0.5);
    const home = game.island.pads[0];
    game.helicopter.placeAbove(home.x, home.y, 20, 0);
    for (let f = 0; f < 600 && game.mission.level; f++) game.step(DT, { forward: 0, turn: 0, lift: -1 });
    expect(game.mission.level).toBeNull();
    expect(game.last?.id).toBe('ledge-rescue');
    expect(game.last!.seconds).toBeGreaterThan(0);
    expect(game.progress.best.get('ledge-rescue')).toBe(game.last!.seconds);
    expect(told.slice(0, 2)).toEqual(['started ledge-rescue', 'winched ledge-rescue']);
    expect(told.at(-1)).toMatch(/^finished ledge-rescue [\d.]+ best$/);
    expect(told.at(-2)).toBe('landed 0');
  });

  it('begins nothing while another level is going, however long the window is held', () => {
    const { game, told } = played();
    game.begin('first-delivery');
    expect(told).toEqual(['started first-delivery', 'loaded 4']);
    hoverOver(game, WINCH.hold + 2);
    expect(game.mission.level?.id).toBe('first-delivery');
    expect(told).toEqual(['started first-delivery', 'loaded 4']);
    expect(game.starts.loading).toBe(0);
  });

  it('puts the helicopter at the start, hovering 10 m over the person, where holding it begins the level', () => {
    const { game, told } = played();
    game.moveToStart('ledge-rescue');
    expect([game.helicopter.x, game.helicopter.y]).toEqual([spot.x, spot.y]);
    expect(game.helicopter.landed).toBe(false);
    expect(game.mission.level).toBeNull();
    for (let f = 0; f < Math.round((WINCH.hold + 0.5) / DT); f++)
      game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.mission.level?.id).toBe('ledge-rescue');
    expect(told[0]).toBe('started ledge-rescue');
  });

  it('says which person is being winched and how far up they are, by the loader, and nobody otherwise', () => {
    const { game } = played();
    expect(game.winch).toEqual({ spot: null, who: '', share: 0 });
    hoverOver(game, 1.5);
    expect(game.winch.spot).toBe('ledge-rescue');
    expect(game.winch.who).toBe('the climber');
    expect(game.winch.share).toBeCloseTo(0.5, 1);
    expect(game.winch.share).toBeCloseTo(game.starts.loading / WINCH.hold, 6);
    // out of the window, the rope has run back
    hoverOver(game, 0.1, 20);
    expect(game.winch).toEqual({ spot: null, who: '', share: 0 });
    // the other spot, and a read that makes nothing
    game.helicopter.placeAbove(RESCUE_SPOTS[1].x, RESCUE_SPOTS[1].y, 10, 0);
    for (let f = 0; f < 30; f++) game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect([game.winch.spot, game.winch.who]).toEqual(['boat-rescue', 'the sailor']);
    expect(game.winch).toBe(game.winch);
    const first = game.winch;
    game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.winch).toBe(first);
  });

  it('winches nobody while a level is going, or when it is a pad that is loading, or once the person is aboard', () => {
    const { game } = played();
    game.begin('first-delivery');
    hoverOver(game, 1);
    expect(game.winch.spot).toBeNull();
    const pad = game.island.pads[4];
    game.abandon();
    game.helicopter.place(pad.x, pad.y, 0, pad.yaw);
    for (let f = 0; f < 30; f++) game.step(DT);
    expect(game.starts.loading).toBeGreaterThan(0);
    expect(game.winch.spot).toBeNull();
    const again = played().game;
    hoverOver(again, WINCH.hold + 0.5);
    expect(again.mission.level?.id).toBe('ledge-rescue');
    expect(again.winch).toEqual({ spot: null, who: '', share: 0 });
  });

  it('begun at once, wherever the helicopter is, is past its winch', () => {
    const { game, told } = played();
    game.begin('ledge-rescue');
    expect(told).toEqual(['started ledge-rescue', 'winched ledge-rescue']);
    expect(game.mission.target).toBe(0);
  });
});

describe('a rescue by landing, in the game', () => {
  const spot = RESCUE_SPOTS.find((r) => r.id === 'wood-rescue')!;
  const played = () => {
    const told: string[] = [];
    const game = new Game({
      random: seeded(1),
      events: {
        started: (id) => told.push(`started ${id}`),
        boarded: (id) => told.push(`boarded ${id}`),
        winched: (id) => told.push(`winched ${id}`),
        landed: (pad) => told.push(`landed ${pad}`),
        finished: (id, seconds, best) => told.push(`finished ${id} ${seconds.toFixed(2)}${best ? ' best' : ''}`),
      },
    });
    return { game, told };
  };
  /** The helicopter `across` from the walker, `up` over the ground there (0 is landed), then stepped `seconds` held. */
  const beside = (game: Game, seconds: number, across = 6, up = 0) => {
    game.helicopter.placeAbove(spot.x + across, spot.y, up, 0);
    for (let f = 0, n = Math.round(seconds / DT); f < n; f++) game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
  };

  it('begins by staying landed within 15 m for 3 s, told started then boarded, and wants the home pad', () => {
    const { game, told } = played();
    beside(game, BOARD.hold - 0.3);
    expect(game.mission.level).toBeNull();
    expect(told).toEqual([]);
    beside(game, 0.6);
    expect(game.mission.level?.id).toBe('wood-rescue');
    expect(told).toEqual(['started wood-rescue', 'boarded wood-rescue']);
    expect([game.mission.target, game.mission.next, game.starts.loading]).toEqual([0, 1, 0]);
    expect(checkInvariants(game)).toEqual([]);
  });

  it('does nothing hovering over them, at any height, nor landed 16 m off', () => {
    for (const [across, up] of [
      [0, 10],
      [0, 0.5],
      [16, 0],
    ]) {
      const { game, told } = played();
      beside(game, BOARD.hold + 2, across, up);
      expect(told, `${across} ${up}`).toEqual([]);
      expect(game.mission.level).toBeNull();
    }
  });

  it('is flown through to the home pad, with its time kept as the best', () => {
    const { game, told } = played();
    beside(game, BOARD.hold + 0.5);
    const home = game.island.pads[0];
    game.helicopter.placeAbove(home.x, home.y, 20, 0);
    for (let f = 0; f < 600 && game.mission.level; f++) game.step(DT, { forward: 0, turn: 0, lift: -1 });
    expect(game.last?.id).toBe('wood-rescue');
    expect(game.progress.best.get('wood-rescue')).toBe(game.last!.seconds);
    expect(told.slice(0, 2)).toEqual(['started wood-rescue', 'boarded wood-rescue']);
    expect(told.at(-2)).toBe('landed 0');
  });

  it('puts the helicopter at the start landed beside them, on the ground, within the reach and not on them, which staying begins the level from', () => {
    const { game, told } = played();
    game.moveToStart('wood-rescue');
    const h = game.helicopter;
    const away = Math.hypot(h.x - spot.x, h.y - spot.y);
    expect(h.landed).toBe(true);
    expect(away).toBeCloseTo(BOARD_BESIDE, 6);
    expect(game.mission.level).toBeNull();
    for (let f = 0; f < Math.round((BOARD.hold + 0.5) / DT); f++)
      game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.mission.level?.id).toBe('wood-rescue');
    expect(told[0]).toBe('started wood-rescue');
  });

  it('says who is climbing aboard and how far by the loader, and nobody otherwise', () => {
    const { game } = played();
    expect(game.board).toEqual({ spot: null, who: '', share: 0 });
    beside(game, 1.5);
    expect(game.board.spot).toBe('wood-rescue');
    expect(game.board.who).toBe('the walker');
    expect(game.board.share).toBeCloseTo(game.starts.loading / BOARD.hold, 6);
    expect(game.winch.spot).toBeNull();
    // lifted off, the loader runs back
    beside(game, 0.1, 6, 3);
    expect(game.board).toEqual({ spot: null, who: '', share: 0 });
    // read in place, and the same object each time
    const first = game.board;
    game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.board).toBe(first);
  });

  it('chooses where to land beside a person: BOARD_BESIDE off, on the ground, level with theirs, the same each time and written in place', () => {
    const { game } = played();
    const out = { x: 0, y: 0, z: 0 };
    const a = game.landingBeside(spot, out);
    expect(a).toBe(out);
    expect(Math.hypot(a.x - spot.x, a.y - spot.y)).toBeCloseTo(BOARD_BESIDE, 6);
    expect(Math.abs(a.z - spot.z)).toBeLessThan(2);
    expect(game.landingBeside(spot, { x: 0, y: 0, z: 0 })).toEqual(a);
  });

  it('is begun at once, wherever the helicopter is, past its boarding', () => {
    const { game, told } = played();
    game.begin('wood-rescue');
    expect(told).toEqual(['started wood-rescue', 'boarded wood-rescue']);
    expect(game.mission.target).toBe(0);
  });
});

describe('the trees on the fires’ patches, in the game', () => {
  it('are found once, at boot, as the fires’ places and the island’s trees say, and are the same object for ever after', () => {
    const { game } = newGame();
    const island = theIsland();
    const found = treesOnPatches(FIRES, { trees: island.trees, stride: TREE_STRIDE, count: island.treeCount });
    expect(game.patchTrees.tree).toEqual(found.tree);
    expect(game.patchTrees.first).toEqual(found.first);
    expect(found.tree.length).toBeGreaterThan(60);
    const kept = game.patchTrees;
    for (let f = 0; f < 120; f++) game.step(DT);
    expect(game.patchTrees).toBe(kept);
  });
});

describe('water bombing, in the game', () => {
  const [west, south] = FIRES;
  /** A lit patch on the edge of the fire: a drop on it puts out some of the lit ones and leaves the rest burning. */
  const EDGE = west.lit - 1;
  const played = () => {
    const told: string[] = [];
    const game = new Game({
      random: seeded(1),
      events: {
        started: (id) => told.push(`started ${id}`),
        abandoned: (id) => told.push(`abandoned ${id}`),
        scooped: () => told.push('scooped'),
        dropped: (fire) => told.push(`dropped ${fire}`),
        doused: (fire, out) => told.push(`doused ${fire} ${out}`),
        fireOut: (id) => told.push(`fire out ${id}`),
        finished: (id, seconds, best) => told.push(`finished ${id} ${seconds.toFixed(2)}${best ? ' best' : ''}`),
      },
    });
    return { game, told };
  };
  /** The lift that holds the skids `want` metres up, as a hand on the lever would: held in a band, not just at a point. */
  const holding = (game: Game, want: number) =>
    Math.max(-1, Math.min(1, HOVER_LIFT + (want - game.helicopter.z) * 0.8));
  /**
   * The bucket put out and dipped at `fire`'s run, 10 m in from its start, hovering `height` over the water, until the
   * tank is full or `seconds` have gone: the bucket in the water, as the autopilot dips it.
   */
  function scoop(game: Game, fire = west, seconds = 8, height = HOVER_OVER_WATER, out = true): void {
    const { from, to, z } = fire.run;
    const yaw = Math.atan2(to.y - from.y, to.x - from.x);
    game.setBucket(out);
    game.helicopter.place(from.x + Math.cos(yaw) * 10, from.y + Math.sin(yaw) * 10, z + height, yaw);
    for (let f = 0, n = Math.round(seconds / DT); f < n && !game.tank.full; f++)
      game.step(DT, { forward: 0, turn: 0, lift: holding(game, z + height) });
  }
  /**
   * Hovering `up` over the ground at patch `k` of `fire`, for `seconds`, which is the length of a pour by default. The
   * middle patch, 0, has every lit patch within the splash of it, so a drop on it puts the whole fire out; the edge leaves some burning.
   */
  function over(game: Game, fire = west, k = EDGE, up = 15, seconds = DROP.pour): void {
    const p = fire.patches[k];
    game.helicopter.placeAbove(p.x, p.y, up, 0);
    for (let f = 0, n = Math.max(1, Math.round(seconds / DT)); f < n; f++)
      game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
  }
  /** `across` metres west of the westernmost lit patch of `fire`, high up, which no other lit patch is nearer than. */
  function nearFire(game: Game, across: number, fire = west): void {
    const edge = fire.patches.slice(0, fire.lit).reduce((a, b) => (b.x < a.x ? b : a));
    game.helicopter.placeAbove(edge.x - across, edge.y, 30, 0);
    game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
  }
  /** `seconds` flown parked in the air over the home pad, which is 360 m from the nearest fire: nothing to do with any. */
  const wait = (game: Game, seconds: number) => {
    const home = game.island.pads[0];
    game.helicopter.placeAbove(home.x, home.y, 60, 0);
    for (let f = 0, n = Math.round(seconds / DT); f < n; f++) game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
  };

  it('has a fire for each place, by name, each burning at its start, and an empty tank', () => {
    const { game } = played();
    expect(game.fires.map((f) => f.id)).toEqual(FIRES.map((f) => f.id));
    for (const f of game.fires) expect([f.burning, f.atStart]).toEqual([FIRES[0].lit, true]);
    expect(game.fire('west-lake-fire')).toBe(game.fires[0]);
    expect(() => game.fire('no-such-fire')).toThrow(/no such fire: no-such-fire/);
    expect([game.tank.full, game.tank.filling]).toEqual([false, 0]);
  });

  it('is handed its fires, as it is its levels', () => {
    const game = new Game({ random: seeded(1), fires: [south] });
    expect(game.fires.map((f) => f.id)).toEqual(['south-lake-fire']);
  });

  it('fills the tank with the bucket dipped at the run, and tells scooped once', () => {
    const { game, told } = played();
    scoop(game);
    expect(game.tank.full).toBe(true);
    expect(told).toEqual(['scooped']);
    // 2 s in the water, at any speed
    expect(game.t).toBeGreaterThanOrEqual(SCOOP.time);
    expect(game.t).toBeLessThan(SCOOP.time + 0.5);
  });

  it('does not fill the tank with the bucket in, nor hung too high, nor in a river, nor on the land', () => {
    for (const [out, height] of [
      [false, HOVER_OVER_WATER],
      [true, BUCKET.line + BUCKET.height + 1],
    ] as const) {
      const { game } = played();
      scoop(game, west, 6, height, out);
      expect(game.tank.full, `${out} ${height}`).toBe(false);
    }
    const { game } = played();
    game.setBucket(true);
    const [river] = game.island.rivers;
    const k = Math.floor(river.points.length / 8) * 4;
    game.helicopter.placeAbove(river.points[k], river.points[k + 1], 1, 0);
    for (let f = 0; f < 300; f++) game.step(DT, { forward: 1, turn: 0, lift: HOVER_LIFT });
    expect(game.tank.filling).toBe(0);
    expect(game.tank.full).toBe(false);
  });

  it('is never landed on the water, whatever the speed it slides at: let down onto the run it holds the hover', () => {
    const { game } = played();
    const { from, to, z } = west.run;
    const yaw = Math.atan2(to.y - from.y, to.x - from.x);
    game.helicopter.place(from.x + Math.cos(yaw) * 10, from.y + Math.sin(yaw) * 10, z + 20, yaw);
    game.helicopter.vx = 12;
    for (let f = 0; f < 600; f++) game.step(DT, { forward: 0, turn: 0, lift: -1 });
    expect(game.helicopter.landed).toBe(false);
    expect(game.helicopter.z).toBeCloseTo(z + HOVER_OVER_WATER, 3);
  });

  it('drops a full tank on a burning patch, and puts out the patches in reach and no others', () => {
    const { game, told } = played();
    scoop(game);
    over(game);
    expect(game.tank.full).toBe(false);
    const fire = game.fire(west.id);
    const p = west.patches[EDGE];
    const within = west.patches
      .slice(0, west.lit)
      .filter((q) => Math.hypot(q.x - p.x, q.y - p.y) <= DROP.splash).length;
    expect(within).toBeGreaterThan(1);
    expect(fire.burning).toBe(west.lit - within);
    west.patches.forEach((q, k) => {
      const reached = k < west.lit && Math.hypot(q.x - p.x, q.y - p.y) <= DROP.splash;
      expect(fire.states[k], `patch ${k}`).toBe(reached ? PATCH.out : k < west.lit ? PATCH.burning : PATCH.unburnt);
    });
    // the level begins as the water falls, since the bucket is out and the fire near; the end of the pour tells the count
    expect(told).toEqual(['scooped', `dropped ${west.id}`, `started ${west.id}`, `doused ${west.id} ${within}`]);
  });

  it('begins the fire level by arriving with the bucket out, its first step done and its clock from then', () => {
    const { game, told } = played();
    game.setBucket(true);
    expect(game.mission.level).toBeNull();
    nearFire(game, 59.9);
    expect(game.mission.level?.id).toBe(west.id);
    expect(told).toEqual([`started ${west.id}`]);
    expect(game.mission.next).toBe(1);
    expect(game.mission.time).toBe(0);
    game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.mission.time).toBeCloseTo(DT, 9);
    expect(checkInvariants(game)).toEqual([]);
  });

  it('begins nothing at 60.1 m, or with the bucket in at 59.9, or with the fire out', () => {
    const far = played();
    far.game.setBucket(true);
    nearFire(far.game, 60.1);
    expect(far.game.mission.level).toBeNull();
    const bucketIn = played();
    nearFire(bucketIn.game, 59.9);
    expect(bucketIn.game.mission.level).toBeNull();
    const out = played();
    for (const p of west.patches) out.game.fire(west.id).douse(p.x, p.y);
    out.game.setBucket(true);
    nearFire(out.game, 10);
    expect(out.game.mission.level).toBeNull();
    expect(far.told.concat(bucketIn.told, out.told)).toEqual([]);
  });

  it('begins it by the bucket put out while already within 60 m, and not before', () => {
    const { game, told } = played();
    nearFire(game, 40);
    for (let f = 0; f < 120; f++) game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.mission.level).toBeNull();
    game.setBucket(true);
    game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.mission.level?.id).toBe(west.id);
    expect(told).toEqual([`started ${west.id}`]);
  });

  it('does not begin a fire again that its level has just ended, if it stays there with the bucket out, however long, nor one given up', () => {
    const { game } = played();
    scoop(game);
    nearFire(game, 59);
    over(game, west, 0, 20);
    expect(game.last?.id).toBe(west.id);
    // the fire is lit again 3 s after it went out, with the helicopter over it and the bucket out: nothing begins
    for (let f = 0; f < 60 * 8; f++) game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.fire(west.id).atStart).toBe(true);
    expect(game.mission.level).toBeNull();
    // gone away, and back
    wait(game, 0.5);
    nearFire(game, 59);
    expect(game.mission.level?.id).toBe(west.id);
    // given up there, with the bucket out, it stays given up
    game.abandon();
    for (let f = 0; f < 60 * 4; f++) game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.mission.level).toBeNull();
    // and taking the bucket in and putting it out again begins it
    game.setBucket(false);
    game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    game.setBucket(true);
    game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.mission.level?.id).toBe(west.id);
  });

  it('begins the level of the fire it came to, and not another', () => {
    for (const place of FIRES) {
      const { game } = played();
      game.setBucket(true);
      nearFire(game, 30, place);
      expect(game.mission.level?.id, place.id).toBe(place.id);
    }
  });

  it('begins nothing while another level is going, and a drop still douses', () => {
    const { game, told } = played();
    game.begin('first-delivery');
    game.setBucket(true);
    nearFire(game, 30);
    expect(game.mission.level?.id).toBe('first-delivery');
    game.tank.full = true;
    over(game);
    expect(game.fire(west.id).burning).toBeLessThan(west.lit);
    expect(game.mission.level?.id).toBe('first-delivery');
    expect(told.filter((t) => t.startsWith('started'))).toEqual(['started first-delivery']);
  });

  it('begins nothing by a drop with nothing going, when no level is made of the fire', () => {
    const told: string[] = [];
    const game = new Game({
      random: seeded(1),
      levels: LEVELS.filter((l) => l.kind !== 'fire'),
      events: { started: (id) => told.push(`started ${id}`), dropped: (fire) => told.push(`dropped ${fire}`) },
    });
    scoop(game);
    over(game);
    expect(told).toEqual([`dropped ${west.id}`]);
    expect(game.mission.level).toBeNull();
  });

  it('is put out by one bucket, if it is small: the level ends with a time above nothing', () => {
    const { game, told } = played();
    scoop(game);
    nearFire(game, 59);
    expect(game.mission.level?.id).toBe(west.id);
    for (let f = 0; f < 60; f++) game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    // over the middle of it, which has every lit patch within the splash
    over(game, west, 0, 20);
    expect(game.fire(west.id).burning).toBe(0);
    expect(game.mission.level).toBeNull();
    expect(game.last?.id).toBe(west.id);
    expect(game.last!.seconds).toBeGreaterThan(1);
    expect(game.progress.best.get(west.id)).toBe(game.last!.seconds);
    expect(told.slice(0, 5)).toEqual([
      'scooped',
      `started ${west.id}`,
      `dropped ${west.id}`,
      `fire out ${west.id}`,
      expect.stringMatching(new RegExp(`^finished ${west.id} \\d`)),
    ]);
    expect(told.at(-1)).toBe(`doused ${west.id} ${west.lit}`);
    expect(checkInvariants(game)).toEqual([]);
  });

  it('keeps the water over ground with no fire, over a fire too high, with an empty tank, and over a patch that is out', () => {
    const { game, told } = played();
    scoop(game);
    const home = game.island.pads[0];
    game.helicopter.placeAbove(home.x, home.y, 10, 0);
    game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.tank.full).toBe(true);
    const p = west.patches[0];
    game.helicopter.placeAbove(p.x, p.y, DROP.high + 1, 0);
    game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.tank.full).toBe(true);
    // beside the fire, past where the water starts: the bucket being out, that is an arrival, and nothing more
    game.helicopter.placeAbove(p.x + 40, p.y, 15, 0);
    game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.tank.full).toBe(true);
    expect(told).toEqual(['scooped', `started ${west.id}`]);
    expect(game.mission.level?.id).toBe(west.id);
    // an empty tank over the fire does nothing
    const other = played();
    over(other.game);
    expect(other.told).toEqual([]);
    expect(other.game.fire(west.id).burning).toBe(west.lit);
    expect(other.game.mission.level).toBeNull();
  });

  it('drops from within 40 m of the ground: 35 m up drops, 41 m does not', () => {
    const high = played();
    scoop(high.game);
    over(high.game, west, EDGE, DROP.high + 1);
    expect(high.game.tank.full).toBe(true);
    const low = played();
    scoop(low.game);
    over(low.game, west, EDGE, DROP.high - 5);
    expect(low.game.tank.full).toBe(false);
  });

  it('douses a fire while another level is going, and begins nothing', () => {
    const { game, told } = played();
    game.begin('first-delivery');
    scoop(game);
    over(game);
    const fire = game.fire(west.id);
    expect(fire.burning).toBeLessThan(west.lit);
    expect(game.tank.full).toBe(false);
    expect(game.mission.level?.id).toBe('first-delivery');
    expect(told.filter((t) => t.startsWith('started'))).toEqual(['started first-delivery']);
    expect(told.some((t) => t.startsWith('dropped'))).toBe(true);
    expect(checkInvariants(game)).toEqual([]);
  });

  it('scoops and drops whatever level is going, a parcel aboard too', () => {
    const { game } = played();
    game.begin('first-delivery');
    // the parcel is aboard, its pickup being the step that began the level
    expect(game.mission.carrying).toBe(true);
    scoop(game);
    expect(game.tank.full).toBe(true);
    expect(game.mission.level?.id).toBe('first-delivery');
    expect(game.mission.carrying).toBe(true);
  });

  it('counts the buckets a fire took, by the drops on it since its level was begun, and has its medal by them', () => {
    const { game, told } = played();
    // the first on the edge of it, which leaves most, and then through the middle
    scoop(game);
    over(game);
    expect(game.fire(west.id).burning).toBeGreaterThan(EMBERS.left);
    scoop(game);
    over(game, west, game.fire(west.id).states.indexOf(PATCH.burning), 20);
    wait(game, 9.2);
    expect(game.last).toMatchObject({
      id: west.id,
      buckets: 2,
      medal: 'silver',
      next: 'One bucket for gold',
      clean: true,
    });
    expect(told.filter((t) => t.startsWith('dropped'))).toHaveLength(2);
    expect(game.progress.buckets.get(west.id)).toBe(2);
    // flown again the count begins again, and the fewest is kept
    game.again(west.id);
    scoop(game);
    nearFire(game, 59);
    wait(game, 0.2);
    over(game, west, 0, 20);
    wait(game, 9.2);
    expect(game.last).toMatchObject({ buckets: 1, medal: 'gold', next: '' });
    expect(game.progress.buckets.get(west.id)).toBe(1);
    expect(checkInvariants(game)).toEqual([]);
  });

  it('does not count a bucket dropped on another fire than the one whose level is going', () => {
    const { game, told } = played();
    game.begin(west.id);
    scoop(game, south);
    over(game, south, 0, 20);
    expect(told).toContain(`dropped ${south.id}`);
    expect(game.mission.level?.id).toBe(west.id);
    scoop(game);
    over(game, west, 0, 20);
    wait(game, 9.2);
    expect(game.last).toMatchObject({ id: west.id, buckets: 1, medal: 'gold' });
  });

  it('does not count water dropped on a fire for another level, which has none', () => {
    const { game } = played();
    game.begin('first-delivery');
    scoop(game);
    over(game);
    const pad = game.island.pads[1];
    game.helicopter.placeAbove(pad.x, pad.y, 0, 0);
    for (let f = 0; f < 60 * 6 && game.mission.level; f++) game.step(DT, { forward: 0, turn: 0, lift: -1 });
    expect(game.last).toMatchObject({ id: 'first-delivery', buckets: null });
    expect(game.progress.buckets.size).toBe(0);
  });

  it('spreads while its level is going, one patch each 15 s, and not before it is begun', () => {
    const { game } = played();
    wait(game, 20);
    const fire = game.fire(west.id);
    expect(fire.burning).toBe(west.lit);
    game.begin(west.id);
    wait(game, SPREAD.every - 0.5);
    expect(fire.burning).toBe(west.lit);
    wait(game, 1);
    expect(fire.burning).toBe(west.lit + 1);
    expect(game.mission.level?.id).toBe(west.id);
    // and hit, it spreads no more
    scoop(game);
    over(game);
    const after = fire.burning;
    expect(after).toBeGreaterThan(EMBERS.left);
    wait(game, 2 * SPREAD.every);
    expect(fire.burning).toBe(after);
    expect(checkInvariants(game)).toEqual([]);
  });

  it('finishes by itself with three left or fewer, wherever the helicopter has gone, and keeps the time', () => {
    const { game, told } = played();
    game.begin(west.id);
    const fire = game.fire(west.id);
    // water where it reaches all of what is lit but the last few, as a good drop does
    const lit = west.patches.slice(0, west.lit);
    const leaves = (x: number, y: number) => lit.filter((q) => Math.hypot(q.x - x, q.y - y) > DROP.splash).length;
    let at: { x: number; y: number } | null = null;
    for (let d = 0; d < DROP.splash && !at; d += 0.5)
      for (let a = 0; a < 2 * Math.PI && !at; a += 0.1) {
        const [x, y] = [west.x + d * Math.cos(a), west.y + d * Math.sin(a)];
        if (leaves(x, y) === EMBERS.left) at = { x, y };
      }
    fire.douse(at!.x, at!.y);
    expect(fire.dying).toBe(true);
    game.helicopter.placeAbove(game.island.pads[0].x, game.island.pads[0].y, 20, 0);
    told.length = 0;
    for (let f = 0; f < 9.1 / DT; f++) {
      game.step(DT, { forward: 0, turn: 0, lift: HOVER_LIFT });
      expect(checkInvariants(game)).toEqual([]);
    }
    expect(game.mission.level).toBeNull();
    expect(game.last?.id).toBe(west.id);
    expect(told[0]).toBe(`fire out ${west.id}`);
    expect(told[1]).toMatch(new RegExp(`^finished ${west.id} `));
  });

  it('flies a fire level through with scoops and drops: told in order, its time kept, and the fire lit again after', () => {
    const { game, told } = played();
    let drops = 0;
    for (let round = 0; round < 20 && game.last?.id !== west.id; round++) {
      scoop(game);
      // over the outermost patch still burning, which leaves the fire some to do
      const fire = game.fire(west.id);
      const k = west.patches
        .map((_, j) => j)
        .filter((j) => fire.states[j] === PATCH.burning)
        .at(-1)!;
      expect(k, 'a patch is burning while the level is going').toBeGreaterThanOrEqual(0);
      over(game, west, k);
      drops++;
      expect(checkInvariants(game), `after drop ${drops}`).toEqual([]);
    }
    expect(game.last?.id).toBe(west.id);
    expect(game.last!.seconds).toBeGreaterThan(0);
    expect(game.progress.best.get(west.id)).toBe(game.last!.seconds);
    expect(game.mission.level).toBeNull();
    expect(game.fire(west.id).burning).toBe(0);
    expect(told.indexOf(`started ${west.id}`)).toBeGreaterThan(told.indexOf('scooped'));
    const out = told.indexOf(`fire out ${west.id}`);
    expect(out).toBeGreaterThan(told.indexOf(`started ${west.id}`));
    expect(told[out + 1]).toMatch(new RegExp(`^finished ${west.id} [\\d.]+ best$`));
    expect(told.filter((t) => t.startsWith('dropped'))).toHaveLength(drops);
    // and lit again once its toast has gone, ready to be flown again, not before
    wait(game, FIRE.relight - DROP.pour - 0.3);
    expect(game.fire(west.id).burning).toBe(0);
    wait(game, 0.6);
    expect(game.fire(west.id).burning).toBe(west.lit);
    expect(game.fire(west.id).atStart).toBe(true);
    expect(checkInvariants(game)).toEqual([]);
  });

  it('ends a level as it begins if its fire is out already, with no time kept: a guard, since arriving needs a patch burning', () => {
    const { game, told } = played();
    const fire = game.fire(west.id);
    fire.douse(west.patches[0].x, west.patches[0].y);
    fire.douse(west.patches[EDGE].x, west.patches[EDGE].y);
    for (const p of west.patches) fire.douse(p.x, p.y);
    expect(fire.burning).toBe(0);
    game.begin(west.id);
    expect(game.mission.level).toBeNull();
    expect(told).toEqual([`started ${west.id}`, `fire out ${west.id}`, `finished ${west.id} 0.00`]);
    expect(game.progress.best.has(west.id)).toBe(false);
    expect(checkInvariants(game)).toEqual([]);
  });

  it("starts a fire's wait to be lit again when its level is given up, not from its last change: clean at once, lit 3 s on", () => {
    const { game } = played();
    game.begin(west.id);
    // spread past its start, and then quiet for longer than the wait, with the level still going
    wait(game, SPREAD.every + 0.5);
    const fire = game.fire(west.id);
    expect(fire.burning).toBe(west.lit + 1);
    wait(game, FIRE.relight + 2);
    expect(fire.burning).toBe(west.lit + 1);
    game.abandon();
    // checked with no step in between, it is clean, and not yet lit again
    expect(checkInvariants(game)).toEqual([]);
    expect(fire.atStart).toBe(false);
    wait(game, FIRE.relight - 0.2);
    expect(checkInvariants(game)).toEqual([]);
    expect(fire.atStart).toBe(false);
    wait(game, 0.4);
    expect(fire.atStart).toBe(true);
    expect(checkInvariants(game)).toEqual([]);
  });

  it('starts the wait too when a level is finished, and when home is flown to', () => {
    const { game } = played();
    game.begin(west.id);
    wait(game, SPREAD.every + 0.5);
    game.home();
    expect(checkInvariants(game)).toEqual([]);
    wait(game, FIRE.relight + 0.3);
    expect(game.fire(west.id).atStart).toBe(true);
  });

  it('lights a fire again that was put out while another level was going, 3 s after the last drop, as it is not going', () => {
    const { game } = played();
    game.begin('first-delivery');
    scoop(game);
    over(game);
    expect(game.fire(west.id).atStart).toBe(false);
    wait(game, FIRE.relight - DROP.pour - 0.3);
    expect(game.fire(west.id).atStart).toBe(false);
    wait(game, 0.6);
    expect(game.fire(west.id).atStart).toBe(true);
  });

  it("leaves a fire level abandoned to be lit again by the rule, and keeps the tank, which is the helicopter's", () => {
    const { game } = played();
    scoop(game);
    over(game);
    scoop(game);
    expect(game.tank.full).toBe(true);
    wait(game, SPREAD.every + 0.5);
    expect(game.fire(west.id).atStart).toBe(false);
    game.abandon();
    expect(game.mission.level).toBeNull();
    expect(game.tank.full).toBe(true);
    expect(checkInvariants(game)).toEqual([]);
    wait(game, FIRE.relight + 0.3);
    expect(game.fire(west.id).atStart).toBe(true);
    // home, with the tank as it was
    game.home();
    expect(game.tank.full).toBe(true);
  });

  it('is begun by `begin` wherever the helicopter is, with the fire as it stands, and flies to its start by `moveToStart`', () => {
    const { game } = played();
    game.begin(west.id);
    expect(game.mission.level?.id).toBe(west.id);
    expect(game.mission.current?.kind).toBe('fire');
    game.abandon();
    game.moveToStart(west.id);
    // over its run's start, at the hover, ready to put the bucket into the water
    const { from, z } = west.run;
    expect(Math.hypot(game.helicopter.x - from.x, game.helicopter.y - from.y)).toBeLessThan(1);
    expect(game.helicopter.z - z).toBeCloseTo(HOVER_OVER_WATER, 3);
    expect(game.mission.level).toBeNull();
  });

  it('says where the nearest open water is, from where it is, written in place', () => {
    const { game } = played();
    const a = game.nearestWater();
    expect(Number.isFinite(game.water.levelAt(a.x, a.y))).toBe(true);
    const home = game.island.pads[0];
    expect(Math.hypot(a.x - home.x, a.y - home.y)).toBeGreaterThan(0);
    expect(game.nearestWater()).toBe(a);
    game.helicopter.place(west.run.from.x, west.run.from.y, 60, 0);
    const b = game.nearestWater();
    expect(Math.hypot(b.x - west.run.from.x, b.y - west.run.from.y)).toBeLessThan(40);
  });

  it('says which fire burns nearest, from where the helicopter is, and none once every fire is out', () => {
    const { game } = played();
    const near = (place: (typeof FIRES)[number]) => {
      game.helicopter.place(place.x, place.y, place.patches[0].z + 60, 0);
      return game.nearestFire();
    };
    for (let k = 0; k < FIRES.length; k++) expect(near(FIRES[k])).toBe(game.fires[k]);
    // out for good, a fire is passed over for the next
    for (const patch of FIRES[1].patches) game.fires[1].douse(patch.x, patch.y);
    expect(game.fires[1].burning).toBe(0);
    expect(near(FIRES[1])).not.toBe(game.fires[1]);
    expect(near(FIRES[1])).not.toBeNull();
    for (const fire of game.fires) for (const patch of fire.place.patches) fire.douse(patch.x, patch.y);
    expect(game.nearestFire()).toBeNull();
  });
});

describe('a level flown again', () => {
  /** A game with what it tells written down. */
  const played = () => {
    const told: string[] = [];
    const game = new Game({
      random: seeded(1),
      events: { started: (id) => told.push(`started ${id}`), abandoned: (id) => told.push(`abandoned ${id}`) },
    });
    return { game, told };
  };
  const at = (game: Game) => [game.helicopter.x, game.helicopter.y, game.helicopter.z, game.helicopter.yaw];
  /** Where `moveToStart` puts it, which is where a level is flown again from. */
  const startOf = (id: string) => {
    const { game } = played();
    game.moveToStart(id);
    return at(game);
  };

  it('does nothing until there is a level to fly again', () => {
    const { game, told } = played();
    const was = at(game);
    expect(game.flown).toBeNull();
    expect(game.again()).toBe(false);
    expect([at(game), game.guided, told]).toEqual([was, null, []]);
  });

  it.each(LEVELS.map((l) => l.id))('puts %s back at its start, given up with no time kept, and the way shown', (id) => {
    const { game, told } = played();
    game.begin(id);
    const h = game.helicopter;
    h.placeAbove(0, 0, 90, 1);
    h.vx = 20;
    game.step(DT);
    expect(game.flown?.id).toBe(id);
    expect(game.again()).toBe(true);
    expect(at(game)).toEqual(startOf(id));
    expect([h.vx, h.vy, h.vz]).toEqual([0, 0, 0]);
    expect([game.mission.level, game.last, game.guided?.id]).toEqual([null, null, id]);
    expect(game.progress.best.size).toBe(0);
    expect(told).toEqual([`started ${id}`, `abandoned ${id}`]);
    game.step(DT);
    expect(checkInvariants(game)).toEqual([]);
  });

  it('flies the last again once it is done, given up, or only gone to the start of, and any by name', () => {
    const { game } = played();
    game.begin('first-delivery');
    game.abandon();
    expect(game.again()).toBe(true);
    expect(at(game)).toEqual(startOf('first-delivery'));
    // named, as the panel does it, and then again without its ever having begun
    game.again('ring-trial');
    game.helicopter.placeAbove(0, 0, 90, 0);
    game.again();
    expect(at(game)).toEqual(startOf('ring-trial'));
    expect(() => game.again('lost-in-the-woods')).toThrow(/no such level/);
    // from home there is nothing to fly again
    game.home();
    expect(game.again()).toBe(false);
  });

  it('is a level that can be done: a delivery loads and begins on its pad again, though it was just given up there', () => {
    const { game } = played();
    game.moveToStart('first-delivery');
    for (let f = 0; f < (DELIVERY.load + 0.2) * 60; f++) game.step(DT);
    expect(game.mission.level?.id).toBe('first-delivery');
    game.again();
    expect(game.mission.level).toBeNull();
    for (let f = 0; f < (DELIVERY.load + 0.2) * 60; f++) game.step(DT);
    expect(game.mission.level?.id).toBe('first-delivery');
    expect(game.guided).toBeNull();
  });

  it('has its fire lit again at once, the bucket in and empty and nothing pouring, however it was left', () => {
    const { game } = played();
    const west = FIRES[0];
    const fire = game.fire(west.id);
    game.setBucket(true);
    game.begin(west.id);
    game.tank.full = true;
    const p = west.patches[0];
    game.helicopter.placeAbove(p.x, p.y, 20, 0);
    game.step(DT);
    expect(game.pour).toBeGreaterThan(0);
    expect(fire.atStart).toBe(false);
    game.again();
    expect([fire.atStart, game.pour, game.tank.full, game.tank.filling, game.bucket.out]).toEqual([
      true,
      0,
      false,
      0,
      false,
    ]);
    // a full tank carried from one level is not a start on the next
    game.tank.full = true;
    game.again('ring-trial');
    expect(game.tank.full).toBe(false);
    // and the fire is begun again by coming to it with the bucket out, though it was given up beside it
    game.again(west.id);
    game.setBucket(true);
    game.helicopter.placeAbove(west.x, west.y, 45, 0);
    game.step(DT);
    expect(game.mission.level?.id).toBe(west.id);
  });
});
