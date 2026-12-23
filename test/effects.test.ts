/**
 * What the page emits into the renderer's particles, headless: the flames, the smoke, the rescue's flare and the drop's
 * spray and mist, by game-time rates that do not depend on the frame rate, cut off by range, held inside the pool the
 * renderer has, and made without making anything each frame. The renderer itself is not here: it is handed the records
 * this fills, and the browser tests look at what it draws.
 */
import type { Emit } from 'artshape-render/game/particles';
import { washFollow } from 'artshape-render/game/wash';
import { describe, expect, it } from 'vitest';
import * as effectsModule from '../src/effects';
import { FIRES, LEVELS, theIsland } from '../src/arena';
import { DOWNWASH } from '../src/downwash';
import {
  Effects,
  FLAMES,
  FLARE,
  MIST,
  MM_PER_UNIT,
  PARTICLES,
  ROTOR_SPRAY,
  SMOKE,
  SPRAY,
  WASH,
  longest,
  particleWindAt,
  rescuePeople,
  waitingFlares,
  type FireView,
} from '../src/effects';
import { PATCH } from '../src/fire';
import { DROP, NO_WATER, openWaterOf } from '../src/water';
import { HELICOPTER } from '../src/helicopter';
import { windAt } from '../src/wind';

type Camera = readonly [number, number, number];
type Air = Parameters<Effects['step']>[4] & object;
const NOBODY = new Uint8Array(0);
const FAR: Camera = [5000, 5000, 100];

/** A fire view with the first `burning` patches burning and, for the rest, `rest` (unburnt unless told). */
function view(place: (typeof FIRES)[number], burning: number, rest: number = PATCH.unburnt): FireView {
  const states = new Uint8Array(place.patches.length).fill(rest);
  states.fill(PATCH.burning, 0, burning);
  return { states, burning };
}

/** One fire alone: its place, and the camera at its middle. */
const WEST = FIRES[0];
const middle = (p: (typeof FIRES)[number]): Camera => [p.x, p.y, p.patches[0].z + 30];

interface Run {
  flames: number;
  smoke: number;
  flares: number;
  spray: number;
  wash: number;
  mostEmitters: number;
}

/** `seconds` of frames of `dt`, the totals of what each stream emitted and the most emitters one frame used. */
function run(
  effects: Effects,
  seconds: number,
  dt: number,
  fires: readonly FireView[],
  camera: Camera,
  waiting: ArrayLike<number> = NOBODY,
  each?: (frame: number, n: number) => void,
  air?: Air,
): Run {
  const total: Run = { flames: 0, smoke: 0, flares: 0, spray: 0, wash: 0, mostEmitters: 0 };
  const frames = Math.round(seconds / dt);
  for (let f = 0; f < frames; f++) {
    const n = effects.step(dt, fires, waiting, camera, air);
    total.wash += effects.counts.wash;
    total.flames += effects.counts.flames;
    total.smoke += effects.counts.smoke;
    total.flares += effects.counts.flares;
    total.spray += effects.counts.spray;
    total.mostEmitters = Math.max(total.mostEmitters, n);
    each?.(f, n);
  }
  return total;
}

const PEOPLE = rescuePeople(LEVELS);

describe('the rates', () => {
  it('are per game second: many small steps and a few large ones emit the same, within one a source', () => {
    const fires = FIRES.map((p) => view(p, 4));
    const camera = middle(WEST);
    const sources = { flames: 2 * 4, smoke: 4 };
    const at = (dt: number) => run(new Effects(FIRES, PEOPLE), 10, dt, fires, camera);
    const small = at(1 / 240);
    for (const dt of [1 / 60, 1 / 20, 1 / 2]) {
      const other = at(dt);
      expect(Math.abs(other.flames - small.flames), `flames at ${dt}`).toBeLessThanOrEqual(sources.flames);
      expect(Math.abs(other.smoke - small.smoke), `smoke at ${dt}`).toBeLessThanOrEqual(sources.smoke * 4);
    }
    // and it is the rate that sets how many: ten seconds of the core and the licks of four patches
    expect(small.flames).toBeGreaterThan(0.95 * 4 * (FLAMES.core.rate + FLAMES.licks.rate) * 10);
    expect(small.flames).toBeLessThan(1.05 * 4 * (FLAMES.core.rate + FLAMES.licks.rate) * 10);
  });

  it('emit nothing at a step of no time, as when the game is paused, and nothing moves for it', () => {
    const effects = new Effects(FIRES, PEOPLE);
    effects.pouring(true, WEST.x, WEST.y, 80, 50);
    const waiting = Uint8Array.of(1, 1, 1);
    const n = effects.step(0, [view(WEST, 10), view(FIRES[1], 10), view(FIRES[2], 10)], waiting, middle(WEST));
    expect(n).toBe(0);
    expect(effects.counts).toEqual({ flames: 0, smoke: 0, flares: 0, spray: 0, wash: 0 });
    // the counts of the last frame that moved are kept through the frames that do not, as a paused page draws many
    const moved = new Effects(FIRES, PEOPLE);
    moved.step(1 / 60, [view(WEST, 10)], NOBODY, middle(WEST));
    const kept = { ...moved.counts };
    expect(kept.flames + kept.smoke).toBeGreaterThan(0);
    expect(moved.step(0, [view(WEST, 10)], NOBODY, middle(WEST))).toBe(0);
    expect(moved.counts).toEqual(kept);
    // the pour was not used up by it: it pours when time passes
    const later = run(effects, 1, 1 / 60, [view(WEST, 10)], middle(WEST));
    expect(later.spray).toBeGreaterThan(0);
  });

  it('give a fire more smoke the more of it burns, up to a cap, and no more past it', () => {
    const smokeOf = (burning: number) =>
      run(new Effects(FIRES, PEOPLE), 20, 1 / 60, [view(WEST, burning)], middle(WEST)).smoke;
    const [one, three, cap, all] = [1, 3, SMOKE.cap, WEST.patches.length].map(smokeOf);
    expect(three).toBeGreaterThan(2.5 * one);
    expect(cap).toBeGreaterThan(2.5 * three);
    expect(all).toBeGreaterThan(0.95 * cap);
    expect(all).toBeLessThan(1.05 * cap);
    expect(cap).toBeGreaterThan(0.95 * SMOKE.perPatch * SMOKE.cap * 20);
    expect(cap).toBeLessThan(1.05 * SMOKE.perPatch * SMOKE.cap * 20);
  });
});

describe('the flames', () => {
  it('rise only from burning patches, and none from patches that are out or unburnt', () => {
    const effects = new Effects(FIRES, PEOPLE);
    const states = new Uint8Array(WEST.patches.length).fill(PATCH.out);
    states[2] = PATCH.burning;
    states[7] = PATCH.burning;
    states[11] = PATCH.unburnt;
    const seen = new Set<string>();
    run(effects, 3, 1 / 60, [{ states, burning: 2 }], middle(WEST), NOBODY, (_, n) => {
      for (let k = 0; k < n; k++) {
        const r = effects.records[k];
        // a flame adds light; the smoke and the rest are translucent
        if (r.alpha === 0) seen.add(`${r.position[0]},${r.position[1]}`);
      }
    });
    const patch = (k: number) => `${WEST.patches[k].x},${WEST.patches[k].y}`;
    expect([...seen].sort()).toEqual([patch(2), patch(7)].sort());
  });

  it('are emitted within their range of the camera, at the edge of it, and not past it', () => {
    const lone = view(WEST, 1);
    const p = WEST.patches[0];
    const flames = (distance: number) =>
      run(new Effects(FIRES, PEOPLE), 2, 1 / 60, [lone], [p.x + distance, p.y, p.z]).flames;
    expect(flames(FLAMES.range)).toBeGreaterThan(0);
    expect(flames(FLAMES.range + 0.01)).toBe(0);
    // the range is across the three dimensions: the same distance straight up
    const up = run(new Effects(FIRES, PEOPLE), 2, 1 / 60, [lone], [p.x, p.y, p.z + FLAMES.range + 0.01]).flames;
    expect(up).toBe(0);
  });

  it('have a range narrower than the smoke, so a fire seen from afar is smoke alone', () => {
    expect(FLAMES.range).toBeLessThan(SMOKE.range);
    const p = WEST.patches[0];
    const far = run(
      new Effects(FIRES, PEOPLE),
      2,
      1 / 60,
      [view(WEST, 1)],
      [p.x + (FLAMES.range + SMOKE.range) / 2, p.y, p.z],
    );
    expect(far.flames).toBe(0);
    expect(far.smoke).toBeGreaterThan(0);
  });
});

describe('the flames', () => {
  it('are short licks, a few metres up from the ground, whatever drag does to them in the renderer', () => {
    for (const look of [FLAMES.core, FLAMES.licks]) {
      const climb = (9.81 * Math.abs(look.gravity)) / 2.4;
      let [z, v] = [0, look.rise];
      const dt = 1 / 240;
      for (let t = 0; t < look.life - 1e-9; t += dt) {
        v = v * Math.exp(-2.4 * dt) - 9.81 * look.gravity * dt;
        z += v * dt;
      }
      expect(climb).toBeLessThan(6);
      expect(z).toBeGreaterThan(1.5);
      expect(z).toBeLessThan(5);
    }
  });
});

describe('the smoke', () => {
  it('is emitted within its range, at the edge of it, and not past it', () => {
    const p = WEST.patches[0];
    const smoke = (distance: number) =>
      run(new Effects(FIRES, PEOPLE), 5, 1 / 60, [view(WEST, 1)], [p.x + distance, p.y, p.z]).smoke;
    expect(smoke(SMOKE.range)).toBeGreaterThan(0);
    expect(smoke(SMOKE.range + 0.01)).toBe(0);
  });

  it('rises dark and fades to pale as it ages: one colour at the fire and a paler one for the top', () => {
    const effects = new Effects(FIRES, PEOPLE);
    let record: (typeof effects.records)[number] | undefined;
    run(effects, 2, 1 / 60, [view(WEST, 4)], middle(WEST), NOBODY, (_, n) => {
      for (let k = 0; k < n; k++)
        if (effects.records[k].alpha > 0 && !record)
          record = JSON.parse(JSON.stringify(effects.records[k])) as typeof record;
    });
    expect(record).toBeDefined();
    const [from, to] = [record!.colour, record!.fade!];
    expect(Math.max(...from)).toBeLessThan(Math.min(...to));
    // upward; with no wind it is born with nothing sideways, and the wind alone takes it off
    expect(record!.velocity[2]).toBeGreaterThan(0);
    expect(Math.hypot(record!.velocity[0], record!.velocity[1])).toBe(0);
  });

  it('rises at its steady climb, 9.81 × |gravity| / 2.4 metres a second, several of them, and no faster', () => {
    const steady = (9.81 * Math.abs(SMOKE.gravity)) / 2.4;
    expect(steady).toBeGreaterThanOrEqual(3);
    expect(steady).toBeLessThanOrEqual(7);
    // the renderer's update with no wind, the climb read between the third second and the fourth, when it has settled
    const effects = new Effects(FIRES, PEOPLE);
    let record: Emit | undefined;
    run(effects, 1, 1 / 60, [view(WEST, 4)], middle(WEST), NOBODY, (_, n) => {
      for (let k = 0; k < n; k++)
        if (effects.records[k].lifeSpread === SMOKE.lifeSpread && !record)
          record = JSON.parse(JSON.stringify(effects.records[k])) as Emit;
    });
    const rose = (seconds: number) => {
      let [z, v] = [0, record!.velocity[2]];
      const dt = 1 / 240;
      for (let t = 0; t < seconds - 1e-9; t += dt) {
        v = v * Math.exp(-2.4 * dt) - 9.81 * SMOKE.gravity * dt;
        z += v * dt;
      }
      return z;
    };
    expect(rose(4) - rose(3)).toBeCloseTo(steady, 1);
    // so at the end of its mean life it has climbed about as far as the column's own first stretch, and no wall of it hangs low
    expect(rose(SMOKE.life)).toBeGreaterThan(12);
    expect(rose(SMOKE.life)).toBeLessThan(30);
  });

  it('lives from 40% to 160% of five seconds, a wide spread, so that the top of the smoke is ragged', () => {
    expect(SMOKE.life).toBe(5);
    expect(SMOKE.lifeSpread).toBe(0.6);
    expect(longest(SMOKE)).toBe(8);
  });
});

describe('the flare', () => {
  it('rises only from a person waiting, and from none while they are winched or their level is going', () => {
    const person = PEOPLE[0];
    const at = (waiting: number[]) =>
      run(new Effects(FIRES, PEOPLE), 5, 1 / 60, [], [person.x, person.y, person.z], Uint8Array.from(waiting));
    // the camera is put over the first person, so only range could keep a flare out
    expect(at([1, 0, 0]).flares).toBeGreaterThan(0);
    expect(at([0, 0, 0]).flares).toBe(0);
    expect(at([0, 1, 1]).flares).toBe(0);
  });

  it('is told for each person by their level: waiting unless it is going or they are on the rope', () => {
    const people = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const out = new Uint8Array(3);
    expect(waitingFlares(people, null, null, out)).toBe(3);
    expect([...out]).toEqual([1, 1, 1]);
    expect(waitingFlares(people, 'b', null, out)).toBe(2);
    expect([...out]).toEqual([1, 0, 1]);
    expect(waitingFlares(people, null, 'c', out)).toBe(2);
    expect([...out]).toEqual([1, 1, 0]);
    // a level that is not about anyone takes no one away
    expect(waitingFlares(people, 'first-delivery', null, out)).toBe(3);
  });

  it('is counted for the test API as the flares that are lit, whether or not one is born this frame', () => {
    const effects = new Effects(FIRES, PEOPLE);
    effects.step(0, [], Uint8Array.of(1, 0, 1), FAR);
    expect(effects.flaring).toBe(2);
    effects.step(1 / 60, [], Uint8Array.of(0, 0, 0), FAR);
    expect(effects.flaring).toBe(0);
  });

  it('is cut off by the same range as the smoke', () => {
    const person = PEOPLE[0];
    const at = (d: number) =>
      run(new Effects(FIRES, PEOPLE), 5, 1 / 60, [], [person.x + d, person.y, person.z], Uint8Array.of(1, 0, 0)).flares;
    expect(at(FLARE.range - 1e-6)).toBeGreaterThan(0);
    expect(at(FLARE.range + 0.01)).toBe(0);
  });
});

describe('the spray', () => {
  /** The pour as the page tells it each frame it draws: on from the first step of the game's pour to the last, from the bucket where it is then. */
  const pourFor = (
    effects: Effects,
    seconds: number,
    dt: number,
    at: (t: number) => [number, number, number, number],
  ) => {
    const spray: Emit[] = [];
    const total = run(effects, seconds, dt, [], middle(WEST), NOBODY, (f, n) => {
      // each record of the frame, copied before the next frame overwrites them
      for (let k = 0; k < n; k++) spray.push(JSON.parse(JSON.stringify(effects.records[k])) as Emit);
      const t = (f + 1) * dt;
      const [x, y, z, floor] = at(t);
      effects.pouring(t < DROP.pour, x, y, z, floor);
    });
    return { total: total.spray, records: spray };
  };
  const still = () => [WEST.x, WEST.y, 80, 60] as [number, number, number, number];

  it('comes only while the pour is told, and for no longer', () => {
    const quiet = new Effects(FIRES, PEOPLE);
    expect(run(quiet, 2, 1 / 60, [view(WEST, 10)], middle(WEST)).spray).toBe(0);
    const effects = new Effects(FIRES, PEOPLE);
    effects.pouring(true, ...still());
    const { total } = pourFor(effects, 2, 1 / 60, still);
    // the pour's spray and its mist, a particle each at most of a frame's share
    expect(total).toBeGreaterThan(0.95 * (SPRAY.rate + MIST.rate) * DROP.pour - 2);
    expect(total).toBeLessThan(1.05 * (SPRAY.rate + MIST.rate) * DROP.pour + 2);
  });

  it('pours from the bucket’s bottom, wherever it is, and mists where it lands, over the ground there', () => {
    const effects = new Effects(FIRES, PEOPLE);
    effects.pouring(true, ...still());
    const wet = pourFor(effects, 0.2, 1 / 60, still).records;
    const spray = wet.filter((r) => r.gravity! > 0);
    expect(spray.length).toBeGreaterThan(0);
    for (const r of spray) {
      // born at the bucket, not on the ground, and falling
      expect(r.position).toEqual([WEST.x, WEST.y, 80]);
      expect(r.velocity[2]).toBeLessThan(0);
      expect(r.floor).toBe(60);
    }
    const mist = wet.filter((r) => r.gravity! < 0);
    expect(mist.length).toBeGreaterThan(0);
    for (const r of mist) expect(r.position[2]).toBeCloseTo(61, 6);
  });

  it('falls from as high as a drop is let go, 35 m over the ground, to the ground inside the shortest life', () => {
    // the renderer's own update on a falling particle: a sixth of the drag of smoke, the air's own gravity, and a death at the floor
    const DRAG = 2.4 * 0.15;
    const g = 9810 / MM_PER_UNIT;
    const dt = 1 / 240;
    const reach = (height: number): number => {
      let [z, v] = [height, -SPRAY.fall];
      let t = 0;
      while (z > 0 && t < 10) {
        v = v * Math.exp(-DRAG * dt) - g * SPRAY.gravity * dt;
        z += v * dt;
        t += dt;
      }
      return t;
    };
    for (const height of [2, 10, 20, 35]) {
      const effects = new Effects(FIRES, PEOPLE);
      effects.pouring(true, WEST.x, WEST.y, 60 + height, 60);
      const born = pourFor(effects, 0.1, 1 / 60, () => [WEST.x, WEST.y, 60 + height, 60]).records.find(
        (r) => r.gravity === SPRAY.gravity,
      )!;
      expect(born.position[2] - born.floor!, `${height} m`).toBe(height);
      expect(reach(height), `${height} m`).toBeLessThan(SPRAY.life * (1 - SPRAY.lifeSpread));
    }
  });

  it('trails along the pour: each frame’s spray is born where the bucket is then, with the helicopter going on', () => {
    const effects = new Effects(FIRES, PEOPLE);
    const along = (t: number): [number, number, number, number] => [WEST.x + 15 * t, WEST.y, 80, 60];
    effects.pouring(true, ...along(0));
    const spray = pourFor(effects, DROP.pour, 1 / 60, along).records.filter((r) => r.gravity === SPRAY.gravity);
    const xs = spray.map((r) => r.position[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.8 * 15 * DROP.pour);
    // and it is the one pour: a second told while it goes does not double it
    const twice = new Effects(FIRES, PEOPLE);
    twice.pouring(true, ...still());
    twice.pouring(true, ...still());
    const { total } = pourFor(twice, 2, 1 / 60, still);
    expect(total).toBeLessThan(1.05 * (SPRAY.rate + MIST.rate) * DROP.pour + 2);
  });

  it('pours the whole of a drop even when the frames are long', () => {
    const effects = new Effects(FIRES, PEOPLE);
    effects.pouring(true, ...still());
    const { total } = pourFor(effects, DROP.pour * 3, 1 / 2, still);
    // a frame of a half second is told in or out as a whole, so the pour is the frames it was told on
    expect(total).toBeGreaterThan(0.95 * (SPRAY.rate + MIST.rate) * 1 - 4);
    expect(total).toBeLessThan(1.05 * (SPRAY.rate + MIST.rate) * 1 + 4);
  });
});

describe('the rotor’s spray', () => {
  const { mastTop } = HELICOPTER.size;
  /** A helicopter whose hub is `above` metres over the water level `level`, and the level under it. */
  const over = (above: number, level = 30): Air => ({ x: 10, y: -20, z: level + above - mastTop, level });
  const wash = (air: Air, seconds = 2, dt = 1 / 60) =>
    run(new Effects(FIRES, PEOPLE), seconds, dt, [], FAR, NOBODY, undefined, air).wash;
  /** The most emitted in a second, by the rates: every ring emitter and every mist emitter, at the strength asked. */
  const full = ROTOR_SPRAY.ring.n * ROTOR_SPRAY.ring.rate + ROTOR_SPRAY.mist.n * ROTOR_SPRAY.mist.rate;

  it('is thrown up when the hub is 3 m over a lake, at the rates told, and at full strength from 4 m down', () => {
    const three = wash(over(3));
    expect(three).toBeGreaterThan(0.95 * full * 2 - 20);
    expect(three).toBeLessThan(1.05 * full * 2 + 20);
    // full from 4 m down: no more at the water's face than at 4 m, and as much at 4 as at 3
    expect(wash(over(4))).toBeGreaterThan(0.95 * three);
    expect(wash(over(0))).toBeLessThan(1.05 * three);
  });

  it('thins as the hub rises, to half at 10 m, and is none at 16.1 m and over', () => {
    const half = wash(over(10));
    expect(half).toBeGreaterThan(0.45 * full * 2 - 20);
    expect(half).toBeLessThan(0.55 * full * 2 + 20);
    expect(wash(over(15.9))).toBeGreaterThan(0);
    expect(wash(over(ROTOR_SPRAY.reach + 0.1))).toBe(0);
    expect(wash(over(60))).toBe(0);
  });

  it('is none over a river or over land, which have no open water, whatever the height', () => {
    expect(wash({ x: 10, y: -20, z: 31, level: NO_WATER })).toBe(0);
    expect(wash({ x: 10, y: -20, z: 0, level: NO_WATER })).toBe(0);
  });

  it('is none at a step of no time, and leaves the count of the last frame that moved as it was', () => {
    const effects = new Effects(FIRES, PEOPLE);
    expect(effects.step(0, [], NOBODY, FAR, over(3))).toBe(0);
    expect(effects.counts.wash).toBe(0);
    effects.step(1 / 60, [], NOBODY, FAR, over(3));
    const kept = effects.counts.wash;
    expect(kept).toBeGreaterThan(0);
    expect(effects.step(0, [], NOBODY, FAR, over(3))).toBe(0);
    expect(effects.counts.wash).toBe(kept);
  });

  it('is by game seconds: many small steps and a few large ones emit the same, within a particle an emitter', () => {
    const small = wash(over(3), 5, 1 / 240);
    for (const dt of [1 / 60, 1 / 20, 1 / 5]) {
      expect(Math.abs(wash(over(3), 5, dt) - small), `at ${dt}`).toBeLessThanOrEqual(
        ROTOR_SPRAY.ring.n + ROTOR_SPRAY.mist.n,
      );
    }
  });

  it('is a ring: the emitters round a circle about the point under the hub, at the water, turned by the golden angle each frame', () => {
    const effects = new Effects(FIRES, PEOPLE);
    const air = over(3);
    const seen: Emit[][] = [];
    run(
      effects,
      3 / 60,
      1 / 60,
      [],
      FAR,
      NOBODY,
      (_, n) => {
        seen.push(Array.from({ length: n }, (_, k) => JSON.parse(JSON.stringify(effects.records[k])) as Emit));
      },
      air,
    );
    const ring = seen.map((frame) => frame.filter((r) => r.gravity === ROTOR_SPRAY.ring.gravity));
    expect(ring.every((frame) => frame.length > 0)).toBe(true);
    for (const frame of ring)
      for (const r of frame) {
        // a circle of its radius about the hub's foot, thrown out from the middle and up, over the water
        expect(Math.hypot(r.position[0] - air.x, r.position[1] - air.y)).toBeCloseTo(ROTOR_SPRAY.ring.radius, 6);
        expect(r.position[2]).toBeCloseTo(air.level + ROTOR_SPRAY.over, 6);
        expect(Math.hypot(r.velocity[0], r.velocity[1])).toBeCloseTo(ROTOR_SPRAY.ring.out, 6);
        expect(r.velocity[2]).toBeCloseTo(ROTOR_SPRAY.ring.up, 6);
      }
    // the first emitter of each frame is at the angle of the frame before it, turned by the golden angle
    const angle = (r: Emit) => Math.atan2(r.position[1] - air.y, r.position[0] - air.x);
    const turn = (a: Emit, b: Emit) => (((angle(b) - angle(a)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const [first, second] = [ring[0][0], ring[1][0]];
    // the same emitter may not fire in two frames, so the turn is read between any two, modulo the spacing of twelve
    const spacing = (2 * Math.PI) / ROTOR_SPRAY.ring.n;
    const off = (turn(first, second) - ROTOR_SPRAY.turn + 10 * Math.PI) % spacing;
    expect(Math.min(off, spacing - off)).toBeLessThan(1e-4);
  });

  it('is the same every time: the same frames give the same records', () => {
    const seen = () => {
      const effects = new Effects(FIRES, PEOPLE);
      const out: string[] = [];
      run(
        effects,
        1,
        1 / 60,
        [],
        FAR,
        NOBODY,
        (_, n) => {
          for (let k = 0; k < n; k++) out.push(JSON.stringify(effects.records[k]));
        },
        over(5),
      );
      return out;
    };
    const [a, b] = [seen(), seen()];
    expect(a.length).toBeGreaterThan(100);
    expect(a).toEqual(b);
  });
});

describe('the budget', () => {
  /**
   * The worst the island can ask of the pool at once, as the model allows it: the going fire with every patch burning, the
   * other two at their start (only the going fire spreads past `lit`, which `checkFires` holds), all three people waiting
   * and either a drop pouring or the rotor's spray at full: the two cannot happen together, since a drop falls only
   * over a fire, which burns on land, and the spray is only over open water, so the larger of the two is taken. The pool is
   * a ring, so what must fit is everything emitted over the longest life of any stream, not what is alive at once: a
   * particle is lost when the ring comes round to its slot again.
   */
  const patches = FIRES[0].patches.length;
  const lit = FIRES[0].lit;
  const slack = 0.05;
  const longestLife =
    Math.max(
      longest(FLAMES.core),
      longest(FLAMES.licks),
      longest(SMOKE),
      longest(FLARE),
      longest(SPRAY),
      longest(MIST),
      longest(ROTOR_SPRAY.ring),
      longest(ROTOR_SPRAY.mist),
    ) + slack;
  const flames = patches * (FLAMES.core.rate + FLAMES.licks.rate);
  const smokeOf = (burning: number) => SMOKE.perPatch * Math.min(burning, SMOKE.cap);
  const smoke = smokeOf(patches) + 2 * smokeOf(lit);
  const flares = 3 * FLARE.rate;
  const pour = (SPRAY.rate + MIST.rate) * DROP.pour;
  const sprayRate = ROTOR_SPRAY.ring.n * ROTOR_SPRAY.ring.rate + ROTOR_SPRAY.mist.n * ROTOR_SPRAY.mist.rate;
  /** What the fires, the flares and the one thing that is not the other, over the longest life. */
  const windowOf = (extra: 'a drop' | 'the spray') =>
    (flames + smoke + flares + (extra === 'the spray' ? sprayRate : 0)) * longestLife + (extra === 'a drop' ? pour : 0);
  const window = Math.max(windowOf('a drop'), windowOf('the spray'));

  it('has the pool and the renderer’s emitters said once', () => {
    expect(PARTICLES).toEqual({ capacity: 32768, emitters: 128 });
  });

  it('keeps everything emitted over the longest life within 90% of the pool, with the flames of one fire in range at a time', () => {
    // a camera cannot be within the flames' range of two fires: they are further apart than twice of it
    for (let a = 0; a < FIRES.length; a++)
      for (let b = a + 1; b < FIRES.length; b++)
        expect(Math.hypot(FIRES[a].x - FIRES[b].x, FIRES[a].y - FIRES[b].y)).toBeGreaterThan(2 * FLAMES.range);
    expect(window).toBeLessThanOrEqual(0.9 * PARTICLES.capacity);
    // a pour is within a life of each stream, so what it adds is all of it
    expect(DROP.pour).toBeLessThanOrEqual(Math.min(longest(SPRAY), longest(MIST)));
    // the spray is the larger of the two, so what the pool is held to is the spray's
    expect(window).toBe(windowOf('the spray'));
  });

  it('has the drop and the spray apart: a fire burns on land, and the spray is only over open water', () => {
    // a burning patch is dry land, by the fires' own pins; the water at a patch is none
    const island = theIsland();
    const water = openWaterOf(island);
    for (const fire of FIRES)
      for (const patch of fire.patches) expect(water.levelAt(patch.x, patch.y), `${fire.id}`).toBe(NO_WATER);
  });

  for (const extra of ['a drop', 'the spray'] as const) {
    it(`holds when played with ${extra}, by the renderer’s own rule for the live run of its ring, and the emitters in a frame`, () => {
      for (const dt of [1 / 60, 1 / 30, 1 / 20]) {
        const effects = new Effects(FIRES, PEOPLE);
        const fires = [view(FIRES[0], patches), view(FIRES[1], FIRES[1].lit), view(FIRES[2], FIRES[2].lit)];
        // the camera over the going fire, which is within the smoke range of the others
        const camera = middle(FIRES[0]);
        // the helicopter at the water's face, the spray full, wherever the camera is
        const air: Air = { x: 0, y: 0, z: 0, level: 0 };
        // the renderer keeps every burst with the moment its last particle can have died, and the live run of the ring is
        // all that was emitted since the oldest burst not yet dead: this is that rule
        const bursts: { start: number; until: number }[] = [];
        let emitted = 0;
        let time = 0;
        let most = 0;
        let emitters = 0;
        const frames = Math.round(40 / dt);
        for (let f = 0; f < frames; f++) {
          if (extra === 'a drop')
            effects.pouring(
              f >= Math.round(15 / dt) && f < Math.round((15 + DROP.pour) / dt),
              FIRES[0].x,
              FIRES[0].y,
              80,
              60,
            );
          const n = effects.step(dt, fires, Uint8Array.of(1, 1, 1), camera, extra === 'the spray' ? air : undefined);
          emitters = Math.max(emitters, n);
          for (let k = 0; k < n; k++) {
            const r = effects.records[k];
            bursts.push({ start: emitted, until: time + r.life * (1 + (r.lifeSpread ?? 0)) + slack });
            emitted += r.count;
          }
          time += dt;
          while (bursts.length && bursts[0].until < time) bursts.shift();
          const run = bursts.length ? emitted - bursts[0].start : 0;
          if (time > 8) most = Math.max(most, run);
        }
        const label = `${extra} at ${dt}: live run ${most} of ${PARTICLES.capacity}, emitters ${emitters}`;
        expect(most, label).toBeLessThanOrEqual(0.9 * PARTICLES.capacity);
        // the run reaches most of what the model says, so the check is looking at the worst case and not at nothing
        expect(most, label).toBeGreaterThan(0.6 * windowOf(extra));
        // a frame's emitters, with the spray's twenty on top of whatever else, within the renderer's limit: those of the
        // spray's run have them already, and those of a drop's, which has none, are given them
        const sprays = extra === 'the spray' ? 0 : ROTOR_SPRAY.ring.n + ROTOR_SPRAY.mist.n;
        expect(emitters + sprays, label).toBeLessThanOrEqual(PARTICLES.emitters);
      }
    });
  }
});

describe('making nothing', () => {
  it('hands out the same records every frame, and the same list of them', () => {
    const effects = new Effects(FIRES, PEOPLE);
    const fires = [view(FIRES[0], 10), view(FIRES[1], 10), view(FIRES[2], 10)];
    const list = effects.records;
    const first = [...effects.records];
    const positions = first.map((r) => r.position);
    const colours = first.map((r) => r.colour);
    effects.pouring(true, WEST.x, WEST.y, 80, 60);
    run(effects, 3, 1 / 60, fires, middle(WEST), Uint8Array.of(1, 1, 1));
    expect(effects.records).toBe(list);
    expect(effects.records).toHaveLength(first.length);
    effects.records.forEach((r, k) => {
      expect(r).toBe(first[k]);
      expect(r.position).toBe(positions[k]);
      expect(r.colour).toBe(colours[k]);
    });
  });

  it('has room for every source there can be in a frame, so what the renderer refuses is counted by the page', () => {
    const effects = new Effects(FIRES, PEOPLE);
    const sources = FIRES.reduce((n, f) => n + 3 * f.patches.length, 0) + PEOPLE.length + 8;
    expect(effects.records.length).toBeGreaterThanOrEqual(sources);
  });

  it('is the same every time: the same frames give the same records, with no chance in them', () => {
    const seen = () => {
      const effects = new Effects(FIRES, PEOPLE);
      const fires = [view(FIRES[0], 12), view(FIRES[1], 10), view(FIRES[2], 10)];
      const out: string[] = [];
      effects.pouring(true, WEST.x, WEST.y, 80, 60);
      run(effects, 2, 1 / 60, fires, middle(WEST), Uint8Array.of(1, 1, 1), (_, n) => {
        for (let k = 0; k < n; k++) out.push(JSON.stringify(effects.records[k]));
      });
      return out;
    };
    const [a, b] = [seen(), seen()];
    expect(a.length).toBeGreaterThan(100);
    expect(a).toEqual(b);
  });
});

describe('the light on it', () => {
  const NIGHT = { air: [0.1, 0.12, 0.16] as [number, number, number], dark: 1 };
  const DAY = { air: [1, 1, 1] as [number, number, number], dark: 0 };
  /** Everything a second of a fire, a flare, a pour and a rotor over water emits, each with its colours, copied. */
  const all = (light?: typeof NIGHT) => {
    const effects = new Effects(FIRES, PEOPLE);
    effects.pouring(true, 0, 0, 30, 0);
    const [p] = PEOPLE;
    const out: { colour: number[]; fade?: number[]; look: string }[] = [];
    for (const camera of [middle(WEST), [p.x, p.y, p.z] as [number, number, number]])
      for (let f = 0; f < 60; f++) {
        const n = effects.step(
          1 / 60,
          [view(WEST, 10)],
          PEOPLE.map(() => 1),
          camera,
          { x: 0, y: 0, z: 1, level: 0 },
          undefined,
          light,
        );
        for (const r of effects.records.slice(0, n)) {
          const look =
            r.size === FLAMES.core.size || r.size === FLAMES.licks.size
              ? 'flame'
              : r.size === SMOKE.size
                ? 'smoke'
                : r.size === FLARE.size
                  ? 'flare'
                  : 'water';
          out.push({ colour: [...r.colour], fade: r.fade && [...r.fade], look });
        }
      }
    return out;
  };

  it('is the whole of it by day, and what it was before there was a night', () => {
    expect(all(DAY)).toEqual(all());
  });

  it('dims the smoke and the water with the air by night, and leaves the flames and the flare their own light', () => {
    const [day, night] = [all(DAY), all(NIGHT)];
    expect(night).toHaveLength(day.length);
    for (const look of ['flame', 'smoke', 'flare', 'water'])
      expect(
        day.some((r) => r.look === look),
        look,
      ).toBe(true);
    day.forEach((d, k) => {
      const n = night[k];
      if (d.look === 'flame') expect(n.colour).toEqual(d.colour);
      if (d.look === 'water') n.colour.forEach((v, c) => expect(v).toBeCloseTo(d.colour[c] * NIGHT.air[c], 6));
      if (d.look === 'smoke') {
        // red at the foot, where the fire lights it, and gone dark by the time it is old
        expect(n.colour[0]).toBeGreaterThan(2 * n.colour[2]);
        n.fade!.forEach((v, c) => expect(v).toBeCloseTo(d.fade![c] * NIGHT.air[c], 6));
      }
      if (d.look === 'flare') expect(n.colour[0]).toBeGreaterThan(0.6 * d.colour[0]);
    });
  });
});

describe('the wash', () => {
  const effects = new Effects(FIRES, PEOPLE);
  const heli = (rotorSpeed: number, thrust = 1) => ({ x: 10, y: -20, z: 40, rotorSpeed, thrust });

  it('is none while the rotor is idling, and the rotor’s air at its hub when it turns', () => {
    expect(effects.wash(heli(HELICOPTER.rotorIdle))).toEqual([]);
    expect(effects.wash(heli(HELICOPTER.rotorFull, 0)), 'nor by one that turns and pulls nothing').toEqual([]);
    const [wash] = effects.wash(heli(HELICOPTER.rotorFull));
    expect(wash.position).toEqual([10, -20, 40 + HELICOPTER.size.mastTop]);
    expect(wash.radius).toBe(HELICOPTER.size.rotorRadius);
    expect(wash.speed).toBeCloseTo(WASH.speed, 6);
    expect(wash.reach).toBe(DOWNWASH.depth);
  });

  it('blows harder as the rotor turns faster, as the trees feel it, and is one record written in place', () => {
    const a = effects.wash(heli(HELICOPTER.rotorFull));
    const half = effects.wash(heli(0.7 * HELICOPTER.rotorFull))[0].speed;
    const b = effects.wash(heli(HELICOPTER.rotorFull));
    expect(half).toBeLessThan(WASH.speed);
    expect(effects.wash(heli(HELICOPTER.rotorFull, 0.5))[0].speed).toBeCloseTo(WASH.speed / 2, 6);
    effects.wash(heli(HELICOPTER.rotorFull));
    expect(half).toBeGreaterThan(0);
    expect(b[0]).toBe(a[0]);
    expect(b).toBe(a);
  });
});

describe('the wind on the smoke', () => {
  const T = 33;
  const wind = particleWindAt(T, { x: 0, y: 0 });

  /** The first record of a stream that has `alpha`, the way `Effects` made it, copied. */
  function born(kind: 'smoke' | 'flare', w = wind): (typeof Effects.prototype.records)[number] {
    const effects = new Effects(FIRES, PEOPLE);
    const person = PEOPLE[0];
    const camera: Camera = kind === 'smoke' ? middle(WEST) : [person.x, person.y, person.z];
    const fires = kind === 'smoke' ? [view(WEST, 4)] : [];
    const waiting = kind === 'smoke' ? NOBODY : Uint8Array.of(1, 0, 0);
    for (let f = 0; f < 120; f++) {
      const n = effects.step(1 / 60, fires, waiting, camera, undefined, w);
      for (let k = 0; k < n; k++) {
        const r = effects.records[k];
        if (r.alpha > 0.5 && r.lifeSpread === (kind === 'smoke' ? SMOKE : FLARE).lifeSpread)
          return JSON.parse(JSON.stringify(r)) as (typeof effects.records)[number];
      }
    }
    throw new Error(`no ${kind} was born`);
  }

  /**
   * Where a particle of a stream is `seconds` after its birth, stepped by the renderer's own update, which is its drag
   * on a floating particle, a pull of its velocity toward the air at the rate `washFollow` says, and its gravity: the
   * numbers are `particles.ts`'s, and the gravity is the earth's in the units `MM_PER_UNIT` makes of a millimetre.
   */
  function ride(record: ReturnType<typeof born>, look: { gravity: number }, seconds: number, w = wind) {
    const DRAG = 2.4;
    const dt = 1 / 60;
    const drag = DRAG + (DRAG * 0.15 - DRAG) * Math.min(1, Math.max(0, look.gravity));
    const g = 9810 / MM_PER_UNIT;
    const [x0, y0, z0] = record.position;
    let [x, y, z] = [x0, y0, z0];
    let [vx, vy, vz] = record.velocity;
    const follow = washFollow(look.gravity);
    for (let t = 0; t < seconds - 1e-9; t += dt) {
      const k = Math.exp(-drag * dt);
      vx *= k;
      vy *= k;
      vz *= k;
      vx += w.x * follow * (1 - k);
      vy += w.y * follow * (1 - k);
      vz -= g * look.gravity * dt;
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;
    }
    return { x: x - x0, y: y - y0, z: z - z0 };
  }

  /** How far it has been carried along the wind, how far the wind would have carried it in the time, and how high it has risen. */
  function carried(look: typeof SMOKE | typeof FLARE, kind: 'smoke' | 'flare', seconds: number) {
    const d = ride(born(kind), look, seconds);
    const speed = Math.hypot(wind.x, wind.y);
    return { along: (d.x * wind.x + d.y * wind.y) / speed, wind: speed * seconds, rise: d.z };
  }

  it('hands the renderer the island’s wind as it is, in metres a second, at a unit that is a metre', () => {
    // a unit is 1,000 mm, so the renderer's gravity is the earth's 9.81 and its speeds are metres a second
    expect(MM_PER_UNIT).toBe(1000);
    const metres = windAt(T, { x: 0, y: 0 });
    expect(wind.x).toBe(metres.x);
    expect(wind.y).toBe(metres.y);
    const out = { x: 0, y: 0 };
    expect(particleWindAt(T, out)).toBe(out);
    // and nothing scales it: the factor that once did, for a unit of 100 mm, is gone
    expect('WIND_SCALE' in effectsModule).toBe(false);
  });

  it('is born with the wind: the smoke and the flare move at the speed the renderer’s drag will settle them to', () => {
    for (const [kind, look] of [
      ['smoke', SMOKE],
      ['flare', FLARE],
    ] as const) {
      const [calm, blown] = [born(kind, { x: 0, y: 0 }), born(kind)];
      const follow = washFollow(look.gravity);
      expect(blown.velocity[0] - calm.velocity[0], kind).toBeCloseTo(wind.x * follow, 6);
      expect(blown.velocity[1] - calm.velocity[1], kind).toBeCloseTo(wind.y * follow, 6);
      expect(blown.velocity[2], kind).toBe(calm.velocity[2]);
    }
    // the same wind at the same time is the same smoke, and nothing is handed in by default
    expect(born('smoke').velocity).toEqual(born('smoke').velocity);
  });

  it('carries the smoke downwind: at five seconds old at least half of what the wind would carry it', () => {
    const c = carried(SMOKE, 'smoke', 5);
    expect(c.along).toBeGreaterThan(0.5 * c.wind);
  });

  it('carries the flare’s smoke downwind: at five seconds old at least half of what the wind would carry it', () => {
    const c = carried(FLARE, 'flare', 5);
    expect(c.along).toBeGreaterThan(0.5 * c.wind);
  });

  it('makes the flare a short plume leaning over in the wind: at five seconds old it has gone further along than up, and not climbed far', () => {
    // a metre a second of wind carries it a metre a second, since the unit is a metre; the plume climbs a few, so it lies over
    const c = carried(FLARE, 'flare', 5);
    expect(c.along / c.rise).toBeGreaterThan(1);
    expect(c.rise).toBeLessThan(15);
    expect(c.rise).toBeGreaterThan(5);
  });

  it('leans the same whichever way the wind turns, and not at all in none', () => {
    const none = ride(born('flare', { x: 0, y: 0 }), FLARE, 5, { x: 0, y: 0 });
    expect(Math.hypot(none.x, none.y)).toBeLessThan(FLARE.velocity[0] * 2);
    const [a, b] = [particleWindAt(0, { x: 0, y: 0 }), particleWindAt(180, { x: 0, y: 0 })];
    const [la, lb] = [ride(born('flare', a), FLARE, 5, a), ride(born('flare', b), FLARE, 5, b)];
    expect(Math.hypot(la.x, la.y)).toBeGreaterThan(Math.hypot(none.x, none.y));
    // half a turn on, the other way: the two leans are opposed
    expect(la.x * lb.x + la.y * lb.y).toBeLessThan(0);
  });
});
