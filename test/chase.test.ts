/**
 * The chase camera, stepped headless: where it settles, how fast it gets there, that it never goes under the ground
 * nor into a tree, how it shows the way the helicopter is flown, and the fixed view the pictures are taken from.
 */
import { describe, expect, it } from 'vitest';
import { Camera } from 'artshape-render/gpu/camera';
import { Canopy } from '../src/canopy';
import { checkCamera, insideCrown } from '../src/invariants';
import { CHASE, ChaseCamera, fovFor, type Distances, type Followed, type Heights, type Point } from '../src/chase';
import { LEVELS, PACKAGES, STRUCTURES } from '../src/arena';
import { HELICOPTER, HOVER_LIFT, Helicopter, IDLE, type Controls } from '../src/helicopter';
import { TREE_STRIDE } from '../src/island';
import { placeFrame } from '../src/matrix';
import { bareMetal, glass, painted, skids } from '../src/heli-mesh';
import type { Game } from '../src/game';
import type { Gate } from '../src/mission';
import { Solids, type Block } from '../src/solids';
import { DT, canopyKinds, newGame, thickestWood } from './helpers';

function near(a: Point, b: Point, tolerance = 1e-9) {
  for (let k = 0; k < 3; k++) expect(Math.abs(a[k] - b[k])).toBeLessThanOrEqual(tolerance);
}

/** Land that rises to +x at one a unit from the origin, and is level behind it: a camera behind something flying up it is under the slope. */
const RAMP = { heightAt: (x: number) => Math.max(0, x) };

describe('snap', () => {
  it.each([0, Math.PI / 2, 2.2])('puts it behind and above, looking ahead, at a heading of %f', (yaw) => {
    const cam = new ChaseCamera();
    cam.snap({ x: 4, y: -7, z: 3, yaw });
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    near(cam.position, [4 - 15 * c, -7 - 15 * s, 9.5]);
    near(cam.target, [4 + 5 * c, -7 + 5 * s, 4.5]);
  });

  it('is held above the ground under it, when that is higher than the helicopter and what it settles at', () => {
    const cam = new ChaseCamera(RAMP);
    // flying toward -x low over the ground, with the camera 15 behind it at +x, where the ground is 15 high
    cam.snap({ x: 0, y: 0, z: 2, yaw: Math.PI });
    near(cam.position, [15, 0, 15 + CHASE.minHeight]);
    near(cam.target, [-5, 0, 3.5]);
  });

  it('chases again after a park', () => {
    const cam = new ChaseCamera();
    cam.park(0, 0);
    cam.snap({ x: 0, y: 0, z: 0, yaw: 0 });
    expect(cam.mode).toBe('chase');
  });
});

describe('step', () => {
  it('settles within a quarter unit in a second of being moved 10 away', () => {
    const cam = new ChaseCamera();
    const f = { x: 0, y: 0, z: 5, yaw: 0.4 };
    cam.snap(f);
    f.x += 10;
    const settled = new ChaseCamera();
    settled.snap(f);
    for (let n = 0; n < 60; n++) cam.step(DT, f);
    const gap = Math.hypot(...cam.position.map((v, k) => v - settled.position[k]));
    expect(gap).toBeLessThan(0.25);
    expect(gap).toBeGreaterThan(0);
  });

  it('eases and does not jump: one step goes part of the way', () => {
    const cam = new ChaseCamera();
    const f = { x: 0, y: 0, z: 5, yaw: 0 };
    cam.snap(f);
    f.x = 10;
    cam.step(DT, f);
    const k = 1 - Math.exp(-CHASE.ease * DT);
    expect(cam.position[0]).toBeCloseTo(-15 + 10 * k, 9);
    const a = 1 - Math.exp(-CHASE.aimEase * DT);
    expect(cam.target[0]).toBeCloseTo(5 + 10 * a, 9);
  });

  it('is the same however the time is cut up, when what it follows stays put', () => {
    const f = { x: 12, y: 3, z: 8, yaw: 1 };
    const one = new ChaseCamera();
    const two = new ChaseCamera();
    // behind it, and then left five behind and to the side of it, and turned half a radian
    for (const cam of [one, two]) cam.snap({ x: 8, y: 0, z: 7, yaw: 0.5 });
    one.step(0.1, f);
    two.step(0.05, f);
    two.step(0.05, f);
    near(one.position, two.position);
    near(one.target, two.target);
  });

  it('never goes below the lowest height, following something under the ground', () => {
    const cam = new ChaseCamera();
    const f = { x: 0, y: 0, z: -5, yaw: 0 };
    cam.snap(f);
    expect(cam.position[2]).toBe(CHASE.minHeight);
    for (let n = 0; n < 120; n++) {
      cam.step(DT, f);
      expect(cam.position[2]).toBeGreaterThanOrEqual(CHASE.minHeight);
    }
  });

  it('never goes below the lowest height above the ground under it, following a helicopter down a slope', () => {
    const cam = new ChaseCamera(RAMP);
    const f = { x: 20, y: 0, z: 21, yaw: Math.PI };
    cam.snap(f);
    for (let n = 0; n < 240; n++) {
      f.x -= 0.2;
      f.z = Math.max(0, f.x) + 1;
      cam.step(DT, f);
      expect(cam.position[2]).toBeGreaterThanOrEqual(RAMP.heightAt(cam.position[0]) + CHASE.minHeight - 1e-9);
    }
  });

  it('never goes below the lowest height, at the ground with a low setting', () => {
    const cam = new ChaseCamera();
    const was = CHASE.up;
    CHASE.up = -3;
    try {
      const f = { x: 0, y: 0, z: 0, yaw: 0 };
      cam.snap(f);
      for (let n = 0; n < 120; n++) {
        cam.step(DT, f);
        expect(cam.position[2]).toBeGreaterThanOrEqual(CHASE.minHeight);
      }
    } finally {
      CHASE.up = was;
    }
  });

  it('writes its two points in place', () => {
    const cam = new ChaseCamera();
    const { position, target } = cam;
    cam.snap({ x: 1, y: 1, z: 1, yaw: 1 });
    cam.step(DT, { x: 9, y: 9, z: 9, yaw: 0 });
    cam.park(0, 0);
    expect(cam.position).toBe(position);
    expect(cam.target).toBe(target);
  });
});

const DEGREES = 180 / Math.PI;

/** The short way round from `b` to `a`, in degrees. */
const between = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b)) * DEGREES;

/** Which way the camera looks, seen from above. */
const facing = (cam: ChaseCamera) => Math.atan2(cam.target[1] - cam.position[1], cam.target[0] - cam.position[0]);

/** Where a point is drawn on a wide screen, right and up from its middle in halves of it, by the renderer's own camera set as the page sets it. */
const onScreen = (cam: ChaseCamera, q: Point) => screenOf(cam)(q);

/** The same for any number of points, seen as the camera is now. */
function screenOf(cam: ChaseCamera): (q: Point) => { x: number; y: number } {
  const lens = new Camera();
  lens.position = cam.position;
  lens.target = cam.target;
  lens.aspect = 1.6;
  lens.fov = fovFor(1.6, cam.wide);
  lens.roll = cam.roll;
  lens.update();
  const m = lens.viewProjection;
  const at = (row: number, q: Point) => m[row] * q[0] + m[row + 4] * q[1] + m[row + 8] * q[2] + m[row + 12];
  return (q) => ({ x: at(0, q) / at(3, q), y: at(1, q) / at(3, q) });
}

/** How far up the camera looks, in degrees: less than nothing looking down. */
const upward = (cam: ChaseCamera) => {
  const [x, y, z] = cam.target.map((v, k) => v - cam.position[k]);
  return Math.atan2(z, Math.hypot(x, y)) * DEGREES;
};

/** The helicopter's body as it is drawn, but for its rotors, which are seen through: the corners of each triangle, about its skids. */
const BODY: Point[][] = [painted(), bareMetal(), skids(), glass().clear, glass().smoked].flatMap(
  ({ positions: at, indices }) =>
    Array.from({ length: indices.length / 3 }, (_, k) =>
      [0, 1, 2].map((corner): Point => {
        const o = indices[k * 3 + corner] * 3;
        return [at[o], at[o + 1], at[o + 2]];
      }),
    ),
);

/** Whether the body of a helicopter level at `f`, facing +x, is between the camera and a point. */
function hidden(cam: ChaseCamera, f: Followed, q: Point): boolean {
  const eye = [cam.position[0] - f.x, cam.position[1] - f.y, cam.position[2] - f.z];
  const way = [q[0] - f.x - eye[0], q[1] - f.y - eye[1], q[2] - f.z - eye[2]];
  const cross = (a: number[], b: number[]) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const less = (a: number[], b: number[]) => a.map((v, k) => v - b[k]);
  return BODY.some(([a, b, c]) => {
    const e = less(b, a),
      g = less(c, a);
    const n = cross(way, g);
    const across = dot(e, n);
    if (Math.abs(across) < 1e-12) return false;
    const from = less(eye, a);
    const u = dot(from, n) / across;
    const m = cross(from, e);
    const v = dot(way, m) / across;
    const t = dot(g, m) / across;
    return u >= 0 && v >= 0 && u + v <= 1 && t > 0 && t < 0.999;
  });
}

describe('how it is flown, shown', () => {
  /** Level ground with nothing near its edge, so that a run at top speed is never stopped by one. */
  const OPEN_GROUND = { heightAt: () => 0, bounds: { minX: -4000, minY: -4000, maxX: 4000, maxY: 4000 } };
  /** A helicopter in the air over that with its rotor up to speed, and the camera behind it, at top speed if `fast`. */
  function flying(height = 60, fast = false) {
    const heli = new Helicopter(OPEN_GROUND);
    heli.place(0, 0, height, 0);
    heli.rotorSpeed = HELICOPTER.rotorFull;
    const cam = new ChaseCamera();
    cam.snap(heli);
    const fly = (seconds: number, controls: Partial<Controls>, each?: () => void) => {
      for (let n = 0; n < Math.round(seconds / DT); n++) {
        heli.step(DT, { ...IDLE, ...controls });
        cam.step(DT, heli);
        each?.();
      }
    };
    if (fast) fly(5, { forward: 1 });
    return { heli, cam, fly };
  }
  /** How far the camera is behind what it follows, across the ground. */
  const behind = (cam: ChaseCamera, f: Followed) => Math.hypot(cam.position[0] - f.x, cam.position[1] - f.y);
  /** Something flown level along +x, high up, with whatever else is said of it. */
  const flown = (how: Partial<Followed>): Followed => ({ x: 0, y: 0, z: 60, yaw: 0, height: 60, ...how });
  /** The camera settled behind that. */
  const settled = (how: Partial<Followed>, cam = new ChaseCamera()) => {
    cam.snap(flown(how));
    return cam;
  };

  it.each([
    ['at top speed', true, 1],
    ['at top speed the other way', true, -1],
    ['turning on the spot', false, 1],
    ['turning on the spot the other way', false, -1],
  ])('looks along the nose all through a full turn and out of it, %s', (_, fast, turn) => {
    const { heli, cam, fly } = flying(60, fast);
    const forward = fast ? 1 : 0;
    let most = 0;
    const watch = () => (most = Math.max(most, Math.abs(between(facing(cam), heli.yaw))));
    fly(2, { forward, turn }, watch);
    fly(1.5, { forward }, watch);
    // under six degrees off it, and held to eight, so that a helicopter that turns a little quicker does not fail the
    // camera; it was 27 at top speed and 21 on the spot when it was only eased after
    expect(most).toBeLessThan(8);
    expect(most).toBeGreaterThan(0);
  });

  it('turns more smoothly than the nose does, into a turn, back the other way and out of it', () => {
    const { heli, cam, fly } = flying(60, true);
    let was = facing(cam),
      yaw = heli.yaw,
      rate = 0,
      yawing = 0,
      most = 0,
      nose = 0;
    const watch = () => {
      const now = between(facing(cam), was),
        turning = between(heli.yaw, yaw);
      most = Math.max(most, Math.abs(now - rate));
      nose = Math.max(nose, Math.abs(turning - yawing));
      [rate, yawing, was, yaw] = [now, turning, facing(cam), heli.yaw];
    };
    fly(1.5, { forward: 1, turn: 1 }, watch);
    fly(1.5, { forward: 1, turn: -1 }, watch);
    fly(1.5, { forward: 1 }, watch);
    expect(rate).toBeCloseTo(0, 1);
    // 0.28 degrees a step against the nose's 0.35; with its aim not eased at all it was 1.8
    expect(most).toBeLessThan(nose);
  });

  it('aims into the turn, further the harder it is, and no further than the most', () => {
    const aim = (yawRate: number) => {
      const { target } = settled({ yawRate });
      return Math.atan2(target[1], target[0]);
    };
    expect(aim(0)).toBe(0);
    expect(aim(1)).toBeCloseTo(CHASE.lead, 9);
    expect(aim(-1)).toBeCloseTo(-CHASE.lead, 9);
    expect(aim(10)).toBeCloseTo(CHASE.leadMost, 9);
    expect(aim(-10)).toBeCloseTo(-CHASE.leadMost, 9);
  });

  it('comes round the short way when the heading goes past half a turn', () => {
    const cam = new ChaseCamera();
    cam.snap(flown({ yaw: Math.PI - 0.05 }));
    for (let n = 0; n < 60; n++) {
      cam.step(DT, flown({ yaw: -Math.PI + 0.05 }));
      // behind it is +x, and it never goes round by the nose to get there
      expect(cam.position[0]).toBeGreaterThan(14.9);
    }
    near(cam.position, settled({ yaw: -Math.PI + 0.05 }).position, 0.1);
  });

  it('falls back as the nose goes down for speed, and as it comes up to stop', () => {
    const { vx, still } = { vx: 15, still: 0 };
    const at = (how: Partial<Followed>) => behind(settled(how), flown(how));
    expect(at({ vx, pitch: 0.28 })).toBeCloseTo(at({ vx }) + CHASE.surge * 0.28, 9);
    expect(at({ vx, pitch: -0.28 })).toBeCloseTo(at({ vx }) + CHASE.flare * 0.28, 9);
    // a nose put down that is not moving it yet moves nothing, and one that is up does, since it takes the tail down
    expect(at({ vx: still, pitch: 0.28 })).toBeCloseTo(CHASE.back, 9);
    expect(at({ vx: still, pitch: -0.28 })).toBeCloseTo(CHASE.back + CHASE.flare * 0.28, 9);
    // and flown: off from the hover it is left behind a little, and once stopped it is where it was
    const { heli, cam, fly } = flying();
    expect(behind(cam, heli)).toBeCloseTo(CHASE.back, 9);
    fly(4, { forward: 1 });
    const cruising = behind(cam, heli);
    expect(cruising).toBeGreaterThan(CHASE.back + 3);
    expect(cruising).toBeLessThan(CHASE.back + 6);
    fly(8, {});
    expect(behind(cam, heli)).toBeCloseTo(CHASE.back, 1);
  });

  it.each([
    [26, -1],
    [26, 0],
    [18, -1],
    [12, -1],
    [12, 0],
    [6, -1],
    [0, -1],
  ])('keeps the whole tail on a wide screen as it stops from %d, the stick at %d', (from, forward) => {
    // the nose comes up by as much as 28 degrees to stop it, and takes the tail down: with the camera closing in as well
    // the tail was off the bottom of the screen for over a second, held back or only let go of
    const { heli, cam, fly } = flying();
    for (let n = 0; n < 600 && heli.speed < from - 0.5; n++) fly(DT, { forward: 1 });
    const { tailRotorAt: hub, tailRotorRadius } = HELICOPTER.size;
    // every corner of the body behind its middle, and the disc its tail rotor's blades go round in
    const tail = BODY.flat().filter((q) => q[0] < 0);
    for (let k = 0; k < 16; k++) {
      const round = (k * Math.PI) / 8;
      tail.push([hub[0] + Math.cos(round) * tailRotorRadius, hub[1], hub[2] + Math.sin(round) * tailRotorRadius]);
    }
    const frame = new Float32Array(16);
    let [nose, lowest] = [0, 1];
    fly(3, { forward }, () => {
      placeFrame(frame, 0, heli.x, heli.y, heli.z, heli.yaw, heli.pitch, heli.roll);
      const drawn = screenOf(cam);
      for (const q of tail) {
        const at = [0, 1, 2].map((k) => frame[k] * q[0] + frame[4 + k] * q[1] + frame[8 + k] * q[2] + frame[12 + k]);
        lowest = Math.min(lowest, drawn(at as Point).y);
      }
      nose = Math.min(nose, heli.pitch);
    });
    expect(nose, 'the nose came up').toBeLessThan(-0.2);
    expect(lowest).toBeGreaterThan(-1);
  });

  it('looks down after the tail as the nose comes up, and no further for being low as well', () => {
    const plain = settled({ vx: 15 }).target[2];
    const up = settled({ vx: 15, pitch: -0.4 }).target[2];
    expect(up).toBeCloseTo(plain - CHASE.flareAim * 0.4, 9);
    expect(settled({ vx: 15, pitch: 0.4 }).target[2], 'the nose down').toBeCloseTo(plain, 9);
    const low = settled({ height: 2 }).target[2];
    expect(settled({ height: 2, pitch: -0.1 }).target[2]).toBeCloseTo(low, 9);
  });

  it('keeps up at top speed, with no more behind it than it settles at', () => {
    const { heli, cam } = flying(60, true);
    expect(heli.speed).toBeGreaterThan(25);
    near(cam.position, settledAt(heli).position, 0.05);
  });

  /** Where the camera would settle behind that, as it is this step. */
  function settledAt(f: Followed): ChaseCamera {
    const cam = new ChaseCamera();
    cam.snap(f);
    return cam;
  }

  /** How far under its plain aim the camera looks behind that, settled, and how much further back it is, over the same height. */
  const lowered = (how: Partial<Followed>, cam?: ChaseCamera) => {
    const low = settled(how, cam);
    const plain = settled({ ...how, height: undefined });
    expect(low.position[2]).toBe(plain.position[2]);
    return { down: plain.target[2] - low.target[2], back: behind(low, flown(how)) - behind(plain, flown(how)) };
  };

  it('low and slow it falls back and looks down, to see the ground under the skids, and not high, nor fast, nor climbing away', () => {
    // from a height that takes in the middle of the winch's window
    for (const how of [{ height: 2 }, { height: 10 }, { height: 2, vx: 6 }]) {
      expect(lowered(how).down, JSON.stringify(how)).toBeCloseTo(CHASE.overAim, 9);
      expect(lowered(how).back, JSON.stringify(how)).toBeCloseTo(CHASE.overBack, 9);
    }
    for (const how of [{ height: 25 }, { height: 2, vz: 8 }, { height: 2, vx: 18 }, { height: 0, landed: true }]) {
      expect(lowered(how).down, JSON.stringify(how)).toBeCloseTo(0, 9);
      expect(lowered(how).back, JSON.stringify(how)).toBeCloseTo(0, 9);
    }
    // half way between it is somewhere between
    expect(lowered({ height: 15 }).down).toBeCloseTo(CHASE.overAim / 2, 9);
    expect(lowered({ height: 15 }).back).toBeCloseTo(CHASE.overBack / 2, 9);
  });

  it.each([
    ['a wood', (off: number) => new ChaseCamera(undefined, { heightAt: (x) => (x > off ? 66 : -Infinity) })],
    ['a bank', (off: number) => new ChaseCamera({ heightAt: (x) => (x > off ? 66 : 0) })],
    ['a tower', (off: number) => new ChaseCamera(undefined, undefined, { distanceAt: (x) => off + 1 - x })],
  ])('low with %s where it would fall back to, on any side, has the view it has when it is not low', (_, beside) => {
    // whichever way it faces, since it may be turned, and the camera is then swung round over what was beside it
    for (const yaw of [0, 1, Math.PI / 2, 2.5, Math.PI, -Math.PI / 2]) {
      const low = lowered({ height: 5, yaw }, beside(18));
      expect(low.back, `facing ${yaw}`).toBeCloseTo(0, 9);
      expect(low.down, `facing ${yaw}`).toBeCloseTo(0, 9);
    }
    // and in the open once it has gone on from there, it comes to its low view, and no quicker than seven metres a second
    const cam = beside(18);
    const f = flown({ x: -10, height: 5 });
    cam.snap(flown({ height: 5 }));
    cam.position[0] -= 10;
    cam.target[0] -= 10;
    let was = behind(cam, f),
      most = 0;
    for (let n = 0; n < 480; n++) {
      cam.step(DT, f);
      most = Math.max(most, behind(cam, f) - was);
      was = behind(cam, f);
    }
    expect(was).toBeCloseTo(CHASE.back + CHASE.overBack, 1);
    expect(cam.target[2]).toBeCloseTo(60 + CHASE.lookUp - CHASE.overAim, 1);
    expect(most).toBeLessThan(7 * DT);
  });

  it('finds a clump of trees where it would fall back to, whichever way that is and however little of the way round', () => {
    for (let k = 0; k < 16; k++) {
      // an eighth of the way round, and nearer than the furthest it falls back to
      const way = (k * Math.PI) / 8;
      const clump: Heights = {
        heightAt: (x, y) => {
          const off = Math.hypot(x, y);
          return off > 16.5 && off < 18.5 && (x * Math.cos(way) + y * Math.sin(way)) / off > Math.cos(Math.PI / 8)
            ? 66
            : -Infinity;
        },
      };
      expect(lowered({ height: 5 }, new ChaseCamera(undefined, clump)).back, `${k} sixteenths round`).toBeCloseTo(0, 9);
    }
  });

  it('comes to its low view the same however the time is cut up', () => {
    const [coarse, fine] = [new ChaseCamera(), new ChaseCamera()];
    for (const cam of [coarse, fine]) cam.snap(flown({}));
    const low = flown({ height: 5 });
    for (let n = 0; n < 40; n++) {
      coarse.step(DT, low);
      for (let part = 0; part < 4; part++) fine.step(DT / 4, low);
    }
    expect(behind(coarse, low)).toBeGreaterThan(CHASE.back + 1);
    near(fine.position, coarse.position, 1e-9);
    near(fine.target, coarse.target, 1e-9);
  });

  it('hovering low before a bridge, still shows the bridge', () => {
    // its deck ten over the skids and forty on, as the gorge bridge is to one lining up to go under it
    const cam = settled({ z: 7, height: 7 });
    // tipped down from where it was, without falling back, it had this a third of a screen off the top
    expect(onScreen(cam, [40, 0, 7 + 10]).y).toBeLessThan(1);
  });

  it.each([3, 4, 5, 6, 8])('hovering %f up, shows the ground just ahead of it, past its own body', (height) => {
    const f = flown({ z: height, height });
    const cam = new ChaseCamera();
    cam.snap(f);
    // where it is about to be put down: two metres round a point three ahead of its middle
    let seen = 0,
      all = 0;
    for (let x = 1; x <= 5; x += 0.8)
      for (let y = -2; y <= 2; y += 0.8) {
        if (Math.hypot(x - 3, y) > 2) continue;
        all++;
        const at = onScreen(cam, [x, y, 0]);
        if (Math.abs(at.x) < 1 && Math.abs(at.y) < 1 && !hidden(cam, f, [x, y, 0])) seen++;
      }
    // raised and brought nearer to look down, it had the cabin and the tail over all but a third of this
    expect(seen / all).toBeGreaterThan(0.9);
  });

  it('hovering over somebody to be winched up, shows them from up to nine over them', () => {
    // from ten, the middle of its window, they are just off the bottom of a wide screen until a tenth of the way up the rope
    for (let height = 5; height <= 9; height++) {
      const f = flown({ z: height, height });
      const { x, y } = onScreen(settled({ z: height, height }), [f.x, f.y, 1.5]);
      expect(x).toBeCloseTo(0, 6);
      expect(y, `${height} up`).toBeGreaterThan(-1);
    }
  });

  /** The most the view tips up and down over `seconds` of a low hover flown by keys, held as `keys` says at each moment. */
  const tipped = (seconds: number, keys: (t: number) => Partial<Controls>, calm = false) => {
    const { cam, fly } = flying(5);
    cam.calm = calm;
    fly(3, {});
    let least = upward(cam),
      most = least;
    for (let n = 0; n < seconds * 60; n++)
      fly(DT, keys(n * DT), () => {
        least = Math.min(least, upward(cam));
        most = Math.max(most, upward(cam));
      });
    return most - least;
  };
  /** The lift tapped up and then down, over and over, to hold a height by hand. */
  const holding = (t: number) => ({ lift: t % 2 < 0.4 ? 1 : t % 2 >= 1 && t % 2 < 1.4 ? -1 : 0 });

  it('keeps the view steady through the taps of a careful hover, up and down and forward', () => {
    // each was 8, 12.5 and 4.5 degrees when the low view followed the speed as it was, and not as it is eased
    expect(tipped(4, (t) => ({ lift: t < 0.3 ? 1 : 0 }))).toBeLessThan(2.5);
    expect(tipped(8, holding)).toBeLessThan(6);
    expect(tipped(5, (t) => ({ forward: t < 0.5 ? 1 : 0 }))).toBeLessThan(2);
  });

  it('on the way down shows the helicopter by the middle of the screen, and the ground under it', () => {
    const { heli, cam, fly } = flying(40);
    let lowest = 1,
      highest = -1;
    fly(2.5, { lift: -1 }, () => {
      const { y } = onScreen(cam, [heli.x, heli.y, heli.z + CHASE.lookUp]);
      lowest = Math.min(lowest, y);
      highest = Math.max(highest, y);
    });
    // it sank to 0.47 of the way to the bottom of the screen when the camera was only eased after it
    expect(lowest).toBeGreaterThan(-0.25);
    expect(highest).toBeLessThan(0.4);
    while (heli.height > 4) fly(DT, { lift: -1 });
    expect(onScreen(cam, [heli.x, heli.y, 0]).y).toBeGreaterThan(-0.8);
  });

  it('held low over a place, shows the place', () => {
    const { heli, cam, fly } = flying(4);
    fly(3, {});
    expect(heli.height).toBeCloseTo(4, 1);
    // from where it is when it is not low, the ground under it was off the bottom of the screen
    expect(onScreen(cam, [heli.x, heli.y, 0]).y).toBeGreaterThan(-0.8);
  });

  it('comes down looking no lower the lower it is, with what is a hundred metres ahead still on the screen', () => {
    const { heli, cam, fly } = flying(40);
    while (heli.height > 20) fly(DT, { lift: -1 });
    const from = upward(cam);
    while (heli.height > 2) {
      fly(DT, { lift: -1 });
      // aimed down for the descent and down again for being low, it tipped further the lower it came
      expect(upward(cam), `${heli.height.toFixed(1)} up`).toBeGreaterThan(from - 1);
      expect(onScreen(cam, [heli.x + 100, heli.y, 0]).y).toBeLessThan(1);
    }
  });

  it('on the way up shows it a little under the middle of the screen, and what it climbs toward', () => {
    const { heli, cam, fly } = flying(40);
    let lowest = 1,
      highest = -1;
    fly(4, { lift: 1 }, () => {
      const { y } = onScreen(cam, [heli.x, heli.y, heli.z + CHASE.lookUp]);
      lowest = Math.min(lowest, y);
      highest = Math.max(highest, y);
    });
    // aimed as far up in a climb as it is down in a descent, it sank to 0.57 of the way to the bottom
    expect(lowest).toBeGreaterThan(-0.35);
    expect(highest).toBeLessThan(-0.15);
    // it aims by the climb, up by less than down
    const aim = (vz: number) => settled({ vz }).target[2] - 60 - CHASE.lookUp;
    expect(aim(2)).toBeCloseTo(2 * CHASE.climbLook, 9);
    expect(aim(12)).toBeCloseTo(CHASE.climbMost, 9);
    expect(aim(-12)).toBeCloseTo(-CHASE.descentMost, 9);
    // and low on the way down, by the lower of the two and not by both
    const landing = settled({ vz: -12, height: 5 }).target[2] - 60 - CHASE.lookUp;
    expect(landing).toBeCloseTo(-Math.max(CHASE.descentMost, CHASE.overAim), 9);
  });

  it('eases back to the view it has on the ground once it is down, and does not dip and rise as it lifts off', () => {
    const { heli, cam, fly } = flying(20);
    while (!heli.landed) fly(DT, { lift: -1 });
    const down = upward(settledAt(heli));
    expect(upward(cam)).toBeLessThan(down - 2);
    let was = upward(cam),
      most = 0;
    fly(6, {}, () => {
      most = Math.max(most, Math.abs(upward(cam) - was));
      was = upward(cam);
    });
    // the way the game starts, landed at home, whatever way it came down
    near(cam.position, settledAt(heli).position, 0.05);
    near(cam.target, settledAt(heli).target, 0.05);
    // in degrees a step: no quicker than twenty a second
    expect(most).toBeLessThan(20 * DT);

    // from the ground, straight up
    const up = flying(0);
    expect(up.heli.landed).toBe(true);
    let lowest = 0;
    up.fly(4, { lift: 1 }, () => (lowest = Math.min(lowest, upward(up.cam))));
    expect(up.heli.height).toBeGreaterThan(20);
    expect(lowest).toBeGreaterThan(down - 2);
  });

  it('leans the horizon by a share of the bank, the way the helicopter leans, and is level on the ground', () => {
    expect(Math.abs(settled({ roll: 0.3 }).roll)).toBeCloseTo(0.3 * CHASE.horizon, 9);
    expect(settled({ roll: 0.3, landed: true, height: 0 }).roll).toBeCloseTo(0, 9);
    const { heli, cam, fly } = flying(60, true);
    expect(cam.roll).toBeCloseTo(0, 6);
    // a full turn to the right
    fly(1.5, { forward: 1, turn: -1 });
    expect(heli.roll).toBeGreaterThan(0.2);
    // the horizon, far off on either side of where it looks, is higher on the right, as it is to a pilot banked right
    const a = facing(cam);
    const far = (off: number) => onScreen(cam, [1e5 * Math.cos(a + off), 1e5 * Math.sin(a + off), 0]);
    const [left, right] = [far(0.3), far(-0.3)];
    expect(left.x).toBeLessThan(0);
    expect(right.x).toBeGreaterThan(0);
    const slope = Math.atan2(right.y - left.y, (right.x - left.x) * 1.6);
    expect(slope).toBeGreaterThan(0.2 * CHASE.horizon);
    // and level again soon after it is flown straight
    fly(2, { forward: 1 });
    expect(Math.abs(cam.roll)).toBeLessThan(0.01);
  });

  it('sees wider at speed, and no wider than the most on a narrow screen', () => {
    expect(settled({ vx: 2 }).wide).toBe(0);
    expect(settled({ vx: HELICOPTER.maxSpeed }).wide).toBe(CHASE.wide);
    const { cam, fly } = flying();
    expect(cam.wide).toBe(0);
    fly(0.5, { forward: 1 });
    // it comes on slowly
    expect(cam.wide).toBeLessThan(2);
    fly(4.5, { forward: 1 });
    expect(cam.wide).toBeGreaterThan(CHASE.wide - 0.2);
    expect(fovFor(1.6, cam.wide)).toBeCloseTo(CHASE.fov + cam.wide, 9);
    expect(fovFor(1.6)).toBe(CHASE.fov);
    // an upright phone, which sees as wide as it may already
    expect(fovFor(375 / 812, CHASE.wide)).toBe(CHASE.maxFov);
    for (let aspect = 0.4; aspect < 2.5; aspect += 0.05) {
      expect(fovFor(aspect, CHASE.wide)).toBeCloseTo(Math.min(CHASE.maxFov, fovFor(aspect) + CHASE.wide), 9);
    }
  });

  it('told to be calm neither leans the horizon nor widens, and still swings round with the nose', () => {
    const { heli, cam, fly } = flying(60, true);
    expect(cam.wide).toBeGreaterThan(7);
    fly(1, { forward: 1, turn: 1 });
    expect(Math.abs(cam.roll)).toBeGreaterThan(0.05);
    // told in the middle of it, it eases out of both rather than jumping
    cam.calm = true;
    const { roll, wide } = cam;
    fly(DT, { forward: 1, turn: 1 });
    expect(cam.roll / roll).toBeGreaterThan(0.85);
    expect(cam.wide / wide).toBeGreaterThan(0.85);
    fly(4, { forward: 1, turn: 1 });
    expect(Math.abs(cam.roll)).toBeLessThan(1e-3);
    expect(cam.wide).toBeLessThan(0.01);
    expect(Math.abs(between(facing(cam), heli.yaw))).toBeLessThan(6);
    // and one that is calm from the start never does either
    const calm = new ChaseCamera();
    calm.calm = true;
    calm.snap(flown({ vx: 26, roll: 0.3 }));
    calm.step(DT, flown({ vx: 26, roll: 0.3 }));
    expect([calm.roll, calm.wide]).toEqual([0, 0]);
  });

  it('told to be calm does not tip with a climb, so a height held by taps moves the view less, and still shows the ground', () => {
    const calm = new ChaseCamera();
    calm.calm = true;
    for (const vz of [12, -12]) expect(settled({ vz }, calm).target[2]).toBeCloseTo(60 + CHASE.lookUp, 9);
    expect(settled({ height: 5 }, calm).target[2]).toBeCloseTo(60 + CHASE.lookUp - CHASE.overAim, 9);
    expect(tipped(8, holding, true)).toBeLessThan(tipped(8, holding) * 0.8);
  });

  it('parked is level and no wider, whatever it was doing', () => {
    const cam = settled({ vx: 26, roll: 0.3 });
    expect(cam.wide).toBeGreaterThan(0);
    expect(cam.roll).not.toBe(0);
    cam.park(0, 0);
    expect([cam.roll, cam.wide]).toEqual([0, 0]);
  });

  it('snaps to where it settles, to the bit whatever went before, and stays there while nothing changes', () => {
    const still = flown({ z: 3, height: 3, yaw: 1 });
    const fresh = settled(still);
    const { heli, cam, fly } = flying(60, true);
    fly(1, { forward: 1, turn: 1 });
    expect(heli.speed).toBeGreaterThan(5);
    cam.snap(still);
    const seen = (c: ChaseCamera) => [...c.position, ...c.target, c.roll, c.wide];
    expect(seen(cam)).toEqual(seen(fresh));
    for (let n = 0; n < 60; n++) cam.step(DT, still);
    near(cam.position, fresh.position);
    near(cam.target, fresh.target);
  });

  it('is the same however the time is cut up, for one flown straight and coming round behind it', () => {
    const how = { vx: 20, vy: 5, roll: 0.2, pitch: 0.1, yaw: 0.6, height: 8 };
    const flight = (steps: number) => {
      const cam = settled({ yaw: 0 });
      const f = flown(how);
      for (let n = 0; n < steps; n++) {
        f.x += (how.vx * 0.5) / steps;
        f.y += (how.vy * 0.5) / steps;
        cam.step(0.5 / steps, f);
      }
      return cam;
    };
    const one = flight(1);
    for (const steps of [2, 7, 30]) {
      const many = flight(steps);
      near(many.position, one.position);
      near(many.target, one.target);
      expect(many.roll).toBeCloseTo(one.roll, 9);
      expect(many.wide).toBeCloseTo(one.wide, 9);
    }
  });

  it('is not jolted with a helicopter lifted at once', () => {
    // coming off a shore it is lifted onto the hover over the water at once; this is three times as far, as a river's steps once were
    const cam = new ChaseCamera();
    const f = flown({ z: 30, height: 0, vx: 26 });
    cam.snap(f);
    let most = 0;
    for (let n = 0; n < 120; n++) {
      f.x += 26 * DT;
      if (n % 60 === 0) f.z += 4.5;
      const was = cam.position[2];
      cam.step(DT, f);
      most = Math.max(most, Math.abs(cam.position[2] - was));
    }
    // it moves 0.30 at the most, and moved over two metres when it was carried by how far the helicopter had moved
    expect(most).toBeLessThan(0.4);
  });

  it('rises for a crown it is about to swing round over, before it gets there', () => {
    // one tall tree 15 off to the side, where the camera swings to in a turn on the spot, begun far enough from it that
    // the tree is not yet looked at
    const crown: Heights = { heightAt: (x, y) => (Math.hypot(x, y + 15) < 3 ? 70 : -Infinity) };
    const cam = new ChaseCamera(undefined, crown);
    const f = flown({ yaw: -1.2, yawRate: 1.9 });
    cam.snap(f);
    expect(cam.position[2]).toBeCloseTo(60 + CHASE.up, 9);
    let rise = 0,
      over = false;
    for (let n = 0; n < 120; n++) {
      f.yaw += 1.9 * DT;
      const was = cam.position[2];
      cam.step(DT, f);
      const lowest = crown.heightAt(cam.position[0], cam.position[1]) + CHASE.overTrees;
      expect(cam.position[2]).toBeGreaterThanOrEqual(lowest);
      if (lowest > 0) over = true;
      rise = Math.max(rise, cam.position[2] - was);
    }
    expect(over).toBe(true);
    // it has six metres to rise: easing up to it takes it at most 0.4 in a step, and coming on it at once was all of six
    expect(rise).toBeGreaterThan(0.1);
    expect(rise).toBeLessThan(0.5);
  });
});

describe('with a crate on its line', () => {
  /** How far under the middle of the view a point is, in degrees, and the furthest that can be and be on a wide screen. */
  const under = (cam: ChaseCamera, x: number, y: number, z: number) => {
    const [p, t] = [cam.position, cam.target];
    const down = (a: Point, b: readonly number[]) => Math.atan2(a[2] - b[2], Math.hypot(b[0] - a[0], b[1] - a[1]));
    return ((down(p, [x, y, z]) - down(p, t)) * 180) / Math.PI;
  };

  it('shows the foot of what hangs seven metres under the skids, at the hover, on its way and as it stops, and eases into it', () => {
    for (const how of [{}, { vx: 20, pitch: 0.2 }, { vx: 10, pitch: -0.35 }, { height: 8 }]) {
      const f: Followed = { x: 0, y: 0, z: 60, yaw: 0, loaded: true, height: 60, ...how };
      const cam = new ChaseCamera();
      cam.snap(f);
      expect(under(cam, 0, 0, 60 - 6.9), JSON.stringify(how)).toBeLessThan(CHASE.fov / 2 - 2);
      // and the helicopter itself, with its mast, is still under the top of it
      expect(under(cam, 0, 0, 60 + HELICOPTER.size.mastTop), JSON.stringify(how)).toBeGreaterThan(-CHASE.fov / 2 + 2);
    }
    const f: Followed = { x: 0, y: 0, z: 60, yaw: 0, height: 60 };
    const cam = new ChaseCamera();
    cam.snap(f);
    const was = [...cam.position];
    f.loaded = true;
    cam.step(DT, f);
    expect(Math.hypot(...cam.position.map((v, k) => v - was[k]))).toBeLessThan(0.3);
    for (let k = 0; k < 600; k++) cam.step(DT, f);
    expect(was[0] - cam.position[0]).toBeCloseTo(CHASE.loadBack, 1);
    f.loaded = false;
    for (let k = 0; k < 600; k++) cam.step(DT, f);
    expect(cam.position[0]).toBeCloseTo(was[0], 1);
  });
});

describe('park', () => {
  it('matches the spherical formula for a given view', () => {
    const cam = new ChaseCamera();
    cam.park(3, -2, { azimuth: 0.7, polar: 0.5, radius: 40 });
    expect(cam.mode).toBe('parked');
    near(cam.target, [3, -2, 0]);
    near(cam.position, [
      3 + 40 * Math.sin(0.5) * Math.cos(0.7),
      -2 + 40 * Math.sin(0.5) * Math.sin(0.7),
      40 * Math.cos(0.5),
    ]);
  });

  it('looks at the ground at the point and sits relative to it', () => {
    const cam = new ChaseCamera(RAMP);
    cam.park(30, 5, { azimuth: 0.7, polar: 0.5, radius: 40 });
    near(cam.target, [30, 5, 30]);
    near(cam.position, [
      30 + 40 * Math.sin(0.5) * Math.cos(0.7),
      5 + 40 * Math.sin(0.5) * Math.sin(0.7),
      30 + 40 * Math.cos(0.5),
    ]);
  });

  it('takes the default view for what is left out', () => {
    const cam = new ChaseCamera();
    const { azimuth, polar, radius } = CHASE.park;
    const from = (r: number): Point => [
      r * Math.sin(polar) * Math.cos(azimuth),
      r * Math.sin(polar) * Math.sin(azimuth),
      r * Math.cos(polar),
    ];
    cam.park(0, 0);
    near(cam.position, from(radius));
    cam.park(0, 0, { radius: 10 });
    near(cam.position, from(10));
  });

  it('ignores step while parked, and chases again after snap', () => {
    const cam = new ChaseCamera();
    cam.park(0, 0);
    const position = [...cam.position];
    const target = [...cam.target];
    cam.step(DT, { x: 50, y: 50, z: 5, yaw: 1 });
    expect([...cam.position]).toEqual(position);
    expect([...cam.target]).toEqual(target);
    cam.snap({ x: 50, y: 50, z: 5, yaw: 1 });
    expect(cam.mode).toBe('chase');
    const before = [...cam.position];
    cam.step(DT, { x: 60, y: 50, z: 5, yaw: 1 });
    expect([...cam.position]).not.toEqual(before);
  });
});

/** A stand of trees whose tops are 20 high over x from 10 to 40, falling away at a slope of one either side, and nothing beyond. */
const STAND: Heights = {
  heightAt: (x: number) => (x < -10 || x > 60 ? -Infinity : 20 - Math.max(0, 10 - x, x - 40)),
};

describe('over the trees', () => {
  it('settles over the treetops behind a helicopter flying under them', () => {
    const cam = new ChaseCamera(undefined, STAND);
    // flying toward -x, the camera 15 behind it at +x, over the stand
    const f = { x: 10, y: 0, z: 2, yaw: Math.PI };
    cam.snap(f);
    for (let n = 0; n < 180; n++) cam.step(DT, f);
    expect(cam.position[0]).toBeCloseTo(25, 6);
    expect(cam.position[2]).toBeCloseTo(20 + CHASE.overTrees, 6);
    // and looks at the helicopter, not over it
    expect(cam.target[2]).toBeCloseTo(2 + CHASE.lookUp, 6);
  });

  it('is held over the treetops however fast it comes at them, and eases up to them rather than jumping', () => {
    const cam = new ChaseCamera(undefined, STAND);
    const f = { x: -60, y: 0, z: 2, yaw: 0 };
    cam.snap(f);
    let most = 0;
    let was = cam.position[2];
    for (let n = 0; n < 360; n++) {
      f.x += 26 * DT;
      cam.step(DT, f);
      expect(cam.position[2]).toBeGreaterThanOrEqual(STAND.heightAt(cam.position[0], 0) + CHASE.overTrees - 1e-9);
      most = Math.max(most, Math.abs(cam.position[2] - was));
      was = cam.position[2];
    }
    // the stand rises one a unit, and the camera crosses it at most at top speed: no faster up than that
    expect(most).toBeLessThanOrEqual(26 * DT + 1e-9);
  });

  it('chases exactly as before where no tree is near', () => {
    const bare = new ChaseCamera();
    const none = new ChaseCamera(undefined, { heightAt: () => -Infinity });
    const f = { x: 0, y: 0, z: 4, yaw: 0.3 };
    bare.snap(f);
    none.snap(f);
    for (let n = 0; n < 240; n++) {
      f.x += 0.3;
      f.z += 0.05;
      f.yaw += 0.01;
      bare.step(DT, f);
      none.step(DT, f);
      expect([...none.position, ...none.target]).toEqual([...bare.position, ...bare.target]);
    }
  });

  it('parks looking at the ground, under the trees, as before', () => {
    const cam = new ChaseCamera(undefined, STAND);
    cam.park(20, 0, { azimuth: 0, polar: 0, radius: 5 });
    expect(cam.target[2]).toBe(0);
    expect(cam.position[2]).toBe(5);
  });
});

/** The tree whose crown, leaned as the sway has it, holds the camera's point, worked out from the trees and not the canopy; −1 if none. */
function crownHolding(game: Game, p: Point): number {
  const { trees, treeCount } = game.island;
  const kinds = canopyKinds();
  const { sway } = game;
  for (let t = 0; t < treeCount; t++) {
    const o = t * TREE_STRIDE;
    const k = sway.slot(t);
    const [lx, ly] = k >= 0 ? [sway.leanX[k], sway.leanY[k]] : [0, 0];
    if (insideCrown(kinds[trees[o]], trees[o + 5], trees[o + 1], trees[o + 2], trees[o + 3], lx, ly, p[0], p[1], p[2]))
      return t;
  }
  return -1;
}

describe('over the island', () => {
  /** The game and the camera stepped together, a frame of `controls` at a time, the camera checked each frame. */
  function chase(game: Game, cam: ChaseCamera, frames: number, controls = IDLE, each?: () => void) {
    for (let n = 0; n < frames; n++) {
      game.step(DT, controls);
      cam.step(DT, game.helicopter);
      each?.();
    }
  }
  /**
   * The most the camera moved up or down in a frame, over everything flown in this block, and the most it rose in a
   * frame that ended with it held up on the lowest it may be, which is the only move it makes without easing.
   */
  let most = 0,
    heldRise = 0,
    bowedRise = 0,
    bowedFrames = 0;
  const watch = (game: Game, cam: ChaseCamera) => {
    let was = cam.position[2];
    const canopy = game.crown;
    // the crowns at rest, which the camera looks ahead for: a rise held up by a crown that is bowed over it is the trees'
    const { trees, treeCount, bounds } = game.island;
    const rest = new Canopy({ trees, stride: TREE_STRIDE, count: treeCount, bounds }, canopyKinds());
    return () => {
      const p = cam.position;
      const t = crownHolding(game, p);
      expect(t, `in the crown of tree ${t}`).toBe(-1);
      const lowest = Math.max(
        game.island.ground.heightAt(p[0], p[1]) + CHASE.minHeight,
        canopy.heightAt(p[0], p[1]) + CHASE.overTrees,
      );
      let bowed = false;
      if (Math.abs(p[2] - lowest) < 1e-9) {
        const atRest = Math.max(
          game.island.ground.heightAt(p[0], p[1]) + CHASE.minHeight,
          rest.heightAt(p[0], p[1]) + CHASE.overTrees,
        );
        if (lowest > atRest + 1e-9) {
          bowedRise = Math.max(bowedRise, p[2] - was);
          if (p[2] - was > 0.5) bowedFrames++;
          bowed = true;
        } else heldRise = Math.max(heldRise, p[2] - was);
      }
      if (!bowed) most = Math.max(most, Math.abs(p[2] - was));
      was = p[2];
    };
  };

  it('is never in a crown, flown low at full speed through the thickest wood every way', () => {
    const { game } = newGame();
    const cam = new ChaseCamera(game.island.ground, game.crown);
    const wood = thickestWood();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      game.helicopter.placeAbove(wood.x - 90 * Math.cos(a), wood.y - 90 * Math.sin(a), 3, a);
      cam.snap(game.helicopter);
      chase(game, cam, 420, { forward: 1, turn: 0, lift: HOVER_LIFT }, watch(game, cam));
    }
  });

  it('is never in a crown, let down into the clearing in the wood and lifted out again', () => {
    const { game } = newGame();
    const cam = new ChaseCamera(game.island.ground, game.crown);
    for (const yaw of [0, 1.6, 3.1, 4.7]) {
      game.helicopter.placeAbove(116, -280, 14, yaw);
      cam.snap(game.helicopter);
      const check = watch(game, cam);
      chase(game, cam, 480, { forward: 0, turn: 0, lift: -1 }, check);
      expect(game.helicopter.landed).toBe(true);
      // landed in the clearing, it is over the crowns round it and looking down at the helicopter
      expect(cam.position[2]).toBeGreaterThan(game.helicopter.z + CHASE.up);
      chase(game, cam, 180, { forward: 0, turn: 0, lift: 1 }, check);
    }
  });

  it('swings over the crowns in a hard turn with few jolts', () => {
    const { game } = newGame();
    const cam = new ChaseCamera(game.island.ground, game.crown);
    const wood = thickestWood();
    let jolts = 0,
      steps = 0;
    for (const turn of [1, -1])
      for (const height of [3, 14])
        for (let k = 0; k < 4; k++) {
          const a = k * 1.6;
          game.helicopter.placeAbove(wood.x - 60 * Math.cos(a), wood.y - 60 * Math.sin(a), height, a);
          cam.snap(game.helicopter);
          chase(game, cam, 90, { forward: 1, turn: 0, lift: HOVER_LIFT });
          let was = cam.position[2];
          chase(game, cam, 200, { forward: 1, turn, lift: HOVER_LIFT }, () => {
            if (!game.helicopter.landed) steps++;
            if (Math.abs(cam.position[2] - was) > 0.65) jolts++;
            was = cam.position[2];
          });
        }
    // a move of more than 0.65 in a step, most of them held up by a crown bowed over it: 4 of them, against 37 when it did
    // not look along the arc it swings round, and 26 when it was only eased after the helicopter. That was with a third of
    // the way spent set down on a slope; it goes over them now, all of it is flown, and there are 9
    expect(steps).toBe(3200);
    expect(jolts).toBeLessThan(10);
  });

  it.each([
    ['back', { forward: -1 }],
    ['to the left', { strafe: -1 }],
    ['to the right', { strafe: 1 }],
  ])(
    'goes over the crowns without a jolt, lifted straight up out of a clearing and flown %s, never having turned',
    (_, go) => {
      const { game } = newGame();
      const cam = new ChaseCamera(game.island.ground, game.crown);
      let jolts = 0,
        worst = 0;
      for (const { x, y } of PACKAGES)
        for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          game.helicopter.placeAbove(x, y, 0, yaw);
          cam.snap(game.helicopter);
          chase(game, cam, 60, { forward: 0, turn: 0, lift: 1 });
          expect(game.helicopter.yawRate).toBe(0);
          let was = cam.position[2];
          chase(game, cam, 150, { ...IDLE, ...go }, () => {
            const moved = Math.abs(cam.position[2] - was);
            if (moved > 0.65) jolts++;
            worst = Math.max(worst, moved);
            was = cam.position[2];
          });
        }
      // it looked only along its nose until it had once turned, and backing out of these it was jolted up over crowns it had
      // not looked for, by up to seven metres in a step. There is no jolt now: a small one or two are let by, so that a
      // helicopter that climbs or slides a little otherwise does not fail the camera
      expect(jolts).toBeLessThan(3);
      expect(worst).toBeLessThan(1);
    },
  );

  it.each([
    ['over a river between trees', [-45, 433.9], 0, 5.23, 1],
    ['over a river between trees, the other way', [-41.9, 427.9], 0, 5.11, -1],
    ['in a clearing', [195.9, -292.1], 2, 3.14, -1],
  ] as [string, [number, number], number, number, number][])(
    'is not sent up over the trees by a turn on the spot low %s',
    (_, [x, y], up, yaw, turn) => {
      const { game } = newGame();
      const { helicopter: h } = game;
      const cam = new ChaseCamera(game.island.ground, game.crown, game.solids);
      h.placeAbove(x, y, up, yaw);
      cam.snap(h);
      chase(game, cam, 240);
      let most = 0;
      const watched = () => (most = Math.max(most, cam.position[2] - h.z));
      chase(game, cam, 60, { ...IDLE, turn }, watched);
      chase(game, cam, 180, IDLE, watched);
      // fallen back over the river or the clearing behind it, and swung round over the wood beside, it went to 36, 25 and 21
      // (over the river it hangs 2.9 lower than it did then, over the water that is drawn, and the camera is no higher)
      expect(most).toBeLessThan(19);
    },
  );

  it('eases over the trees without a jump', () => {
    // measured over everything flown above. Held up against a crown it rose at most 0.08 in a frame, looking ahead as
    // it does; with a canopy falling away at a slope and no looking ahead it was held in half the frames and rose 0.43
    expect(heldRise).toBeLessThan(0.15);
    // a crown the wash has bowed over it comes onto it whole, the top of a tree leaning in, and the camera is lifted over it
    // as it does, never left in it: in the frames it was, eight of all these, it rose 5.31 in a frame at the most
    // (flown here through the thickest wood every way the trees within the wash's reach are all bowed, so no rise was held
    // up by a crown at rest at all, and the look-ahead has nothing left to do). Those were with six in ten of the frames
    // through the wood spent set down on a slope; it goes over them now, and they are fifteen
    expect(bowedRise).toBeGreaterThan(0);
    expect(bowedRise).toBeLessThan(6);
    expect(bowedFrames).toBeLessThan(18);
    // and every other move is its easing toward where it settles, which crossed 0.42 in a frame at the most before the
    // trees bowed, and 0.62 after; carried along by the helicopter's speed, 0.45
    expect(most).toBeLessThan(0.65);
  });
});

describe('off the structures', () => {
  // a tower 3 square and 40 tall, its near face at x = 4, between a helicopter at x = 10 heading +x and the camera 15
  // behind it
  const TOWER: Block = { name: 'a tower', kind: 'tower', x: 2.5, y: 0, z: 0, yaw: 0, length: 3, width: 3, height: 40 };
  const solids = (blocks: readonly Block[] = [TOWER]) =>
    new Solids({ middle: HELICOPTER.size.middle, radius: HELICOPTER.size.rotorRadius }, blocks);

  it('is drawn in before a tower between it and the helicopter, to its distance off it, on the line to the helicopter', () => {
    const cam = new ChaseCamera(undefined, undefined, solids());
    cam.snap({ x: 20, y: 0, z: 5, yaw: 0 });
    // the line from the helicopter's look point, (20, 0, 6.5), to where it would be, (5, 0, 11.5), comes within the
    // distance of the tower's face at x = 4 + 2.5, further out than the nearest it comes
    const t = (20 - (4 + CHASE.offBlocks)) / 15;
    expect(t * Math.hypot(15, 5)).toBeGreaterThan(CHASE.closest);
    const blocks = solids();
    near(cam.position, [20 - 15 * t, 0, 6.5 + 5 * t], 1e-3);
    // and on the side of it that is far enough off, never past it
    expect(blocks.distanceAt(...cam.position)).toBeGreaterThanOrEqual(CHASE.offBlocks);
    cam.step(DT, { x: 20, y: 0, z: 5, yaw: 0 });
    near(cam.position, [20 - 15 * t, 0, 6.5 + 5 * t], 1e-3);
    expect(blocks.distanceAt(...cam.position)).toBeGreaterThanOrEqual(CHASE.offBlocks);
  });

  it('with no room behind, over or level, is drawn right in along its line, to its distance off what is there', () => {
    // a wall at x = 7, 3 behind the look point at (10, 0, 6.5), and a ceiling at 9.2, 2.7 over it
    const pocket: Distances = { distanceAt: (x, _y, z) => Math.min(x - 7, 9.2 - z) };
    const cam = new ChaseCamera(undefined, undefined, pocket);
    cam.snap({ x: 10, y: 0, z: 5, yaw: 0 });
    // the wall's distance is met first along the line, half a unit back
    const t = (10 - (7 + CHASE.offBlocks)) / 15;
    near(cam.position, [10 - 15 * t, 0, 6.5 + 5 * t], 1e-3);
    expect(pocket.distanceAt(...cam.position)).toBeGreaterThanOrEqual(CHASE.offBlocks);
  });

  /** How far the camera is from the point it is drawn in toward, over the skids of what it follows. */
  const arm = (cam: ChaseCamera, f: { x: number; y: number; z: number }) =>
    Math.hypot(cam.position[0] - f.x, cam.position[1] - f.y, cam.position[2] - (f.z + CHASE.lookUp));

  it('with the helicopter backed up to a tower, too near to come in behind it, looks down from over it instead', () => {
    const blocks = solids();
    const cam = new ChaseCamera(undefined, undefined, blocks);
    // facing away from the tower, the look point 6 out from its face
    const f = { x: 10, y: 0, z: 5, yaw: 0 };
    cam.snap(f);
    expect(arm(cam, f)).toBeGreaterThanOrEqual(CHASE.closest - 1e-6);
    expect(blocks.distanceAt(...cam.position)).toBeGreaterThanOrEqual(CHASE.offBlocks);
    // tilted up from where it would settle, by no more than it needs: the room it has is all but just enough
    const rise = Math.atan2(cam.position[2] - 6.5, 10 - cam.position[0]);
    expect(rise).toBeGreaterThan(Math.atan2(5, 15) + 0.1);
    expect(rise).toBeLessThan(Math.PI / 2);
    expect(arm(cam, f)).toBeLessThan(CHASE.closest + 0.05);
    // and still behind it, looking down on its tail, not over its nose
    expect(cam.position[0]).toBeLessThan(10);
  });

  it('and keeps the helicopter on the screen from there, aiming nearer to it than it does with room behind', () => {
    // the tower's near face at 4, from its rotor touching it to clear of it, each settled and then stepped
    for (let x = 4 + HELICOPTER.size.rotorRadius; x <= 24; x += 0.4) {
      const cam = new ChaseCamera(undefined, undefined, solids());
      const f = { x, y: 0, z: 5, yaw: 0 };
      cam.snap(f);
      for (let n = 0; n < 3; n++) {
        const at = onScreen(cam, [x, 0, 5 + HELICOPTER.size.middle]);
        expect(at.x).toBeCloseTo(0, 6);
        // at 10 it was off the bottom of it, at 1.05, and at 8.8 at 1.2
        expect(at.y, `backed up to it at ${x}`).toBeGreaterThan(-0.7);
        expect(at.y).toBeLessThan(0.7);
        // still looking ahead of it, and never behind
        expect(cam.target[0]).toBeGreaterThan(x);
        cam.step(DT, f);
      }
      // and with room behind it, the aim is not touched
      if (x > 21.5) near(cam.target, [x + CHASE.ahead, 0, 5 + CHASE.lookUp]);
    }
  });

  it('and holds it within its limit off the middle of the view, however the helicopter is going', () => {
    expect(CHASE.middle).toBe(HELICOPTER.size.middle);
    for (const how of [{ vz: 12 }, { vz: -12 }, { yawRate: 2 }, { yawRate: -2, vz: 12 }, { height: 5 }])
      for (let x = 4 + HELICOPTER.size.rotorRadius; x <= 16; x += 0.4) {
        const cam = new ChaseCamera(undefined, undefined, solids());
        cam.snap({ x, y: 0, z: 5, yaw: 0, ...how });
        const look = cam.target.map((v, k) => v - cam.position[k]);
        const to = [x, 0, 5 + HELICOPTER.size.middle].map((v, k) => v - cam.position[k]);
        const cos = look.reduce((sum, v, k) => sum + v * to[k], 0) / Math.hypot(...look) / Math.hypot(...to);
        const off = Math.acos(Math.min(1, cos)) * DEGREES;
        expect(off, `${JSON.stringify(how)} at ${x}`).toBeLessThan(CHASE.inView + 1e-6);
      }
  });

  it('drawn in under a deck with the land rising behind it, is put over the land after and not before', () => {
    // a deck 4 over the look point, which its line is tilted down under, and a bank behind, higher than that comes to
    const deck: Distances = { distanceAt: (x, _y, z) => (x > -12 ? 10.5 - z : Infinity) };
    const bank: Heights = { heightAt: (x) => (x < 5 ? 6 : 0) };
    const cam = new ChaseCamera(bank, undefined, deck);
    cam.snap({ x: 10, y: 0, z: 5, yaw: 0 });
    expect(cam.position[0]).toBeLessThan(5);
    expect(cam.position[2]).toBeGreaterThanOrEqual(6 + CHASE.minHeight);
  });

  it('under a deck too low to come in behind it, comes in lower instead', () => {
    // everything over 9.5 is solid, 3 over the look point at (10, 0, 6.5)
    const deck: Distances = { distanceAt: (_x, _y, z) => 9.5 - z };
    const cam = new ChaseCamera(undefined, undefined, deck);
    const f = { x: 10, y: 0, z: 5, yaw: 0 };
    cam.snap(f);
    expect(deck.distanceAt(...cam.position)).toBeGreaterThanOrEqual(CHASE.offBlocks);
    expect(arm(cam, f)).toBeGreaterThanOrEqual(CHASE.closest - 1e-6);
    expect(cam.position[2]).toBeLessThan(6.5 + 5 * (CHASE.closest / Math.hypot(15, 5)));
    expect(cam.position[2]).toBeGreaterThanOrEqual(6.5 - 1e-6);
  });

  it('tilts the way that needs the least, over a bar behind it it could have gone under', () => {
    // a bar across its way back, 11 from the look point at (10, 0, 6.5) and 14 degrees up, under its line at 18.4: it
    // has room past it tilted 8.5 degrees up, or 17.4 down
    const [bx, bz] = [10 - 11 * Math.cos((14 * Math.PI) / 180), 6.5 + 11 * Math.sin((14 * Math.PI) / 180)];
    const bar: Distances = { distanceAt: (x, _y, z) => Math.hypot(x - bx, z - bz) - 0.5 };
    const cam = new ChaseCamera(undefined, undefined, bar);
    cam.snap({ x: 10, y: 0, z: 5, yaw: 0 });
    const rise = Math.atan2(cam.position[2] - 6.5, 10 - cam.position[0]);
    expect(rise).toBeGreaterThan(Math.atan2(5, 15));
    expect(bar.distanceAt(...cam.position)).toBeGreaterThanOrEqual(CHASE.offBlocks);
  });

  it('moves without a jump as the helicopter backs slowly up to a tower until it is knocked off it', () => {
    const blocks = solids();
    const cam = new ChaseCamera(undefined, undefined, blocks);
    const f = { x: 30, y: 0, z: 5, yaw: 0 };
    cam.snap(f);
    let most = 0;
    for (let n = 0; n < 60 * 25; n++) {
      // backing at a metre a second until its rotor touches the face
      f.x = Math.max(4 + HELICOPTER.size.rotorRadius, f.x - DT);
      const was = [...cam.position];
      cam.step(DT, f);
      most = Math.max(most, Math.hypot(...cam.position.map((v, k) => v - was[k])));
      expect(blocks.distanceAt(...cam.position)).toBeGreaterThanOrEqual(CHASE.offBlocks);
      expect(arm(cam, f)).toBeGreaterThanOrEqual(Math.min(CHASE.closest - 1e-6, Math.hypot(15, 5)));
    }
    // the most it moved in a frame, against its easing toward a helicopter going a metre a second
    expect(most).toBeLessThan(0.2);
  });

  it('eases back out once the tower is no longer between them', () => {
    const cam = new ChaseCamera(undefined, undefined, solids());
    const f = { x: 10, y: 0, z: 5, yaw: 0 };
    cam.snap(f);
    // the helicopter goes on 30 north, past the tower's side, and the camera with it
    const free = new ChaseCamera();
    f.y = 30;
    free.snap(f);
    for (let n = 0; n < 180; n++) cam.step(DT, f);
    expect(Math.hypot(...cam.position.map((v, k) => v - free.position[k]))).toBeLessThan(0.1);
  });

  it('chases exactly as before where no structure is near', () => {
    const far = new ChaseCamera(undefined, undefined, solids([{ ...TOWER, x: 500 }]));
    const none = new ChaseCamera();
    const f = { x: 0, y: 0, z: 5, yaw: 0 };
    far.snap(f);
    none.snap(f);
    for (let n = 0; n < 240; n++) {
      f.x += 0.3;
      f.yaw += 0.01;
      far.step(DT, f);
      none.step(DT, f);
      expect(far.position).toEqual(none.position);
    }
  });

  describe('on the island', () => {
    /** Seven under the west bridge's deck, a third of the way in from its west end. */
    const WEST_FOOT = ((): Point => {
      const deck = STRUCTURES.find((b) => b.kind === 'deck' && b.name === 'the west bridge')!;
      const along = -0.35 * deck.length;
      return [deck.x + Math.cos(deck.yaw) * along, deck.y + Math.sin(deck.yaw) * along, deck.z - 7];
    })();
    /** The game and the camera stepped together under `controls`, the camera held off every structure each frame. */
    function chase(game: Game, cam: ChaseCamera, frames: number, controls = IDLE) {
      let drawn = 0;
      for (let n = 0; n < frames; n++) {
        game.step(DT, controls);
        cam.step(DT, game.helicopter);
        expect(checkCamera(cam, game, canopyKinds())).toEqual([]);
        const d = game.solids.distanceAt(...cam.position);
        expect(d, `the camera at ${cam.position.map((v) => v.toFixed(2)).join(', ')}`).toBeGreaterThanOrEqual(
          CHASE.offBlocks,
        );
        if (d < CHASE.offBlocks + 0.01) drawn++;
      }
      return drawn;
    }
    const course = LEVELS.find((level) => level.kind === 'course')!;
    const gates = course.steps.filter((step): step is Gate => step.kind === 'gate');

    it.each(gates.map((gate) => [gate.label, gate] as const))(
      'is never within its distance of a structure, flown %s at full speed',
      (_, gate) => {
        const { game } = newGame();
        const cam = new ChaseCamera(game.island.ground, game.crown, game.solids);
        const [ax, ay] = [Math.cos(gate.yaw), Math.sin(gate.yaw)];
        const [x, y] = [gate.x - ax * 60, gate.y - ay * 60];
        game.helicopter.place(x, y, gate.z - HELICOPTER.size.middle, gate.yaw);
        cam.snap(game.helicopter);
        chase(game, cam, 300, { forward: 1, turn: 0, lift: HOVER_LIFT });
      },
    );

    it.each([
      ['turning and climbing under the gorge bridge', [-21.19, 342.79, 80.5], (7 * Math.PI) / 4, { turn: 1, lift: 1 }],
      ['the same by its other end', [-12.6, 332.5, 80.9], 0, { turn: 1, lift: 1 }],
      ['flown out from under the west bridge, turning', WEST_FOOT, Math.PI, { forward: 1, turn: -1 }],
    ] as [string, Point, number, Partial<Controls>][])(
      'never runs away up the hillside from it, nor loses it, %s',
      (_, at, yaw, controls) => {
        const { game } = newGame();
        const { helicopter: h } = game;
        const cam = new ChaseCamera(game.island.ground, game.crown, game.solids);
        h.place(...at, yaw);
        cam.snap(h);
        let most = 0;
        for (let n = 0; n < 360; n++) {
          game.step(DT, { ...IDLE, ...controls });
          cam.step(DT, h);
          most = Math.max(most, Math.hypot(cam.position[0] - h.x, cam.position[1] - h.y));
          expect(checkCamera(cam, game, canopyKinds()), `step ${n}`).toEqual([]);
        }
        // tilted down toward level with all of a long line, it was swung out 130 m across the ground, and 157 off in all
        expect(most).toBeLessThan(25);
      },
    );

    it('is not swung into a tower by falling back, turning right round low before it', () => {
      const { game } = newGame();
      const { helicopter: h } = game;
      const cam = new ChaseCamera(game.island.ground, game.crown, game.solids);
      h.placeAbove(101.7, -2.1, 6.7, 3.89);
      cam.snap(h);
      let was: Point = [...cam.position],
        most = 0;
      for (let n = 0; n < 260; n++) {
        chase(game, cam, 1, { ...IDLE, turn: n < 60 ? 0 : 1 });
        const p = cam.position;
        most = Math.max(most, Math.hypot(p[0] - was[0], p[1] - was[1], p[2] - was[2]));
        was = [...p];
      }
      // sixteen from the nearer of the lakeside towers, from where it settles it grazes a corner of it, and comes in by 1.8 in a
      // step; fallen back, it swung right into it, and was snapped in by 6.9
      expect(most).toBeLessThan(2.5);
    });

    it('is drawn in, never within its distance, as the helicopter turns on the spot beside a tower', () => {
      const { game } = newGame();
      const cam = new ChaseCamera(game.island.ground, game.crown, game.solids);
      for (const tower of STRUCTURES.filter((b) => b.kind === 'tower')) {
        // hovering with its rotor clear of the tower's face by 2, at half its height
        const out = tower.length / 2 + HELICOPTER.size.rotorRadius + 2;
        game.helicopter.place(
          tower.x + out * Math.cos(tower.yaw),
          tower.y + out * Math.sin(tower.yaw),
          tower.z + 18,
          0,
        );
        cam.snap(game.helicopter);
        // a turn and a half, so the camera's line passes through the tower at least once
        expect(chase(game, cam, 300, { forward: 0, turn: 1, lift: HOVER_LIFT }), tower.name).toBeGreaterThan(10);
      }
    });
  });
});

describe('fovFor', () => {
  it('is the set angle on a screen as wide as it is tall or wider', () => {
    expect(fovFor(1.6)).toBe(40);
    expect(fovFor(1)).toBe(40);
  });

  it('is capped on a very narrow screen', () => {
    expect(fovFor(0.465)).toBeCloseTo(CHASE.maxFov, 5);
  });

  it("is between on a screen a little narrow, and keeps the square screen's width", () => {
    const fov = fovFor(0.8);
    expect(fov).toBeGreaterThan(40);
    expect(fov).toBeLessThan(75);
    const wide = (v: number) => Math.tan((v * Math.PI) / 360);
    expect(wide(fov) * 0.8).toBeCloseTo(wide(40), 9);
  });
});
