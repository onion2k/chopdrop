import { describe, expect, it } from 'vitest';
import { COLLECTIBLES } from '../src/arena';
import { Game } from '../src/game';
import {
  HELICOPTER,
  HOVER_LIFT,
  HOVER_OVER_WATER,
  Helicopter,
  IDLE,
  type Controls,
  type Ground,
} from '../src/helicopter';
import { placeFrame } from '../src/matrix';
import { skids } from '../src/heli-mesh';
import { RING, type Ring } from '../src/mission';
import { seeded } from '../src/random';
import { Solids, type Block } from '../src/solids';
import { NO_WATER } from '../src/water';
import { DT, flatGround, landscape, waterSpots } from './helpers';

const H = HELICOPTER;
const TURN = Math.PI * 2;

/** Level at the sea, which is what most of these are flown over: the island's slopes come after. */
const FLAT = flatGround();

/** The same with its edge a kilometre off, for what takes room: a turn at speed, or a stop from it. */
const WIDE: Ground = { ...FLAT, bounds: { minX: -1000, minY: -1000, maxX: 1000, maxY: 1000 } };

/** A helicopter in the air, at the middle of the ground unless told, facing +x so a flight has room. */
function airborne(x = 0, y = 0, z = 10, yaw = 0) {
  const h = new Helicopter(FLAT);
  h.place(x, y, z, yaw);
  return h;
}

/** A helicopter flown up to `speed` along +x, with all the room it wants, so that it has the tilt that goes with it. */
function atSpeed(speed: number, z = 40) {
  const h = new Helicopter(WIDE);
  h.place(0, 0, z, 0);
  const seconds = until(h, level(1, 0), (h) => h.speed >= speed);
  expect(seconds, `up to ${speed}`).toBeLessThan(10);
  return h;
}

/** Flown so until `done`, or for a minute; the seconds it took. */
function until(h: Helicopter, controls: Controls, done: (h: Helicopter) => boolean, each?: (h: Helicopter) => void) {
  let frames = 0;
  for (; frames < 3600 && !done(h); frames++) {
    h.step(DT, controls);
    each?.(h);
  }
  return frames * DT;
}

/** How far it slips: the angle between the way it is going and the way it faces, in degrees. */
function slipOf(h: Helicopter) {
  const along = h.vx * Math.cos(h.yaw) + h.vy * Math.sin(h.yaw);
  const across = -h.vx * Math.sin(h.yaw) + h.vy * Math.cos(h.yaw);
  return (Math.abs(Math.atan2(across, along)) * 180) / Math.PI;
}

/**
 * The stick held level, at the lift that holds the height, for the tests that fly to try something else (the speed,
 * a turn, an edge) and want it plain that the height is held.
 */
const level = (forward: number, turn: number): Controls => ({ forward, turn, lift: HOVER_LIFT });

/** Brought down by the lift held down until it lands: how long that took, and how fast it was going as the skids touched. */
function comeDown(h: Helicopter) {
  const seconds = until(h, { forward: 0, turn: 0, lift: -1 }, (h) => h.landed);
  return { seconds, speed: h.touchDown };
}

/** Fly `seconds` of the stick as given, calling `each` after every frame. */
function fly(h: Helicopter, controls: Controls, seconds: number, each?: (h: Helicopter) => void) {
  const frames = Math.round(seconds / DT);
  for (let f = 0; f < frames; f++) {
    h.step(DT, controls);
    each?.(h);
  }
}

describe('the helicopter at rest', () => {
  it('starts landed at the start, facing north, its rotor idling', () => {
    const h = new Helicopter(FLAT);
    expect(h.x).toBe(0);
    expect(h.y).toBe(-18);
    expect(h.z).toBe(0);
    expect(h.yaw).toBeCloseTo(Math.PI / 2, 12);
    expect(h.landed).toBe(true);
    expect(h.floor).toBe(0);
    expect(h.rotorSpeed).toBe(H.rotorIdle);
    expect(h.thrust).toBe(0);
  });

  it('starts landed at the start it is given, on the ground there and not at the sea', () => {
    const h = new Helicopter(
      landscape(() => 40),
      { x: 12, y: -30, yaw: 1 },
    );
    expect([h.x, h.y, h.yaw]).toEqual([12, -30, 1]);
    expect([h.z, h.floor]).toEqual([40, 40]);
    expect(h.landed).toBe(true);
    expect(h.height).toBe(0);
  });

  it('stays put on the ground with nothing asked', () => {
    const h = new Helicopter(FLAT);
    fly(h, IDLE, 2);
    expect([h.x, h.y, h.z, h.vx, h.vy, h.vz]).toEqual([0, -18, 0, 0, 0, 0]);
  });
});

describe('climbing and landing', () => {
  const up: Controls = { forward: 0, turn: 0, lift: 1 };
  const down: Controls = { forward: 0, turn: 0, lift: -1 };

  it('climbs at the climb speed with lift held, and no faster', () => {
    const h = new Helicopter(FLAT);
    fly(h, up, 3, (h) => expect(h.vz).toBeLessThanOrEqual(H.climbSpeed));
    expect(h.vz).toBeGreaterThan(H.climbSpeed * 0.99);
    expect(h.landed).toBe(false);
  });

  it('reaches the ceiling exactly, and stops there however long lift is held', () => {
    const h = new Helicopter(FLAT);
    fly(h, up, 24, (h) => expect(h.z).toBeLessThanOrEqual(H.ceiling));
    expect(h.z).toBe(H.ceiling);
    expect(h.vz).toBe(0);
  });

  it('holds its height with nothing held, to the centimetre, over five seconds', () => {
    const h = airborne(0, 0, 30);
    fly(h, IDLE, 5, (h) => {
      expect(Math.abs(h.z - 30)).toBeLessThan(0.01);
      expect(h.vz).toBe(0);
    });
    expect(h.landed).toBe(false);
  });

  it('holds its height at the ceiling with nothing held, and does not drift off the world on the sea', () => {
    const h = new Helicopter(FLAT);
    fly(h, up, 24);
    expect(h.z).toBe(H.ceiling);
    fly(h, IDLE, 3);
    expect(h.z).toBe(H.ceiling);
  });

  it('lands from thirty metres by Shift in three to four seconds', () => {
    const h = airborne(0, 0, 30);
    const { seconds } = comeDown(h);
    expect(h.landed).toBe(true);
    expect(seconds).toBeGreaterThan(3);
    expect(seconds).toBeLessThan(4);
  });

  it('touches down at the landing speed and no faster, from any height, and does not hang over the ground', () => {
    for (const z of [0.5, 3, 5, 12, 30, 100]) {
      const { speed, seconds } = comeDown(airborne(0, 0, z));
      expect(speed, `from ${z}`).toBeLessThanOrEqual(H.landSpeed * 1.2);
      expect(speed, `from ${z}`).toBeGreaterThan(H.landSpeed * 0.7);
      expect(seconds, `from ${z}`).toBeLessThan(1.5 + z / (0.75 * H.climbSpeed));
    }
  });

  it('touches as softly let down gently, as a lever or a trigger does, as with the lift held right down', () => {
    for (const lift of [-0.1, -0.2, -0.3, -0.4, -0.5, -0.8, -1])
      for (const z of [0.3, 0.75, 1, 1.76, 3, 5, 10, 30]) {
        const h = airborne(0, 0, z);
        until(h, { forward: 0, turn: 0, lift }, (h) => h.landed);
        expect(h.landed).toBe(true);
        expect(h.touchDown, `lift ${lift} from ${z}`).toBeLessThanOrEqual(H.landSpeed * 1.2);
      }
  });

  it('comes down at the climb speed, and is cushioned over the last of the way: slower the lower it is', () => {
    const h = airborne(0, 0, 100);
    let fastest = 0;
    let last = Infinity;
    until(
      h,
      down,
      (h) => h.landed,
      (h) => {
        fastest = Math.min(fastest, h.vz);
        if (h.landed || h.height > 6) return;
        expect(-h.vz, `at ${h.height.toFixed(2)}`).toBeLessThan(last);
        last = -h.vz;
      },
    );
    expect(fastest).toBeGreaterThanOrEqual(-H.climbSpeed);
    expect(fastest).toBeLessThan(-0.99 * H.climbSpeed);
    // half a metre up it is already nearly down to a walk
    const low = airborne(0, 0, 100);
    until(low, down, (h) => h.height < 0.5);
    expect(-low.vz).toBeLessThan(4);
  });

  it('has the climb in hand to brake at the cushion', () => {
    expect(H.cushion).toBeLessThan(H.climbAccel);
  });

  it('is not slowed when a gentler descent is asked for than the cushion would hold it to', () => {
    const h = airborne(0, 0, 4);
    fly(h, { forward: 0, turn: 0, lift: -0.1 }, 1.2);
    expect(h.vz).toBeCloseTo(-0.1 * H.climbSpeed, 1);
  });

  it('is cushioned at the floor over a hill and not at the sea', () => {
    const h = new Helicopter(landscape(() => 40));
    h.place(0, 0, 60, 0);
    const { speed } = comeDown(h);
    expect(h.z).toBe(40);
    expect(speed).toBeLessThanOrEqual(H.landSpeed * 1.2);
  });

  it('let go mid-climb, rises a few metres more as it stops, and never sinks back, then holds exactly', () => {
    const h = new Helicopter(FLAT);
    fly(h, up, 4);
    const z = h.z;
    let last = z;
    fly(h, IDLE, 4, (h) => {
      expect(h.z).toBeGreaterThan(last - 0.001);
      last = h.z;
    });
    expect(h.z - z).toBeGreaterThan(2);
    expect(h.z - z).toBeLessThan(7);
    expect(h.vz).toBe(0);
  });

  it('holds its height exactly at the hover lift, which is the middle of the line', () => {
    expect(HOVER_LIFT).toBe(0);
    const h = airborne(0, 0, 30);
    fly(h, level(0, 0), 5, (h) => {
      expect(h.z).toBe(30);
      expect(h.vz).toBe(0);
    });
    // settled at each lift, it climbs or comes down as one straight line says, with no step anywhere in it
    for (const lift of [1, 0.75, 0.5, 0.25, 1e-6, 0, -1e-6, -0.25, -0.5, -1]) {
      const at = airborne(0, 0, 150);
      fly(at, { forward: 0, turn: 0, lift }, 4);
      expect(at.vz, `lift ${lift}`).toBeCloseTo(lift * H.climbSpeed, 2);
    }
  });

  it('lands with lift down, and stays on the ground', () => {
    const h = airborne(0, 0, 12);
    comeDown(h);
    expect(h.z).toBe(0);
    expect(h.vz).toBe(0);
    expect(h.landed).toBe(true);
    fly(h, down, 1, (h) => {
      expect(h.vz).toBe(0);
      expect(h.landed).toBe(true);
    });
  });

  it('clamps a stick pushed past its range', () => {
    const h = new Helicopter(FLAT);
    fly(h, { forward: 9, turn: -9, lift: 9 }, 2, (h) => {
      expect(h.vz).toBeLessThanOrEqual(H.climbSpeed + 1e-9);
      expect(h.speed).toBeLessThanOrEqual(H.maxSpeed + 1e-9);
      expect(Math.abs(h.yawRate)).toBeLessThanOrEqual(H.turnRate + 1e-9);
    });
  });
});

describe('lifting off', () => {
  const up: Controls = { forward: 0, turn: 0, lift: 1 };

  it('waits for the rotor to pull before the skids leave the ground, and not for long', () => {
    const h = new Helicopter(FLAT);
    const seconds = until(
      h,
      up,
      (h) => !h.landed,
      (h) => {
        if (h.landed) expect([h.z, h.vz]).toEqual([0, 0]);
      },
    );
    expect(seconds).toBeGreaterThan(0.2);
    expect(seconds).toBeLessThan(0.45);
    expect(h.thrust).toBeGreaterThanOrEqual(H.liftOff);
  });

  it('goes up at once with the rotor still pulling from having just come down', () => {
    const h = airborne(0, 0, 12);
    h.thrust = 1;
    comeDown(h);
    expect(until(h, up, (h) => !h.landed)).toBeLessThan(0.05);
  });

  it('is a share of its pull, nothing at rest and all of it in the air, and dies away when it is landed and let be', () => {
    const h = new Helicopter(FLAT);
    const within = (h: Helicopter) => {
      expect(h.thrust).toBeGreaterThanOrEqual(0);
      expect(h.thrust).toBeLessThanOrEqual(1);
    };
    fly(h, IDLE, 1, within);
    expect(h.thrust).toBe(0);
    fly(h, up, 3, within);
    expect(h.thrust).toBeGreaterThan(0.99);
    // held in the air with nothing asked, it is still held up by it
    fly(h, IDLE, 3, within);
    expect(h.thrust).toBeGreaterThan(0.99);
    comeDown(h);
    fly(h, IDLE, 3, within);
    expect(h.thrust).toBeLessThan(0.01);
  });

  it('tapped too short to lift off, stays where it is', () => {
    const h = new Helicopter(FLAT);
    fly(h, up, 0.1);
    fly(h, IDLE, 1, (h) => expect(h.landed).toBe(true));
    expect(h.z).toBe(0);
  });
});

describe('touching down', () => {
  const down: Controls = { forward: 0, turn: 0, lift: -1 };

  it('says so on the one step it does, with how fast it came down and went across', () => {
    const h = airborne(-60, 0, 8, 0);
    h.vx = 20;
    let times = 0;
    fly(h, { forward: 1, turn: 0, lift: -1 }, 6, (h) => {
      if (!h.touched) return;
      times++;
      expect(h.landed).toBe(true);
      expect(h.touchDown).toBeGreaterThan(H.landSpeed * 0.7);
      expect(h.touchDown).toBeLessThanOrEqual(H.landSpeed * 1.2);
      expect(h.touchAcross).toBeGreaterThan(8);
      expect(h.touchAcross).toBeLessThanOrEqual(H.maxSpeed);
    });
    expect(times).toBe(1);
    const straight = airborne(0, 0, 8);
    comeDown(straight);
    expect([straight.touched, straight.touchAcross]).toEqual([true, 0]);
  });

  it('is not said of one at rest on the ground, put there, sliding on it or lifting off it, nor over water', () => {
    const h = new Helicopter(FLAT);
    expect(h.touched).toBe(false);
    fly(h, down, 1, (h) => expect(h.touched).toBe(false));
    h.vx = 10;
    fly(h, IDLE, 1, (h) => expect(h.touched).toBe(false));
    fly(h, { forward: 0, turn: 0, lift: 1 }, 1, (h) => expect(h.touched).toBe(false));
    comeDown(h);
    expect(h.touched).toBe(true);
    h.place(0, 0, 0, 0);
    expect(h.touched).toBe(false);
    const wet = new Helicopter({ ...FLAT, surfaceAt: () => 0 });
    wet.place(0, 0, 10, 0);
    fly(wet, down, 5, (h) => expect(h.touched).toBe(false));
  });

  it('is said of land that rises to meet it, with the speed it was going across', () => {
    const h = new Helicopter(landscape((x) => Math.max(0, x) * 0.8));
    h.place(-60, 0, 6, 0);
    // with the lift a little down as it comes to it, or it would be carried over
    until(h, level(1, 0), (h) => h.x > -5);
    until(h, { forward: 1, turn: 0, lift: -0.05 }, (h) => h.touched);
    expect(h.landed).toBe(true);
    expect(h.touchDown).toBeLessThan(0.7);
    expect(h.touchAcross).toBeGreaterThan(15);
  });

  it('at speed, slides on, slowing, and comes to a dead stop', () => {
    const h = airborne(-60, 0, 4, 0);
    h.vx = 25;
    until(h, { forward: 1, turn: 0, lift: -1 }, (h) => h.landed);
    const from = h.x;
    let last = h.speed;
    until(
      h,
      IDLE,
      (h) => h.speed === 0,
      (h) => {
        expect(h.speed).toBeLessThan(last);
        last = h.speed;
      },
    );
    expect(h.x - from).toBeGreaterThan(6);
    expect(h.x - from).toBeLessThan(18);
    expect([h.vx, h.vy]).toEqual([0, 0]);
  });
});

describe('flying forward and back', () => {
  it('reaches top speed along its heading', () => {
    const h = airborne(-60, -60, 10, Math.PI / 4);
    fly(h, level(1, 0), 5);
    expect(h.speed).toBeGreaterThan(H.maxSpeed * 0.99);
    expect(h.vx).toBeCloseTo(h.speed * Math.cos(Math.PI / 4), 6);
    expect(h.vy).toBeCloseTo(h.speed * Math.sin(Math.PI / 4), 6);
    expect(h.yaw).toBeCloseTo(Math.PI / 4, 12);
  });

  it('gathers way as something heavy does: gently at first, and nine tenths of its speed in two to three seconds', () => {
    const h = airborne(-90);
    fly(h, level(1, 0), 0.1);
    expect(h.speed).toBeLessThan(1);
    const seconds = 0.1 + until(h, level(1, 0), (h) => h.speed >= 0.9 * H.maxSpeed);
    expect(seconds).toBeGreaterThan(2);
    expect(seconds).toBeLessThan(3);
  });

  it('has the weight that was chosen for it, flown on four feels and this one picked, 23 December 2026', () => {
    // each to a twentieth: near enough for a tidying of the sums, and not for another feel to pass for it
    const near = (value: number, chosen: number, what: string) => {
      expect(value, what).toBeGreaterThan(chosen * 0.95);
      expect(value, what).toBeLessThan(chosen * 1.05);
    };
    const flatOut = (seconds = 15) => {
      const h = new Helicopter(WIDE);
      h.place(-900, 0, 60, 0);
      fly(h, level(1, 0), seconds);
      return h;
    };
    const off = airborne(-90);
    near(
      until(off, level(1, 0), (h) => h.speed >= 0.9 * H.maxSpeed),
      2.42,
      'to nine tenths of its speed, seconds',
    );
    for (const [forward, chosen] of [
      [0, 39.3],
      [-0.5, 33.5],
      [-1, 28.8],
    ]) {
      const h = flatOut();
      const { x } = h;
      until(h, level(forward, 0), (h) => h.vx <= 0.1);
      near(h.x - x, chosen, `stopped with the stick at ${forward}, metres`);
    }
    const turned = flatOut();
    const { yaw } = turned;
    near(
      until(turned, level(1, 1), (h) => h.yaw < yaw - 0.01),
      4.25,
      'half way round, seconds',
    );
    near(turned.y, 64, 'and how wide, metres');
  });

  it('let go, coasts a long way and stops dead', () => {
    const h = atSpeed(0.99 * H.maxSpeed);
    const { x, y } = h;
    until(h, IDLE, (h) => h.speed === 0);
    expect(Math.hypot(h.x - x, h.y - y)).toBeGreaterThan(32);
    expect(Math.hypot(h.x - x, h.y - y)).toBeLessThan(46);
    fly(h, IDLE, 2, (h) => expect(h.speed).toBe(0));
    expect([h.pitch, h.roll].map((a) => Math.abs(a) < 0.002)).toEqual([true, true]);
  });

  it('held back, always stops sooner and shorter than let go, from any speed', () => {
    for (const speed of [5, 10, 15, 20, 25]) {
      const stop = (forward: number) => {
        const h = atSpeed(speed);
        const x = h.x;
        const seconds = until(h, level(forward, 0), (h) => h.vx <= 0.5);
        return { seconds, far: h.x - x };
      };
      const [braked, half, coasted] = [stop(-1), stop(-0.5), stop(0)];
      expect(braked.far, `from ${speed}`).toBeLessThan(coasted.far);
      expect(braked.seconds, `from ${speed}`).toBeLessThan(coasted.seconds);
      // and pulled half back it is between the two, so that a pad or a thumb can brake by as much as it wants
      expect(half.far, `from ${speed}`).toBeLessThanOrEqual(coasted.far);
      expect(half.far, `from ${speed}`).toBeGreaterThanOrEqual(braked.far);
      if (speed === 25) {
        expect(braked.far).toBeGreaterThan(22);
        expect(braked.far).toBeLessThan(35);
      }
    }
  });

  it('held back to a stop, stands a moment before it backs, so that a stop is a stop', () => {
    const h = atSpeed(15);
    until(h, level(-1, 0), (h) => h.vx < 0.5);
    let stood = 0;
    until(
      h,
      level(-1, 0),
      (h) => h.vx < -1,
      (h) => {
        if (Math.abs(h.vx) < 0.5) stood += DT;
      },
    );
    expect(stood).toBeGreaterThan(0.3);
    expect(stood).toBeLessThan(1);
    // from rest there is no stop to make, and it backs at once
    const still = airborne();
    expect(until(still, level(-1, 0), (h) => h.vx < -1)).toBeLessThan(0.7);
  });

  it('stands afresh each time it is stopped, and not at all for a stand left over from before', () => {
    const wait = (h: Helicopter) => until(h, level(-1, 0), (h) => h.vx < -0.5);
    const fresh = wait(airborne());
    // held back at speed, and then put down somewhere else, or flown on, or landed, before it had stood
    const placed = atSpeed(10);
    fly(placed, level(-1, 0), 0.1);
    placed.place(0, 0, 40, 0);
    expect(wait(placed), 'put somewhere else').toBeCloseTo(fresh, 6);
    const again = atSpeed(10);
    until(again, level(-1, 0), (h) => h.vx <= 0.1);
    fly(again, level(0, 0), 2);
    expect(wait(again), 'let go, and held back again').toBeCloseTo(fresh, 1);
    // the pause itself, from when it has all but stopped to when it goes back: what was chosen, near enough
    const stopped = atSpeed(10);
    until(stopped, level(-1, 0), (h) => h.vx < 0.5);
    const pause = wait(stopped);
    expect(pause, 'held back all along').toBeGreaterThan(0.45);
    expect(pause, 'held back all along').toBeLessThan(0.58);
  });

  it('backing, turns the way it is asked as fast as at the hover, and goes round the bend tail first', () => {
    for (const way of [1, -1]) {
      const h = airborne();
      fly(h, level(-1, 0), 4);
      fly(h, level(-1, way), 2, (h) => expect(Math.abs(h.yawRate)).toBeLessThan(H.turnRate + 1e-9));
      expect(h.yawRate * way).toBeGreaterThan(0.95 * H.turnRate);
      expect(180 - slipOf(h), 'tail first').toBeLessThan(8);
    }
  });

  it('thrown backward at speed, keeps its nose where it was', () => {
    // its own slip turns the nose into the way it goes, and going backward that is the tail's way: read as if it went
    // forward, a little across would swing the nose right round
    const h = airborne();
    const yaw = h.yaw;
    const way = yaw + Math.PI + 0.1;
    h.vx = 18 * Math.cos(way);
    h.vy = 18 * Math.sin(way);
    fly(h, IDLE, 2, (h) => expect(Math.abs(h.yaw - yaw)).toBeLessThan(0.15));
  });

  it('backs at the back speed, against its heading', () => {
    const h = airborne(60, 0, 10, 0);
    fly(h, level(-1, 0), 6);
    expect(h.vx).toBeLessThan(-0.98 * H.backSpeed);
    expect(h.vx).toBeGreaterThan(-H.backSpeed * 1.01);
    expect(h.vy).toBeCloseTo(0, 9);
  });

  it('lets a drift across its heading die away', () => {
    const h = airborne(0, 0, 10, 0);
    h.vy = 8;
    fly(h, IDLE, 5);
    expect(h.vy).toBe(0);
  });

  it('never goes past top speed in a hard turn at full speed', () => {
    const h = airborne(0, 0, 10, 0);
    for (const turn of [1, -1, 1]) {
      h.place(0, 0, 10, h.yaw);
      h.vx = H.maxSpeed * Math.cos(h.yaw);
      h.vy = H.maxSpeed * Math.sin(h.yaw);
      fly(h, level(1, turn), 1.5, (h) => expect(h.speed).toBeLessThanOrEqual(H.maxSpeed + 1e-9));
    }
  });

  it('is flown the same however the time is cut', () => {
    const [whole, halves] = [airborne(-60), airborne(-60)];
    const flight: [Controls, number][] = [
      [level(1, 0), 2],
      [{ forward: 1, turn: 1, lift: 0.5 }, 2],
      [level(-1, -0.5), 1.5],
      [{ ...IDLE, lift: -1 }, 1],
    ];
    for (const [controls, seconds] of flight) {
      fly(whole, controls, seconds);
      for (let f = 0; f < Math.round(seconds * 120); f++) halves.step(1 / 120, controls);
    }
    expect(Math.hypot(whole.x - halves.x, whole.y - halves.y)).toBeLessThan(1);
    expect(Math.abs(whole.z - halves.z)).toBeLessThan(0.3);
  });
});

describe('sliding', () => {
  /** The stick level and pushed across, + to the left. */
  const across = (strafe: number, forward = 0, turn = 0): Controls => ({ forward, turn, lift: HOVER_LIFT, strafe });

  it('slides left and right at up to the slide speed, facing as it did and holding its height', () => {
    for (const way of [1, -1]) {
      const h = airborne(0, 0, 10, Math.PI / 6);
      // no faster than the most, on the way there or once it is
      fly(h, across(way), 5, (h) => expect(h.speed).toBeLessThan(H.slideSpeed * 1.01));
      const left = -h.vx * Math.sin(h.yaw) + h.vy * Math.cos(h.yaw);
      expect(left * way).toBeGreaterThan(H.slideSpeed * 0.99);
      expect(h.vx * Math.cos(h.yaw) + h.vy * Math.sin(h.yaw)).toBeCloseTo(0, 6);
      expect([h.yaw, h.z]).toEqual([Math.PI / 6, 10]);
    }
  });

  it('is most of the way to that speed inside two seconds, and slower for a stick pushed less', () => {
    const h = airborne();
    // it leans first and gathers way after, and is not at it in a stride
    fly(h, across(1), 0.25);
    expect(h.vy).toBeGreaterThan(0);
    expect(h.vy).toBeLessThan(H.slideSpeed * 0.3);
    fly(h, across(1), 1.75);
    expect(h.vy).toBeGreaterThan(H.slideSpeed * 0.8);
    const half = airborne();
    fly(half, across(0.5), 6);
    expect(half.vy).toBeCloseTo(H.slideSpeed / 2, 1);
  });

  it('slides without turning, whether it goes forward, creeps or backs, from the hover and at speed', () => {
    for (const forward of [1, 0.5, 0.3, -1])
      for (const strafe of [1, -0.5])
        for (const h of [airborne(-80), atSpeed(0.95 * H.maxSpeed)]) {
          const { yaw } = h;
          fly(h, across(strafe, forward), 4);
          expect(h.yaw, `forward ${forward}, slid ${strafe}`).toBeCloseTo(yaw, 9);
        }
  });

  it('stops for S as it turns and slides, and backs, and flown forward so is never carried backward', () => {
    const alongOf = (h: Helicopter) => h.vx * Math.cos(h.yaw) + h.vy * Math.sin(h.yaw);
    for (const way of [1, -1])
      for (const [turn, strafe] of [
        [1, 1],
        [1, -1],
        [0.5, 0.5],
      ]) {
        for (const h of [atSpeed(0.95 * H.maxSpeed), atSpeed(6)]) {
          fly(h, across(strafe * way, -1, turn * way), 8);
          expect(alongOf(h), `held back, turn ${turn}, slid ${strafe}`).toBeLessThan(0.5);
        }
        const let_ = atSpeed(0.95 * H.maxSpeed);
        fly(let_, across(strafe * way, 0, turn * way), 10);
        expect(Math.abs(alongOf(let_)), `let go, turn ${turn}, slid ${strafe}`).toBeLessThan(2);
        const on = new Helicopter(WIDE);
        on.place(0, 0, 40, 0);
        fly(on, across(strafe * way, 1, turn * way), 8, (h) => expect(alongOf(h)).toBeGreaterThan(-1));
        expect(alongOf(on), `flown on, turn ${turn}, slid ${strafe}`).toBeGreaterThan(2);
      }
  });

  it('slides as it flies forward, half as fast at speed, and as it climbs', () => {
    const forward = atSpeed(0.95 * H.maxSpeed);
    let most = 0;
    fly(forward, across(1, 1), 2, (h) => {
      most = Math.max(most, -h.vx * Math.sin(h.yaw) + h.vy * Math.cos(h.yaw));
      expect(h.speed).toBeGreaterThan(H.maxSpeed * 0.9);
    });
    expect(most).toBeGreaterThan(H.slideSpeed * 0.4);
    expect(most).toBeLessThan(H.slideSpeed * 0.6);
    expect(forward.y).toBeGreaterThan(5);
    const [climbing, only] = [airborne(), airborne()];
    fly(climbing, { ...across(1), lift: 1 }, 2);
    fly(only, { ...IDLE, lift: 1 }, 2);
    expect(climbing.vy).toBeGreaterThan(H.slideSpeed * 0.8);
    expect(climbing.z).toBe(only.z);
  });

  it('banks into a turn still, slid out of it', () => {
    const [turning, straight] = [airborne(), airborne()];
    fly(turning, across(-1, 1, 1), 1.5);
    fly(straight, across(-1, 1, 0), 1.5);
    expect(turning.roll).toBeLessThan(straight.roll - 0.1);
  });

  it('let go, dies away to nothing, leaning out of it to do it', () => {
    const h = airborne();
    fly(h, across(1), 2);
    let most = 0;
    fly(h, IDLE, 5, (h) => (most = Math.max(most, h.roll)));
    expect(most, 'leans against it').toBeGreaterThan(0.1);
    expect([h.vx, h.vy]).toEqual([0, 0]);
  });

  it('left out is none: a flight with no slide in it is the same to the last bit as one that asks for none', () => {
    const [without, none] = [airborne(-20, 0, 10, 1), airborne(-20, 0, 10, 1)];
    for (const [forward, turn, seconds] of [
      [1, 0, 1],
      [1, 1, 1],
      [-1, -0.4, 1],
      [0, 0, 0.5],
    ]) {
      fly(without, level(forward, turn), seconds);
      fly(none, across(0, forward, turn), seconds);
      for (const key of ['x', 'y', 'z', 'yaw', 'vx', 'vy', 'pitch', 'roll'] as const)
        expect(none[key]).toBe(without[key]);
    }
  });

  it('banks into the slide as it gets going, the left side down going left, and comes level when it is let go', () => {
    const left = airborne();
    fly(left, across(1), 0.5);
    expect(left.roll).toBeLessThan(-0.15);
    const right = airborne();
    fly(right, across(-1), 0.5);
    expect(right.roll).toBeGreaterThan(0.15);
    fly(right, IDLE, 5);
    expect(Math.abs(right.roll)).toBeLessThan(0.002);
  });

  it('never banks past the most nor goes past top speed, slid into a hard turn flat out, nor for a stick past its range', () => {
    for (const [turn, strafe] of [
      [1, 1],
      [-1, -1],
      [1, -1],
      [0, 5],
    ]) {
      const h = airborne();
      h.vx = H.maxSpeed;
      fly(h, across(strafe, 1, turn), 3, (h) => {
        expect(Math.abs(h.roll)).toBeLessThanOrEqual(H.maxRoll + 1e-9);
        expect(h.speed).toBeLessThanOrEqual(H.maxSpeed + 1e-9);
      });
      if (turn === 0) expect(slipOf(h)).toBeLessThan(10);
    }
  });

  it('does not slide on the ground: the skids are down', () => {
    const h = new Helicopter(FLAT);
    const { x, y } = h;
    fly(h, { forward: 0, turn: 0, lift: 0, strafe: 1 }, 2);
    expect([h.x, h.y, h.landed]).toEqual([x, y, true]);
  });

  it('stops on the edge of the world slid at it, and over water slides at the hover', () => {
    const h = airborne(0, 70, 10, 0);
    fly(h, across(1), 8);
    expect(h.y).toBe(h.bounds.maxY);
    expect(h.vy).toBe(0);
    const { lake } = waterSpots();
    const game = new Game({ random: seeded(1) });
    game.helicopter.placeAbove(lake.x, lake.y, 0, 0);
    for (let f = 0; f < 90; f++) game.step(DT, across(1));
    expect(game.helicopter.y).toBeGreaterThan(lake.y + 3);
    expect([game.helicopter.landed, game.helicopter.overWater]).toEqual([false, true]);
    expect(game.helicopter.z).toBeCloseTo(lake.level + HOVER_OVER_WATER, 6);
  });
});

describe('turning and tilting', () => {
  it('turns left at the turn rate, eased in, and right with the stick the other way', () => {
    const h = airborne();
    fly(h, level(0, 1), 0.05);
    expect(h.yawRate).toBeGreaterThan(0);
    expect(h.yawRate).toBeLessThan(H.turnRate);
    fly(h, level(0, 1), 1.5);
    expect(h.yawRate).toBeCloseTo(H.turnRate, 3);
    const right = airborne();
    fly(right, level(0, -1), 1);
    expect(right.yawRate).toBeLessThan(0);
    expect(right.yaw).toBeLessThan(0);
  });

  it('keeps its heading within a turn, however long it turns', () => {
    const h = airborne();
    fly(h, level(0, 1), 10, (h) => {
      expect(h.yaw).toBeGreaterThan(-Math.PI);
      expect(h.yaw).toBeLessThanOrEqual(Math.PI);
    });
  });

  it('is turned at speed by its bank, round a bend and not on the spot, slipping hardly at all, the same either way', () => {
    const turns = [1, -1].map((way) => {
      const h = atSpeed(0.99 * H.maxSpeed);
      let slip = 0;
      let last = h.yaw;
      let turned = 0;
      const seconds = until(
        h,
        level(1, way),
        () => Math.abs(turned) >= Math.PI,
        (h) => {
          slip = Math.max(slip, slipOf(h));
          turned += Math.atan2(Math.sin(h.yaw - last), Math.cos(h.yaw - last));
          last = h.yaw;
        },
      );
      expect(Math.sign(turned)).toBe(way);
      expect(slip, 'slip').toBeLessThan(5);
      expect(seconds, 'half a turn').toBeGreaterThan(3);
      expect(seconds, 'half a turn').toBeLessThan(5);
      const [bank, radius] = [(-way * h.roll * 180) / Math.PI, h.speed / Math.abs(h.yawRate)];
      expect(bank).toBeGreaterThan(30);
      expect(bank).toBeLessThan(42);
      expect(radius).toBeGreaterThan(20);
      expect(radius).toBeLessThan(40);
      // the bend is tightened by going slower, and so it does, but most of the speed is kept
      expect(h.speed).toBeGreaterThan(0.75 * H.maxSpeed);
      // rolled out again, it goes the way it faces
      fly(h, level(1, 0), 2, (h) => expect(slipOf(h)).toBeLessThan(5));
      expect(Math.abs(h.yawRate)).toBeLessThan(0.05);
      return { seconds, bank };
    });
    expect(turns[0].seconds).toBeCloseTo(turns[1].seconds, 6);
    expect(turns[0].bank).toBeCloseTo(turns[1].bank, 6);
  });

  it('answers the stick at once at speed, in a tenth of a second, for all that it must bank to turn', () => {
    const h = atSpeed(0.99 * H.maxSpeed);
    fly(h, level(1, 1), 0.1);
    expect(h.yawRate).toBeGreaterThan(0.05);
    expect(h.roll).toBeLessThan(-0.05);
  });

  it('turns tighter the slower it goes', () => {
    const radius = (forward: number) => {
      const h = new Helicopter(WIDE);
      h.place(0, 0, 40, 0);
      fly(h, level(forward, 0), 6);
      fly(h, level(forward, 1), 3);
      return h.speed / h.yawRate;
    };
    const [slow, half, fast] = [radius(0.2), radius(0.5), radius(1)];
    expect(slow).toBeLessThan(half);
    expect(half).toBeLessThan(fast);
    expect(slow).toBeLessThan(6);
  });

  it('does not bank in a turn when it is not moving', () => {
    const h = airborne();
    fly(h, level(0, 1), 2);
    expect(Math.abs(h.roll)).toBeLessThan(0.01);
    expect(h.speed).toBe(0);
  });

  it('is pushed by its tilt and nothing else: the tilt is always the one that goes with how its speed is changing', () => {
    const h = new Helicopter(WIDE);
    h.place(0, 0, 60, 0);
    const flight: [number, number, number][] = [
      [1, 0, 2.5],
      [1, 1, 2],
      [1, -1, 2],
      [0, 0, 1.5],
      [1, 0.5, 2],
      [-1, 0, 3],
      [-1, 0, 2],
      [0.4, 1, 2],
      [0, 0, 3],
    ];
    let [vx, vy, wrong, hard, turned] = [0, 0, 0, 0, 0];
    for (const [forward, turn, seconds] of flight)
      fly(h, level(forward, turn), seconds, (h) => {
        const [ax, ay] = [(h.vx - vx) / DT, (h.vy - vy) / DT];
        [vx, vy] = [h.vx, h.vy];
        const [c, s] = [Math.cos(h.yaw), Math.sin(h.yaw)];
        const [ahead, left] = [ax * c + ay * s, -ax * s + ay * c];
        // speeding up hard with the nose up, or slowing hard with it well down, and the same across
        if (Math.abs(ahead) > 3) {
          hard++;
          if (ahead * h.pitch < 0 && !(ahead < 0 && h.pitch < 0.2)) wrong++;
        }
        if (Math.abs(left) > 3) {
          turned++;
          if (left * h.roll > 0) wrong++;
        }
        // and never thrown about: no push past what its rotor could give, tilted as far as it goes, and the air
        expect(Math.hypot(ax, ay)).toBeLessThan(30);
      });
    expect(hard).toBeGreaterThan(200);
    expect(turned).toBeGreaterThan(200);
    expect(wrong / (hard + turned)).toBeLessThan(0.01);
  });

  it('leans hard to get going, and only as much as holds its speed once it has it', () => {
    const h = airborne(-90);
    let most = 0;
    fly(h, level(1, 0), 1.5, (h) => (most = Math.max(most, h.pitch)));
    expect(most).toBeGreaterThan(0.4);
    const cruising = atSpeed(0.99 * H.maxSpeed);
    fly(cruising, level(1, 0), 3);
    expect(cruising.pitch).toBeGreaterThan(0.1);
    expect(cruising.pitch).toBeLessThan(most * 0.65);
    // and the nose comes up to stop
    let up = 0;
    fly(cruising, level(-1, 0), 1.5, (h) => (up = Math.min(up, h.pitch)));
    expect(up).toBeLessThan(-0.3);
  });

  it('never tilts past its limits, whatever is asked', () => {
    const random = seeded(3);
    const h = new Helicopter(WIDE);
    h.place(0, 0, 60, 0);
    for (let k = 0; k < 200; k++) {
      const any = () => random() * 2 - 1;
      fly(h, { forward: any() * 2, turn: any() * 2, lift: any(), strafe: any() * 2 }, random(), (h) => {
        expect(Math.abs(h.pitch)).toBeLessThanOrEqual(H.maxPitch + 1e-9);
        expect(Math.abs(h.roll)).toBeLessThanOrEqual(H.maxRoll + 1e-9);
      });
    }
  });

  it('comes level again once it has landed', () => {
    const h = airborne(-20, 0, 10, 0);
    fly(h, { forward: 1, turn: 1, lift: 0 }, 1.5);
    comeDown(h);
    fly(h, IDLE, 2);
    expect(h.landed).toBe(true);
    expect(Math.abs(h.pitch)).toBeLessThan(0.001);
    expect(Math.abs(h.roll)).toBeLessThan(0.001);
  });
});

describe('tilted near the ground', () => {
  const metal = skids();
  const frame = new Float32Array(16);
  /** How far the lowest of its skids, as they are drawn, is over ground at `ground`: under nothing, it is in it. */
  const clearance = (h: Helicopter, ground = 0) => {
    placeFrame(frame, 0, h.x, h.y, h.z, h.yaw, h.pitch, h.roll);
    let least = Infinity;
    for (let k = 0; k < metal.positions.length; k += 3) {
      const [x, y, z] = [metal.positions[k], metal.positions[k + 1], metal.positions[k + 2]];
      least = Math.min(least, frame[2] * x + frame[6] * y + frame[10] * z + frame[14] - ground);
    }
    return least;
  };

  it('has its tilt taken off it over the last of the way down, so that its skids never dig in', () => {
    // brought down every way a player might: flat out, braking, turning hard, slid and thrown about
    const ways: Controls[] = [
      { forward: 1, turn: 0, lift: -1 },
      { forward: -1, turn: 0, lift: -1 },
      { forward: 1, turn: 1, lift: -1 },
      { forward: -1, turn: -1, lift: -1, strafe: 1 },
      { forward: 0, turn: 0, lift: -1, strafe: -1 },
      { forward: 1, turn: 0.5, lift: -0.4 },
    ];
    for (const from of [4, 8, 15, 30])
      for (const [k, controls] of ways.entries()) {
        const h = atSpeed(22, from);
        until(
          h,
          controls,
          (h) => h.landed,
          (h) => expect(clearance(h), `from ${from}, way ${k}, at ${h.height.toFixed(2)}`).toBeGreaterThan(-0.08),
        );
        fly(h, controls, 1, (h) => expect(clearance(h), `from ${from}, way ${k}, landed`).toBeGreaterThan(-0.08));
      }
  });

  it('puts a skid no more than a hand into the ground, however it is thrown at it', () => {
    const random = seeded(5);
    const way = () => Math.floor(random() * 3) - 1;
    for (let run = 0; run < 200; run++) {
      const h = new Helicopter(WIDE);
      h.place(0, 0, 1 + random() * 15, 0);
      h.vx = random() * H.maxSpeed;
      const controls = { forward: way(), turn: way() * random(), lift: 0.3, strafe: way() };
      fly(h, controls, 0.5 + random());
      const over = { ...controls, forward: way(), turn: way(), lift: -random() - 0.05 };
      until(
        h,
        over,
        (h) => h.landed,
        (h) => expect(clearance(h), `run ${run}`).toBeGreaterThan(-0.12),
      );
    }
  });

  it('lifts off with the stick held hard over without a skid going in', () => {
    for (const controls of [
      { forward: 1, turn: 0, lift: 1 },
      { forward: 1, turn: 1, lift: 1 },
      { forward: -1, turn: 0, lift: 0.3, strafe: 1 },
    ]) {
      const h = new Helicopter(WIDE);
      fly(h, controls, 3, (h) => expect(clearance(h)).toBeGreaterThan(-0.08));
      expect(h.landed).toBe(false);
    }
  });

  it('has all of its tilt from a few metres up, and at the hover over water most of it', () => {
    const most = (h: Helicopter) => {
      let most = 0;
      fly(h, level(1, 0), 1.5, (h) => (most = Math.max(most, h.pitch)));
      return most;
    };
    const [high, low, inches] = [40, 3, 0.4].map((z) => most(airborne(-90, 0, z)));
    expect(low).toBeCloseTo(high, 6);
    expect(inches).toBeLessThan(0.3 * high);
    const wet = new Helicopter({ ...FLAT, surfaceAt: () => 0 });
    wet.place(-90, 0, 0, 0);
    expect(most(wet)).toBeGreaterThan(0.6 * high);
  });

  it('an inch over the ground still creeps the way it is asked to go, and is not held there', () => {
    for (const [forward, strafe] of [
      [1, 0],
      [-1, 0],
      [0, 1],
    ]) {
      const h = airborne(0, 0, 0.02);
      fly(h, { forward, turn: 0, lift: HOVER_LIFT, strafe }, 3);
      expect(h.landed).toBe(false);
      expect(Math.hypot(h.x, h.y)).toBeGreaterThan(2);
    }
  });

  it('is stopped by S as short just over the ground as high up, where its tilt cannot be had', () => {
    const stop = (z: number, forward: number, speed = 8, strafe = 0) => {
      const h = new Helicopter(WIDE);
      h.place(0, 0, z, 0);
      h.vx = speed;
      until(h, { ...level(forward, 0), strafe }, (h) => h.vx <= 0.1);
      expect(h.landed).toBe(false);
      return h.x;
    };
    for (const speed of [4, 8, 12])
      for (const z of [0.1, 0.25, 0.5, 1, 1.5]) {
        expect(stop(z, -1, speed), `${z} up at ${speed}`).toBeLessThan(1.2 * stop(40, -1, speed));
        expect(stop(z, -1, speed), `${z} up at ${speed}, let go`).toBeLessThan(0.95 * stop(z, 0, speed));
      }
    // and a drift to the side is stopped so too
    const drift = (z: number) => {
      const h = new Helicopter(WIDE);
      h.place(0, 0, z, 0);
      h.vy = 6;
      until(h, level(0, 0), (h) => h.vy <= 0.1);
      return h.y;
    };
    for (const z of [0.1, 0.25, 0.5, 1]) expect(drift(z), `drifting, ${z} up`).toBeLessThan(1.2 * drift(40));
    // but it does not gather way there any faster for it, with no tilt to do it by
    const creeping = airborne(-90, 0, 0.25);
    fly(creeping, level(1, 0), 2);
    expect(creeping.speed).toBeLessThan(0.4 * H.maxSpeed);
  });

  it('turned hard at speed just over the ground, turns no harder than the tilt it may have, and still does not skid', () => {
    const h = new Helicopter(WIDE);
    h.place(0, 0, 1, 0);
    h.vx = 20;
    fly(h, level(1, 1), 3, (h) => expect(slipOf(h)).toBeLessThan(10));
    expect(h.yaw).toBeGreaterThan(0.3);
  });
});

describe('on the ground', () => {
  it('met by a slope as it climbs and then let go, slides a little way up and stops there, however the time is cut', () => {
    const gone: number[] = [];
    for (const rate of [60, 144])
      for (const degrees of [15, 25, 35]) {
        const rise = Math.tan((degrees * Math.PI) / 180);
        // rising from x = 20, and level again 30 on
        for (const top of [Infinity, 50]) {
          const ground = landscape((x) => Math.max(0, Math.min(x, top) - 20) * rise);
          const h = new Helicopter({ ...ground, bounds: WIDE.bounds });
          h.place(0, 0, 1.5, 0);
          const step = (controls: Controls, seconds: number) => {
            for (let f = 0; f < seconds * rate; f++) h.step(1 / rate, controls);
          };
          for (let f = 0; f < 10 * rate && !h.landed; f++) h.step(1 / rate, { forward: 1, turn: 0, lift: -0.05 });
          expect(h.landed).toBe(true);
          step({ forward: 1, turn: 0, lift: 1 }, 0.4);
          for (let f = 0; f < 10 * rate && !h.landed; f++) h.step(1 / rate, { forward: 1, turn: 0, lift: 1 });
          if (!h.landed) continue;
          const { x } = h;
          // from the step after it is let go, it is down: what climb it had is over
          h.step(1 / rate, IDLE);
          expect(h.vz, `${degrees} degrees at ${rate}, let go`).toBe(0);
          step(IDLE, 4);
          expect([h.landed, h.vz, h.speed], `${degrees} degrees at ${rate}`).toEqual([true, 0, 0]);
          expect(h.x - x, `${degrees} degrees at ${rate}`).toBeLessThan(20);
          gone.push(h.x - x);
        }
      }
    expect(gone.length).toBeGreaterThan(3);
  });

  it('cannot fly forward or back, or turn', () => {
    const h = new Helicopter(FLAT);
    fly(h, { forward: 1, turn: 1, lift: 0 }, 2);
    expect([h.x, h.y, h.speed, h.yawRate]).toEqual([0, -18, 0, 0]);
    expect(h.yaw).toBeCloseTo(Math.PI / 2, 12);
    fly(h, { forward: -1, turn: -1, lift: -1 }, 2);
    expect([h.x, h.y, h.speed]).toEqual([0, -18, 0]);
    expect(h.yaw).toBeCloseTo(Math.PI / 2, 12);
  });

  it('slides to a dead stop when it is moving', () => {
    const h = new Helicopter(FLAT);
    h.vx = 10;
    h.vy = 4;
    fly(h, IDLE, 0.5);
    expect(h.x).toBeGreaterThan(0);
    expect(h.speed).toBeLessThan(8);
    fly(h, IDLE, 1.5);
    expect(h.speed).toBe(0);
  });

  it('stops pushing forward the moment it lands', () => {
    const h = airborne(-20, 0, 6, 0);
    fly(h, { forward: 1, turn: 0, lift: -1 }, 3);
    expect(h.landed).toBe(true);
    fly(h, { forward: 1, turn: 0, lift: 0 }, 2);
    expect(h.speed).toBeLessThan(1e-6);
  });
});

describe('the edge of the world', () => {
  it('keeps its middle inside the ground drawn in by its reach', () => {
    const h = new Helicopter(FLAT);
    expect(h.bounds).toEqual({
      minX: FLAT.bounds.minX + H.reach,
      minY: FLAT.bounds.minY + H.reach,
      maxX: FLAT.bounds.maxX - H.reach,
      maxY: FLAT.bounds.maxY - H.reach,
    });
  });

  it('stops on the bound when flown at each edge, at any height', () => {
    for (const z of [1, 14, H.ceiling]) {
      const east = airborne(0, 0, z, 0);
      const north = airborne(0, 0, z, Math.PI / 2);
      const west = airborne(0, 0, z, Math.PI);
      const south = airborne(0, 0, z, -Math.PI / 2);
      for (const h of [east, north, west, south]) fly(h, level(1, 0), 10);
      expect(east.x).toBe(east.bounds.maxX);
      expect(north.y).toBe(north.bounds.maxY);
      expect(west.x).toBe(west.bounds.minX);
      expect(south.y).toBe(south.bounds.minY);
      expect(east.vx).toBeLessThanOrEqual(0);
      expect(west.vx).toBeGreaterThanOrEqual(0);
    }
  });

  it('slides along an edge it meets at an angle', () => {
    const h = airborne(new Helicopter(FLAT).bounds.maxX - 0.5, 0, 10, Math.PI / 4);
    until(h, level(1, 0), (h) => h.x === h.bounds.maxX);
    const y = h.y;
    fly(h, level(1, 0), 1);
    expect(h.x).toBe(h.bounds.maxX);
    expect(h.y).toBeGreaterThan(y + 1);
  });

  it('stops in a corner on both bounds', () => {
    const h = airborne(0, 0, 10, Math.PI / 4);
    fly(h, level(1, 0), 8);
    expect(h.x).toBe(h.bounds.maxX);
    expect(h.y).toBe(h.bounds.maxY);
  });
});

/** Ground that rises to +x at `rise` a unit, from nothing at x = 0 and level behind it. */
function ramp(rise: number) {
  return landscape((x) => Math.max(0, x) * rise);
}

describe('on land that is not flat', () => {
  it('stands on the highest ground under its skids, so its belly is clear of the slope', () => {
    const h = new Helicopter(ramp(0.5), { x: 10, y: 0, yaw: 0 });
    // the middle is at 5 and the uphill skids at 5.9, which is where it rests
    expect(h.floor).toBeCloseTo(0.5 * (10 + H.footprint), 9);
    expect(h.floorAt(10, 0)).toBe(h.floor);
    expect(h.z).toBe(h.floor);
    expect(h.landed).toBe(true);
  });

  it('lays itself along the slope when it is on the ground: nose up on a rise ahead, the left side up on a rise to the left', () => {
    const up = new Helicopter(ramp(0.2), { x: 10, y: 0, yaw: 0 });
    expect(up.pitch).toBeCloseTo(-Math.atan(0.2), 9);
    expect(up.roll).toBeCloseTo(0, 9);
    // facing -y, the left is +x, which is uphill
    const left = new Helicopter(ramp(0.2), { x: 10, y: 0, yaw: -Math.PI / 2 });
    expect(left.pitch).toBeCloseTo(0, 9);
    expect(left.roll).toBeCloseTo(Math.atan(0.2), 9);
    const steep = new Helicopter(ramp(2), { x: 10, y: 0, yaw: 0 });
    expect(steep.pitch).toBe(-H.maxPitch);
  });

  it('eases to the slope after it lands on one, and never past its limits', () => {
    const h = new Helicopter(ramp(0.2));
    h.place(10, 0, 30, 0);
    fly(h, { forward: 0, turn: 0, lift: -1 }, 5, (h) => {
      expect(Math.abs(h.pitch)).toBeLessThanOrEqual(H.maxPitch + 1e-9);
      expect(Math.abs(h.roll)).toBeLessThanOrEqual(H.maxRoll + 1e-9);
    });
    expect(h.landed).toBe(true);
    expect(h.pitch).toBeCloseTo(-Math.atan(0.2), 3);
  });

  it('follows the ground under its skids when it slides, up a slope and down one', () => {
    const h = new Helicopter(ramp(0.3), { x: 10, y: 0, yaw: 0 });
    h.vx = 10;
    fly(h, IDLE, 1, (h) => {
      expect(h.z).toBe(h.floor);
      expect(h.vz).toBe(0);
    });
    expect(h.x).toBeGreaterThan(10);
    expect(h.floor).toBeGreaterThan(0.3 * (10 + H.footprint));
    h.vx = -10;
    fly(h, IDLE, 1, (h) => expect(h.z).toBe(h.floor));
    expect(h.floor).toBeLessThan(0.3 * (h.x + H.footprint) + 1e-9);
  });

  it('is set on land that rises to meet it in the air, and loses its thrust on it', () => {
    const h = new Helicopter(ramp(0.8), { x: 0, y: 0, yaw: 0 });
    h.place(0, 0, 6, 0);
    // with the lift a little down, so that it is not carried over it
    fly(h, { forward: 1, turn: 0, lift: -0.1 }, 4, (h) => {
      expect(h.z).toBeGreaterThanOrEqual(h.floor);
      if (h.landed) expect(h.vz).toBe(0);
    });
    expect(h.landed).toBe(true);
    expect(h.x).toBeGreaterThan(4);
    // on the slope with the stick forward it is dragging its skids, and has stopped, not flown up it
    expect(h.speed).toBe(0);
  });

  describe('flown at land that rises, with its height held', () => {
    /** Land level at the sea to x = 0 and then rising at `rise` a unit for ever, with room to fly at it. */
    const hill = (rise: number, top = Infinity): Ground => ({
      bounds: WIDE.bounds,
      heightAt: (x) => Math.min(top, Math.max(0, x) * rise),
    });
    /** Put `up` over the sea `before` short of the hill and going at it at `speed`, as if it had flown there. */
    const at = (ground: Ground, up: number, speed: number, before = 60) => {
      const h = new Helicopter(ground);
      h.place(-before, 0, up, 0);
      h.vx = speed;
      return h;
    };

    it.each([5, 2, 0.5])('climbs over it from %s m up, and hardly slows for a hill it can climb', (up) => {
      const h = at(hill(0.4), up, 20);
      fly(h, level(1, 0), 10, (h) => expect(h.landed, `at ${h.x.toFixed(1)}`).toBe(false));
      expect(h.x).toBeGreaterThan(130);
      expect(h.speed).toBeGreaterThan(20);
      expect(h.height).toBeGreaterThan(0.3);
      expect(h.height, 'low still').toBeLessThan(4);
    });

    it.each([0.8, 1, 1.5])(
      'eases off for one too steep to climb at speed, nose up, and gets up it: %s a unit',
      (rise) => {
        const h = at(hill(rise, 60), 5, 26);
        let noseUp = 0;
        let slowest = Infinity;
        fly(h, level(1, 0), 14, (h) => {
          expect(h.landed, `at ${h.x.toFixed(1)}, ${h.height.toFixed(2)} up`).toBe(false);
          expect(h.vz).toBeLessThanOrEqual(H.climbSpeed);
          if (h.x < 60 / rise) noseUp = Math.min(noseUp, h.pitch);
          if (h.x > 0) slowest = Math.min(slowest, h.speed);
        });
        expect(noseUp).toBeLessThan(-0.08);
        expect(slowest, 'no faster than it can climb').toBeLessThan(H.climbSpeed / rise + 1);
        expect(slowest, 'and never near to stopped').toBeGreaterThan(4);
        // over the top it is let go again, and holds the height it came to
        expect(h.speed).toBeGreaterThan(H.maxSpeed * 0.9);
        expect(h.vz).toBe(0);
        expect(h.z).toBeGreaterThan(60);
        expect(h.z).toBeLessThan(66);
      },
    );

    it.each([0.05, 0.3])('climbs over it with the lift left a little up, as a lever or a trigger is: %s', (lift) => {
      const h = at(hill(0.4), 3, 20);
      fly(h, { forward: 1, turn: 0, lift }, 8, (h) => expect(h.landed, `at ${h.x.toFixed(1)}`).toBe(false));
      expect(h.x).toBeGreaterThan(100);
    });

    it.each([2.5, 3, 4])('goes up a face as slowly as it must, and is not let go half way: %s a unit', (rise) => {
      for (const speed of [12, 20, 26]) {
        const h = at(hill(rise, 60), 5, speed);
        fly(h, level(1, 0), 25, (h) => expect(h.landed, `from ${speed}, at ${h.z.toFixed(1)}`).toBe(false));
        expect(h.x, `from ${speed}`).toBeGreaterThan(60);
      }
    });

    it.each([1, 1.2, 1.5, 2])('goes steadily up a long one, with no nodding: %s a unit', (rise) => {
      const h = at(hill(rise), 5, 20);
      until(h, level(1, 0), (h) => h.x > 60);
      let [least, most] = [Infinity, -Infinity];
      fly(h, level(1, 0), 8, (h) => {
        least = Math.min(least, h.pitch);
        most = Math.max(most, h.pitch);
      });
      expect(most - least).toBeLessThan((1.5 * Math.PI) / 180);
    });

    it('goes steadily over the island’s own hills too, the nose not bobbing as the climb comes to all it can have', () => {
      const h = new Game({ random: seeded(1) }).helicopter;
      // six places where it swung six degrees up and down and up again within three seconds
      for (const [x, y, yaw] of [
        [437.9, 340.49, 3.2845],
        [-143.72, 445.83, 3.9068],
        [-405.08, -8.23, 0.4376],
        [4.19, -463.4, 0.5409],
        [114.37, -12.05, 2.0088],
        [-193.63, -90.11, 1.6595],
      ]) {
        h.placeAbove(x, y, 5, yaw);
        h.vx = 20 * Math.cos(yaw);
        h.vy = 20 * Math.sin(yaw);
        const swings: number[] = [];
        let [way, end, f] = [1, 0, 0];
        fly(h, level(1, 0), 15, (h) => {
          f++;
          const nose = (h.pitch * 180) / Math.PI;
          if ((nose - end) * way > 0) end = nose;
          else if ((end - nose) * way > 6) {
            swings.push(f);
            [way, end] = [-way, nose];
          }
          expect(swings.filter((at) => f - at < 180).length, `from ${x}, at ${(f * DT).toFixed(1)} s`).toBeLessThan(5);
        });
      }
    });

    it('forgets how slowly it had to go as soon as nothing rises before it', () => {
      const h = at(hill(3, 60), 5, 12);
      until(h, level(1, 0), (h) => h.z > 30);
      expect(h.speed).toBeLessThan(6);
      h.place(-500, 0, 50, 0);
      fly(h, level(1, 0), 4);
      expect(h.speed).toBeGreaterThan(20);
    });

    it('is not let down onto the top of a ridge by looking past it', () => {
      const game = new Game({ random: seeded(1) });
      const h = game.helicopter;
      // places on the island where it was, at 24 to 26 m/s, a second or two after it had begun to climb over them, or as it
      // stepped over a sharp one between two of the places that it looks at
      for (const [x, y, yaw, speed] of [
        [-244.2, -98.5, 1.283, 26],
        [116.4, 189.3, 1.972, 24],
        [135.166, 318.891, 3.977, 20],
        [-404.567, -19.521, 1.374, 20],
        [50.78, 359.35, -2.1239, 20],
        [-24.95, 365.46, -1.2307, 20],
      ]) {
        h.placeAbove(x, y, 5, yaw);
        h.vx = speed * Math.cos(yaw);
        h.vy = speed * Math.sin(yaw);
        fly(h, level(1, 0), 13, (h) =>
          expect(h.landed, `from ${x}, at ${h.x.toFixed(1)}, ${h.y.toFixed(1)}`).toBe(false),
        );
      }
    });

    it('is not carried up a hill that it is stopping short of, let go or held back', () => {
      for (const [forward, stop] of [
        // it stops in 26.3 and in 35.6, with its skids a metre and a half before its middle
        [-1, 30],
        [0, 40],
      ]) {
        const wall: Ground = { bounds: WIDE.bounds, heightAt: (x) => Math.max(0, x) * 3 };
        const h = at(wall, 3, 26, stop);
        fly(h, level(forward, 0), 5.5, (h) => expect(h.z, `at ${h.x.toFixed(1)}`).toBeCloseTo(3, 9));
        expect(h.x).toBeLessThan(0);
      }
      // nor by one beside it that a slide let go of stops short of
      const beside: Ground = { bounds: WIDE.bounds, heightAt: (_x, y) => Math.max(0, y) * 3 };
      const slid = new Helicopter(beside, { x: 0, y: -9, yaw: 0 });
      slid.place(0, -9, 3, 0);
      slid.vy = H.slideSpeed;
      fly(slid, level(0, 0), 4, (h) => expect(h.z, `at ${h.y.toFixed(1)}`).toBeCloseTo(3, 9));
      // but from too near to stop, it is
      const h = at(hill(0.6), 3, 26, 12);
      fly(h, level(-1, 0), 4, (h) => expect(h.landed).toBe(false));
      expect(h.z).toBeGreaterThan(6);
    });

    it('is not carried up into a deck over its way, and climbs once it is out from under', () => {
      // a deck 8 wide across the way, its underside 12 up, and the land rising from 20 past it
      const deck: Block = {
        name: 'a deck',
        kind: 'deck',
        x: 0,
        y: 0,
        z: 12,
        yaw: Math.PI / 2,
        length: 80,
        width: 8,
        height: 2.7,
      };
      // or close behind it and steep, which it must have slowed for before it is out
      for (const [from, rise] of [
        [20, 1],
        [12, 1.5],
        [8, 3],
      ])
        for (const [speed, up] of [8, 14, 20, 26].flatMap((v) => [1, 3, 5].map((up) => [v, up]))) {
          const past: Ground = { bounds: WIDE.bounds, heightAt: (x) => Math.min(60, Math.max(0, (x - from) * rise)) };
          const solids = new Solids({ middle: H.size.middle, radius: H.size.rotorRadius }, [deck]);
          const h = new Helicopter(past, { x: -60, y: 0, yaw: 0 }, solids);
          h.place(-60, 0, up, 0);
          h.vx = speed;
          const what = `${up} up from ${speed}, land from ${from} at ${rise}`;
          fly(h, level(1, 0), 15, (h) => {
            expect(solids.touched, `${what}, at ${h.x.toFixed(1)}`).toBe(false);
            expect(h.landed, `${what}, at ${h.x.toFixed(1)}`).toBe(false);
          });
          expect(h.x, what).toBeGreaterThan(60);
        }
    });

    it('looks round the bend it is flying, and is not lifted into a deck by land it is turning away from', () => {
      const game = new Game({ random: seeded(1) });
      const h = game.helicopter;
      for (const [x, y, z, yaw, speed, turning, id] of [
        [-45.5, 306.5, 80.5, 1.35, 22, 0.8, 'gorge-bridge'],
        [-303.9, 138.6, 43.1, 1.44, 21, 1.1, 'west-bridge'],
      ] as const) {
        const { opening } = COLLECTIBLES.find((c) => c.id === id)!;
        const past = () => {
          const along = (h.x - opening.x) * Math.cos(opening.yaw) + (h.y - opening.y) * Math.sin(opening.yaw);
          return along * Math.sign(Math.cos(h.yaw - opening.yaw));
        };
        h.place(x, y, z, yaw);
        h.vx = speed * Math.cos(yaw);
        h.vy = speed * Math.sin(yaw);
        for (let f = 0; f < 300 && past() < 5; f++) {
          game.step(DT, level(1, f * DT < turning ? -1 : 0));
          expect(game.solids.touched, `${id}, ${past().toFixed(1)} past`).toBe(false);
        }
        expect(past(), id).toBeGreaterThanOrEqual(5);
      }
    });

    it('climbs the bank before a deck, and slows for it, though it will not climb into the deck', () => {
      const game = new Game({ random: seeded(1) });
      const h = game.helicopter;
      // low up the banks at the west bridge and the gorge bridge, which it was set down on at 25 m/s well short of either
      for (const [x, y, z, yaw, speed] of [
        [-332.94, 121.34, 22.35, 0.54, 5.41],
        [-324.843, 124.655, 0, 0.5629, 22.9],
        [-327.336, 131.697, 25.541, 0.4698, 7.35],
        [-79.19, 316.86, 74.28, 0.41, 14.27],
      ]) {
        h.placeAbove(x, y, 5.698, yaw);
        if (z) h.place(x, y, z, yaw);
        h.vx = speed * Math.cos(yaw);
        h.vy = speed * Math.sin(yaw);
        fly(h, level(1, 0), 6, (h) => {
          const [at, clear] = [
            `from ${x}, at ${h.x.toFixed(1)}`,
            game.solids.distanceAt(h.x, h.y, h.z + H.size.middle),
          ];
          if (clear > 10) expect(h.landed, at).toBe(false);
        });
      }
    });

    it('starts afresh once it has been let down: helped again only from the speed it is helped from', () => {
      const steps: Ground = {
        bounds: WIDE.bounds,
        heightAt: (x) => 0.4 * (Math.min(50, Math.max(0, x)) + Math.max(0, x - 150)),
      };
      const h = at(steps, 5, 10, 20);
      until(h, level(1, 0), (h) => h.x > 60);
      until(h, { ...level(0.1, 0), lift: -0.001 }, (h) => h.x > 146);
      expect(h.speed).toBeLessThan(H.overFrom);
      until(h, level(0.1, 0), (h) => h.landed);
      expect(h.landed).toBe(true);
    });

    it('goes up a hill as it would have at something that stands in its way there, which is the player’s to go round', () => {
      const tower: Block = {
        name: 'a tower',
        kind: 'tower',
        x: 60,
        y: 0,
        z: 0,
        yaw: 0,
        length: 6,
        width: 6,
        height: 90,
      };
      const solids = new Solids({ middle: H.size.middle, radius: H.size.rotorRadius }, [tower]);
      const h = new Helicopter(hill(0.6), { x: -20, y: 0, yaw: 0 }, solids);
      h.place(-20, 0, 3, 0);
      h.vx = 20;
      until(h, level(1, 0), (h) => {
        expect(h.landed, `at ${h.x.toFixed(1)}`).toBe(false);
        return solids.touched;
      });
      expect(h.x).toBeGreaterThan(45);
    });

    it("goes under both of the island's bridges as low as it did, either way, and touches neither", () => {
      const game = new Game({ random: seeded(1) });
      const h = game.helicopter;
      const { rotorRadius, middle } = H.size;
      let tried = 0;
      for (const { id, opening } of COLLECTIBLES.filter((c) => c.id.endsWith('bridge')))
        for (const way of [0, Math.PI])
          for (const speed of [8, 14, 20])
            for (const down of [0.3, 1.5, 3]) {
              const yaw = opening.yaw + way;
              const z = opening.z + opening.height / 2 - rotorRadius - middle - down;
              const [x, y] = [opening.x - 25 * Math.cos(yaw), opening.y - 25 * Math.sin(yaw)];
              if (z < h.floorAt(x, y) + 0.5 || z < h.floorAt(opening.x, opening.y) + 0.5) continue;
              h.place(x, y, z, yaw);
              h.vx = speed * Math.cos(yaw);
              h.vy = speed * Math.sin(yaw);
              const past = () => (h.x - opening.x) * Math.cos(yaw) + (h.y - opening.y) * Math.sin(yaw);
              for (let f = 0; f < 600 && past() < 5; f++) {
                game.step(DT, level(1, 0));
                expect(game.solids.touched, `${id} at ${speed}, ${down} under it, ${past().toFixed(1)} past`).toBe(
                  false,
                );
              }
              expect(past(), `${id} at ${speed}, ${down} under it`).toBeGreaterThanOrEqual(5);
              tried++;
            }
      expect(tried).toBeGreaterThan(15);
    });

    it('is carried over it going backward, and across, as well as ahead', () => {
      const back = new Helicopter(hill(0.6));
      back.place(-20, 0, 2, Math.PI);
      fly(back, level(-1, 0), 12, (h) => expect(h.landed).toBe(false));
      expect(back.x).toBeGreaterThan(30);
      const across = new Helicopter(hill(0.6));
      across.place(-20, 0, 2, Math.PI / 2);
      fly(across, { forward: 0, turn: 0, lift: 0, strafe: -1 }, 12, (h) => expect(h.landed).toBe(false));
      expect(across.x).toBeGreaterThan(30);
    });

    it('is set on it with the lift down, however little, as it was', () => {
      for (const lift of [-0.05, -1]) {
        const h = at(hill(0.5), 5, 20);
        until(h, { forward: 1, turn: 0, lift }, (h) => h.landed);
        expect(h.landed, `lift ${lift}`).toBe(true);
        expect(h.x).toBeLessThan(20);
      }
    });

    it('is not slowed for one that it is let down onto', () => {
      const h = at(hill(1.5), 5, 26, 20);
      until(h, { ...level(1, 0), lift: -0.02 }, (h) => {
        if (!h.landed) expect(h.speed, `at ${h.x.toFixed(1)}`).toBeGreaterThan(24.5);
        return h.landed;
      });
    });

    it('can be crept onto it, too slow to be carried over', () => {
      const h = new Helicopter(hill(0.5));
      h.place(-5, 0, 0.4, 0);
      until(h, level(0.12, 0), (h) => h.landed);
      expect(h.landed).toBe(true);
    });

    it('holds its height to the hair where the land does not rise into its way: level, falling away, or lower than it flies', () => {
      const falls: Ground = { bounds: WIDE.bounds, heightAt: (x) => -Math.max(0, x) * 0.5 };
      const bumps: Ground = { bounds: WIDE.bounds, heightAt: (x) => Math.sin(x / 10) + 1 };
      for (const [name, ground, up] of [
        ['level', WIDE, 0.2],
        ['falling away', falls, 0.2],
        ['bumps under it', bumps, 3.1],
      ] as const) {
        const h = new Helicopter(ground);
        h.place(-60, 0, up, 0);
        h.vx = 20;
        fly(h, level(1, 0), 8, (h) => expect(h.z, name).toBe(up));
        expect(h.x, name).toBeGreaterThan(5);
      }
    });

    it('goes the same way over it however the time is cut', () => {
      const over = (rate: number) => {
        const h = at(hill(1, 40), 5, 22);
        let least = Infinity;
        for (let f = 0; f < rate * 8; f++) {
          h.step(1 / rate, level(1, 0));
          least = Math.min(least, h.height);
        }
        return { x: h.x, z: h.z, least };
      };
      const fine = over(240);
      for (const rate of [60, 120]) {
        const it = over(rate);
        expect(Math.abs(it.x - fine.x), `along at ${rate}`).toBeLessThan(2);
        expect(Math.abs(it.z - fine.z), `up at ${rate}`).toBeLessThan(0.5);
        expect(it.least, `off the ground at ${rate}`).toBeGreaterThan(0);
      }
    });

    it('comes in off the water over a shore, and out over it, with no jump up', () => {
      // the sea to x = 0, and a beach that rises from a hand's breadth over it
      const shore: Ground = {
        bounds: WIDE.bounds,
        heightAt: (x) => (x > 0 ? 0.1 + x * 0.3 : 0),
        surfaceAt: (x) => (x > 0 ? NO_WATER : 0),
      };
      for (const [from, yaw] of [
        [-60, 0],
        [40, Math.PI],
      ]) {
        const h = new Helicopter(shore);
        h.placeAbove(from, 0, 0.3, yaw);
        let was = h.z;
        fly(h, level(1, 0), 5, (h) => {
          expect(h.landed, `at ${h.x.toFixed(1)}`).toBe(false);
          expect(h.z - was, `at ${h.x.toFixed(1)}`).toBeLessThanOrEqual(H.climbSpeed * DT + 1e-9);
          was = h.z;
        });
      }
    });

    it('on the island, low at speed from five hundred places, is seldom set down, and hardly ever but by a cliff it was put before', () => {
      const game = new Game({ random: seeded(1) });
      const { helicopter: h, waters, island } = game;
      const random = seeded(7);
      const { minX, maxX, minY, maxY } = h.bounds;
      let [runs, down, later] = [0, 0, 0];
      while (runs < 500) {
        const [x, y, yaw] = [minX + random() * (maxX - minX), minY + random() * (maxY - minY), random() * TURN];
        if (waters.levelAt(x, y) !== NO_WATER || island.ground.heightAt(x, y) < 1) continue;
        runs++;
        h.placeAbove(x, y, 5, yaw);
        h.vx = 20 * Math.cos(yaw);
        h.vy = 20 * Math.sin(yaw);
        let f = 0;
        while (f < 300 && !h.landed) {
          h.step(DT, level(1, 0));
          f++;
        }
        if (h.landed) down++;
        if (h.landed && f > 60) later++;
      }
      // half of them were, before it was carried over
      expect(down / runs).toBeLessThan(0.13);
      expect(later / runs, 'after the first second').toBeLessThan(0.03);
    });
  });

  it('flies over a ridge if it climbs, and is never in the ground', () => {
    const ridge = landscape((x) => Math.max(0, 12 - Math.abs(x - 40) * 0.8));
    const h = new Helicopter(ridge);
    h.place(0, 0, 4, 0);
    fly(h, { forward: 1, turn: 0, lift: 1 }, 6, (h) => {
      expect(h.z).toBeGreaterThanOrEqual(h.floor);
      expect(h.floor).toBe(h.floorAt(h.x, h.y));
    });
    expect(h.x).toBeGreaterThan(60);
    expect(h.landed).toBe(false);
  });

  it('places itself above the ground there, kept between the ground and the ceiling', () => {
    const h = new Helicopter(ramp(0.5));
    h.placeAbove(20, 0, 7, 0.5);
    expect(h.floor).toBeCloseTo(0.5 * (20 + H.footprint), 9);
    expect(h.height).toBeCloseTo(7, 9);
    h.placeAbove(20, 0, -3, 0);
    expect(h.landed).toBe(true);
    h.placeAbove(20, 0, 1e4, 0);
    expect(h.z).toBe(H.ceiling);
    h.place(20, 0, -50, 0);
    expect(h.z).toBe(h.floor);
    h.placeAbove(1e4, 1e4, 3, 0);
    expect([h.x, h.y]).toEqual([h.bounds.maxX, h.bounds.maxY]);
    expect(h.height).toBeCloseTo(3, 9);
  });
});

describe('the rotor', () => {
  it('idles on the ground, and winds up to full as soon as it climbs', () => {
    const h = new Helicopter(FLAT);
    fly(h, IDLE, 3);
    expect(h.rotorSpeed).toBeCloseTo(H.rotorIdle, 9);
    fly(h, { forward: 0, turn: 0, lift: 1 }, 0.1);
    expect(h.rotorSpeed).toBeGreaterThan(H.rotorIdle);
    expect(h.rotorSpeed).toBeLessThan(H.rotorFull);
    fly(h, { forward: 0, turn: 0, lift: 1 }, 8);
    expect(h.rotorSpeed).toBeCloseTo(H.rotorFull, 2);
  });

  it('winds up on the first step a lift-off is asked for, while the skids are still on the ground', () => {
    // the rotor is what shows the player the stick was heard, before the climb can
    const h = new Helicopter(FLAT);
    h.step(DT, { forward: 0, turn: 0, lift: 1 });
    expect(h.rotorSpeed).toBeGreaterThan(H.rotorIdle);
  });

  it('stays at full speed in the air held there with nothing asked, and slows once it is landed and nothing asks it up', () => {
    const h = airborne(0, 0, 10, 0);
    h.rotorSpeed = H.rotorFull;
    fly(h, IDLE, 4, (h) => {
      expect(h.landed).toBe(false);
      expect(h.rotorSpeed).toBeCloseTo(H.rotorFull, 9);
    });
    fly(h, { forward: 0, turn: 0, lift: -1 }, 4);
    expect(h.landed).toBe(true);
    fly(h, IDLE, 5, (h) => expect(h.landed).toBe(true));
    expect(h.rotorSpeed).toBeCloseTo(H.rotorIdle, 2);
  });

  it('idles on the ground with nothing held, and stays landed', () => {
    const h = new Helicopter(FLAT);
    h.rotorSpeed = H.rotorFull;
    fly(h, IDLE, 6, (h) => expect(h.landed).toBe(true));
    expect(h.rotorSpeed).toBeCloseTo(H.rotorIdle, 2);
  });

  it('turns by its speed, kept within a turn, and the tail rotor turns at three times it', () => {
    const h = airborne();
    h.rotorSpeed = H.rotorFull;
    const wrapped = (a: number) => a - TURN * Math.floor(a / TURN);
    for (let f = 0; f < 600; f++) {
      h.step(DT, IDLE);
      expect(h.rotor).toBeGreaterThanOrEqual(0);
      expect(h.rotor).toBeLessThan(TURN);
      expect(h.tailRotor).toBeGreaterThanOrEqual(0);
      expect(h.tailRotor).toBeLessThan(TURN);
      expect(h.tailRotor).toBeCloseTo(wrapped(h.rotor * H.tailRotorRatio), 9);
    }
    h.rotor = 1;
    expect(h.tailRotor).toBeCloseTo(3, 12);
  });

  it('advances by its speed a frame', () => {
    const h = airborne();
    h.rotorSpeed = H.rotorFull;
    h.step(DT, IDLE);
    expect(h.rotor).toBeCloseTo(H.rotorFull * DT, 9);
  });
});

describe('knocked off something solid', () => {
  /** A wall across x = 20, which throws it straight back at half the speed it came. */
  const wall = {
    bounce: 0.5,
    holds: () => false,
    collide(body: { x: number; vx: number }) {
      if (body.x <= 20) return false;
      body.x = 20;
      body.vx = -0.5 * Math.abs(body.vx);
      return true;
    },
  };

  it('rocks the way it was thrown, and settles', () => {
    const h = new Helicopter(WIDE, { x: 0, y: 0, yaw: 0 }, wall);
    h.place(-20, 0, 20, 0);
    until(h, level(1, 0), (h) => h.vx < 0);
    const struck = h.pitch;
    let least = struck;
    fly(h, IDLE, 0.3, (h) => (least = Math.min(least, h.pitch)));
    expect(least, 'the nose is thrown up').toBeLessThan(struck - 0.1);
    fly(h, IDLE, 5);
    expect(Math.abs(h.pitch)).toBeLessThan(0.002);
    expect(h.speed).toBe(0);
  });

  it('rolls the way it was thrown by one at its side, by no more than the most however hard, and not on the ground', () => {
    /** Going at the wall sideways, its left or its right side to it, at `speed` from `z` up, until it has just been struck. */
    const struck = (left: boolean, speed: number, z = 20) => {
      const h = new Helicopter(WIDE, { x: 0, y: 0, yaw: 0 }, wall);
      h.place(19.9, 0, z, left ? -Math.PI / 2 : Math.PI / 2);
      h.vx = speed;
      until(h, IDLE, (h) => h.vx < 0);
      return h;
    };
    // its left side to the wall, it is thrown to its right, and leans that way
    expect(struck(true, 8).rollRate).toBeGreaterThan(0.5);
    expect(struck(false, 8).rollRate).toBeLessThan(-0.5);
    expect(struck(true, H.maxSpeed).rollRate).toBeLessThanOrEqual(H.knockMost + 0.5);
    const down = struck(true, 5, 0);
    expect([down.landed, down.rollRate, down.pitchRate]).toEqual([true, 0, 0]);
  });

  it('is never tilted past its limits by one, however hard', () => {
    for (const yaw of [0, 0.8, Math.PI / 2]) {
      const h = new Helicopter(WIDE, { x: 0, y: 0, yaw: 0 }, wall);
      h.place(15, 0, 20, yaw);
      h.vx = H.maxSpeed;
      fly(h, level(1, 0.5), 3, (h) => {
        expect(Math.abs(h.pitch)).toBeLessThanOrEqual(H.maxPitch + 1e-9);
        expect(Math.abs(h.roll)).toBeLessThanOrEqual(H.maxRoll + 1e-9);
      });
    }
  });
});

describe('placing it', () => {
  it('puts it where asked, stopped and level, and leaves the rotor alone', () => {
    const h = airborne(-20, 0, 10, 0);
    fly(h, { forward: 1, turn: 1, lift: 1 }, 1);
    const { rotor, rotorSpeed, thrust } = h;
    h.place(5, 6, 7, 1);
    expect([h.x, h.y, h.z, h.yaw]).toEqual([5, 6, 7, 1]);
    expect([h.vx, h.vy, h.vz, h.yawRate, h.pitch, h.roll]).toEqual([0, 0, 0, 0, 0, 0]);
    expect([h.rotor, h.rotorSpeed, h.thrust]).toEqual([rotor, rotorSpeed, thrust]);
    // and nothing it was in the middle of goes on: let be, it stays just where it was put
    fly(h, IDLE, 1);
    expect([h.x, h.y, h.z, h.yaw, h.pitch, h.roll]).toEqual([5, 6, 7, 1, 0, 0]);
  });

  it('keeps it inside the bounds and between the ground and the ceiling', () => {
    const h = new Helicopter(FLAT);
    h.place(1e4, -1e4, 1e4, 0);
    expect([h.x, h.y, h.z]).toEqual([h.bounds.maxX, h.bounds.minY, H.ceiling]);
    h.place(-1e4, 1e4, -5, 0);
    expect([h.x, h.y, h.z]).toEqual([h.bounds.minX, h.bounds.maxY, 0]);
  });

  it('wraps the heading into a turn', () => {
    const h = new Helicopter(FLAT);
    h.place(0, 0, 5, 3 * Math.PI);
    expect(h.yaw).toBeCloseTo(Math.PI, 12);
    h.place(0, 0, 5, -Math.PI);
    expect(h.yaw).toBeCloseTo(Math.PI, 12);
    h.place(0, 0, 5, TURN + 0.5);
    expect(h.yaw).toBeCloseTo(0.5, 12);
  });
});

describe('over water', () => {
  /** Ground at the sea with water over the half of it east of x = 0, which the helicopter is told of as it is told of its ground. */
  const bay = (level = 0) => ({
    ...landscape(() => level),
    surfaceAt: (x: number) => (x > 0 ? level : NO_WATER),
  });

  it('says its hover once: 1.5 m', () => {
    expect(HOVER_OVER_WATER).toBe(1.5);
  });

  it('is held 1.5 m over the surface when let down onto water: never landed, the rotor at full', () => {
    const h = new Helicopter(bay(3));
    h.place(50, 0, 40, 0);
    fly(h, { forward: 0, turn: 0, lift: -1 }, 20);
    expect(h.z).toBeCloseTo(3 + HOVER_OVER_WATER, 9);
    expect(h.floor).toBeCloseTo(3 + HOVER_OVER_WATER, 9);
    expect(h.vz).toBe(0);
    expect(h.landed).toBe(false);
    expect(h.overWater).toBe(true);
    expect(h.rotorSpeed).toBeGreaterThan(H.rotorFull - 0.01);
  });

  it('is eased onto the hover as onto the ground: it touches it no faster than the landing speed, from any height', () => {
    for (const from of [20, 60, 200]) {
      const h = new Helicopter(bay());
      h.place(50, 0, from, 0);
      let reached = Infinity;
      for (let f = 0; f < 60 * 30 && reached === Infinity; f++) {
        const before = h.vz;
        h.step(DT, { forward: 0, turn: 0, lift: -1 });
        if (h.z === h.floor) reached = -before;
      }
      expect(h.z).toBeCloseTo(HOVER_OVER_WATER, 9);
      expect(reached, `from ${from}`).toBeLessThanOrEqual(H.landSpeed * 1.2);
    }
  });

  it('can still fly, turn and skim over the water at the hover, and climb away from it', () => {
    const h = new Helicopter(bay());
    h.place(50, 0, 20, 0);
    fly(h, { forward: 0, turn: 0, lift: -1 }, 10);
    const yaw = h.yaw;
    fly(h, { forward: 1, turn: 1, lift: -1 }, 1.5);
    expect(h.yaw).not.toBe(yaw);
    expect(h.speed).toBeGreaterThan(5);
    expect(h.z).toBeCloseTo(HOVER_OVER_WATER, 9);
    fly(h, { forward: 0, turn: 0, lift: 1 }, 1);
    expect(h.z).toBeGreaterThan(HOVER_OVER_WATER + 5);
  });

  it('lands on the ground beside the water, and is lifted to the hover when it slides out over it', () => {
    const h = new Helicopter(bay());
    h.place(-10, 0, 0, 0);
    expect(h.landed).toBe(true);
    expect(h.overWater).toBe(false);
    h.place(10, 0, 0, 0);
    expect(h.landed).toBe(false);
    expect(h.z).toBeCloseTo(HOVER_OVER_WATER, 9);
  });

  it('is told nothing of water and is as it was: ground that has no surface lands it', () => {
    const h = new Helicopter(flatGround());
    h.place(50, 0, 40, 0);
    fly(h, { forward: 0, turn: 0, lift: -1 }, 20);
    expect([h.landed, h.overWater, h.z]).toEqual([true, false, 0]);
  });

  describe('on the island', () => {
    const spots = waterSpots();
    const letDown = (x: number, y: number) => {
      const game = new Game({ random: seeded(1) });
      game.helicopter.placeAbove(x, y, 45, 0);
      for (let f = 0; f < 60 * 20; f++) game.step(DT, { forward: 0, turn: 0, lift: -1 });
      return game.helicopter;
    };

    it.each(['lake', 'sea', 'river'] as const)('holds 1.5 m over a %s it is let down onto, never landed', (kind) => {
      const { x, y, level } = spots[kind];
      const h = letDown(x, y);
      expect(h.z, kind).toBeCloseTo(level + HOVER_OVER_WATER, 3);
      expect(h.landed).toBe(false);
      expect(h.overWater).toBe(true);
      expect(h.rotorSpeed).toBeGreaterThan(H.rotorFull - 0.01);
    });

    it('goes up a river with no step in it: held down onto it, it is never lifted at once', () => {
      const game = new Game({ random: seeded(1) });
      const { helicopter: h, island } = game;
      let most = 0;
      for (const { points: p } of island.rivers) {
        let was = NaN;
        for (let k = p.length - 4; k >= 4; k -= 4) {
          const [dx, dy] = [p[k - 4] - p[k], p[k - 3] - p[k + 1]];
          const steps = Math.ceil(Math.hypot(dx, dy) / 0.05);
          for (let s = 0; s < steps; s++) {
            const floor = h.floorAt(p[k] + (dx * s) / steps, p[k + 1] + (dy * s) / steps);
            most = Math.max(most, Math.abs(floor - was) || 0);
            was = floor;
          }
        }
      }
      // it stood up by 4.4 m between one square of a river and the next, and a twentieth of a metre along is a fall's height at the most
      expect(most).toBeLessThan(0.25);
    });

    it('lands on a beach at the water, whose ground is above it', () => {
      const { x, y, level } = spots.beach;
      const h = letDown(x, y);
      expect(h.landed).toBe(true);
      expect(h.overWater).toBe(false);
      expect(h.z).toBeCloseTo(h.floor, 9);
      expect(h.floor).toBeGreaterThanOrEqual(level - 1e-3);
      expect(h.rotorSpeed).toBeLessThan(H.rotorFull);
    });
  });
});

describe('where the ground and something solid leave no room between them', () => {
  /** How much too low the ring hangs: its tube's underside is this much under the top of the reach of a helicopter at its floor. */
  const SHORT = 0.6;
  const OPENING = 8;
  /** The floor over the water the ring hangs over: what it can come down to, and no lower. */
  const FLOOR = HOVER_OVER_WATER;
  const { middle, rotorRadius } = H.size;
  const LOW: Ring = {
    kind: 'ring',
    x: 0,
    y: 0,
    z: FLOOR + middle + rotorRadius - SHORT + 2 * RING.tube + OPENING,
    yaw: 0,
    opening: OPENING,
  };
  const overWater = { ...flatGround(), surfaceAt: () => 0 };
  const under = (ground: Ground = overWater, ring = LOW) => {
    const solids = new Solids({ middle, radius: rotorRadius });
    solids.set([ring]);
    return { solids, h: new Helicopter(ground, { x: -60, y: 0, yaw: 0 }, solids) };
  };
  /** What a step must leave: it is in nothing solid, and not under its floor. */
  const settled = (solids: Solids, h: Helicopter, when: string) => {
    expect(solids.inside(h).depth, `${when}: how far it is inside`).toBeLessThanOrEqual(1e-9);
    expect(h.z, `${when}: its height`).toBeGreaterThanOrEqual(h.floor);
  };

  it('is stopped under a ring it does not fit under, from every side, and never put up into its tube by the floor', () => {
    for (let k = 0; k < 24; k++) {
      const { solids, h } = under();
      const round = (k * TURN) / 24;
      // held down at the hover and flown flat out at the place under the ring's lowest, from 30 off
      h.place(Math.cos(round) * 30, Math.sin(round) * 30, 0, round + Math.PI);
      let nearest = Infinity;
      for (let f = 0; f < 240; f++) {
        h.step(DT, { forward: 1, turn: 0, lift: -1 });
        settled(solids, h, `from ${k} of 24, frame ${f}`);
        nearest = Math.min(nearest, Math.hypot(h.x, h.y));
      }
      // it did get there, and was held off
      expect(nearest, `from ${k} of 24`).toBeLessThan(5);
      expect(nearest, `from ${k} of 24`).toBeGreaterThan(1);
    }
  });

  it('is never left going on at a place it has been refused, from any side, so it is not held there', () => {
    let refused = 0;
    for (let k = 0; k < 48; k++) {
      const { solids, h } = under();
      const round = (k * TURN) / 48;
      h.place(Math.cos(round) * 30, Math.sin(round) * 30, 0, round + Math.PI);
      let held = 0;
      for (let f = 0; f < 300; f++) {
        const [x, y] = [h.x, h.y];
        // flown in, and then let go: what is left is the speed it was knocked back with
        h.step(DT, { forward: f < 200 ? 1 : 0, turn: 0, lift: -1 });
        settled(solids, h, `from ${k} of 48, frame ${f}`);
        // a move refused leaves it exactly where it was, and the next must not be refused for ever
        held = h.x === x && h.y === y ? held + 1 : 0;
        if (held) refused++;
        expect(held, `from ${k} of 48, frame ${f}`).toBeLessThan(3);
      }
    }
    expect(refused).toBeGreaterThan(10);
  });

  it('is knocked back the way it came, and can be flown away from there', () => {
    const { solids, h } = under();
    h.place(-30, 0, 0, 0);
    let back = 0;
    for (let f = 0; f < 240; f++) {
      h.step(DT, { forward: 1, turn: 0, lift: -1 });
      back = Math.min(back, h.vx);
    }
    expect(back).toBeLessThan(-1);
    expect(back).toBeGreaterThanOrEqual(-H.maxSpeed * solids.bounce);
    const held = h.x;
    fly(h, { forward: -1, turn: 0, lift: 0 }, 3, (at) => settled(solids, at, 'backing away'));
    expect(h.x).toBeLessThan(held - 10);
  });

  it('is not put up into a ring by land that rises under it', () => {
    // a rise under the ring as high as leaves no room, and level either side of it, crossed both ways
    const hill = landscape((x) => Math.max(0, FLOOR * (1 - Math.abs(x) / 12)));
    for (const way of [0, Math.PI]) {
      const { solids, h } = under(hill);
      // as high as clears all but the top of the rise, so it is still flying when it gets under the ring
      h.place(-30 * Math.cos(way), 0, 1.4, way);
      for (let f = 0; f < 300; f++) {
        h.step(DT, { forward: 1, turn: 0, lift: HOVER_LIFT });
        settled(solids, h, `facing ${way.toFixed(1)}, frame ${f}`);
      }
      expect(Math.abs(h.x), `facing ${way.toFixed(1)}`).toBeLessThan(5);
    }
  });

  it('is not let down into a block by land that falls away under its skids, sliding off a bank toward it', () => {
    // a bank at 10 that falls away east of 0, and a block at its foot whose top the helicopter is higher than, landed
    const bank = landscape((x) => (x < 0 ? 10 : Math.max(0, 10 - 0.5 * x)));
    const block: Block = { name: 'a block', kind: 'tower', x: 9, y: 0, z: 0, yaw: 0, length: 6, width: 20, height: 8 };
    const solids = new Solids({ middle, radius: rotorRadius }, [block]);
    const h = new Helicopter(bank, { x: -20, y: 0, yaw: 0 }, solids);
    h.place(1, 0, 0, 0);
    expect(h.landed).toBe(true);
    h.vx = H.maxSpeed;
    let touched = 0;
    for (let f = 0; f < 120; f++) {
      h.step(DT, IDLE);
      settled(solids, h, `frame ${f}`);
      if (solids.touched) touched++;
    }
    expect(touched).toBeGreaterThan(0);
  });

  it('slides off the edge of something buried under it and lands beside it, and is not hung over the ground there', () => {
    // a block whose top is a hand under the ground, as a deck's end is in its bank: the ball it is reaches down to it
    const top = middle - rotorRadius + 0.05;
    const block: Block = {
      name: 'a buried end',
      kind: 'deck',
      x: -5,
      y: 0,
      z: top - 3,
      yaw: 0,
      length: 10,
      width: 8,
      height: 3,
    };
    const solids = new Solids({ middle, radius: rotorRadius }, [block]);
    const h = new Helicopter(FLAT, { x: 40, y: 0, yaw: 0 }, solids);
    h.place(0.3, 0, 3, 0);
    let frames = 0;
    for (; frames < 1200 && !h.landed; frames++) {
      h.step(DT, { forward: 0, turn: 0, lift: -1 });
      settled(solids, h, `frame ${frames}`);
    }
    expect(h.landed, `after ${frames} frames, at ${h.x}, ${h.height} up`).toBe(true);
    // beside where it was let down, and not thrown clear
    expect(h.x).toBeGreaterThan(0.3);
    expect(h.x).toBeLessThan(1.5);
  });

  it('is put clear of it, over the ground, when it is put where there is no room', () => {
    const { solids, h } = under();
    for (const [x, y] of [
      [0, 0],
      [0.5, 0],
      [0, -1],
      [-1, 1],
    ]) {
      h.place(x, y, 0, 0);
      settled(solids, h, `put at ${x}, ${y}`);
      expect([h.x, h.y, h.vx, h.vy, h.vz].every(Number.isFinite)).toBe(true);
    }
  });

  it('is clear after one step when a ring is hung where it already is', () => {
    const { solids, h } = under();
    solids.set([]);
    h.place(0.2, 0.1, 0, 0);
    solids.set([LOW]);
    expect(solids.inside(h).depth).toBeGreaterThan(0.5);
    h.step(DT, { forward: 0, turn: 0, lift: 0 });
    settled(solids, h, 'the step after');
  });

  it('flies under a ring it does fit under, at the hover, and is not touched', () => {
    const { solids, h } = under(overWater, { ...LOW, z: LOW.z + SHORT + 0.1 });
    h.place(-30, 0, 0, 0);
    for (let f = 0; f < 240 && h.x < 20; f++) {
      h.step(DT, { forward: 1, turn: 0, lift: -1 });
      expect(solids.touched, `frame ${f}`).toBe(false);
    }
    expect(h.x).toBeGreaterThanOrEqual(20);
  });
});
