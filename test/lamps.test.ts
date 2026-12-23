/** The island's lamps and the fires' light: none by day, all by night, only those near enough to be seen, and nothing made. */
import { describe, expect, it } from 'vitest';
import { FIRES, LEVELS, STRUCTURES, theIsland } from '../src/arena';
import { seeded } from '../src/random';
import { rescuePeople } from '../src/effects';
import { PATCH } from '../src/fire';
import { HELICOPTER } from '../src/helicopter';
import { FLOODS, LAMPS, Lamps, lampsOn, lit, type Seen } from '../src/lamps';
import { helicopterBody, helicopterGlass, helicopterTrim } from '../src/meshes';
import { Solids } from '../src/solids';

const island = theIsland();
const { bulbs, floods } = lampsOn(island.pads, STRUCTURES);
const people = rescuePeople(LEVELS);
const burning = FIRES.map((f) => ({
  states: new Uint8Array(f.patches.length).fill(PATCH.unburnt).fill(PATCH.burning, 0, f.lit),
  burning: f.lit,
}));
const out = FIRES.map((f) => ({ states: new Uint8Array(f.patches.length).fill(PATCH.out), burning: 0 }));
const nobody = new Uint8Array(people.length);
const craft = { x: 0, y: 0, z: 200, yaw: 0 };
/** The lights over land that is level, `z` up. */
const over = (
  heightAt: (x: number, y: number) => number,
  distanceAt = (_x: number, _y: number, _z: number) => Infinity,
) => new Lamps(floods, FIRES, people, { heightAt, distanceAt });
/** What the beam throws on a thing `d` metres down its middle: down to half at eight metres, as the look has it. */
const falling = (intensity: number, d: number) => intensity / (1 + (d / FLOODS.half) ** 2);
const make = (z = 50) => over(() => z);
/** A view that takes in everything round an eye, which is what most of these are asked from. */
const from = (x: number, y: number, z: number): Seen => ({ eye: [x, y, z], toward: [x + 1, y, z], half: Math.PI });
const eyeAt = (p: { x: number; y: number; z: number }, off = 30) => from(p.x - off, p.y, p.z + 10);
/** The lights written at a step, copied. */
const lights = (l: Lamps, n: number) => l.lights.slice(0, n).map((v) => structuredClone(v));

describe('where the lamps stand', () => {
  it('has a ring of them round every pad, on its top, inside its edge', () => {
    for (const pad of island.pads) {
      const round = bulbs.filter((b) => Math.hypot(b.x - pad.x, b.y - pad.y) < pad.radius + 1);
      expect(round).toHaveLength(LAMPS.pad.count);
      for (const b of round) {
        const out = Math.hypot(b.x - pad.x, b.y - pad.y);
        expect(out).toBeLessThan(pad.radius);
        expect(out).toBeGreaterThan(pad.radius - 1);
        expect(b.z).toBeGreaterThanOrEqual(pad.z);
        expect(b.z).toBeLessThan(pad.z + 0.3);
        expect(b.red).toBe(false);
      }
    }
  });

  it('has a red one on every tower’s top, and white ones down both its faces that are flown at', () => {
    const towers = STRUCTURES.filter((s) => s.kind === 'tower');
    expect(towers.length).toBeGreaterThan(5);
    for (const t of towers) {
      const on = bulbs.filter((b) => Math.hypot(b.x - t.x, b.y - t.y) < t.width);
      const red = on.filter((b) => b.red);
      expect(red).toHaveLength(1);
      expect(red[0].z).toBeCloseTo(t.z + t.height, 5);
      const down = on.filter((b) => !b.red);
      expect(down.length % 2).toBe(0);
      expect(down.length).toBeGreaterThanOrEqual(4);
      const [cos, sin] = [Math.cos(t.yaw), Math.sin(t.yaw)];
      for (const b of down) {
        const [along, across] = [(b.x - t.x) * cos + (b.y - t.y) * sin, (b.y - t.y) * cos - (b.x - t.x) * sin];
        expect(Math.abs(along)).toBeCloseTo(t.length / 2, 5);
        expect(across).toBeCloseTo(0, 5);
        expect(b.z).toBeGreaterThan(t.z);
        expect(b.z).toBeLessThan(t.z + t.height);
      }
    }
  });

  it('has a row along both rails of every bridge, on the rail', () => {
    for (const d of STRUCTURES.filter((s) => s.kind === 'deck')) {
      const [cos, sin] = [Math.cos(d.yaw), Math.sin(d.yaw)];
      const on = bulbs
        .map((b) => ({
          along: (b.x - d.x) * cos + (b.y - d.y) * sin,
          across: (b.y - d.y) * cos - (b.x - d.x) * sin,
          z: b.z,
        }))
        .filter((b) => Math.abs(b.along) <= d.length / 2 && Math.abs(b.across) <= d.width / 2);
      expect(on.length).toBeGreaterThanOrEqual(8);
      expect(on.filter((b) => b.across > 0)).toHaveLength(on.length / 2);
      for (const b of on) {
        expect(b.z).toBeCloseTo(d.z + d.height, 5);
        expect(Math.abs(b.across)).toBeGreaterThan(d.width / 2 - 0.4);
      }
    }
  });
});

describe('when they are lit', () => {
  it('is never by day, and all of them by night, each coming on at a darkness of its own', () => {
    const on = (dark: number) => bulbs.filter((b) => lit(b.on, dark) > 0.5).length;
    expect(bulbs.every((b) => lit(b.on, 0) === 0)).toBe(true);
    expect(bulbs.every((b) => lit(b.on, 1) === 1)).toBe(true);
    expect(on(0.5)).toBeGreaterThan(bulbs.length * 0.2);
    expect(on(0.5)).toBeLessThan(bulbs.length * 0.8);
    for (let d = 0; d < 1; d += 0.01) expect(on(d + 0.01)).toBeGreaterThanOrEqual(on(d));
  });

  it('throws no light at all by day, so that by day they cost a frame nothing', () => {
    const l = make();
    for (const pad of island.pads)
      expect(
        l.step(
          3,
          0,
          eyeAt(pad),
          craft,
          burning,
          nobody.map(() => 1),
        ),
      ).toBe(0);
  });
});

/** How far ahead of its middle the helicopter reaches. */
const nose = [helicopterBody(), helicopterGlass(), helicopterTrim()].reduce((most, { positions }) => {
  for (let k = 0; k < positions.length; k += 3) most = Math.max(most, positions[k]);
  return most;
}, 0);

describe('the light they throw', () => {
  it('is over the pad and by the towers that are near, and not over those too far to be seen lit', () => {
    const l = make();
    for (const pad of island.pads) {
      const n = l.step(3, 1, eyeAt(pad), craft, out, nobody);
      const near = lights(l, n);
      expect(near.some((v) => Math.hypot(v.position[0] - pad.x, v.position[1] - pad.y) < 0.01)).toBe(true);
      for (const v of near.slice(1)) {
        const d = Math.hypot(v.position[0] - pad.x + 30, v.position[1] - pad.y, v.position[2] - pad.z - 10);
        expect(d).toBeLessThan(FLOODS.range * v.radius);
      }
    }
  });

  it('comes up from nothing as it is flown up to, and never at once', () => {
    const l = make();
    const pad = island.pads[0];
    let was = 0;
    for (let d = FLOODS.range * FLOODS.pad.reach + 50; d > 20; d -= 1) {
      const n = l.step(3, 1, from(pad.x - d, pad.y, pad.z), craft, out, nobody);
      const here = lights(l, n).find((v) => v.position[0] === pad.x && v.position[1] === pad.y);
      const now = here?.intensity ?? 0;
      expect(Math.abs(now - was)).toBeLessThan(FLOODS.pad.strength * 0.03);
      was = now;
    }
    expect(was).toBeCloseTo(FLOODS.pad.strength, 5);
  });

  it('is from the helicopter too: a beam ahead of its nose and down, wherever it points, once it is dark', () => {
    const l = make();
    for (const yaw of [0, 1, -2.5]) {
      const h = { x: 100, y: -50, z: 90, yaw };
      const n = l.step(3, 1, from(100, -50, 95), h, out, nobody);
      const beam = lights(l, n).find((v) => v.cone)!;
      expect(beam).toBeDefined();
      const [dx, dy, dz] = beam.direction!;
      expect(Math.hypot(dx, dy, dz)).toBeCloseTo(1, 6);
      expect(Math.atan2(dy, dx)).toBeCloseTo(yaw, 6);
      expect(dz).toBeLessThan(-0.3);
      const ahead = (beam.position[0] - h.x) * Math.cos(yaw) + (beam.position[1] - h.y) * Math.sin(yaw);
      // before the nose, so that none of it falls on the helicopter itself
      expect(ahead).toBeGreaterThan(nose);
      expect(ahead).toBeLessThan(HELICOPTER.size.rotorRadius);
      expect(beam.position[2]).toBeGreaterThan(h.z);
    }
  });

  it('is as bright on the ground from a hover as from high up, and never so bright it burns out', () => {
    /** What falls on level ground where the beam's middle meets it: down to half at eight metres, as the look has it. */
    const falls = (height: number) => {
      const l = make(60 - height);
      const n = l.step(3, 1, from(0, 0, 60), { ...craft, z: 60 }, out, nobody);
      const beam = lights(l, n).find((v) => v.cone)!;
      const d = (height + FLOODS.beam.over) / Math.sin(FLOODS.beam.down);
      return falling(beam.intensity, d);
    };
    // a pad's own light at its middle, about, and by the look of it: brighter, and the ground was white
    expect(falls(10)).toBeGreaterThan(1.5);
    expect(falls(10)).toBeLessThan(5);
    for (const height of [3, 8, 15, 22]) expect(falls(height), `${height}`).toBeCloseTo(falls(10), 5);
    expect(falls(0)).toBeLessThanOrEqual(falls(10) + 1e-9);
    expect(falls(80)).toBeLessThan(falls(10));
    expect(falls(80)).toBeGreaterThan(falls(10) / 12);
  });

  it('is turned down for a treetop it meets before the ground, and comes to that and back smoothly', () => {
    // a wood from 60 metres on, twenty high, flown at from over open ground at 30 metres up
    const l = over((x) => (x > 60 ? 20 : 0));
    const beam = (t: number, x: number) =>
      lights(l, l.step(t, 1, from(x, 0, 60), { ...craft, x, z: 30 }, out, nobody))[0];
    const open = beam(0, 0).intensity;
    let was = open;
    let least = open;
    for (let f = 1; f <= 240; f++) {
      const now = beam(f / 60, f / 2).intensity;
      expect(Math.abs(now - was) / open, `${f}`).toBeLessThan(0.08);
      was = now;
      least = Math.min(least, now);
    }
    // ten metres under it and not thirty
    const low = lights(make(20), make(20).step(0, 1, from(0, 0, 60), craft, out, nobody))[0];
    expect(low).toBeDefined();
    expect(least).toBeLessThan(open / 3);
    // and over the open again, what it was
    for (let f = 241; f < 600; f++) beam(f / 60, 0);
    expect(beam(10, 0).intensity).toBeCloseTo(open, 1);
  });

  it('is set at once for where it is when the helicopter has been put somewhere else, or time has', () => {
    const l = over((x) => (x > 60 ? 20 : 0));
    const at = (t: number, x: number) =>
      lights(l, l.step(t, 1, from(x, 0, 60), { ...craft, x, z: 30 }, out, nobody))[0].intensity;
    // a frame later, and with no time gone by at all
    const [open, wood] = [at(5, 0), at(5 + 1 / 60, 200)];
    expect(wood).toBeLessThan(open / 3);
    expect(wood).toBe(at(5 + 1 / 60, 200));
    expect(at(5 + 1 / 60, 0)).toBe(open);
    // or to where it was, before then
    at(6, 200);
    expect(at(3, 200)).toBe(wood);
  });

  it('is turned down for a tower it is flown at and a bridge it is over, and not for a bridge it is under', () => {
    const { middle, rotorRadius: radius } = HELICOPTER.size;
    const solids = new Solids({ middle, radius }, STRUCTURES);
    const near = (x: number, y: number, z: number) => solids.distanceAt(x, y, z);
    const land = (x: number, y: number) => island.ground.heightAt(x, y);
    /** What falls on the first thing down the middle of the beam, found a hand's breadth at a time, and how far off that is. */
    const falls = (h: { x: number; y: number; z: number; yaw: number }) => {
      const l = over(land, near);
      const [beam] = lights(l, l.step(3, 1, from(h.x, h.y, h.z + 5), h, out, nobody));
      const at = (d: number) => beam.position.map((v, k) => v + beam.direction![k] * d) as [number, number, number];
      let d = 0;
      while (d < 80 && near(...at(d)) > 0 && at(d)[2] > land(at(d)[0], at(d)[1])) d += 0.1;
      return { on: falling(beam.intensity, d), d };
    };
    const meant = FLOODS.beam.strength;
    let [towers, decks] = [0, 0];
    for (const s of STRUCTURES) {
      const top = s.z + s.height;
      if (s.kind === 'tower') {
        for (const off of [12, 14, 20, 30])
          for (const up of [0.4, 0.6, 0.9]) {
            const [x, y] = [s.x - Math.cos(s.yaw) * off, s.y - Math.sin(s.yaw) * off];
            const { on, d } = falls({ x, y, z: s.z + s.height * up, yaw: s.yaw });
            expect(on, `${s.name} from ${off} off, ${up} up, ${d.toFixed(1)}`).toBeLessThan(meant * 1.35);
            // and not so far the other way that the tower is lost: it is set for the tower and not for the air before it
            if (d < FLOODS.beam.most) expect(on, `${s.name} from ${off} off, ${up} up`).toBeGreaterThan(meant * 0.7);
            towers++;
          }
      } else if (s.kind === 'deck') {
        for (const up of [0, 3, 6]) {
          const { on } = falls({ x: s.x, y: s.y, z: top + up, yaw: s.yaw });
          expect(on, `${s.name} from ${up} over`).toBeLessThan(meant * 1.35);
          decks++;
        }
        // under it the beam is for what is under it too
        const [x, y] = [s.x - Math.cos(s.yaw + Math.PI / 2) * 2, s.y - Math.sin(s.yaw + Math.PI / 2) * 2];
        const z = Math.max(land(x, y), 0) + 3;
        if (s.z - z > 6)
          expect(falls({ x, y, z, yaw: s.yaw + Math.PI / 2 }).on, `under ${s.name}`).toBeGreaterThan(meant * 0.6);
      }
    }
    expect(towers).toBeGreaterThan(30);
    expect(decks).toBeGreaterThan(3);
  });

  it('is as bright past a tower it goes by as with no tower there', () => {
    const tower = STRUCTURES.find((s) => s.kind === 'tower')!;
    const solids = new Solids({ middle: HELICOPTER.size.middle, radius: HELICOPTER.size.rotorRadius }, [
      { ...tower, x: 0, y: 0, z: 0, yaw: 0 },
    ]);
    const beam = (near?: (x: number, y: number, z: number) => number) => {
      const l = over(() => 0, near);
      return lights(l, l.step(3, 1, from(-12, 10, 30), { x: -12, y: 10, z: 20, yaw: 0 }, out, nobody))[0].intensity;
    };
    expect(beam((x, y, z) => solids.distanceAt(x, y, z))).toBeCloseTo(beam(), 3);
  });

  it('is from every fire that burns, over the middle of what burns, and gone with it; brighter with more', () => {
    const l = make();
    FIRES.forEach((f, k) => {
      const eye = eyeAt({ ...f, z: f.patches[0].z });
      const patches = f.patches.slice(0, f.lit);
      const [mx, my] = [0, 1].map((a) => patches.reduce((s, p) => s + (a ? p.y : p.x), 0) / patches.length);
      const at = (n: number) => lights(l, n).find((v) => Math.hypot(v.position[0] - mx, v.position[1] - my) < 0.01);
      const full = at(l.step(3, 1, eye, craft, burning, nobody))!;
      expect(full).toBeDefined();
      expect(at(l.step(3, 1, eye, craft, out, nobody))).toBeUndefined();
      const one = burning.map((b) => ({ states: b.states.map((_, i) => (i ? PATCH.out : PATCH.burning)), burning: 1 }));
      const n = l.step(3, 1, eye, craft, one, nobody);
      const last = lights(l, n).find((v) => v.colour[0] > 3 * v.colour[2] && !v.cone && v.radius === full.radius)!;
      expect(last.intensity).toBeLessThan(full.intensity * 0.7);
      expect(k).toBeGreaterThanOrEqual(0);
    });
  });

  it('is from the flare of everyone who waits, and of nobody who does not', () => {
    const l = make();
    people.forEach((p, k) => {
      const waiting = nobody.slice();
      const by = (n: number) => lights(l, n).filter((v) => Math.hypot(v.position[0] - p.x, v.position[1] - p.y) < 3);
      expect(by(l.step(3, 1, eyeAt(p), craft, out, waiting))).toHaveLength(0);
      waiting[k] = 1;
      expect(by(l.step(3, 1, eyeAt(p), craft, out, waiting))).toHaveLength(1);
    });
  });

  it('leaves out a light only where nothing it lights is on the screen, and leaves out a good many so', () => {
    const l = make();
    const random = seeded(8);
    let [kept, dropped] = [0, 0];
    for (let trial = 0; trial < 60; trial++) {
      const eye = [random() * 900 - 450, random() * 900 - 450, 30 + random() * 120] as const;
      const yaw = random() * 7;
      const way = [Math.cos(yaw) * 0.97, Math.sin(yaw) * 0.97, -0.24];
      const half = 0.75;
      const view: Seen = { eye, toward: [eye[0] + 9 * way[0], eye[1] + 9 * way[1], eye[2] + 9 * way[2]], half };
      const everything = lights(
        l,
        l.step(
          3,
          1,
          from(...eye),
          craft,
          burning,
          nobody.map(() => 1),
        ),
      );
      const seen = lights(
        l,
        l.step(
          3,
          1,
          view,
          craft,
          burning,
          nobody.map(() => 1),
        ),
      );
      kept += seen.length;
      const at = (v: { position: readonly number[] }) => v.position.join();
      const names = new Set(seen.map(at));
      for (const v of everything.slice(1)) {
        if (names.has(at(v))) continue;
        dropped++;
        // no point of the ball it lights is inside the cone the screen is inside
        for (let k = 0; k < 40; k++) {
          const p = [random() - 0.5, random() - 0.5, random() - 0.5];
          const s = (v.radius * 0.999) / Math.hypot(...p);
          const d = p.map((c, i) => v.position[i] + c * s - eye[i]);
          const along = (d[0] * way[0] + d[1] * way[1] + d[2] * way[2]) / Math.hypot(...way);
          expect(Math.acos(along / Math.hypot(...d))).toBeGreaterThan(half);
        }
      }
    }
    expect(dropped).toBeGreaterThan(kept);
  });

  it('fits: every light there is at once is no more than the room for them, which is made once', () => {
    const l = make();
    const room = l.lights;
    const all = l.step(
      3,
      1,
      from(0, 0, 60),
      craft,
      burning,
      nobody.map(() => 1),
    );
    expect(all).toBeLessThanOrEqual(l.capacity);
    expect(l.lights).toBe(room);
    expect(l.lights).toHaveLength(l.capacity);
    expect(l.capacity).toBeLessThanOrEqual(40);
    const first = room[0];
    l.step(9, 1, from(0, 0, 60), craft, burning, nobody);
    expect(l.lights[0]).toBe(first);
  });

  it('flickers in the game’s time and in no other, so the same time gives the same light', () => {
    const [a, b] = [make(), make()];
    const eye = eyeAt({ ...FIRES[0], z: 30 });
    const run = (l: Lamps, t: number) => lights(l, l.step(t, 1, eye, craft, burning, nobody));
    run(a, 1);
    expect(run(a, 7.3)).toEqual(run(b, 7.3));
    expect(run(a, 7.3)).not.toEqual(run(a, 7.5));
  });
});
