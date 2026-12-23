import { describe, expect, it } from 'vitest';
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
import { RING, type Ring } from '../src/mission';
import { seeded } from '../src/random';
import { Solids, type Block } from '../src/solids';
import { NO_WATER } from '../src/water';
import { DT, flatGround, landscape, waterSpots } from './helpers';

const H = HELICOPTER;
const TURN = Math.PI * 2;

/** Level at the sea, which is what most of these are flown over: the island's slopes come after. */
const FLAT = flatGround();

/** A helicopter in the air, at the middle of the ground unless told, facing +x so a flight has room. */
function airborne(x = 0, y = 0, z = 10, yaw = 0) {
  const h = new Helicopter(FLAT);
  h.place(x, y, z, yaw);
  return h;
}

/**
 * The stick held level, at the lift that holds the height, for the tests that fly to try something else (the speed,
 * a turn, an edge) and want it plain that the height is held.
 */
const level = (forward: number, turn: number): Controls => ({ forward, turn, lift: HOVER_LIFT });

/** Brought down by the lift held down until it lands: how long that took, and how fast it was going as the skids touched. */
function comeDown(h: Helicopter, limit = 3000) {
  let frames = 0;
  let speed = 0;
  for (let before = h.vz; frames < limit; frames++) {
    before = h.vz;
    h.step(DT, { forward: 0, turn: 0, lift: -1 });
    if (h.landed) {
      speed = -before;
      break;
    }
  }
  return { seconds: frames * DT, speed };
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
  it('climbs at the climb speed with lift held', () => {
    const h = new Helicopter(FLAT);
    fly(h, { forward: 0, turn: 0, lift: 1 }, 1);
    expect(h.vz).toBeCloseTo(H.climbSpeed, 9);
    expect(h.z).toBeGreaterThan(3);
    expect(h.landed).toBe(false);
  });

  it('reaches the ceiling exactly, and stops there however long lift is held', () => {
    const h = new Helicopter(FLAT);
    fly(h, { forward: 0, turn: 0, lift: 1 }, 24, (h) => expect(h.z).toBeLessThanOrEqual(H.ceiling));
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
    fly(h, { forward: 0, turn: 0, lift: 1 }, 24);
    expect(h.z).toBe(H.ceiling);
    fly(h, IDLE, 3);
    expect(h.z).toBe(H.ceiling);
  });

  it('lands from thirty metres by Shift within four seconds, and no slower than the old way down', () => {
    const h = airborne(0, 0, 30);
    const { seconds } = comeDown(h);
    expect(h.landed).toBe(true);
    // the old way down, a straight 12 m/s with no settle, took 2.9 s from here: the settle may cost under half a second
    expect(seconds).toBeLessThan(4);
    expect(seconds).toBeLessThanOrEqual(2.9 + 0.5);
  });

  it('touches down no faster than the landing speed, from any height', () => {
    for (const z of [3, 5, 12, 30, 100]) {
      const h = airborne(0, 0, z);
      const { speed } = comeDown(h);
      expect(h.landed, `from ${z}`).toBe(true);
      expect(speed, `from ${z}`).toBeLessThanOrEqual(H.landSpeed + 1e-9);
    }
  });

  it('is eased over the last of the way down: at full speed above the settle, held to the landing speed within it', () => {
    const h = airborne(0, 0, 100);
    let fastest = 0;
    fly(h, { forward: 0, turn: 0, lift: -1 }, 20, (h) => {
      if (h.height > H.settle + 1) fastest = Math.min(fastest, h.vz);
      if (h.height < 0.2 && !h.landed) expect(h.vz).toBeGreaterThanOrEqual(-H.landSpeed - 1e-9);
    });
    expect(fastest).toBe(-H.climbSpeed);
    expect(h.landed).toBe(true);
  });

  it('can brake from the climb speed to the landing speed inside the settle', () => {
    const brake = (H.climbSpeed ** 2 - H.landSpeed ** 2) / (2 * H.climbAccel);
    expect(brake).toBeLessThan(H.settle);
  });

  it('is not slowed by the settle above it, nor when a gentler descent is asked for', () => {
    const h = airborne(0, 0, H.settle + 20);
    fly(h, { forward: 0, turn: 0, lift: -1 }, 1);
    expect(h.vz).toBe(-H.climbSpeed);
    const slow = airborne(0, 0, 2);
    fly(slow, { forward: 0, turn: 0, lift: -0.1 }, 0.3);
    expect(slow.vz).toBeCloseTo(-0.1 * H.climbSpeed, 9);
  });

  it('settles at the floor over a hill and not at the sea', () => {
    const h = new Helicopter(landscape(() => 40));
    h.place(0, 0, 60, 0);
    const { speed } = comeDown(h, 600);
    expect(h.z).toBe(40);
    expect(speed).toBeLessThanOrEqual(H.landSpeed + 1e-9);
  });

  it('comes up and off the ground at the climb speed, the settle in no way holding it', () => {
    const h = new Helicopter(FLAT);
    fly(h, { forward: 0, turn: 0, lift: 1 }, 1);
    expect(h.vz).toBe(H.climbSpeed);
  });

  it('comes down at the climb speed with lift down', () => {
    const h = airborne(0, 0, 100);
    fly(h, { forward: 0, turn: 0, lift: -1 }, 2);
    expect(h.vz).toBe(-H.climbSpeed);
  });

  it('let go mid-climb, rises no further than the climb takes to stop, then holds', () => {
    const h = new Helicopter(FLAT);
    fly(h, { forward: 0, turn: 0, lift: 1 }, 3);
    expect(h.vz).toBe(H.climbSpeed);
    const z = h.z;
    let top = z;
    fly(h, IDLE, 4, (h) => (top = Math.max(top, h.z)));
    expect(top - z).toBeLessThanOrEqual(H.climbSpeed ** 2 / (2 * H.climbAccel) + 0.25);
    expect(h.vz).toBe(0);
    expect(h.z).toBeCloseTo(top, 9);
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
      fly(at, { forward: 0, turn: 0, lift }, 3);
      expect(at.vz, `lift ${lift}`).toBeCloseTo(lift * H.climbSpeed, 3);
    }
  });

  it('lands with lift down, and stays on the ground', () => {
    const h = airborne(0, 0, 12);
    fly(h, { forward: 0, turn: 0, lift: -1 }, 3);
    expect(h.z).toBe(0);
    expect(h.vz).toBe(0);
    expect(h.landed).toBe(true);
    fly(h, { forward: 0, turn: 0, lift: -1 }, 1, (h) => expect(h.vz).toBe(0));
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

describe('flying forward and back', () => {
  it('reaches top speed along its heading', () => {
    const h = airborne(-25, -25, 10, Math.PI / 4);
    fly(h, level(1, 0), 2.5);
    expect(h.speed).toBeCloseTo(H.maxSpeed, 6);
    expect(h.vx).toBeCloseTo(H.maxSpeed * Math.cos(Math.PI / 4), 6);
    expect(h.vy).toBeCloseTo(H.maxSpeed * Math.sin(Math.PI / 4), 6);
    expect(h.yaw).toBeCloseTo(Math.PI / 4, 12);
  });

  it('backs at the back speed, against its heading', () => {
    const h = airborne(20, 0, 10, 0);
    fly(h, level(-1, 0), 2);
    expect(h.vx).toBeCloseTo(-H.backSpeed, 6);
    expect(h.vy).toBeCloseTo(0, 9);
  });

  it('gets to speed no faster than it accelerates', () => {
    const h = airborne(0, 0, 10, 0);
    fly(h, level(1, 0), 0.5);
    expect(h.speed).toBeCloseTo(H.accel * 0.5, 6);
  });

  it('halves its speed in about 0.43 seconds with nothing asked', () => {
    const h = airborne(0, 0, 10, 0);
    h.vx = H.maxSpeed;
    fly(h, IDLE, 0.4333);
    expect(h.speed).toBeGreaterThan(H.maxSpeed * 0.49);
    expect(h.speed).toBeLessThan(H.maxSpeed * 0.51);
  });

  it('lets a drift across its heading die away', () => {
    const h = airborne(0, 0, 10, 0);
    h.vy = 8;
    fly(h, IDLE, 2);
    expect(Math.abs(h.vy)).toBeLessThan(0.05);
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
});

describe('sliding', () => {
  /** The stick level and pushed across, + to the left. */
  const across = (strafe: number, forward = 0, turn = 0): Controls => ({ forward, turn, lift: HOVER_LIFT, strafe });

  it('slides left and right at up to the slide speed, facing as it did and holding its height', () => {
    for (const way of [1, -1]) {
      const h = airborne(0, 0, 10, Math.PI / 6);
      // no faster than the most, on the way there or once it is
      fly(h, across(way), 3, (h) => expect(h.speed).toBeLessThanOrEqual(H.slideSpeed + 1e-9));
      const left = -h.vx * Math.sin(h.yaw) + h.vy * Math.cos(h.yaw);
      expect(left * way).toBeGreaterThan(H.slideSpeed * 0.99);
      expect(h.vx * Math.cos(h.yaw) + h.vy * Math.sin(h.yaw)).toBeCloseTo(0, 6);
      expect([h.yaw, h.z]).toEqual([Math.PI / 6, 10]);
    }
  });

  it('is most of the way to that speed inside a second, and slower for a stick pushed less', () => {
    const h = airborne();
    // gathering way, and not at it in a stride
    fly(h, across(1), 0.25);
    expect(h.vy).toBeGreaterThan(H.slideSpeed * 0.4);
    expect(h.vy).toBeLessThan(H.slideSpeed * 0.6);
    fly(h, across(1), 0.75);
    expect(h.vy).toBeGreaterThan(H.slideSpeed * 0.9);
    const half = airborne();
    fly(half, across(0.5), 3);
    expect(half.vy).toBeCloseTo(H.slideSpeed / 2, 2);
  });

  it('slides as it flies forward and as it climbs, and does both as well as it did', () => {
    const forward = airborne();
    fly(forward, across(1, 1), 2);
    // the two share its top speed, so a little is lost of each
    expect(forward.vx).toBeGreaterThan(H.maxSpeed * 0.9);
    expect(forward.vy).toBeGreaterThan(H.slideSpeed * 0.8);
    expect(forward.roll, 'banked into it').toBeLessThan(-0.2);
    const [climbing, only] = [airborne(), airborne()];
    fly(climbing, { ...across(1), lift: 1 }, 1);
    fly(only, { ...IDLE, lift: 1 }, 1);
    expect(climbing.vy).toBeGreaterThan(H.slideSpeed * 0.9);
    expect(climbing.z).toBe(only.z);
  });

  it('banks into a turn still, slid out of it', () => {
    const [turning, straight] = [airborne(), airborne()];
    fly(turning, across(-1, 1, 1), 1.5);
    fly(straight, across(-1, 1, 0), 1.5);
    expect(turning.roll).toBeLessThan(straight.roll - 0.1);
  });

  it('let go, dies away as any drift across its heading does', () => {
    const [slid, drifting] = [airborne(), airborne()];
    fly(slid, across(1), 1);
    drifting.vy = slid.vy;
    fly(slid, IDLE, 0.5);
    fly(drifting, IDLE, 0.5);
    expect(slid.vy).toBe(drifting.vy);
    fly(slid, IDLE, 2);
    expect(Math.abs(slid.vy)).toBeLessThan(0.05);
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

  it('banks into the slide, the left side down going left, and comes level when it is let go', () => {
    const left = airborne();
    fly(left, across(1), 1);
    expect(left.roll).toBeLessThan(-0.15);
    const right = airborne();
    fly(right, across(-1), 1);
    expect(right.roll).toBeGreaterThan(0.15);
    fly(right, IDLE, 2);
    expect(Math.abs(right.roll)).toBeLessThan(0.001);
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
      if (turn === 0) expect(Math.abs(h.vy)).toBeLessThanOrEqual(H.slideSpeed + 1e-9);
    }
  });

  it('does not slide on the ground: the skids are down', () => {
    const h = new Helicopter(FLAT);
    const { x, y } = h;
    fly(h, { forward: 0, turn: 0, lift: 0, strafe: 1 }, 2);
    expect([h.x, h.y, h.landed]).toEqual([x, y, true]);
  });

  it('stops on the edge of the world slid at it, and over water slides at the hover', () => {
    const h = airborne(0, 80, 10, 0);
    fly(h, across(1), 6);
    expect(h.y).toBe(h.bounds.maxY);
    expect(h.vy).toBe(0);
    const { lake } = waterSpots();
    const game = new Game({ random: seeded(1) });
    game.helicopter.placeAbove(lake.x, lake.y, 0, 0);
    for (let f = 0; f < 60; f++) game.step(DT, across(1));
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

  it('banks the left side down in a left turn while moving, and the right in a right', () => {
    const left = airborne();
    fly(left, level(1, 1), 1.5);
    expect(left.roll).toBeLessThan(-0.1);
    const right = airborne();
    fly(right, level(1, -1), 1.5);
    expect(right.roll).toBeGreaterThan(0.1);
  });

  it('does not bank in a turn when it is not moving', () => {
    const h = airborne();
    fly(h, level(0, 1), 2);
    expect(Math.abs(h.roll)).toBeLessThan(0.01);
  });

  it('pitches nose down flying forward and nose up backing, never past the limits', () => {
    const forward = airborne(-20, 0, 10, 0);
    fly(forward, level(1, 0), 1.5);
    expect(forward.pitch).toBeGreaterThan(0.2);
    const back = airborne(20, 0, 10, 0);
    fly(back, level(-1, 0), 1.5);
    expect(back.pitch).toBeLessThan(-0.2);
    for (const [h, sign] of [
      [forward, 1],
      [back, -1],
    ] as const)
      fly(h, level(sign, 1), 3, (h) => {
        expect(Math.abs(h.pitch)).toBeLessThanOrEqual(H.maxPitch + 1e-9);
        expect(Math.abs(h.roll)).toBeLessThanOrEqual(H.maxRoll + 1e-9);
      });
  });

  it('comes level again once it has landed', () => {
    const h = airborne(-20, 0, 10, 0);
    fly(h, { forward: 1, turn: 1, lift: 0 }, 1.5);
    fly(h, { forward: 0, turn: 0, lift: -1 }, 4);
    expect(h.landed).toBe(true);
    expect(Math.abs(h.pitch)).toBeLessThan(0.001);
    expect(Math.abs(h.roll)).toBeLessThan(0.001);
  });
});

describe('on the ground', () => {
  it('cannot fly forward or back, or turn', () => {
    const h = new Helicopter(FLAT);
    fly(h, { forward: 1, turn: 1, lift: 0 }, 2);
    expect([h.x, h.y, h.speed, h.yawRate]).toEqual([0, -18, 0, 0]);
    expect(h.yaw).toBeCloseTo(Math.PI / 2, 12);
    fly(h, { forward: -1, turn: -1, lift: -1 }, 2);
    expect([h.x, h.y, h.speed]).toEqual([0, -18, 0]);
    expect(h.yaw).toBeCloseTo(Math.PI / 2, 12);
  });

  it('slides to a stop when it is moving', () => {
    const h = new Helicopter(FLAT);
    h.vx = 10;
    h.vy = 4;
    fly(h, IDLE, 0.5);
    expect(h.x).toBeGreaterThan(0);
    expect(h.speed).toBeLessThan(0.3);
    fly(h, IDLE, 3);
    expect(h.speed).toBeLessThan(1e-6);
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
      for (const h of [east, north, west, south]) fly(h, level(1, 0), 6);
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
    fly(h, level(1, 0), 0.5);
    expect(h.x).toBe(h.bounds.maxX);
    const y = h.y;
    fly(h, level(1, 0), 0.5);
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
    fly(h, level(1, 0), 3, (h) => {
      expect(h.z).toBeGreaterThanOrEqual(h.floor);
      expect(h.vz).toBeGreaterThanOrEqual(0);
    });
    expect(h.landed).toBe(true);
    expect(h.x).toBeGreaterThan(4);
    // on the slope with the stick forward it is dragging its skids, and is slowing, not flying up it
    expect(h.speed).toBeLessThan(H.maxSpeed / 2);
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

describe('placing it', () => {
  it('puts it where asked, stopped and level, and leaves the rotor alone', () => {
    const h = airborne(-20, 0, 10, 0);
    fly(h, { forward: 1, turn: 1, lift: 1 }, 1);
    const rotor = h.rotor;
    h.place(5, 6, 7, 1);
    expect([h.x, h.y, h.z, h.yaw]).toEqual([5, 6, 7, 1]);
    expect([h.vx, h.vy, h.vz, h.yawRate, h.pitch, h.roll]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(h.rotor).toBe(rotor);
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
      let touched = Infinity;
      for (let f = 0; f < 60 * 30 && touched === Infinity; f++) {
        const before = h.vz;
        h.step(DT, { forward: 0, turn: 0, lift: -1 });
        if (h.z === h.floor) touched = -before;
      }
      expect(h.z).toBeCloseTo(HOVER_OVER_WATER, 9);
      expect(touched, `from ${from}`).toBeLessThanOrEqual(H.landSpeed + 1e-9);
    }
  });

  it('can still fly, turn and skim over the water at the hover, and climb away from it', () => {
    const h = new Helicopter(bay());
    h.place(50, 0, 20, 0);
    fly(h, { forward: 0, turn: 0, lift: -1 }, 10);
    const yaw = h.yaw;
    fly(h, { forward: 1, turn: 1, lift: -1 }, 1);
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
