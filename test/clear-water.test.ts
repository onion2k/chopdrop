/** The clear water: what the renderer is asked for, in metres and not a pond's millimetres, and how far each place is from a shore as the surf sees it. */
import { resolveClear } from 'artshape-render/game/clear';
import { clearSource } from 'artshape-render/game/shaders';
import { checkShoreField } from 'artshape-render/game/shore';
import { describe, expect, it } from 'vitest';
import { STRUCTURES, theIsland } from '../src/arena';
import { CLEAR, FALLS, PLAIN, SEA_SHEET, SHORE, WATERS, shoreField } from '../src/clear-water';
import { WAS } from '../src/far-foam';
import { lightAt, makeLight } from '../src/day';
import { SEA } from '../src/island';
import { FLOODS, Lamps, lampsOn } from '../src/lamps';
import { matter } from '../src/matter';
import { HIGH } from '../src/matter/water';
import { seeded } from '../src/random';
import { Splices } from '../src/splices';
import { NO_WATER, watersOf } from '../src/water';

const island = theIsland();
const waters = watersOf(island);
const field = shoreField(island, waters);
const { bounds, seaLevel, terrain, lakes, rivers } = island;

/** The field read at a place as the shader reads it, between the four texels round it. */
function shoreAt(x: number, y: number): number {
  const { size, distances, min, max } = field;
  const u = ((x - min[0]) / (max[0] - min[0])) * size - 0.5,
    v = ((y - min[1]) / (max[1] - min[1])) * size - 0.5;
  const hold = (k: number) => Math.min(size - 1, Math.max(0, k));
  const at = (i: number, j: number) => distances[hold(j) * size + hold(i)];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [a, b] = [u - i, v - j];
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}
/** How far out from a shore the outer edge of the surf is, as the field counts it: past here there is none. */
const surf = CLEAR.foamWidth + CLEAR.foamGap + CLEAR.foamWidth2;

describe('the look of clear water', () => {
  it('names every length there is, since the renderer’s own are a pond’s, in millimetres', () => {
    // a length is what the renderer takes as another number where a unit is another size, and those that are nought until asked for
    const [metres, halves] = [resolveClear({}, 1000), resolveClear({}, 500)];
    const lengths = (Object.keys(metres) as (keyof typeof metres)[]).filter(
      (key) => typeof metres[key] === 'number' && metres[key] !== halves[key],
    );
    expect(lengths.length).toBeGreaterThan(8);
    const given = CLEAR as Partial<Record<string, unknown>>;
    for (const key of [...lengths, 'foamWidth2', 'clearKnee']) {
      // how near the camera a colour of its own is, of which this water has none
      if (key === 'nearDistance') {
        expect(resolveClear(CLEAR, 1000).near).toBeNull();
        continue;
      }
      expect(given[key], key).toBeTypeOf('number');
      // and in metres: every one of ours is five times the pond's or more
      const ponds = metres[key as keyof typeof metres] as number;
      expect(given[key], key).toBeGreaterThan(5 * ponds);
    }
    expect(CLEAR.ringLife).toBeTypeOf('number');
  });

  it('has a swell the sheets are cut finely enough to carry, too low to reach a helicopter over it or fold over itself', () => {
    const { waves } = resolveClear(CLEAR, 1000);
    expect(waves.length).toBeGreaterThan(0);
    for (const w of waves) expect(w.wavelength).toBeGreaterThanOrEqual(3 * SEA_SHEET.cell);
    expect(waves.reduce((sum, w) => sum + w.amplitude, 0)).toBeLessThan(0.25);
    expect(waves.reduce((sum, w) => sum + w.steepness, 0)).toBeLessThan(1);
  });

  it('has a swell that moves the water sideways no further than it lifts it, or the edge of a river came and went over its bank', () => {
    const { waves } = resolveClear(CLEAR, 1000);
    const sideways = waves.reduce((sum, w) => sum + (w.steepness * w.wavelength) / (2 * Math.PI), 0);
    expect(sideways).toBeGreaterThan(0);
    expect(sideways).toBeLessThanOrEqual(1.001 * waves.reduce((sum, w) => sum + w.amplitude, 0));
  });

  it('is the same on a slow machine but for the light on the bed, and what the rung leaves out is told to the shader by one number', () => {
    const { caustics, ...rest } = PLAIN;
    expect(caustics).toBe(0);
    expect(CLEAR).toMatchObject(rest);
    expect(CLEAR.caustics).toBeGreaterThan(0);
    // the renderer's own fine ripples are on none: ours are in their place, and the renderer's cost two samples a pixel under them
    expect([CLEAR.detailPixels, PLAIN.detailPixels]).toEqual([0, 0]);
    // and nothing is taken by the renderer for nothing asked, which it has a size of its own for
    expect(resolveClear(PLAIN, 1000)).toMatchObject({ detailPixels: 0, caustics: 0 });
    expect(resolveClear(CLEAR, 1000)).toMatchObject({ detailPixels: 0 });
  });
});

describe('the colour of the water', () => {
  const [sea, lakes, rivers] = [WATERS.sea.deep, WATERS.lakes.deep, WATERS.rivers.deep];

  it('is a hill’s on a hill and a sea’s at sea: dark, greyer and less blue in the lakes and the rivers, and blue-green where it is salt', () => {
    for (const [r, g, b] of [lakes, rivers]) {
      // less of it than the sea has, and yet no green of the grass they run through, or from over it a river was a strip of shade
      expect(b).toBeGreaterThanOrEqual(g);
      expect(g).toBeGreaterThan(1.5 * r);
      expect(b / r).toBeLessThan(0.5 * (sea[2] / sea[0]));
      expect(b).toBeLessThan(0.5 * sea[2]);
    }
    expect(sea[2]).toBeGreaterThan(sea[1]);
    expect(sea[1]).toBeGreaterThan(sea[0]);
  });

  it('is dark in them all, since what is bright on water is the sky in it and the sand under it', () => {
    for (const c of [lakes, rivers]) expect(Math.max(...c)).toBeLessThan(0.05);
    expect(Math.max(...sea)).toBeLessThan(0.15);
  });

  it('is told from the sea by height, for which the sea is at nought: the shader has no other way to know', () => {
    expect(seaLevel).toBe(0);
    for (const lake of island.lakes) expect(lake.level).toBeGreaterThan(2);
  });
});

describe('the water’s shader, with all that is put into it', () => {
  const made = [true, false].map((shadows) => {
    const splices = new Splices(matter(SHORE.scale));
    return splices.through(clearSource(shadows), shadows ? 'game clear' : 'game clear unshadowed');
  });

  it('keeps the far surf held still: the lines put in for that are there after all the rest, and neither of the renderer’s own', () => {
    for (const code of made) {
      for (const line of Object.values(WAS)) expect(code).not.toContain(line);
      expect(code).toContain(`min(4.0, perPixel * 0.75 * ${SHORE.scale})`);
      expect(code).toContain('* smoothstep(to2, to2 + width, shore)');
    }
  });

  it('puts the clouds between the sun and the water wherever the sun is on it: its light on what is deep, on the bed and in the glitter', () => {
    for (const code of made) {
      const lines = code.split('\n');
      const having = (what: string) => lines.filter((l) => l.includes(what));
      expect(having('let clouded = mtSun(')).toHaveLength(1);
      for (const what of ['* CLEAR_SUN', 'exp2(-over / 2.2)', 'lobe = lobe * clouded']) {
        expect(having(what), what).toHaveLength(1);
        expect(having(what)[0], what).toContain('* clouded');
      }
    }
  });

  it('leaves out the mirrored hills and the finest ripples where the page says the machine is behind, by the one number', () => {
    for (const code of made) {
      // the finest ripples are of none where it is nought, and the frame is not walked for what is mirrored
      expect(code).toMatch(/wtSlope\([^\n]*select\(0\.0, 1\.0 - blown\.z, ours\.ripples > 0\.5\)\)/);
      expect(code).toMatch(/if \(ours\.ripples > 0\.5 && shown > 0\.03\) \{\s+let seenIn = wtSeen\(/);
      expect(code.match(/= wtSeen\(/g)).toHaveLength(1);
    }
  });

  /** The share of the sky fresh water gives back, whichever way a ripple leans by so much, when it is so dark: the shader's own line for it, worked out here. */
  const shareOf = (code: string) => {
    const n = '([\\d.]+)';
    const line = new RegExp(
      `fn wtShare\\(lean: f32, dark: f32\\) -> f32 \\{ return mix\\(${n}, ${n}, dark\\) \\+ mix\\(${n}, ${n}, dark\\) \\* lean / \\(${n} \\+ abs\\(lean\\)\\); \\}`,
    ).exec(code);
    if (!line) throw new Error('the shader has no line for how much of the sky fresh water gives back');
    const [day, night, byDay, byNight, ease] = line.slice(1).map(Number);
    return (lean: number, dark: number) =>
      day + (night - day) * dark + ((byDay + (byNight - byDay) * dark) * lean) / (ease + Math.abs(lean));
  };

  it('gives back more of the sky the more a ripple leans, by a slope and by no switch: over a lake there were two flat tones with a hard edge between', () => {
    for (const code of made) {
      const share = shareOf(code);
      for (const dark of [0, 0.5, 1]) {
        // most ripples lean by less than this, one way or the other
        const most = 1.2;
        const [least, all] = [share(-most, dark), share(most, dark) - share(-most, dark)];
        expect(least).toBeGreaterThan(0);
        for (let lean = -most; lean < most; lean += 0.1) {
          const step = share(lean + 0.1, dark) - share(lean, dark);
          // it never stands still, which is a flat tone, nor goes a good part of the way at once, which is an edge
          expect(step, `${lean}`).toBeGreaterThan(all * 0.008);
          expect(step, `${lean}`).toBeLessThan(all * 0.16);
        }
      }
    }
  });

  it('gives back enough of it for a river to be no dark stain by day, and by night so much that still water is the pale thing among the land', () => {
    for (const code of made) {
      const share = shareOf(code);
      expect(share(0, 0)).toBeGreaterThan(0.08);
      expect(share(0, 0)).toBeLessThan(0.16);
      expect(share(0, 1)).toBeGreaterThan(3 * share(0, 0));
      // and it is the sky, which casts no shadow on it: the moon's light on fresh water was cut into bars by every tower there is
      expect(code).not.toMatch(/lobe \+= fresh/);
    }
  });

  it('is lit by the beam under the helicopter’s nose, on what is in the water and on its foam alike, as the land is by all the lamps', () => {
    for (const code of made) {
      expect(code).toMatch(/let beam = wtBeam\(in\.world, n\);\s+let lightOn = [^;]*\+ beam/);
      expect(code).toContain('let p = points[0];');
    }
    // which it can be told by its place, having the first wherever there are any
    const { floods } = lampsOn(island.pads, STRUCTURES);
    const lamps = new Lamps(floods, [], [], {
      heightAt: () => 0,
      landAt: () => 0,
      paleAt: () => 0,
      distanceAt: () => Infinity,
    });
    const seen = { eye: [0, 0, 60] as const, toward: [1, 0, 60] as const, half: Math.PI };
    let lit = 0;
    for (let dark = 0.02; dark <= 1; dark += 0.02) {
      if (lamps.step(9, dark, seen, { x: 0, y: 0, z: 50, yaw: 0 }, [], []) === 0) continue;
      lit++;
      expect(lamps.lights[0].cone).toEqual([...FLOODS.beam.cone]);
    }
    expect(lit).toBeGreaterThan(20);
  });

  it('has a truer path in it by a high moon, near by, and leaves a low moon’s and the sun’s as they are', () => {
    const light = makeLight();
    // how far it goes by the high moon's, as the shader has it
    const high = (hour: number) => {
      lightAt(hour, light);
      const t = Math.min(1, Math.max(0, (light.sunDir[2] - HIGH.from) / (HIGH.to - HIGH.from)));
      return light.dark * t * t * (3 - 2 * t);
    };
    for (const hour of [0.5, 1, 1.5]) expect(high(hour), `${hour}`).toBeGreaterThan(0.9);
    // the path of the moon as it comes up is long and narrow and runs to the horizon
    for (const hour of [6, 8, 12, 16, 19, 22.2, 22.6]) expect(high(hour), `${hour}`).toBeLessThan(0.01);
    for (const code of made) {
      expect(code).toContain(`let high = ours.dark * smoothstep(${HIGH.from}, ${HIGH.to}, toSun.z);`);
      // each of what it changes is what it was where there is none of it
      expect(code).toContain('smoothstep(mix(0.03, 0.015, high), mix(0.3, 0.6, high), perPixel)');
      expect(code).toContain('wtGlint(v, toSun, drawn, mix(0.0022, 0.0014, high)) * mix(1.0, 0.2, high)');
    }
  });

  it('is told how a fall lies by the sheet’s own way up, which the swell’s is put in the place of', () => {
    for (const code of made) {
      expect(code).toContain('  out.local = normal;');
      expect(code).toContain('let falling = normalize(in.local);');
    }
  });
});

describe('the shore, as the surf sees it', () => {
  it('is a field the renderer takes, over the whole island, its texels no wider than the surf is', () => {
    expect(() => checkShoreField(field)).not.toThrow();
    expect([field.min, field.max]).toEqual([
      [bounds.minX, bounds.minY],
      [bounds.maxX, bounds.maxY],
    ]);
    expect((bounds.maxX - bounds.minX) / field.size).toBeLessThan(surf / SHORE.scale);
  });

  it('is how far the sea is from the nearest land, `SHORE.scale` of it, near enough that surf lies along every beach', () => {
    const random = seeded(3);
    const across = bounds.maxX - bounds.minX;
    /** The nearest dry land to a place by looking, out to `reach`. */
    const dryWithin = (x: number, y: number, reach: number) => {
      let best = Infinity;
      for (let dy = -reach; dy <= reach; dy += 0.5)
        for (let dx = -reach; dx <= reach; dx += 0.5) {
          const d = Math.hypot(dx, dy);
          if (d < best && waters.surfaceAt(x + dx, y + dy) === NO_WATER) best = d;
        }
      return best;
    };
    let checked = 0;
    for (let k = 0; k < 60_000 && checked < 60; k++) {
      const [x, y] = [bounds.minX + 20 + random() * (across - 40), bounds.minY + 20 + random() * (across - 40)];
      if (waters.surfaceAt(x, y) !== seaLevel) continue;
      const read = shoreAt(x, y) / SHORE.scale;
      if (read > 14 || read < 3) continue;
      const true_ = dryWithin(x, y, 18);
      // a chamfer is up to a twelfth over, and a texel's middle is up to one off either end
      expect(Math.abs(read - true_), `${x.toFixed(1)}, ${y.toFixed(1)}`).toBeLessThan(true_ / 12 + 2.2);
      checked++;
    }
    expect(checked).toBe(60);
  });

  /** Every point of the rivers over the sea, and whether the water falls there: how far down it goes for how far along, to the next point and from the last. */
  const runs = rivers.flatMap(({ points: p }) => {
    const m = p.length / 4;
    const drop = (a: number, b: number) =>
      (p[4 * a + 2] - p[4 * b + 2]) / (Math.hypot(p[4 * b] - p[4 * a], p[4 * b + 1] - p[4 * a + 1]) || 1);
    return Array.from({ length: m }, (_, k) => ({
      x: p[4 * k],
      y: p[4 * k + 1],
      z: p[4 * k + 2],
      steep: Math.min(k > 0 ? drop(k - 1, k) : Infinity, k + 1 < m ? drop(k, k + 1) : Infinity),
      most: Math.max(k > 0 ? drop(k - 1, k) : 0, k + 1 < m ? drop(k, k + 1) : 0),
    }));
  });
  /** How far a shore or a fall is felt up or down a river: past here there is no surf from it. */
  const felt = surf / SHORE.fades + 3;

  it('is far from everything on fresh water, which has no surf: every lake, and every river that is not falling or near the sea', () => {
    let checked = 0;
    const falls = runs.filter((r) => r.most > FALLS.slope);
    const nearFall = (x: number, y: number, over = 0) =>
      falls.some((f) => Math.hypot(f.x - x, f.y - y) < felt + 8 + over);
    const nearSea = (x: number, y: number) =>
      Array.from({ length: 16 }, (_, k) => (k * Math.PI) / 8).some((a) =>
        [felt / 2, felt, felt + 3].some((d) => waters.levelAt(x + d * Math.cos(a), y + d * Math.sin(a)) === seaLevel),
      );
    const n = terrain.cols - 1;
    for (const l of lakes)
      for (let s = 0; s < l.squares.length; s += 7) {
        const sq = l.squares[s];
        const x = terrain.originX + ((sq % n) + 0.5) * terrain.cell,
          y = terrain.originY + (Math.floor(sq / n) + 0.5) * terrain.cell;
        if (nearFall(x, y)) continue;
        expect(shoreAt(x, y), `lake at ${x}, ${y}`).toBeGreaterThan(surf);
        checked++;
      }
    for (const { x, y, z } of runs) {
      if (z < seaLevel + 0.2 || nearFall(x, y) || nearSea(x, y)) continue;
      expect(shoreAt(x, y), `river at ${x}, ${y}`).toBeGreaterThan(surf);
      checked++;
    }
    expect(checked).toBeGreaterThan(500);
  });

  it('is at the shore itself where a river falls, so that a fall is white from side to side', () => {
    const falling = runs.filter((r) => r.steep > FALLS.slope && r.z > seaLevel + 0.5);
    expect(falling.length).toBeGreaterThan(50);
    for (const { x, y } of falling) expect(shoreAt(x, y), `${x}, ${y}`).toBeLessThan(1.5 * CLEAR.foamWidth);
    // and the steeper the whiter
    const [run, drop] = [falling.filter((r) => r.most < 0.65), falling.filter((r) => r.steep > FALLS.steep)];
    const mean = (of: typeof runs) => of.reduce((sum, r) => sum + shoreAt(r.x, r.y), 0) / of.length;
    expect(mean(drop)).toBeLessThan(0.7 * mean(run));
    expect(mean(drop)).toBeLessThan(CLEAR.foamWidth);
  });

  it('is white from the lip of a fall on, and not on the still water of the pool that it leaves', () => {
    let lips = 0;
    for (const { points: p } of rivers) {
      const drop = (k: number) => (p[k - 2] - p[k + 2]) / (Math.hypot(p[k] - p[k - 4], p[k + 1] - p[k - 3]) || 1);
      for (let k = 8; k + 2 < p.length; k += 4) {
        if (drop(k) <= FALLS.slope || drop(k - 4) > FALLS.slope) continue;
        const [x, y] = [p[k - 4], p[k - 3]];
        const along = Math.hypot(p[k] - x, p[k + 1] - y);
        // as far up the river from where it begins as its surf is felt, unless there is another fall by there
        const back = felt / SHORE.ends / 2 + 2;
        const [bx, by] = [x - (back * (p[k] - x)) / along, y - (back * (p[k + 1] - y)) / along];
        if (waters.surfaceAt(bx, by) === NO_WATER || p[k - 2] < seaLevel + 3) continue;
        const near = runs.filter((r) => r.most > FALLS.slope && Math.hypot(r.x - bx, r.y - by) < 14);
        if (near.some((r) => (r.x - x) * (p[k] - x) + (r.y - y) * (p[k + 1] - y) < -0.01)) continue;
        lips++;
        expect(shoreAt(bx, by), `${bx}, ${by}`).toBeGreaterThan(4);
      }
    }
    expect(lips).toBeGreaterThan(5);
  });

  it('never jumps over the surf from one texel of water to the next, at a river’s mouth or at a fall: that was a ruled line across the river', () => {
    const { size, distances } = field;
    const texel = (bounds.maxX - bounds.minX) / size;
    const wet = (i: number, j: number) =>
      waters.surfaceAt(bounds.minX + (i + 0.5) * texel, bounds.minY + (j + 0.5) * texel) !== NO_WATER;
    let [jumps, pairs] = [0, 0];
    for (let j = 0; j + 1 < size; j++)
      for (let i = 0; i + 1 < size; i++) {
        const here = distances[j * size + i];
        for (const [di, dj] of [
          [1, 0],
          [0, 1],
        ]) {
          const there = distances[(j + dj) * size + i + di];
          if (Math.min(here, there) > surf || !wet(i, j) || !wet(i + di, j + dj)) continue;
          pairs++;
          if (Math.abs(here - there) > surf) jumps++;
        }
      }
    expect(pairs).toBeGreaterThan(5000);
    expect(jumps).toBe(0);
  });

  it('is far from everything well inland, so a swell that runs over a low bar does not run white over it', () => {
    const n = terrain.cols - 1;
    let checked = 0;
    for (let sq = 0; sq < n * n; sq += 13) {
      const [i, j] = [sq % n, Math.floor(sq / n)];
      const reach = Math.ceil((SHORE.inland + 4) / terrain.cell);
      if (i < reach || j < reach || i >= n - reach || j >= n - reach) continue;
      let sea = false;
      for (let dj = -reach; dj <= reach && !sea; dj++)
        for (let di = -reach; di <= reach && !sea; di++) sea = island.sea[(j + dj) * n + i + di] !== SEA.dry;
      if (sea) continue;
      const x = terrain.originX + (i + 0.5) * terrain.cell,
        y = terrain.originY + (j + 0.5) * terrain.cell;
      if (runs.some((r) => r.most > FALLS.slope && Math.hypot(r.x - x, r.y - y) < felt + 8)) continue;
      expect(shoreAt(x, y), `${x}, ${y}`).toBeGreaterThan(surf);
      checked++;
    }
    expect(checked).toBeGreaterThan(1000);
  });
});
