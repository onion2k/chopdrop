/** The helicopter as drawn: its groups, where each is put, how it turns, and what the light is told of it. */
import { describe, expect, it } from 'vitest';
import { BLUR, coneAt, STRUTS } from '../src/heli-lines';
import { HELICOPTER_GROUPS, TOLD, drawHelicopter, helicopterGroups, tellOfHelicopter } from '../src/heli-draw';
import { FLASH, beaconAt } from '../src/heli-lamps';
import { BLADES } from '../src/heli-mesh';
import { HELICOPTER } from '../src/helicopter';
import { pose, translation } from './scene-drawn';

type Paint = Parameters<Parameters<typeof helicopterGroups>[0]>[2];
interface Made {
  paint: Paint;
  pool: Float32Array;
  count: number;
}
/**
 * The helicopter's groups by name, as the scene takes them: a pool to each, of one placement unless it says otherwise.
 */
const made = new Map<string, Made>();
helicopterGroups((name, _mesh, paint, matrices = new Float32Array(16), count = 1) => {
  expect(made.has(name), `two groups called ${name}`).toBe(false);
  made.set(name, { paint, pool: matrices, count });
});
const pools = [...made.values()].map((m) => m.pool);
/** It drawn so: each group's pool, and how many of it. */
function drawn(over: Parameters<typeof pose>[0] = {}) {
  const counts = [...made.values()].map((m) => m.count);
  drawHelicopter(pools, counts, pose(over));
  return { of: (name: string) => made.get(name)!.pool, many: (name: string) => counts[[...made.keys()].indexOf(name)] };
}
const FULL = HELICOPTER.rotorFull;

describe('its groups', () => {
  it('are as many as the scene is told, each called something of its own', () => {
    expect(made.size).toBe(HELICOPTER_GROUPS);
    expect([...made.keys()]).toEqual([
      'body',
      'metal',
      'cabin',
      'skids',
      'main rotor',
      'rotor arms',
      'blades',
      'tail rotor',
    ]);
  });

  it('have a placement to each blade and one to everything else', () => {
    for (const [name, { pool, count }] of made) {
      expect(count, name).toBe(name === 'blades' ? BLADES : 1);
      expect(pool.length, name).toBe(count * 16);
    }
  });

  it('are an orange under a hard clear coat, and bare things that have none', () => {
    const { albedo, surface } = made.get('body')!.paint;
    const [r, g, b] = albedo;
    expect(r).toBeGreaterThan(5 * g);
    expect(g).toBeGreaterThan(b);
    expect(surface!.coat).toBeGreaterThan(0.8);
    expect(surface!.coatRoughness).toBeLessThan(0.15);
    for (const [name, { paint }] of made) if (name !== 'body') expect(paint.surface?.coat ?? 0, name).toBe(0);
  });

  it('leave their shadow out of the sun’s own map, whose texels are wider than a skid: they have a picture to themselves', () => {
    for (const [name, { paint }] of made) expect(paint.shadow, name).toBe(false);
  });
});

describe('where they are put', () => {
  it('puts the body at the pose, and what is fixed to it the same', () => {
    const { of } = drawn({ yaw: 0.8, pitch: 0.1, roll: -0.2 });
    expect(translation(of('body'))).toEqual([10, -20, 6]);
    for (const name of ['metal', 'cabin', 'skids']) expect(Array.from(of(name)), name).toEqual(Array.from(of('body')));
  });

  it('leaves the skids on the ground as the body rises on them and sinks, their struts reaching into the hull all the while', () => {
    const { top, foot } = STRUTS[0];
    for (const lift of [0.05, 0, -0.035, -0.07]) {
      const { of } = drawn({ yaw: 0.8, pitch: 0.1, roll: -0.2, lift });
      const [body, stands] = [of('body'), of('skids')];
      const on = (m: Float32Array, x: number, y: number, z: number) =>
        [0, 1, 2].map((c) => m[c] * x + m[4 + c] * y + m[8 + c] * z + m[12 + c]);
      expect(translation(stands)).toEqual([10, -20, 6]);
      // the body goes along its own up, by as much as it is told, and all that is fixed to it goes too
      const up = translation(body).map((v, c) => v - translation(stands)[c]);
      expect(up[0] * body[8] + up[1] * body[9] + up[2] * body[10]).toBeCloseTo(lift, 5);
      for (const name of ['metal', 'cabin']) expect(Array.from(of(name)), name).toEqual(Array.from(body));
      const [strut, hull] = [on(stands, ...top), on(body, ...top)];
      expect(Math.hypot(...strut.map((v, c) => v - hull[c])), `${lift}`).toBeLessThan(0.025);
      // sunk on, they splay
      const out = Math.hypot(stands[4], stands[5], stands[6]) * foot[1] - foot[1];
      expect(Math.sign(Math.round(out * 1e5))).toBe(-Math.sign(lift));
      expect(Math.abs(out)).toBeLessThan(0.06);
    }
  });

  it('puts the rotor at the mast top above a level body, turned with its angle', () => {
    const t = translation(drawn({ rotor: 1.3 }).of('main rotor'));
    expect(t[0]).toBeCloseTo(10, 5);
    expect(t[1]).toBeCloseTo(-20, 5);
    expect(t[2]).toBeCloseTo(6 + HELICOPTER.size.mastTop, 5);
    const before = Array.from(drawn({ rotor: 0 }).of('main rotor'));
    expect(Array.from(drawn({ rotor: Math.PI / 2 }).of('main rotor'))).not.toEqual(before);
  });

  it('spreads its blades evenly round the hub, each lifted by as much as they are flung', () => {
    const { of } = drawn({ rotor: 0.4, rotorSpeed: 3, thrust: 0.6 });
    const m = of('blades');
    for (let k = 0; k < BLADES; k++) {
      // the first column is the way a blade lies
      const [x, y, z] = m.subarray(k * 16, k * 16 + 3);
      const round = Math.atan2(y, x) - 0.4 - (k * Math.PI * 2) / BLADES;
      expect(Math.cos(round)).toBeCloseTo(1, 5);
      expect(Math.asin(z)).toBeCloseTo(coneAt(3, 0.6), 5);
    }
  });

  it('puts the tail rotor at its place, turned by the yaw', () => {
    const yaw = Math.PI / 2;
    const [ax, ay, az] = HELICOPTER.size.tailRotorAt;
    const t = translation(drawn({ yaw }).of('tail rotor'));
    expect(t[0]).toBeCloseTo(10 + ax * Math.cos(yaw) - ay * Math.sin(yaw), 5);
    expect(t[1]).toBeCloseTo(-20 + ax * Math.sin(yaw) + ay * Math.cos(yaw), 5);
    expect(t[2]).toBeCloseTo(6 + az, 5);
  });

  it("spins the tail rotor about the helicopter's left-right axis, so its own Y axis stays put", () => {
    const m = drawn({ tailRotor: Math.PI / 2 }).of('tail rotor');
    // the second column is where the part's Y axis points: still the body's left, which is +Y at yaw 0
    expect(m[4]).toBeCloseTo(0, 6);
    expect(m[5]).toBeCloseTo(1, 6);
    expect(m[6]).toBeCloseTo(0, 6);
    // and a quarter turn about Y has taken its X axis down to −Z, out of the level
    expect(m[2]).toBeCloseTo(-1, 6);
  });
});

describe('the rotor by how fast it turns', () => {
  it('is its blades and the arms that hold them until they blur, and neither after: they are only seen as their blur', () => {
    const slow = drawn({ rotorSpeed: BLUR.from });
    expect(slow.many('blades')).toBe(BLADES);
    expect(slow.many('rotor arms')).toBe(1);
    for (const speed of [BLUR.from + 0.01, FULL]) {
      const fast = drawn({ rotorSpeed: speed });
      expect(fast.many('blades')).toBe(0);
      expect(fast.many('rotor arms')).toBe(0);
      // what is round looks the same however fast it goes
      for (const name of ['body', 'metal', 'cabin', 'skids', 'main rotor', 'tail rotor'])
        expect(fast.many(name)).toBe(1);
    }
  });

  it('is taken to be at full speed where nothing is said of it', () => {
    expect(drawn().many('blades')).toBe(0);
  });
});

describe('what the light is told', () => {
  const out = new Float32Array(TOLD);
  const told = (over: Parameters<typeof pose>[0] = {}, t = 0, dark = 0) => {
    const at = pose(over);
    tellOfHelicopter(out, drawn(over).of('body'), at, t, dark);
    return out;
  };

  it('is where the hub is, however it is tilted, and its own up and ahead', () => {
    const at = { yaw: 0.8, pitch: 0.2, roll: -0.3, rotor: 2 };
    const o = told(at);
    const hub = translation(drawn(at).of('main rotor'));
    for (let k = 0; k < 3; k++) expect(o[k]).toBeCloseTo(hub[k], 4);
    expect(Math.hypot(o[4], o[5], o[6])).toBeCloseTo(1, 5);
    expect(o[4] * o[8] + o[5] * o[9] + o[6] * o[10]).toBeCloseTo(0, 5);
    expect(o[7]).toBe(2);
  });

  it('passes from five blades to a disc with no step, and is all disc before it is at full speed', () => {
    expect(told({ rotorSpeed: 0 })[3]).toBe(0);
    expect(told({ rotorSpeed: FULL })[3]).toBe(1);
    let was = 0;
    for (let speed = 0; speed <= FULL; speed += 0.05) {
      const now = told({ rotorSpeed: speed })[3];
      expect(now).toBeGreaterThanOrEqual(was);
      expect(now - was).toBeLessThan(0.01);
      was = now;
    }
  });

  it('is how its flashing lamps are at that moment, each its own, and how dark it is', () => {
    const o = told({}, FLASH.strobe.long / 2, 0.7);
    expect(o[12]).toBe(1);
    expect(o[15]).toBeCloseTo(0.7, 6);
    expect(told({}, FLASH.strobe.long * 2)[12]).toBe(0);
    for (const t of [0.05, 0.4, 0.9, 2.3]) {
      const now = told({}, t);
      expect(now[13]).toBeCloseTo(beaconAt(t, 3), 6);
      expect(now[14]).toBeCloseTo(beaconAt(t, 4), 6);
    }
  });

  it('is written in place, and nothing is made to say it nor to draw it', () => {
    const counts = [...made.values()].map((m) => m.count),
      at = pose({ rotorSpeed: 4 });
    const was = globalThis.Float32Array;
    let news = 0;
    globalThis.Float32Array = new Proxy(was, {
      construct: (t, args: unknown[]) => (news++, Reflect.construct(t, args) as Float32Array),
    });
    try {
      for (let k = 0; k < 100; k++) {
        at.rotor += 0.1;
        drawHelicopter(pools, counts, at);
        tellOfHelicopter(out, pools[0], at, k / 60, 0.5);
      }
    } finally {
      globalThis.Float32Array = was;
    }
    expect(news).toBe(0);
  });
});
