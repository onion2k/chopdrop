/**
 * What the rotor raises off dry ground: how it goes with the height and the pull of the rotor, that it goes outward along the ground and leaves the
 * middle of it clear, and that it is of what is under each place, headless.
 */
import type { Emit } from 'artshape-render/game/particles';
import { describe, expect, it } from 'vitest';
import { Bursts } from '../src/bursts';
import { DUST, Dust, dustAt, lagOf, nothingUnder, type Under, type Underfoot } from '../src/dust';
import { Effects, ROTOR_SPRAY, type Air } from '../src/effects';
import { HELICOPTER } from '../src/helicopter';
import { KINDS } from '../src/matter/smoke';

const SAND: [number, number, number] = [0.9, 0.8, 0.6];
const LEAF: [number, number, number] = [0.2, 0.1, 0.05];
/** Dry sand at `z`, with a little on it, but for what `also` says of a place. */
const ground =
  (
    z: (x: number, y: number) => number = () => 0,
    also: (x: number, y: number, out: Under) => void = () => {},
  ): Underfoot =>
  (x, y, out) => {
    Object.assign(out, { z: z(x, y), level: -Infinity, dust: 1, litter: 0.5, shade: 1 });
    out.colour.splice(0, 3, ...SAND);
    out.leaf.splice(0, 3, ...LEAF);
    also(x, y, out);
  };

/** Everything a hovering helicopter raises in `seconds`, its skids `up` over the middle. */
function raised(underfoot: Underfoot, air: Partial<Air> = {}, wind = { x: 0, y: 0 }, seconds = 3) {
  const effects = new Effects([], []);
  effects.underfoot = underfoot;
  const records: Emit[] = [];
  let dust = 0;
  let wash = 0;
  for (let f = 0; f < seconds * 60; f++) {
    const n = effects.step(1 / 60, [], [], [0, 0, 0], { x: 0, y: 0, z: 1, level: -Infinity, ...air }, wind);
    for (const r of effects.records.slice(0, n)) records.push(structuredClone(r));
    dust += effects.counts.dust;
    wash += effects.counts.wash;
  }
  return { records, dust, wash };
}
const puffs = (records: readonly Emit[]) =>
  records.filter((r) => r.life <= DUST.puffs.life && r.gravity === DUST.puffs.gravity);

describe('how much there is', () => {
  it('is all of it near the ground, less the higher and none from where the air no longer strikes it', () => {
    expect(dustAt(0, 1)).toBe(1);
    expect(dustAt(DUST.full, 1)).toBe(1);
    let last = 1;
    for (let k = 0; k <= 18; k++) {
      const h = DUST.full + 0.5 * k;
      expect(dustAt(h, 1)).toBeLessThanOrEqual(last);
      last = dustAt(h, 1);
    }
    expect(dustAt(DUST.reach, 1)).toBe(0);
    expect(dustAt(60, 1)).toBe(0);
  });

  it('is by how hard the rotor pulls, and none with it idling on a pad', () => {
    expect(dustAt(0, 0)).toBe(0);
    expect(dustAt(0, 0.1)).toBeLessThan(dustAt(0, 0.4));
    expect(raised(ground(), { strength: 0 }).dust).toBe(0);
  });

  it('is by what is there: more off sand than off grass, none off a pad, and no spray off any of it', () => {
    const of = (dust: number) =>
      raised(ground(undefined, (_x, _y, out) => Object.assign(out, { dust, litter: 0 }))).dust;
    expect(of(1)).toBeGreaterThan(4 * of(0.15));
    expect(of(0)).toBe(0);
    expect(raised(ground()).wash).toBe(0);
  });

  it('is never more than it says', () => {
    const all = ground(undefined, (_x, _y, out) => Object.assign(out, { litter: 1 }));
    const { dust } = raised(all, { z: 0 }, undefined, 5);
    expect(dust).toBeLessThanOrEqual(5 * Dust.most(ROTOR_SPRAY.ring.n) + Dust.room(ROTOR_SPRAY.ring.n));
    expect(dust).toBeGreaterThan(0.9 * 5 * Dust.most(ROTOR_SPRAY.ring.n));
  });
});

describe('where it goes', () => {
  it('comes up in a ring, all of it out from the middle and none of it going in, so that what is under the hub is seen', () => {
    const { records } = raised(ground());
    expect(records.length).toBeGreaterThan(300);
    for (const {
      position: [x, y],
      velocity: [vx, vy, vz],
    } of records) {
      expect(Math.hypot(x, y)).toBeGreaterThanOrEqual(DUST.near * DUST.radius - 1e-6);
      expect(Math.hypot(x, y)).toBeLessThanOrEqual(DUST.radius + 1e-6);
      expect(x * vx + y * vy).toBeGreaterThan(0.99 * Math.hypot(x, y) * Math.hypot(vx, vy));
      expect(vz).toBeLessThan(0.5 * Math.hypot(vx, vy));
    }
    // all the way round it
    expect(
      new Set(puffs(records).map((r) => Math.floor((Math.atan2(r.position[1], r.position[0]) + Math.PI) * 2))).size,
    ).toBe(13);
  });

  it('goes along the ground, up a slope and down it', () => {
    for (const {
      position: [x],
      velocity: [vx, , vz],
    } of puffs(raised(ground((x) => 0.3 * x)).records)) {
      if (Math.abs(x) > 3) expect(Math.sign(vz - DUST.puffs.up)).toBe(Math.sign(vx));
    }
  });

  it('falls behind a helicopter that goes on over it, and more the higher that is', () => {
    const [low, high] = [2, 8].map((z) => raised(ground(), { z, vx: 10 }).records);
    const middle = (rs: Emit[]) => rs.reduce((n, r) => n + r.position[0], 0) / rs.length;
    expect(middle(low)).toBeLessThan(-1);
    expect(middle(high)).toBeLessThan(middle(low) - 2);
    const from = { x: 0, y: 0, z: 2, vx: 10, vy: 0, strength: 1 };
    expect(lagOf(from, 0)).toBeCloseTo((2 + HELICOPTER.size.mastTop) * DUST.lags, 9);
  });

  it('is shorter lived up the wind, or it would be blown back over what is under the hub', () => {
    const { records } = raised(ground(), {}, { x: 6, y: 0 });
    const lives = (sign: number) =>
      puffs(records)
        .filter((r) => sign * r.velocity[0] > 8)
        .map((r) => r.life);
    expect(Math.max(...lives(-1))).toBeLessThan(0.8 * Math.min(...lives(1)));
  });
});

describe('what it is of', () => {
  it('is of the colour of what is under it, in the light there is', () => {
    const { records } = raised(ground());
    for (const r of puffs(records)) r.colour.forEach((v, c) => expect(v).toBeCloseTo(SAND[c], 6));
    expect(records.some((r) => r.colour[0] === LEAF[0])).toBe(true);
  });

  it('is as dark as the ground it lies on where that is in the shade, and thinner there, and the leaves in it as many', () => {
    const [open, wood] = [1, 0.3].map((shade) =>
      raised(ground(undefined, (_x, _y, out) => Object.assign(out, { shade }))),
    );
    for (const r of puffs(wood.records)) r.colour.forEach((v, c) => expect(v).toBeCloseTo(0.3 * SAND[c], 6));
    const thick = (rs: Emit[]) => puffs(rs)[0].alpha - KINDS.dust;
    expect(thick(wood.records)).toBeLessThan(0.75 * thick(open.records));
    expect(wood.dust).toBe(open.dust);
    // what rolls out of the shade is between the two, by where it is let go and where it is going to
    const edge = raised(ground(undefined, (x, _y, out) => Object.assign(out, { shade: x > 8 ? 1 : 0.3 })));
    expect(puffs(edge.records).some((r) => Math.abs(r.colour[0] - 0.65 * SAND[0]) < 1e-6)).toBe(true);
  });

  it('has less of the night’s light than the smoke has, since it lies on the ground, or it shone there', () => {
    const night = { air: [0.3, 0.3, 0.4] as [number, number, number], dark: 1 };
    const out = new Bursts(1);
    for (const look of [DUST.puffs, DUST.grains, DUST.litter]) {
      out.begin(night);
      const r = out.put(look, 0, 0, 0, 0, 0, 0, 1, 0);
      out.tint(look, SAND);
      r.colour.forEach((v, c) => expect(v).toBeLessThan(0.55 * SAND[c] * night.air[c]));
      out.begin({ air: [1, 1, 1], dark: 0 });
      out.put(look, 0, 0, 0, 0, 0, 0, 1, 0);
      out.tint(look, SAND);
      expect(r.colour).toEqual(SAND);
    }
  });

  it('is water where there is water and dust where there is not, on a shore half and half', () => {
    const shore = ground(undefined, (x, _y, out) => {
      if (x < 0) Object.assign(out, { z: -2, level: 0 });
    });
    const { records, dust, wash } = raised(shore);
    expect(dust).toBeGreaterThan(50);
    expect(wash).toBeGreaterThan(200);
    for (const r of puffs(records)) expect(r.position[0]).toBeGreaterThanOrEqual(0);
    for (const r of records) if (r.gravity === ROTOR_SPRAY.mist.gravity) expect(r.position[0]).toBeLessThan(0);
  });

  it('puts in no more than the room it asked for in one frame, however long', () => {
    const dust = new Dust(4);
    const out = new Bursts(Dust.room(4));
    const under = nothingUnder();
    ground()(0, 0, under);
    const from = { x: 0, y: 0, z: 0, vx: 0, vy: 0, strength: 1 };
    out.begin({ air: [1, 1, 1], dark: 0 });
    for (let k = 0; k < 4; k++) dust.step(k, 1, from, under, 6, 0, 1, 0, 0, 0, ground(), out);
    expect(out.used).toBe(out.records.length);
  });
});
