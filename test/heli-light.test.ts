/**
 * What the helicopter takes of the light and what it gives: the shade of its rotor and its skids, its lamps, its blur,
 * and the shaders of what is seen through.
 */
import { sceneSource } from 'artshape-render/game/shaders';
import { describe, expect, it } from 'vitest';
import { PAINTERS } from '../src/card-images';
import { CARD_LAYER } from '../src/card-layers';
import { lightAt, makeLight } from '../src/day';
import { FLASH, HELI_LAMPS, beaconAt, lampAt, strobeAt } from '../src/heli-lamps';
import { GLINT, paintedHull } from '../src/heli-paint';
import { throughSource } from '../src/heli-through';
import { ROTOR_SHADE, rotorLets, skidHides } from '../src/matter/rotor-shade';

describe('the shade of the rotor', () => {
  it('is pale all over, deepest about the hub, and stops at the tips', () => {
    let was = rotorLets(0);
    expect(was).toBeCloseTo(1 - ROTOR_SHADE.deepest, 6);
    for (let r = 0; r < 1; r += 0.01) {
      const now = rotorLets(r);
      expect(now).toBeGreaterThanOrEqual(was);
      expect(now).toBeLessThan(1 - ROTOR_SHADE.least);
      was = now;
    }
    // over most of it no more is lost than under thin cloud
    expect(rotorLets(0.7)).toBeGreaterThan(0.75);
    expect(rotorLets(1)).toBe(1);
    expect(rotorLets(3)).toBe(1);
  });
});

describe('the shade of the skids', () => {
  it('is dark right under one, half a metre off nearly gone, and none over it', () => {
    expect(skidHides(0.045, 0)).toBeGreaterThan(0.8);
    expect(skidHides(0.045, 0.5)).toBeLessThan(0.02);
    expect(skidHides(0, 0)).toBe(0);
    expect(skidHides(-1, 0)).toBe(0);
  });

  it('comes on with the last of the way down, softly and never by a jump', () => {
    expect(skidHides(3, 0)).toBeLessThan(0.03);
    let was = skidHides(3, 0);
    for (let up = 3; up > 0.045; up -= 0.01) {
      const now = skidHides(up, 0);
      expect(now).toBeGreaterThanOrEqual(was);
      expect(now - was).toBeLessThan(0.25);
      was = now;
    }
  });
});

describe('its lacquer', () => {
  /** The renderer's highlight of a point of light at its brightest, face on, in a coat so rough. */
  const peak = (rough: number) => 0.04 / (4 * Math.PI * rough ** 4);

  it('gives back a light no brighter than one that has a face, which is far less than it would a point', () => {
    expect(peak(0.09)).toBeGreaterThan(GLINT.day * 2);
    const code = paintedHull(sceneSource({ surfaced: true }), 12);
    expect(code).toMatch(/return min\(ggx\([^;]*mix\(12\.\d*, 0\.\d*, ours\.dark\)\);/);
  });

  it('has the moon in it as bright as a lamp is and not as the sun, and the sun far past white', () => {
    const light = makeLight();
    const most = (hour: number) => {
      lightAt(hour, light);
      return Math.max(...light.sunColour) * (GLINT.day + (GLINT.night - GLINT.day) * light.dark);
    };
    for (const hour of [22.8, 23.5, 0.3, 1.5, 3]) expect(most(hour), `${hour}`).toBeLessThan(6);
    expect(most(12)).toBeGreaterThan(60);
  });
});

describe('its lamps', () => {
  const named = (when: string) => HELI_LAMPS.filter((l) => l.when === when);

  it('are red to the left and green to the right and white behind, as at sea', () => {
    const steady = named('steady');
    const most = ([r, g, b]: readonly number[]) => (r > 10 * g ? 'red' : g > 3 * r && g > 3 * b ? 'green' : 'white');
    const at = (y: number) => most(steady.find((l) => Math.sign(l.at[1]) === y)!.colour);
    expect([at(1), at(-1), at(0)]).toEqual(['red', 'green', 'white']);
  });

  it('have lenses as small as a real one’s, since it is the glare that is seen', () => {
    for (const l of HELI_LAMPS) {
      expect(l.wide).toBeLessThanOrEqual({ steady: 0.04, strobe: 0.04, beacon: 0.08, landing: 0.2 }[l.when]);
      expect(l.glare).toBeGreaterThan(l.wide * 3);
      expect(Math.hypot(...l.way)).toBeCloseTo(1, 2);
    }
  });

  it('flash by the game’s time alone: a swell of the beacons, one after the other, and two sparks of the strobes', () => {
    const beacons = HELI_LAMPS.flatMap((l, k) => (l.when === 'beacon' ? [k] : []));
    let [sparks, lit] = [0, false];
    let together = 0;
    for (let k = 0; k < 1300; k++) {
      const t = k / 1000;
      const on = strobeAt(t) > 0;
      if (on && !lit) sparks++;
      lit = on;
      together = Math.max(together, Math.min(...beacons.map((b) => beaconAt(t, b))));
      for (const b of beacons) expect(beaconAt(t, b)).toBeCloseTo(beaconAt(t + 7 * FLASH.beacon.every, b), 6);
    }
    expect(sparks).toBe(2);
    expect(together).toBeLessThan(0.01);
    // and it is dark for longer than it is lit
    expect(FLASH.beacon.long * 2).toBeLessThan(FLASH.beacon.every);
  });

  it('under the nose are lit by as much as the beam is, and not by the clock', () => {
    HELI_LAMPS.forEach((l, k) => {
      if (l.when !== 'landing') return;
      for (const beam of [0, 0.3, 1]) for (const t of [0, 1.7, 50]) expect(lampAt(k, t, beam)).toBe(beam);
    });
  });
});

describe('the pictures on the cards', () => {
  it('are as many as there are names for them, none left over from what is no longer drawn by one', () => {
    expect(PAINTERS).toHaveLength(Object.keys(CARD_LAYER).length);
    expect(Object.values(CARD_LAYER)).toEqual(PAINTERS.map((_, k) => k + 1));
  });
});

describe('the shader of what is seen through', () => {
  const code = throughSource();

  it('is made of the renderer’s own words for the light, with each of its stages in it once', () => {
    for (const stage of ['vsBody', 'vsGlare', 'fsGlass', 'fsBlur', 'fsGlare'])
      expect(code.split(`fn ${stage}(`).length - 1, stage).toBe(1);
    for (const word of ['fn ggx(', 'fn heliMirror(', 'fn mtSun(', 'fn finite(', 'var<uniform> ours'])
      expect(code.split(word).length - 1, word).toBe(1);
    expect(code).not.toContain('fn fsMain(');
  });

  it('is told of every lamp', () => {
    expect(code).toContain(`array<vec4f, ${HELI_LAMPS.length}>`);
  });
});
