/**
 * The column of smoke over each burning fire, as the sprites the renderer is handed, headless: a pure function of the
 * game's time and the fires, so the same time gives the same puffs, drawn for every fire that burns and for none that is
 * out however far the camera is, rising from the treetops to well over the fire, bent away under the rotor's wash, and
 * within the renderer's sprite capacity. The renderer is not here: the browser tests look at what it draws.
 */
import { SPRITE_CAPACITY, SPRITE_STRIDE } from 'artshape-render/game/particles';
import { describe, expect, it } from 'vitest';
import { FIRES, TREE_KINDS, TREE_SHAPE, theIsland } from '../src/arena';
import { COLUMN, Column } from '../src/column';
import { washAt, type WashSource } from '../src/downwash';
import { SMOKE, type FireView } from '../src/effects';
import { FallMist } from '../src/falls';
import { PATCH } from '../src/fire';
import { STANDS } from '../src/matter/smoke';

import { HELICOPTER } from '../src/helicopter';
import { TREE_STRIDE } from '../src/island';
import { SHAFT } from '../src/props/shaft';
import { Skies, WEATHERS, type WeatherName } from '../src/weather';
import { WIND, windAt, type Wind } from '../src/wind';

const WEST = FIRES[0];
const NO_FIRE: FireView = { states: new Uint8Array(WEST.patches.length).fill(PATCH.out), burning: 0 };
/** A fire view with the first `burning` patches burning and the rest unburnt. */
function view(place: (typeof FIRES)[number], burning: number): FireView {
  const states = new Uint8Array(place.patches.length).fill(PATCH.unburnt);
  states.fill(PATCH.burning, 0, burning);
  return { states, burning };
}
const ALL = FIRES.map((f) => view(f, f.lit));
/** The puffs of one fire as the column wrote them: where, how big, what colour and how thick. */
interface Puff {
  x: number;
  y: number;
  z: number;
  size: number;
  colour: [number, number, number];
  alpha: number;
}
function puffsOf(column: Column, n: number): Puff[] {
  const d = column.data;
  return Array.from({ length: n }, (_, k) => ({
    x: d[k * SPRITE_STRIDE],
    y: d[k * SPRITE_STRIDE + 1],
    z: d[k * SPRITE_STRIDE + 2],
    size: d[k * SPRITE_STRIDE + 3],
    colour: [d[k * SPRITE_STRIDE + 4], d[k * SPRITE_STRIDE + 5], d[k * SPRITE_STRIDE + 6]],
    alpha: d[k * SPRITE_STRIDE + 7],
  }));
}
/** The tallest tree on the island, foot to top, which is what "from the treetops" is to be no higher than. */
const treetops = (() => {
  const { trees, treeCount } = theIsland();
  let most = 0;
  for (let t = 0; t < treeCount; t++)
    most = Math.max(most, TREE_SHAPE[TREE_KINDS[trees[t * TREE_STRIDE]]].top * trees[t * TREE_STRIDE + 5]);
  return most;
})();
const fireZ = (p: (typeof FIRES)[number]) => p.patches[0].z;
/** The west fire's puffs with it alone burning: it is the first of the fires, and so its puffs are the first of the column's. */
const west = (
  column: Column,
  t: number,
  burning = WEST.lit,
  source?: WashSource,
  light?: Parameters<Column['step']>[3],
) => {
  column.step(t, [view(WEST, burning), NO_FIRE, NO_FIRE], source, light);
  return puffsOf(column, COLUMN.puffs);
};
/** How many of the column's places have anything in them that is drawn. */
const drawn = (column: Column, n: number) => {
  const fires = new Set<number>();
  puffsOf(column, n).forEach((p, k) => p.alpha > 0 && fires.add(Math.floor(k / COLUMN.puffs)));
  return [...fires];
};

describe('the light on the column', () => {
  const DAY = { air: [1, 1, 1] as [number, number, number], dark: 0 };
  const NIGHT = { air: [0.1, 0.12, 0.16] as [number, number, number], dark: 1 };
  const climbedOf = (p: Puff) => (p.z - fireZ(WEST) - COLUMN.from) / (COLUMN.rise - COLUMN.from);
  /** How red a puff is over how blue, which smoke in daylight is hardly at all. */
  const red = (p: Puff) => p.colour[0] / p.colour[2];

  it('is the whole of it by day, and by night what the air has, red at the foot over the fire', () => {
    const day = west(new Column(FIRES), 100);
    expect(west(new Column(FIRES), 100, WEST.lit, undefined, DAY)).toEqual(day);
    const night = west(new Column(FIRES), 100, WEST.lit, undefined, NIGHT);
    let [foot, top] = [0, 0];
    night.forEach((p, k) => {
      const climbed = climbedOf(p);
      if (climbed < 0.1) {
        foot++;
        expect(red(p)).toBeGreaterThan(2);
      }
      if (climbed > 0.8) {
        top++;
        p.colour.forEach((v, c) => expect(v).toBeLessThan(0.25 * day[k].colour[c] + 0.02));
      }
      expect(p.alpha).toBe(day[k].alpha);
    });
    expect(foot).toBeGreaterThan(0);
    expect(top).toBeGreaterThan(0);
  });

  it('is a little red at its foot by day as well, on its lowest fifth and no higher, and never so red as by night', () => {
    const [day, night] = [DAY, NIGHT].map((light) => west(new Column(FIRES), 100, WEST.lit, undefined, light));
    // the smoke there with no fire under it, part of the way to its pale
    const at = (c: number) => SMOKE.colour[c] + (SMOKE.fade[c] - SMOKE.colour[c]) * COLUMN.begun;
    const plain = at(0) / at(2);
    let [low, high] = [0, 0];
    day.forEach((p, k) => {
      const climbed = climbedOf(p);
      if (climbed < COLUMN.day.to / 2) {
        low++;
        expect(red(p)).toBeGreaterThan(1.08 * plain);
        expect(red(p)).toBeLessThan(red(night[k]));
      }
      if (climbed > COLUMN.day.to) {
        high++;
        expect(red(p)).toBeLessThanOrEqual(plain * 1.001);
      }
    });
    expect(low).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(0);
  });
});

describe('the column', () => {
  it('holds every burning fire’s puffs within the renderer’s sprites, and the sprite stride said once', () => {
    expect(SPRITE_STRIDE).toBe(8);
    const column = new Column(FIRES);
    expect(FIRES.length * COLUMN.puffs).toBeLessThanOrEqual(SPRITE_CAPACITY);
    expect(column.capacity).toBe(FIRES.length * COLUMN.puffs);
    expect(column.data.length).toBe(column.capacity * SPRITE_STRIDE);
    // more fires than the renderer has sprites for is refused by name, not drawn short
    const crowd = Array.from({ length: Math.floor(SPRITE_CAPACITY / COLUMN.puffs) + 1 }, () => FIRES[0]);
    expect(() => new Column(crowd)).toThrow(/sprites/);
  });

  it('keeps the room asked for after its puffs, and refuses more than the renderer takes with it, saying what of each there is', () => {
    const left = SPRITE_CAPACITY - FIRES.length * COLUMN.puffs;
    const column = new Column(FIRES, left);
    expect(column.data.length).toBe(SPRITE_CAPACITY * SPRITE_STRIDE);
    expect(column.capacity).toBe(FIRES.length * COLUMN.puffs);
    expect(() => new Column(FIRES, left + 1)).toThrow(
      new RegExp(`${FIRES.length} fires of ${COLUMN.puffs} puffs and ${left + 1} sprites.*${SPRITE_CAPACITY}`),
    );
    // all that the page puts there with them
    expect(FallMist.sprites + SHAFT.puffs).toBeLessThanOrEqual(left);
  });

  it('is carried off by a storm no faster than the storm blows, and hardly more to and fro than on a clear day', () => {
    const fastest = (held: WeatherName, from: number) => {
      const skies = new Skies();
      skies.held = held;
      const column = new Column(FIRES);
      let [most, was] = [0, null as { x: number; y: number } | null];
      for (let k = 0; k <= 30 * 10; k++) {
        column.step(from + k / 10, ALL, undefined, undefined, skies.blow);
        // the middle of it, part of the way up, which is what is seen to move
        const mid = { x: 0, y: 0, of: 0 };
        for (const p of puffsOf(column, COLUMN.puffs)) {
          const near = Math.max(0, 1 - Math.abs(p.z - fireZ(WEST) - 100) / 30) * p.alpha;
          mid.x += near * p.x;
          mid.y += near * p.y;
          mid.of += near;
        }
        const now = { x: mid.x / mid.of, y: mid.y / mid.of };
        if (was) most = Math.max(most, Math.hypot(now.x - was.x, now.y - was.y) * 10);
        was = now;
      }
      return most;
    };
    const [clear, storm] = [fastest('clear', 760), fastest('storm', 760)];
    expect(storm).toBeLessThan(WIND.speed * WEATHERS.storm.blows * 2);
    expect(storm - clear).toBeLessThan(WIND.speed * (WEATHERS.storm.blows - 1));
  });

  it('leans the further the harder it blows, by the wind each puff rose through, and as it always has where nothing else is said', () => {
    const lean = (blow?: (t: number, out: Wind) => Wind) => {
      const column = new Column(FIRES);
      column.step(300, ALL, undefined, undefined, blow);
      return Math.hypot(column.told[2], column.told[3]);
    };
    expect(lean((t, out) => windAt(t, out))).toBe(lean());
    expect(lean((t, out) => windAt(t, out, 2.6)) / lean()).toBeGreaterThan(1.8);
    const asked: number[] = [];
    lean((t, out) => {
      asked.push(t);
      return windAt(t, out);
    });
    expect(Math.min(...asked)).toBeLessThan(299);
    expect(Math.max(...asked)).toBeLessThanOrEqual(300);
  });

  it('draws the puffs of every burning fire, wherever the camera is, and none for a fire that is out', () => {
    const column = new Column(FIRES);
    expect(drawn(column, column.step(10, ALL))).toEqual([0, 1, 2]);
    expect(drawn(column, column.step(10, [ALL[0], NO_FIRE, ALL[2]]))).toEqual([0, 2]);
    expect(column.step(10, [NO_FIRE, NO_FIRE, NO_FIRE])).toBe(0);
    expect(column.step(10, [])).toBe(0);
    // a fire at its start is burning, plainly seen; one with a single patch burning is too
    expect(drawn(column, column.step(10, [view(WEST, 1), NO_FIRE, NO_FIRE]))).toEqual([0]);
  });

  it('keeps each fire’s puffs in their own places as another goes out, since a puff has its shape from its place', () => {
    const [all, two] = [new Column(FIRES), new Column(FIRES)];
    const before = puffsOf(all, all.step(50, ALL));
    const after = puffsOf(two, two.step(50, [NO_FIRE, ALL[1], ALL[2]]));
    expect(after).toHaveLength(before.length);
    expect(after.slice(COLUMN.puffs)).toEqual(before.slice(COLUMN.puffs));
    // and nothing is left in the places of the one that is out, that was burning a step ago
    all.step(50, [NO_FIRE, ALL[1], ALL[2]]);
    for (const p of puffsOf(all, COLUMN.puffs)) expect(p.alpha).toBe(0);
  });

  it('rises from the treetops to at least 60 m over the fire', () => {
    const column = new Column(FIRES);
    let low = Infinity,
      high = -Infinity;
    for (let t = 0; t < COLUMN.life; t += 0.25) {
      for (const p of west(column, t)) {
        low = Math.min(low, p.z - fireZ(WEST));
        high = Math.max(high, p.z - fireZ(WEST));
      }
    }
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThanOrEqual(treetops);
    expect(high).toBeGreaterThanOrEqual(60);
  });

  it('says the wind’s share of a puff’s drift once: 0.4 at the fire to 1.3 at the top, and a ragged top of up to 45%', () => {
    expect(COLUMN.wind).toEqual({ at: 0.4, top: 1.3 });
    expect(COLUMN.ragged).toBe(0.45);
    expect('drift' in COLUMN).toBe(false);
  });
  it('swells and pales as it climbs, from where the particles’ smoke leaves off to the smoke’s pale', () => {
    const puffs = west(new Column(FIRES), 3).sort((a, b) => a.z - b.z);
    const [bottom, top] = [puffs[0], puffs[puffs.length - 1]];
    const { size, unlike, begun, day } = COLUMN;
    expect(top.size).toBeGreaterThan(2 * bottom.size);
    for (const p of puffs) {
      expect(p.size).toBeGreaterThanOrEqual(size.from * (1 - unlike) - 1e-3);
      expect(p.size).toBeLessThanOrEqual(size.to * (1 + unlike) + 1e-3);
    }
    // the low end is part of the way to the smoke's fade already, and the high end is all but there; above the fire's own light on it
    const climbed = (p: Puff) => (p.z - fireZ(WEST) - COLUMN.from) / (COLUMN.rise - COLUMN.from);
    const lowest = puffs.find((p) => climbed(p) > day.to)!;
    for (let c = 0; c < 3; c++) {
      const [dark, pale] = [SMOKE.colour[c], SMOKE.fade[c]];
      expect(lowest.colour[c]).toBeGreaterThan(dark + 0.9 * begun * (pale - dark));
      expect(lowest.colour[c]).toBeLessThan(dark + (begun + 0.1) * (pale - dark));
      expect(top.colour[c]).toBeCloseTo(pale, 1);
    }
    expect(Math.max(...lowest.colour)).toBeLessThan(Math.min(...top.colour));
  });

  it('is not a string of beads: no two puffs on end are of a size, and each stands off the middle by a share of its own', () => {
    const puffs = west(new Column(FIRES), 3);
    const climbed = (p: Puff) => (p.z - fireZ(WEST) - COLUMN.from) / (COLUMN.rise - COLUMN.from);
    const { size, unlike, aside } = COLUMN;
    const share = puffs.map((p) => p.size / (size.from + (size.to - size.from) * climbed(p)));
    expect(Math.max(...share)).toBeGreaterThan(1 + 0.7 * unlike);
    expect(Math.min(...share)).toBeLessThan(1 - 0.7 * unlike);
    // in no wind to speak of there would be a pole of them up the middle: how far each is off where the wind alone would have it
    const wind = { x: 0, y: 0 };
    const off = puffs.map((p) => {
      const age = climbed(p) * COLUMN.life;
      windAt(3 - age / 2, wind);
      const carried = age * (COLUMN.wind.at + ((COLUMN.wind.top - COLUMN.wind.at) * climbed(p)) / 2);
      return Math.hypot(p.x - WEST.x - wind.x * carried, p.y - WEST.y - wind.y * carried) / p.size;
    });
    expect(Math.max(...off)).toBeLessThanOrEqual(aside + 1e-3);
    expect(Math.max(...off)).toBeGreaterThan(0.7 * aside);
    expect(new Set(off.map((v) => v.toFixed(4))).size).toBeGreaterThan(0.9 * puffs.length);
  });

  it('fades in over the first tenth of a puff’s climb and out over the last third, and is thicker for more of the fire burning, to a floor', () => {
    const column = new Column(FIRES);
    const alphas = (burning: number) => {
      return west(column, 5, burning).sort((a, b) => a.z - b.z);
    };
    const whole = alphas(WEST.patches.length);
    const peak = Math.max(...whole.map((p) => p.alpha));
    expect(peak).toBeCloseTo(COLUMN.alpha, 5);
    const climb = (p: Puff) => (p.z - fireZ(WEST) - COLUMN.from) / (COLUMN.rise - COLUMN.from);
    for (const p of whole) {
      const c = climb(p);
      if (c < COLUMN.fadeIn * 0.5) expect(p.alpha).toBeLessThan(peak * 0.75);
      if (c > 1 - COLUMN.fadeOut * 0.5) expect(p.alpha).toBeLessThan(peak * 0.75);
      // a puff that is to die short of the top fades out sooner, but never before its own last third of at least 55%
      if (c > COLUMN.fadeIn && c < (1 - COLUMN.ragged) * (1 - COLUMN.fadeOut)) expect(p.alpha).toBeCloseTo(peak, 5);
      expect(p.alpha).toBeLessThanOrEqual(peak + 1e-9);
      expect(p.alpha).toBeGreaterThanOrEqual(0);
    }
    // a fire at its start is plainly seen: not under the floor's share of a whole one, and a single patch is no thinner
    const most = (burning: number) => Math.max(...alphas(burning).map((p) => p.alpha));
    expect(most(WEST.lit)).toBeGreaterThanOrEqual(COLUMN.floor * COLUMN.alpha - 1e-9);
    expect(most(1)).toBeCloseTo(COLUMN.floor * COLUMN.alpha, 5);
    expect(most(WEST.patches.length)).toBeGreaterThan(most(1));
  });

  it('is the same for the same time, moves with time, and is a function of the time and the fires alone', () => {
    const [a, b] = [new Column(FIRES), new Column(FIRES)];
    // a goes through other times first: where it has been makes no difference
    a.step(1, ALL);
    a.step(77, ALL);
    const na = a.step(31.4, ALL);
    const nb = b.step(31.4, ALL);
    expect(na).toBe(nb);
    expect(Array.from(a.data.subarray(0, na * SPRITE_STRIDE))).toEqual(
      Array.from(b.data.subarray(0, nb * SPRITE_STRIDE)),
    );
    // paused: a frame of the same time draws it as it stands
    const first = Array.from(b.data.subarray(0, nb * SPRITE_STRIDE));
    b.step(31.4, ALL);
    expect(Array.from(b.data.subarray(0, nb * SPRITE_STRIDE))).toEqual(first);
    b.step(31.9, ALL);
    expect(Array.from(b.data.subarray(0, nb * SPRITE_STRIDE))).not.toEqual(first);
    // and it makes nothing: the same array each step
    const data = b.data;
    b.step(40, ALL);
    expect(b.data).toBe(data);
  });

  it('is bent away from under the hub where the rotor’s wash is on it, and not at all far from it', () => {
    const column = new Column(FIRES);
    const plain = west(column, 8);
    // a helicopter 10 m to the side of the fire's middle, its hub 40 m over the fire: the lower puffs are under it, and
    // those over it are not blown
    const source: WashSource = {
      x: WEST.x + 10,
      y: WEST.y,
      z: fireZ(WEST) + 40 - HELICOPTER.size.mastTop,
      rotorSpeed: HELICOPTER.rotorFull,
      thrust: 1,
    };
    const hub = source.z + HELICOPTER.size.mastTop;
    const blown = west(column, 8, WEST.lit, source);
    let bent = 0,
      untouched = 0;
    const w = { x: 0, y: 0, down: 0 };
    plain.forEach((p, k) => {
      const q = blown[k];
      const moved = Math.hypot(q.x - p.x, q.y - p.y);
      washAt(source, p.x, p.y, p.z, w);
      if (p.z <= hub && (w.x !== 0 || w.y !== 0)) {
        bent++;
        expect(moved, `puff ${k}`).toBeGreaterThan(0);
        // away from under the hub: further from it than it was
        expect(Math.hypot(q.x - source.x, q.y - source.y)).toBeGreaterThan(
          Math.hypot(p.x - source.x, p.y - source.y) - 1e-6,
        );
      } else {
        untouched++;
        expect(moved, `puff ${k}`).toBe(0);
      }
      expect(q.z).toBe(p.z);
    });
    expect(bent).toBeGreaterThan(3);
    expect(untouched).toBeGreaterThan(3);
    // a rotor that idles blows nothing
    const idle = west(column, 8, WEST.lit, { ...source, rotorSpeed: HELICOPTER.rotorIdle });
    expect(idle).toEqual(plain);
  });
});

/** How far from its fire each puff is, along the wind of `t` and across it, with how high it has climbed (0 to 1). */
function drift(column: Column, t: number, burning = WEST.lit) {
  return west(column, t, burning).map((p) => ({
    x: p.x - WEST.x,
    y: p.y - WEST.y,
    size: p.size,
    climbed: (p.z - fireZ(WEST) - COLUMN.from) / (COLUMN.rise - COLUMN.from),
    alpha: p.alpha,
  }));
}

describe('the column in the wind', () => {
  const along = (d: { x: number; y: number }, w: Wind) => (d.x * w.x + d.y * w.y) / Math.hypot(w.x, w.y);

  it('carries each puff downwind, more as it rises: little at the fire and a long way at the top', () => {
    const column = new Column(FIRES);
    for (const t of [0, 31.4, 90, 200]) {
      const w = windAt(t, { x: 0, y: 0 });
      const puffs = drift(column, t).sort((a, b) => a.climbed - b.climbed);
      const third = Math.floor(puffs.length / 3);
      const mean = (xs: typeof puffs) => xs.reduce((n, d) => n + along(d, windAt(t, { x: 0, y: 0 })), 0) / xs.length;
      const [low, mid, high] = [puffs.slice(0, third), puffs.slice(third, 2 * third), puffs.slice(2 * third)];
      expect(mean(low), `t ${t}`).toBeGreaterThan(0);
      expect(mean(mid), `t ${t}`).toBeGreaterThan(mean(low));
      expect(mean(high), `t ${t}`).toBeGreaterThan(mean(mid));
      // the top of the column is well downwind of the fire: over a minute of a wind of 3 to 9 m/s, at least a hundred metres
      expect(Math.max(...puffs.map((d) => along(d, w)))).toBeGreaterThan(100);
      expect(Math.min(...puffs.map((d) => along(d, w) + COLUMN.aside * d.size))).toBeGreaterThanOrEqual(0);
    }
  });

  it('carries a puff by the wind of the moment it rose through, half its age ago, times its climb’s share', () => {
    const column = new Column(FIRES);
    const t = 77.7;
    const out = { x: 0, y: 0 };
    for (const d of drift(column, t)) {
      const age = d.climbed * COLUMN.life;
      const w = windAt(t - age / 2, out);
      const share = COLUMN.wind.at + ((COLUMN.wind.top - COLUMN.wind.at) * d.climbed) / 2;
      // near enough: each stands off where the wind has it by a share of its own size, or the column was a string of beads
      expect(Math.hypot(d.x - w.x * age * share, d.y - w.y * age * share)).toBeLessThanOrEqual(
        COLUMN.aside * d.size + 1e-2,
      );
    }
  });

  it('bends and curls as the wind turns: the column over a fire at one time lies another way a half turn on', () => {
    const column = new Column(FIRES);
    const lean = (t: number) => {
      const puffs = drift(column, t).filter((d) => d.climbed > 0.8);
      return Math.atan2(
        puffs.reduce((n, d) => n + d.y, 0),
        puffs.reduce((n, d) => n + d.x, 0),
      );
    };
    // the wind at the time a puff rose through is what bends it, and it turns once round in 360 s: 180 s on is the other way
    const turned = Math.abs(Math.atan2(Math.sin(lean(220) - lean(40)), Math.cos(lean(220) - lean(40))));
    expect(turned).toBeGreaterThan(Math.PI * 0.6);
  });

  it('lets each puff die at a height of its own, up to 45% short of the top, so the top is ragged', () => {
    const column = new Column(FIRES);
    let band = 0,
      dead = 0,
      reached = 0,
      earliest = 1;
    for (let t = 0; t < 400; t += 1.7) {
      for (const d of drift(column, t)) {
        // a puff that has not begun, or is the faint start of its life, is not looked at
        if (d.climbed < 0.15) continue;
        if (d.alpha === 0) earliest = Math.min(earliest, d.climbed);
        // between 80% and 90% of the climb, a puff has died if its own top is under where it has got to: about two in three
        if (d.climbed >= 0.8 && d.climbed < 0.9) {
          band++;
          if (d.alpha === 0) dead++;
        }
        if (d.alpha > 0 && d.climbed > 0.95) reached++;
      }
    }
    expect(dead / band).toBeGreaterThan(0.5);
    expect(dead / band).toBeLessThan(0.85);
    // some reach the top, and none is gone before 55% of its climb
    expect(reached).toBeGreaterThan(0);
    expect(earliest).toBeGreaterThanOrEqual(1 - COLUMN.ragged - 0.02);
  });

  it('draws the same ragged tops on every run, from a hash of the puff and its round and never from chance', () => {
    const [a, b] = [new Column(FIRES), new Column(FIRES)];
    for (const t of [3, 50.5, 250]) expect(drift(a, t)).toEqual(drift(b, t));
    // a puff's round is a new puff: the same puff dies at another height the next time round
    const heights = new Set<number>();
    for (let round = 0; round < 12; round++) {
      // one puff, taken at the same phase each round
      const d = drift(a, (round + 0.6) * COLUMN.life)[7];
      heights.add(d.alpha);
    }
    expect(heights.size).toBeGreaterThan(3);
  });

  it('stays as many puffs as it was: the dead are drawn at no thickness, not left out', () => {
    const column = new Column(FIRES);
    for (const t of [3, 50.5, 250]) expect(column.step(t, ALL)).toBe(3 * COLUMN.puffs);
  });
});

describe('where a column stands, as the smoke behind it is told', () => {
  const [low, high] = STANDS.over;
  /** Where its axis is told to be, `over` its foot, and how far round that its smoke is said to go. */
  const axis = (told: Float32Array, fire: number, over: number): [x: number, y: number, round: number] => {
    const o = 4 + fire * 4;
    const [a, b, c] = STANDS.round;
    const k = over < low ? over / low : (over - low) / (high - low);
    const from = over < low ? [0, 0, a] : [told[0], told[1], b];
    const to = over < low ? [told[0], told[1], b] : [told[2], told[3], c];
    const at = from.map((v, i) => v + (to[i] - v) * k);
    return [told[o] + at[0], told[o + 1] + at[1], at[2]];
  };

  it('is about the middle of its own puffs all the way up, whichever way the wind has them and however it gusts', () => {
    const column = new Column(FIRES);
    for (let t = 0; t < 720; t += 7.3) {
      column.step(t, ALL);
      const puffs = puffsOf(column, column.capacity);
      FIRES.forEach((place, f) => {
        let [off, n] = [0, 0];
        for (const p of puffs.slice(f * COLUMN.puffs, (f + 1) * COLUMN.puffs)) {
          const over = p.z - fireZ(place) - COLUMN.from;
          if (p.alpha < 0.3 || over > high) continue;
          const [x, y, round] = axis(column.told, f, over);
          off += Math.hypot(p.x - x, p.y - y) / round;
          n++;
        }
        expect(n).toBeGreaterThan(20);
        expect(off / n, `fire ${f} at ${t} s`).toBeLessThan(0.75);
      });
    }
  });

  it('is on its own fire, as thick as that fire’s puffs are, and nothing where that is out', () => {
    const column = new Column(FIRES);
    column.step(50, [ALL[0], NO_FIRE, view(FIRES[2], FIRES[2].patches.length)]);
    const { told } = column;
    FIRES.forEach((place, f) =>
      expect([...told.slice(4 + f * 4, 7 + f * 4)]).toEqual([
        place.x,
        place.y,
        Math.fround(fireZ(place) + COLUMN.from),
      ]),
    );
    expect(told[7]).toBeCloseTo(COLUMN.floor, 6);
    expect(told[11]).toBe(0);
    expect(told[15]).toBeCloseTo(COLUMN.alpha, 6);
    column.step(51, [NO_FIRE, NO_FIRE, NO_FIRE]);
    expect([told[7], told[11], told[15]]).toEqual([0, 0, 0]);
    expect(column.told).toBe(told);
  });

  it('goes on from one frame to the next without a jump', () => {
    const column = new Column(FIRES);
    column.step(0, ALL);
    let last = [...column.told];
    for (let t = 1 / 60; t < 60; t += 1 / 60) {
      column.step(t, ALL);
      const now = [...column.told];
      for (let k = 0; k < 4; k++) expect(Math.abs(now[k] - last[k])).toBeLessThan(1);
      last = now;
    }
  });
});
