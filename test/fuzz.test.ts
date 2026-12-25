/** The monkey itself: it gets about, and a clean seed is clean. `npm run fuzz` is the long form. */
import { describe, expect, it, vi } from 'vitest';
import { beginAtStart, framesToCover, framesToLandFrom, fuzz, saveFor } from '../scripts/fuzzer';
import { FIRES, LEVELS, RESCUE_SPOTS } from '../src/arena';
import { Game } from '../src/game';
import { HELICOPTER, HOVER_LIFT, Helicopter } from '../src/helicopter';
import { Progress, memoryStore } from '../src/progress';
import { seeded } from '../src/random';
import { DT, flatGround } from './helpers';
import { SLOW, sweep } from './slow';

describe('the fuzzer', () => {
  it('watches the flight step by step, and stops at a helicopter that skids through its turns', () => {
    type Step = (this: Helicopter, ...given: Parameters<Helicopter['step']>) => void;
    const step = Object.getOwnPropertyDescriptor(Helicopter.prototype, 'step')?.value as Step;
    const skids = vi.spyOn(Helicopter.prototype, 'step').mockImplementation(function (this: Helicopter, ...given) {
      step.apply(this, given);
      const { speed } = this;
      if (speed < 14 || given[1].strafe) return;
      this.vx = speed * Math.cos(this.yaw + 0.5);
      this.vy = speed * Math.sin(this.yaw + 0.5);
    });
    try {
      const told = [1, 2, 3].map((seed) => fuzz(seed, 3000).failure?.problems.join() ?? 'clean');
      expect(told.join(' | ')).toMatch(/slipping: the helicopter/);
    } finally {
      skids.mockRestore();
    }
  });

  it('plays a seed through without breaking a rule, and does everything a player can', () => {
    // long enough to try every action once, which the run's first, a seed's own level, makes room for
    const r = fuzz(1, 12_000);
    expect(r.failure, JSON.stringify(r.failure)).toBe(null);
    for (const action of [
      'fly',
      'hover',
      'let go',
      'climb',
      'land',
      'teleport',
      'take off',
      'edge run',
      'hill run',
      'pad landing',
      'forest run',
      'touch fly',
      'pad fly',
      'wanted pad',
      'to a start',
      'show the way',
      'abandon',
      'again',
      'ring run',
      'through the ring',
      'structure run',
      'turning by a structure',
      'onto a structure',
      'through the gate',
      'through a structure',
      'to a package',
      'to a rescue',
      'skim',
      'over a fire',
      'past a fire',
      'let down onto water',
      'the bucket',
      'dip',
      'beside a person',
    ])
      expect(r.done[action], action).toBeGreaterThan(0);
    // and what can happen, happens: over the seeds `npm run fuzz` plays, since one seed's luck is not the fuzzer's reach
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) for (const key of Object.keys(fuzz(seed, 5000).happened)) seen.add(key);
    for (const happening of [
      'took off',
      'slid',
      'landed',
      'met rising land',
      'went over a hill',
      'reached the ceiling',
      'touched the edge',
      'trees swayed',
      'trees settled',
      'loaded',
      'delivered',
      'passed a ring',
      'knocked off a ring',
      'knocked off a structure',
      'rested on a structure',
      'abandoned',
      'collected',
      'found',
      'winched',
      'boarded',
      'scooped',
      'dropped',
      'doused',
    ])
      expect(seen, happening).toContain(happening);
  });

  it('puts a fire out, on a fire level begun at once, over the seeds `npm run fuzz` plays', () => {
    const fire = LEVELS.find((level) => level.kind === 'fire')!.id;
    const seen = new Set<string>();
    // a fire takes a scoop and a drop or three, each by chance, so the run is longer than the others: 12000 frames put it
    // out three times over these seeds. The quick check runs one seed for the rules, and the slow run all twelve for the fire out
    const seeds = sweep(Array.from({ length: 12 }, (_, k) => k + 1));
    for (const seed of seeds) {
      const r = fuzz(seed, 12000, fire);
      expect(r.failure, JSON.stringify(r.failure)).toBe(null);
      for (const key of Object.keys(r.happened)) seen.add(key);
    }
    if (SLOW) expect(seen).toContain('fire out');
  });

  it('flies the course through to its landing, begun at once with the level asked for', () => {
    const course = LEVELS.find((level) => level.kind === 'course')!.id;
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const r = fuzz(seed, 4000, course);
      expect(r.failure, JSON.stringify(r.failure)).toBe(null);
      expect(r.happened[`started ${course}`], `seed ${seed}`).toBeGreaterThan(0);
      for (const key of Object.keys(r.happened)) seen.add(key);
    }
    for (const happening of ['through a gate', 'passed a ring', 'landed where wanted', 'knocked off a structure'])
      expect(seen, happening).toContain(happening);
  });

  it('begins a level asked for at its start, so a rescue is not begun on the home pad it ends on', () => {
    const game = new Game({ random: seeded(1) });
    beginAtStart(game, 'wood-rescue');
    const spot = game.mission.current;
    expect(game.mission.level?.id).toBe('wood-rescue');
    expect(spot?.kind).toBe('land');
    const home = game.island.pads[0];
    expect(Math.hypot(game.helicopter.x - home.x, game.helicopter.y - home.y)).toBeGreaterThan(100);
    for (let f = 0; f < 90; f++) game.step(1 / 60, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(game.mission.level?.id, 'still going after a second and a half').toBe('wood-rescue');
  });

  it('plays every level asked for by name, from its first frame', () => {
    // a delivery asked for threw on every seed, told that its crate was aboard before it was ready to be told anything
    for (const { id } of LEVELS) {
      const r = fuzz(1, 300, id);
      expect(r.failure, `${id}: ${JSON.stringify(r.failure)}`).toBe(null);
      expect(r.happened[`started ${id}`], id).toBeGreaterThan(0);
    }
  });

  it('carries a crate about before it delivers it, and sometimes gives it up', () => {
    // taken straight to where it was wanted, nothing a player might do on the way was done with one aboard
    const aboard: Record<string, number> = {};
    for (let seed = 1; seed <= 12; seed++) {
      const { carrying } = fuzz(seed, 5000);
      for (const what of Object.keys(carrying)) aboard[what] = (aboard[what] ?? 0) + carrying[what];
    }
    expect(aboard['wanted pad']).toBeGreaterThan(0);
    expect(Object.keys(aboard).length).toBeGreaterThan(8);
    expect(aboard.abandon).toBeGreaterThan(0);
  });

  it('refuses a level it does not have, by name', () => {
    expect(fuzz(1, 10, 'no-such-level').failure?.problems.join()).toMatch(/there is no level "no-such-level"/);
  });

  it('comes back with a save of some levels done, and starts every level by itself, over the seeds `npm run fuzz` plays', () => {
    const started = new Set<string>();
    // held by design: each seed's own level is gone to first, until it has begun, and the thirteen levels are the
    // thirteen seeds' own, which is why `npm run fuzz` plays seeds 1 to 13: the one that is none of 1 to 12's was left to
    // chance, and the run grew more actions to do before chance had it
    for (let seed = 1; seed <= 13; seed++)
      for (const key of Object.keys(fuzz(seed, 5000).happened)) if (key.startsWith('started ')) started.add(key);
    expect([...started].sort()).toEqual(LEVELS.map((level) => `started ${level.id}`).sort());
    expect(LEVELS).toHaveLength(13);
    for (const { id } of RESCUE_SPOTS) expect(started, id).toContain(`started ${id}`);
    // a fire is begun by flying to it with the bucket out, which the monkey does by itself
    for (const { id } of FIRES) expect(started, id).toContain(`started ${id}`);
  });

  it('has best times to beat from the start on most seeds, flown as it flies now, and on some a save from before', () => {
    const kept = Array.from(
      { length: 24 },
      (_, k) => new Progress(memoryStore(JSON.stringify(saveFor(k + 1, seeded(k + 1))))),
    );
    expect(kept.filter((p) => p.best.size >= 3).length).toBeGreaterThan(15);
    expect(kept.filter((p) => p.best.size === 0 && p.earlier.size >= 3).length).toBeGreaterThan(2);
  });

  it('starts flying free at home, with nothing going, unless a level is asked for', () => {
    const r = fuzz(3, 1);
    expect(r.failure).toBeNull();
    expect(Object.keys(r.happened).filter((key) => key.startsWith('started '))).toEqual([]);
    expect(Object.keys(fuzz(3, 1, 'ring-trial').happened)).toContain('started ring-trial');
  });

  it('times a run at an opening by the flight as it is: just long enough to cover it, flown flat out from a hover', () => {
    const covered = (frames: number) => {
      const h = new Helicopter(flatGround());
      h.place(-60, 0, 20, 0);
      for (let f = 0; f < frames; f++) h.step(DT, { forward: 1, turn: 0, lift: HOVER_LIFT });
      return h.x + 60;
    };
    for (const distance of [5, 25, 44, 100]) {
      const n = framesToCover(distance);
      expect(covered(n), `${distance}`).toBeGreaterThanOrEqual(distance);
      expect(covered(n - 1), `${distance}, a frame sooner`).toBeLessThan(distance);
    }
    // a flight that never gets there is said so, and not waited on for ever
    const { maxSpeed } = HELICOPTER;
    expect(() => framesToCover(maxSpeed * 61)).toThrow(/does not cover/);
  });

  it('waits out a landing, cushion and all, from any height it lets down from, and hardly longer', () => {
    for (const height of [0.5, 5, 30, 120]) {
      const h = new Helicopter(flatGround());
      h.place(0, 0, height, 0);
      const n = framesToLandFrom(height);
      let landed = 0;
      for (let f = 1; f <= n; f++) {
        h.step(DT, { forward: 0, turn: 0, lift: -1 });
        if (h.landed && !landed) landed = f;
      }
      expect(landed, `from ${height} up`).toBeGreaterThan(0);
      expect(n - landed, `from ${height} up`).toBeLessThan(30);
    }
  });

  it('plays the same way twice from a seed', () => {
    expect(fuzz(2, 600)).toEqual(fuzz(2, 600));
  });
});
