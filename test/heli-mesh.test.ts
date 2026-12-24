/** The helicopter's shapes, held to what the game plays by and to what a frame may draw of it. */
import { SURFACE_VERTEX, type Mesh } from 'artshape-render/mesh/types';
import { describe, expect, it } from 'vitest';
import { HELICOPTER } from '../src/helicopter';
import { HELI_LAMPS } from '../src/heli-lamps';
import { BLADE, EXHAUST, HOIST, HOOK, HULL, LOUVRE, SKID, boomLineAt, coneAt, sweepAt } from '../src/heli-lines';
import {
  BLADES,
  bareMetal,
  blade,
  cabin,
  drum,
  glass,
  painted,
  rotorArms,
  rotorCore,
  skids,
  tailDisc,
  tailHub,
} from '../src/heli-mesh';

const { size } = HELICOPTER;
const { clear, smoked } = glass();
/** What stands in the helicopter's own frame, whole. */
const STILL: Record<string, Mesh> = {
  painted: painted(),
  'bare metal': bareMetal(),
  skids: skids(),
  cabin: cabin(),
  'clear glass': clear,
  'smoked glass': smoked,
};
/** What turns, about its own hub, but for the blurs, which are where they are on the machine. */
const TURNS: Record<string, Mesh> = {
  'rotor core': rotorCore(),
  'rotor arms': rotorArms(),
  blade: blade(),
  'tail hub': tailHub(),
  'hub blur': drum(),
  'tail blur': tailDisc(),
};
const ALL = { ...STILL, ...TURNS };
const triangles = (m: Mesh) => m.indices.length / 3;
const reach = (m: Mesh, axis: 0 | 1 | 2): [number, number] => {
  let [least, most] = [Infinity, -Infinity];
  for (let k = axis; k < m.positions.length; k += 3) {
    least = Math.min(least, m.positions[k]);
    most = Math.max(most, m.positions[k]);
  }
  return [least, most];
};

describe('the helicopter’s shapes', () => {
  it('are no more than twenty-five thousand triangles all told, however it is drawn', () => {
    const blades = triangles(TURNS.blade) * (BLADES - 1);
    const all = Object.values(ALL).reduce((n, m) => n + triangles(m), blades);
    expect(all).toBeLessThanOrEqual(25000);
    expect(all).toBeGreaterThan(15000);
  });

  it.each(Object.entries(ALL))('the %s has whole numbers for corners, each facing a way a unit long', (_, m) => {
    expect(triangles(m)).toBeGreaterThan(0);
    expect(m.positions.every(Number.isFinite)).toBe(true);
    for (let k = 0; k < m.normals.length; k += 3)
      expect(Math.hypot(m.normals[k], m.normals[k + 1], m.normals[k + 2])).toBeCloseTo(1, 2);
    expect(Math.max(...m.indices.slice(0, 3000))).toBeLessThan(m.positions.length / 3);
  });

  it.each(['painted', 'clear glass', 'smoked glass', 'skids'])(
    'the %s has its faces turned the way it says they face, since a pane is drawn by which of its sides is seen',
    (name) => {
      const { positions: p, normals: n, indices } = ALL[name];
      let wrong = 0;
      for (let k = 0; k < indices.length; k += 3) {
        const [a, b, c] = [indices[k] * 3, indices[k + 1] * 3, indices[k + 2] * 3];
        const e = [0, 1, 2].map((i) => p[b + i] - p[a + i]),
          g = [0, 1, 2].map((i) => p[c + i] - p[a + i]);
        const f = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
        const way = [0, 1, 2].reduce((s, i) => s + f[i] * (n[a + i] + n[b + i] + n[c + i]), 0);
        if (way < -1e-9) wrong++;
      }
      expect(wrong / triangles(ALL[name])).toBeLessThan(0.002);
    },
  );

  it('stands on its skids and nothing else, which is where the game says it meets the ground', () => {
    expect(reach(STILL.skids, 2)[0]).toBeCloseTo(0, 2);
    for (const [name, m] of Object.entries(STILL))
      if (name !== 'skids') expect(reach(m, 2)[0], name).toBeGreaterThan(0.1);
    expect(reach(STILL.skids, 1)[1]).toBeCloseTo(SKID.out + SKID.thick, 1);
  });

  it('is no taller than the game thinks, and its blades as long', () => {
    for (const [name, m] of Object.entries(STILL)) expect(reach(m, 2)[1], name).toBeLessThanOrEqual(size.height);
    expect(size.mastTop + reach(TURNS['rotor core'], 2)[1]).toBeLessThanOrEqual(size.height);
    expect(reach(TURNS.blade, 0)[1]).toBeGreaterThan(size.rotorRadius - 0.05);
    expect(reach(TURNS.blade, 0)[1]).toBeLessThanOrEqual(size.rotorRadius);
    const [x0, x1] = reach(TURNS['tail blur'], 0);
    expect((x1 - x0) / 2).toBeGreaterThanOrEqual(size.tailRotorRadius);
  });

  it('has each lamp out on the machine and not sunk in it, nor off in the air', () => {
    for (const { at, way, wide } of HELI_LAMPS) {
      if (at[0] < -5) continue;
      expect(HULL.outside(at[0], at[1], at[2])).toBeGreaterThan(-0.01);
      const front = at.map((v, k) => v + way[k] * wide * 0.5);
      expect(HULL.outside(front[0], front[1], front[2])).toBeGreaterThan(0.005);
      expect(HULL.outside(at[0], at[1], at[2])).toBeLessThan(0.3);
    }
  });

  it('hangs what it carries from hooks that are there', () => {
    const { positions: p } = STILL['bare metal'];
    const nearest = (to: readonly number[]) => {
      let d = Infinity;
      for (let k = 0; k < p.length; k += 3)
        d = Math.min(d, Math.hypot(p[k] - to[0], p[k + 1] - to[1], p[k + 2] - to[2]));
      return d;
    };
    expect(nearest(HOOK)).toBeLessThan(0.06);
    expect(nearest(HOIST)).toBeLessThan(0.06);
  });
});

describe('its back, which is what is looked at the longest', () => {
  const [ax, , az] = EXHAUST.at;
  /** How far in from the pipe's mouth a place is, along the pipe, and how far from the middle of it, as a round one of its height. */
  const inPipe = (x: number, y: number, z: number): [number, number] => {
    const [c, s] = [Math.cos(EXHAUST.down), Math.sin(EXHAUST.down)];
    const along = -(x - ax) * c - (z - az) * s,
      up = -(x - ax) * s + (z - az) * c;
    return [EXHAUST.out - along, Math.hypot(y / EXHAUST.oval, up)];
  };

  /** How high the middle of the pipe is so far in from its mouth. */
  const pipeAt = (deep: number): number => az - Math.sin(EXHAUST.down) * (EXHAUST.out - deep);

  it('is the hull’s orange all round the pipe and under it: the white is a belly, and comes up no higher than it', () => {
    const low = az - Math.sin(EXHAUST.down) * EXHAUST.out - EXHAUST.wide;
    let was = 0;
    for (let x = -0.6; x > -2.12; x -= 0.02) {
      const up = sweepAt(x);
      expect(up, `${x}`).toBeGreaterThanOrEqual(was);
      expect(up, `${x}`).toBeLessThan(low - 0.08);
      was = up;
    }
    // and it is under all of the hull before the back of it
    expect(sweepAt(-1.8)).toBeLessThan(HULL.at(-1.8, Math.PI)[2]);
    // the line along the boom is another, low on its side
    for (let x = -2.2; x > -4; x -= 0.1) expect(boomLineAt(x)).toBeGreaterThan(1.95);
  });

  it('has a pipe that goes in as deep as an arm and more, black before the end of it, under a lip that is worn bright', () => {
    const { positions: p, normals: n, surface } = STILL['bare metal'];
    let [deepest, lips] = [0, 0];
    for (let v = 0; v < p.length / 3; v++) {
      const [deep, out] = inPipe(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]);
      if (out > EXHAUST.wide + 0.002 || deep < -0.01 || deep > EXHAUST.deep + 0.02) continue;
      const [r, g, b, open] = surface!.subarray(v * SURFACE_VERTEX);
      if (deep < 0.012 && Math.min(r, g, b) > 0.13) lips++;
      // the inside of it is what faces the middle of it
      if (p[v * 3 + 1] * n[v * 3 + 1] + (p[v * 3 + 2] - pipeAt(deep)) * n[v * 3 + 2] > -1e-3 && out > 0.01) continue;
      deepest = Math.max(deepest, deep);
      if (deep > 0.5) expect(Math.max(r, g, b) * open, `${deep} in`).toBeLessThan(0.002);
    }
    expect(deepest).toBeCloseTo(EXHAUST.deep, 1);
    expect(EXHAUST.deep).toBeGreaterThan(0.8);
    expect(lips).toBeGreaterThan(20);
  });

  it('has a hole in the skin for it, so that what is seen in the pipe is the pipe, and none past the shroud round its foot', () => {
    /** Whether anything of a mesh is met going up the pipe this far from the middle of it, across and up. */
    const met = ({ positions: p, indices }: Mesh, across: number, high: number) => {
      const [cos, sin] = [Math.cos(EXHAUST.down), Math.sin(EXHAUST.down)];
      for (let t = 0; t < indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => {
          const v = indices[t + k] * 3,
            [x, z] = [p[v] - ax, p[v + 2] - az];
          return [p[v + 1] / EXHAUST.oval, z * cos - x * sin, EXHAUST.out + x * cos + z * sin];
        });
        const turn = (m: number[], n: number[]) => (n[0] - m[0]) * (high - m[1]) - (n[1] - m[1]) * (across - m[0]);
        const [i, j, k] = [turn(b, c), turn(c, a), turn(a, b)],
          all = i + j + k;
        if (Math.abs(all) < 1e-9 || i / all < 0 || j / all < 0 || k / all < 0) continue;
        const deep = (a[2] * i + b[2] * j + c[2] * k) / all;
        if (deep > 0 && deep < EXHAUST.deep) return true;
      }
      return false;
    };
    for (let k = 0; k < 24; k++) {
      const [c, s] = [Math.cos(k * 1.7), Math.sin(k * 1.7)];
      for (const r of [0.01, 0.07, EXHAUST.wide - 0.018])
        for (const shut of ['painted', 'cabin'] as const)
          expect(met(STILL[shut], c * r, s * r), `${shut}, ${r} out`).toBe(false);
      expect(met(STILL.painted, c * 0.187, s * 0.187), 'under the shroud').toBe(true);
    }
  });

  it('has a louvre of the hull’s own paint, with only the dark behind it bare, on the one side and not the other: two were eyes', () => {
    const { x, z, long, tall } = LOUVRE;
    const within = ({ positions: p }: Mesh, side: 1 | -1) => {
      let n = 0;
      for (let k = 0; k < p.length; k += 3)
        if (p[k + 1] * side > 0.3 && Math.abs(p[k] - x) < long / 2 && Math.abs(p[k + 2] - z) < tall / 2) n++;
      return n;
    };
    expect(within(STILL.painted, 1) - within(STILL.painted, -1), 'slats').toBeGreaterThan(60);
    expect(within(STILL['bare metal'], 1), 'the dark behind').toBeLessThan(30);
    expect(within(STILL['bare metal'], -1)).toBe(0);
  });
});

describe('how the blades stand', () => {
  it('droops at rest and lifts as they are flung out and loaded, with no step on the way', () => {
    expect(coneAt(0, 0)).toBeLessThan(0);
    expect(coneAt(HELICOPTER.rotorFull, 1)).toBeGreaterThan(0.04);
    let was = coneAt(0, 1);
    for (let speed = 0.1; speed <= HELICOPTER.rotorFull; speed += 0.1) {
      const now = coneAt(speed, 1);
      expect(now).toBeGreaterThanOrEqual(was);
      expect(now - was).toBeLessThan(0.001);
      was = now;
    }
  });

  it('never dips a tip into the tail', () => {
    // the lowest a blade's tip comes, over the boom, which it passes all of its way round
    const tip = size.mastTop + Math.sin(coneAt(0, 0)) * size.rotorRadius - 0.15;
    expect(tip).toBeGreaterThan(2.5);
    expect(BLADE.bands[0].from).toBeGreaterThan(BLADE.bands[1].from);
  });
});
