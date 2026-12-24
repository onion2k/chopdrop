/** The island's lamps and the fires' light: none by day, all by night, only those near enough to be seen, and nothing made. */
import { describe, expect, it } from 'vitest';
import { FIRES, LEVELS, STRUCTURES, theIsland } from '../src/arena';
import { seeded } from '../src/random';
import { rescuePeople } from '../src/effects';
import { PATCH } from '../src/fire';
import { HELICOPTER } from '../src/helicopter';
import { FLOODS, LAMPS, Lamps, lampsOn, lit, type Seen } from '../src/lamps';
import { bareMetal, glass, painted } from '../src/heli-mesh';
import { Solids } from '../src/solids';
import { newGame } from './helpers';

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
/** The lights over land, and over what stands on it: the top of whatever is there, the land itself where nothing is said to. */
const over = (
  landAt: (x: number, y: number) => number,
  distanceAt = (_x: number, _y: number, _z: number) => Infinity,
  heightAt = landAt,
  paleAt = (_x: number, _y: number, _z: number) => 1,
) => new Lamps(floods, FIRES, people, { landAt, heightAt, distanceAt, paleAt });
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
        expect(b.kind).toBe('pad');
        // lit, it is a bead and not a ball: a hand across at the most
        expect(b.size).toBeLessThan(0.2);
      }
    }
  });

  it('has a red one over every tower’s top, and pale ones down both its faces that are flown at', () => {
    const towers = STRUCTURES.filter((s) => s.kind === 'tower');
    expect(towers.length).toBeGreaterThan(5);
    for (const t of towers) {
      const on = bulbs.filter((b) => Math.hypot(b.x - t.x, b.y - t.y) < t.width);
      const red = on.filter((b) => b.kind === 'warning');
      expect(red).toHaveLength(1);
      expect(red[0].z).toBeCloseTo(t.z + t.height + LAMPS.tower.over, 5);
      const down = on.filter((b) => b.kind === 'lantern');
      expect(down.length % 2).toBe(0);
      expect(down.length).toBeGreaterThanOrEqual(4);
      const [cos, sin] = [Math.cos(t.yaw), Math.sin(t.yaw)];
      for (const b of down) {
        const [along, across] = [(b.x - t.x) * cos + (b.y - t.y) * sin, (b.y - t.y) * cos - (b.x - t.x) * sin];
        expect(Math.abs(along)).toBeCloseTo(t.length / 2 + LAMPS.tower.off, 5);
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
        expect(b.z).toBeCloseTo(d.z + d.height + LAMPS.rail.over, 5);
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
const nose = [painted(), glass().clear, bareMetal()].reduce((most, { positions }) => {
  for (let k = 0; k < positions.length; k += 3) most = Math.max(most, positions[k]);
  return most;
}, 0);

describe('the light they throw', () => {
  it('is a fan from each lamp of a pad that the eye is near, on the slab and no further, and none from one that is not', () => {
    const l = make();
    const { edge } = FLOODS;
    for (const pad of island.pads) {
      const fans = (off: number) =>
        lights(l, l.step(3, 1, from(pad.x - off, pad.y, pad.z + 5), craft, out, nobody)).filter(
          (v) => v.radius === edge.reach && Math.hypot(v.position[0] - pad.x, v.position[1] - pad.y) < pad.radius,
        );
      expect(fans(20)).toHaveLength(LAMPS.pad.count);
      expect(fans(edge.range * edge.reach + pad.radius + 5)).toHaveLength(0);
      // the dark between one and the next, and in the middle of the pad: what each throws there is next to nothing
      const middle = fans(20).reduce((sum, v) => {
        const d = Math.hypot(v.position[0] - pad.x, v.position[1] - pad.y);
        return sum + (d < v.radius ? 1 : 0);
      }, 0);
      expect(middle).toBe(0);
    }
  });

  it('throws amber on the pad that is wanted, and green on it again when it is not', () => {
    const l = make();
    const pad = island.pads[2];
    const colours = () =>
      lights(l, l.step(0, 1, from(pad.x - 20, pad.y, pad.z + 8), craft, out, nobody))
        .filter((v) => v.radius === FLOODS.edge.reach)
        .map((v) => v.colour);
    const green = colours();
    expect(green.length).toBe(LAMPS.pad.count);
    for (const [r, g] of green) expect(g).toBeGreaterThan(r * 3);
    l.padWanted = 2;
    for (const [r, g, b] of colours()) {
      expect(r).toBeGreaterThan(g * 1.5);
      expect(g).toBeGreaterThan(b * 2);
    }
    // another's is no business of this one's
    l.padWanted = 3;
    expect(colours()).toEqual(green);
    l.padWanted = -1;
    expect(colours()).toEqual(green);
  });

  it('has room for the fans of every pad that one eye can be near', () => {
    const { range, reach, pads } = FLOODS.edge;
    const { bounds } = island;
    let most = 0;
    for (let x = bounds.minX; x < bounds.maxX; x += 10)
      for (let y = bounds.minY; y < bounds.maxY; y += 10)
        most = Math.max(
          most,
          island.pads.filter((p) => Math.hypot(p.x - x, p.y - y) < range * reach + p.radius).length,
        );
    expect(most).toBeLessThanOrEqual(pads);
    expect(make().capacity).toBeLessThanOrEqual(48);
  });

  it('is over the pad and by the towers that are near, and not over those too far to be seen lit', () => {
    const l = make();
    for (const pad of island.pads) {
      const n = l.step(3, 1, eyeAt(pad), craft, out, nobody);
      const near = lights(l, n);
      expect(near.some((v) => Math.hypot(v.position[0] - pad.x, v.position[1] - pad.y) < 0.01)).toBe(true);
      for (const v of near.slice(1)) {
        const d = Math.hypot(v.position[0] - pad.x + 30, v.position[1] - pad.y, v.position[2] - pad.z - 10);
        const { range, edge } = FLOODS;
        expect(d).toBeLessThan((v.radius === edge.reach ? edge.range : range) * v.radius);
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
    // enough to be landed by, which is several times what the moon and a pad's own light come to, and short of what makes concrete white
    expect(falls(10)).toBeGreaterThan(6);
    expect(falls(10)).toBeLessThan(12);
    for (const height of [3, 8, 15, 22]) expect(falls(height), `${height}`).toBeCloseTo(falls(10), 5);
    expect(falls(0)).toBeLessThanOrEqual(falls(10) + 1e-9);
    expect(falls(80)).toBeLessThan(falls(10));
    expect(falls(80)).toBeGreaterThan(falls(10) / 12);
  });

  it('is turned down for a treetop it meets before the ground, and comes to that and back smoothly', () => {
    // a wood from 60 metres on, twenty high, flown at from over open ground at 30 metres up
    const l = over(() => 0, undefined, (x) => (x > 60 ? 20 : 0)); // prettier-ignore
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

  it('goes on to the land beside a tree that stands over it, and is not turned down for one it does not fall on', () => {
    const { game } = newGame();
    const land = game.island.ground;
    /** What falls on the land where the middle of the beam comes to it, from so far `up` over (x, y), and how far off that is. */
    const falls = (x: number, y: number, up: number, yaw: number) => {
      const l = over(
        (px, py) => land.heightAt(px, py),
        (px, py, pz) => game.solids.distanceAt(px, py, pz),
        (px, py) => Math.max(land.heightAt(px, py), game.crown.heightAt(px, py)),
      );
      const z = land.heightAt(x, y) + up;
      const [beam] = lights(l, l.step(3, 1, from(x, y, z), { x, y, z, yaw }, out, nobody));
      const at = (d: number) => beam.position.map((v, k) => v + beam.direction![k] * d);
      let d = 0;
      while (d < 120 && at(d)[2] > land.heightAt(at(d)[0], at(d)[1])) d += 0.1;
      return { on: falling(beam.intensity, d) * (1 - (d / beam.radius) ** 2) ** 2, d };
    };
    // over the clearing a walker is fetched from the like of, a tree ahead at one heading and open grass at the next
    for (let yaw = 0; yaw < 6.28; yaw += 0.1) {
      const { on } = falls(116, -280, 3, yaw);
      expect(on, `facing ${yaw.toFixed(1)}`).toBeGreaterThan(FLOODS.beam.strength * 0.79);
      expect(on, `facing ${yaw.toFixed(1)}`).toBeLessThan(FLOODS.beam.strength * 1.9);
    }
    // and at the edges of the woods all over the island, which is where anything is landed by night, but where the land falls away before the nose
    const random = seeded(7);
    for (const up of [2, 4]) {
      let [tried, dim] = [0, 0];
      while (tried < 400) {
        const [x, y] = [(random() - 0.5) * 1000, (random() - 0.5) * 1000];
        const h = land.heightAt(x, y);
        if (h < 2 || game.crown.heightAt(x, y) > h + 1) continue;
        let near = 0;
        for (let a = 0; a < 6; a++) if (game.crown.heightAt(x + 7 * Math.cos(a), y + 7 * Math.sin(a)) > h + 3) near++;
        if (near < 2) continue;
        const { on, d } = falls(x, y, up, random() * 2 * Math.PI);
        if (d > 15) continue;
        tried++;
        if (on < FLOODS.beam.strength * 0.57) dim++;
      }
      expect(dim / tried, `${up} up`).toBeLessThan(0.1);
    }
  });

  it('is stronger on grass and earth than on what is as pale as rock, sand and concrete, for the pool to be as plain on either', () => {
    const { strength, dim } = FLOODS.beam;
    const beam = (pale: number) => {
      const l = over(() => 50, undefined, undefined, () => pale); // prettier-ignore
      const n = l.step(3, 1, from(0, 0, 60), { ...craft, z: 60 }, out, nobody);
      return falling(lights(l, n)[0].intensity, (10 + FLOODS.beam.over) / Math.sin(FLOODS.beam.down));
    };
    // as the ground is told: a meadow, a beach, bare rock, a pad
    expect(beam(0.07)).toBeCloseTo(dim.strength, 5);
    for (const pale of [0.16, 0.24, 0.8]) expect(beam(pale)).toBeCloseTo(strength, 5);
    // what is seen of it never goes down as the ground gets paler
    for (let pale = 0.05; pale < 0.3; pale += 0.005)
      expect((pale + 0.005) * beam(pale + 0.005), pale.toFixed(3)).toBeGreaterThan(pale * beam(pale) * 0.985);
  });

  it('comes to that smoothly as a pad or a crag goes by under it, and at once where it has been put', () => {
    const l = over(() => 0, undefined, undefined, (x) => (x > 60 ? 0.3 : 0.05)); // prettier-ignore
    const beam = (t: number, x: number) =>
      lights(l, l.step(t, 1, from(x, 0, 20), { ...craft, x, z: 10 }, out, nobody))[0].intensity;
    const [grass, pad] = [beam(0, 0), beam(0, 200)];
    expect(pad).toBeLessThan(grass);
    let was = beam(0, 0);
    expect(was).toBe(grass);
    for (let f = 1; f <= 300; f++) {
      const now = beam(f / 60, f / 2);
      expect(Math.abs(now - was) / grass, `${f}`).toBeLessThan(0.05);
      was = now;
    }
    expect(was).toBeCloseTo(pad, 1);
  });

  it('burns no leaf near the lamp for the sake of the land beyond it', () => {
    // a wood on every side, taller than the helicopter is up, over land a long way down
    const l = over(() => 0, undefined, () => 40); // prettier-ignore
    const [beam] = lights(l, l.step(3, 1, from(0, 0, 30), { ...craft, z: 30 }, out, nobody));
    // no brighter two paces off than what is lit from there is by a hover over it, twice over
    expect(falling(beam.intensity, 2)).toBeLessThan(FLOODS.beam.strength * 2.3);
  });

  it('is set at once for where it is when the helicopter has been put somewhere else, or time has', () => {
    const l = over(() => 0, undefined, (x) => (x > 60 ? 20 : 0)); // prettier-ignore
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

  it('is from every fire that burns, over either end of what burns, and gone with it; brighter with more', () => {
    const l = make();
    FIRES.forEach((f, k) => {
      const eye = eyeAt({ ...f, z: f.patches[0].z });
      const lit = f.patches.slice(0, f.lit);
      const middle = [0, 1].map((a) => lit.reduce((s, p) => s + (a ? p.y : p.x), 0) / lit.length);
      const near = (n: number) =>
        lights(l, n).filter(
          (v) =>
            v.radius === FLOODS.fire.reach && Math.hypot(v.position[0] - middle[0], v.position[1] - middle[1]) < 40,
        );
      const sum = (all: ReturnType<typeof lights>) => all.reduce((s, v) => s + v.intensity, 0);
      const full = near(l.step(3, 1, eye, craft, burning, nobody)).map((v) => ({ ...v, position: [...v.position] }));
      expect(full, f.name).toHaveLength(2);
      // the two of them well apart, and what is between them the middle of it all, by how much burns at each
      const [a, b] = full.map((v) => v.position);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(10);
      for (const v of full) expect(lit.some((p) => Math.hypot(p.x - v.position[0], p.y - v.position[1]) < 14)).toBe(true); // prettier-ignore
      const most = sum(full.map((v) => ({ ...v }) as never));
      expect(near(l.step(3, 1, eye, craft, out, nobody))).toEqual([]);
      const one = burning.map((v) => ({ states: v.states.map((_, i) => (i ? PATCH.out : PATCH.burning)), burning: 1 }));
      const last = near(l.step(3, 1, eye, craft, one, nobody));
      expect(last).toHaveLength(1);
      expect(sum(last)).toBeLessThan(most * 0.7);
      expect(k).toBeGreaterThanOrEqual(0);
    });
  });

  it('is thrown by a fire over the wood a good way round it, and not only on the ground it stands on', () => {
    const { fire } = FLOODS;
    /** What of it falls on level ground so far from under it. */
    const on = (far: number) => {
      const d = Math.hypot(far, fire.up);
      return (falling(fire.strength, d) * (1 - (d / fire.reach) ** 2) ** 2 * fire.up) / d;
    };
    expect(on(0)).toBeGreaterThan(20);
    expect(on(0)).toBeLessThan(60);
    // well over what the moon gives at forty metres, and still something at seventy
    expect(on(40)).toBeGreaterThan(1.2);
    expect(on(70)).toBeGreaterThan(0.12);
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
    // the renderer is made once with room for these, the few that are the helicopter's own, and no more
    expect(l.capacity).toBeLessThanOrEqual(48);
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
