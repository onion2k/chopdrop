/** The glare round the lamps, and what the film leaves of a light's colour by night: which lamp is which is told by nothing else from far off. */
import { describe, expect, it } from 'vitest';
import { STRUCTURES, theIsland } from '../src/arena';
import { FLOODS, LAMPS, LAMP_KINDS, lampsOn } from '../src/lamps';
import { GLARE, WANTED, haloSource, tellPad, told } from '../src/halos';
import { ALIGHT } from '../src/props/bulbs';
import { EXPOSURE, lightAt, makeLight, type Rgb } from '../src/day';
import { greyOf, shown } from './light-sums';

const at = (hour: number) => lightAt(hour, makeLight());
const { bulbs } = lampsOn(theIsland().pads, STRUCTURES);
/** How far the strongest of three is ahead of the next, and which it is. */
const lead = (c: readonly number[]) => {
  const k = c.indexOf(Math.max(...c));
  return { k, by: c[k] - Math.max(...c.filter((_, i) => i !== k)) };
};

describe('the glare round a lamp', () => {
  it('is told once for each there is: where it is, how wide, its colour and when it comes on', () => {
    const all = told(bulbs);
    expect(all).toHaveLength(bulbs.length * 8);
    bulbs.forEach((b, k) => {
      const [x, y, z, wide, r, g, blue, on] = all.subarray(k * 8);
      for (const [had, want] of [[x, b.x], [y, b.y], [z, b.z], [on, b.on], [wide, GLARE[b.kind].wide]]) expect(had).toBeCloseTo(want, 3); // prettier-ignore
      expect([r, g, blue].map((v, i) => Math.abs(v - GLARE[b.kind].colour[i]) < 1e-6)).toEqual([true, true, true]);
    });
  });

  it('is amber round the pad that is wanted and wider, and green again when another is', () => {
    const { pads } = theIsland();
    const was = told(bulbs);
    const all = told(bulbs);
    tellPad(all, 4, true);
    let changed = 0;
    bulbs.forEach((b, k) => {
      const [now, before] = [all, was].map((of) => Array.from(of.subarray(k * 8, k * 8 + 8)));
      if (now.join() === before.join()) return;
      changed++;
      expect(Math.hypot(b.x - pads[4].x, b.y - pads[4].y)).toBeLessThan(pads[4].radius);
      // where it stands and when it comes on are its own still
      expect([...now.slice(0, 3), now[7]]).toEqual([...before.slice(0, 3), before[7]]);
      expect(now[3]).toBeGreaterThan(before[3]);
    });
    expect(changed).toBe(LAMPS.pad.count);
    tellPad(all, 4, false);
    expect(all).toEqual(was);
    // and it is told for amber by night, however faint
    for (const share of [1, 0.6, 0.3]) {
      const [r, g, b] = shown(WANTED.colour.map((c) => c * share) as Rgb, 1);
      expect(r, `${share}`).toBeGreaterThan(g * 1.15);
      expect(g, `${share}`).toBeGreaterThan(b * 1.3);
    }
  });

  it('is drawn from what the scene’s own frame says, bound to nothing twice', () => {
    const bound = [...haloSource().matchAll(/@group\((\d)\) @binding\((\d+)\)/g)].map((m) => `${m[1]}.${m[2]}`);
    expect(new Set(bound).size).toBe(bound.length);
    expect(haloSource()).not.toMatch(/NaN|undefined|\$\{/);
  });
});

describe('what the film leaves of a colour by night', () => {
  it('is a pad’s green, a tower’s red and a lantern’s amber, in the bulb itself and in its glare however faint', () => {
    for (const kind of LAMP_KINDS) {
      const { albedo, glow } = ALIGHT[kind].paint;
      const first = kind === 'pad' ? 1 : 0;
      const bulb = lead(shown(albedo.map((c) => c * glow!) as Rgb, 1));
      expect(bulb.k, kind).toBe(first);
      expect(bulb.by, kind).toBeGreaterThan(kind === 'lantern' ? 15 : 45);
      for (const share of [0.6, 0.3, 0.15]) {
        const glare = lead(shown(GLARE[kind].colour.map((c) => c * share) as Rgb, 1));
        expect(glare.k, `${kind} at ${share}`).toBe(first);
        expect(glare.by, `${kind} at ${share}`).toBeGreaterThan(5);
      }
    }
  });

  it('is most of it in the pool of the lamp under the nose, the green tuft’s as much as the yellow one’s', () => {
    const spread = (s: Rgb) => (Math.max(...s) - Math.min(...s)) / Math.max(...s);
    const beam = FLOODS.beam.dim.strength * Math.sin(FLOODS.beam.down) * 0.25 * EXPOSURE;
    const kept = [
      [0.1, 0.12, 0.04],
      [0.16, 0.13, 0.05],
      [0.07, 0.11, 0.05],
    ].map((tuft) => {
      const c = tuft.map((v, k) => v * beam * FLOODS.beam.colour[k]) as Rgb;
      return spread(shown(c, 1)) / spread(shown(c, 0));
    });
    // most of it in the darkest of them, and so none that looks to be under another light than the one beside it
    expect(Math.min(...kept)).toBeGreaterThan(0.6);
  });

  it('makes no leaf lime beside a grey one by the moon, whether that shines on it or through it, and lets them be told by a lamp', () => {
    /** How far the blue of a thing is behind the most of it, which is what makes it lime, mustard or rust. */
    const lime = (s: Rgb) => (Math.max(...s) - s[2]) / Math.max(...s);
    const leaves: Rgb[] = [
      [0.035, 0.05, 0.02],
      [0.08, 0.075, 0.02],
      [0.09, 0.055, 0.025],
      [0.085, 0.105, 0.045],
    ];
    // what comes through a leaf is green-gold, with next to no blue in it (`trees/leaf-matter.ts`)
    const ways: Rgb[] = [
      [1, 1, 1],
      [1.45, 1.4, 0.4],
    ];
    const moon = at(0.5).sunColour;
    for (const leaf of leaves) {
      // from the shade to the brightest the moon makes any
      for (let bright = 0.008; bright < 0.085; bright += 0.004) {
        const [on, through] = ways.map((way) => {
          const c = leaf.map((v, k) => v * way[k] * moon[k]) as Rgb;
          return lime(shown(c.map((v) => (v * bright) / greyOf(c)) as Rgb, 1));
        });
        expect(through, `${leaf.join()} at ${bright.toFixed(3)}`).toBeLessThan(0.45);
        expect(through - on, `${leaf.join()} at ${bright.toFixed(3)}`).toBeLessThan(0.3);
      }
      // and in the pool of a lamp they are nearly what they are by day
      const c = leaf.map((v) => (v * 0.16) / greyOf(leaf)) as Rgb;
      expect(lime(shown(c, 1)) / lime(shown(c, 0)), `${leaf.join()} by a lamp`).toBeGreaterThan(0.8);
    }
  });

  it('is little of it under the moon, where there is not the light to see colours by', () => {
    const c: Rgb = [0.006, 0.009, 0.004];
    const spread = (dark: number) => {
      const s = shown(c, dark);
      return (s[1] - s[2]) / s[1];
    };
    expect(spread(0)).toBeGreaterThan(0.2);
    expect(spread(1)).toBeLessThan(spread(0) * 0.5);
  });
});
