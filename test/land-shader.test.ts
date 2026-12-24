/**
 * How the land's shader reads its pictures off a slope: a picture laid on it from above is drawn out as the land steepens, so it is leaned with the
 * height, and leaned the wrong way it is drawn out for ever; and where stone looks two ways it is read from both. The numbers are the shader's own,
 * read out of it.
 */
import { sceneSource } from 'artshape-render/game/shaders';
import { describe, expect, it } from 'vitest';
import { landed } from '../src/matter/land';

const code = landed(sceneSource({ patterned: true, textured: true }));
const number = '(-?[\\d.]+)';
const read = (pattern: string): number[] => {
  const found = code.match(new RegExp(pattern.replaceAll('#', number)));
  expect(found, pattern).not.toBeNull();
  return found!.slice(1).map(Number);
};

/** The least that a metre along the ground is read as, over every way it may be gone, for a slope `gx`, `gy` read at `at(x, y, z)`. */
function least(gx: number, gy: number, at: (x: number, y: number, z: number) => [number, number]): number {
  let out = Infinity;
  for (let a = 0; a < Math.PI; a += Math.PI / 36) {
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    const dz = gx * dx + gy * dy;
    const [u, v] = at(dx, dy, dz);
    out = Math.min(out, Math.hypot(u, v) / Math.hypot(1, dz));
  }
  return out;
}
/** Every slope there is on the island and past it, up to seventy degrees and a little more, by how much it rises a metre each way. */
const slopes: [number, number][] = [];
for (let up = 0; up <= 3; up += 0.25)
  for (let a = 0; a < 2 * Math.PI; a += Math.PI / 24) slopes.push([up * Math.cos(a), up * Math.sin(a)]);

describe('the land’s shader', () => {
  it('leans what breaks up the lie of the land the way the ground falls, so that it is never read standing still', () => {
    const [a, b] = read('let sway = select\\(-1.0, 1.0, # \\* falls\\.x - # \\* falls\\.y > 0\\.0\\)');
    const [p, q] = read('ldTap\\(vec2f\\(w\\.y, -w\\.x\\) \\+ sway \\* w\\.z \\* vec2f\\(#, #\\)');
    for (const [gx, gy] of slopes) {
      // the way out of the slope is against its rise
      const sway = a * -gx - b * -gy > 0 ? 1 : -1;
      const got = least(gx, gy, (x, y, z) => [y + sway * z * p, -x + sway * z * q]);
      expect(got, `${gx.toFixed(2)}, ${gy.toFixed(2)}`).toBeGreaterThan(0.24);
    }
  });

  it('leans stone read from above as far, whichever way it falls', () => {
    const [less, more] = read('w\\.xy - select\\(vec2f\\(#\\), vec2f\\(#\\), falls > vec2f\\(0\\.0\\)\\) \\* w\\.z');
    expect(less).toBe(-more);
    for (const [gx, gy] of slopes) {
      const [sx, sy] = [-gx > 0 ? more : less, -gy > 0 ? more : less];
      expect(least(gx, gy, (x, y, z) => [x - sx * z, y - sy * z])).toBeGreaterThan(0.24);
    }
  });

  it('never shares out the pixels of a rock face between two readings of it, which do not even out and are seen as a weave', () => {
    const rock = code.slice(code.indexOf('if (rock > LD_NONE) {'), code.indexOf('let kept = max(snow, 0.0)'));
    expect(rock).toContain('ldTap');
    expect(rock).not.toMatch(/\bgrain\b/);
    // which way it is leaned can only be the one or the other, so there the scatter is kept to the line between them
    const [scatter] = read('let falls = [^;]*\\(grain - 0\\.5\\) \\* #;');
    expect(scatter).toBeLessThanOrEqual(0.02);
  });

  it('reads stone from two sides only where it looks to both, and from the one it faces however it stands out', () => {
    const [low, high, by] = read('let more = smoothstep\\(#, #, by\\[one\\] - by\\[two\\] \\+ lump \\* #\\);');
    const [middle] = read('let lump = crag\\.z - #;');
    // as easy one way as the other, and never a hard line
    expect(low).toBe(-high);
    expect(high).toBeGreaterThanOrEqual(0.2);
    for (const stands of [0, 1]) {
      const lump = (stands - middle) * by;
      expect(1 + lump, `the first, at ${stands}`).toBeGreaterThan(high);
      expect(-1 + lump, `the second, at ${stands}`).toBeLessThan(low);
    }
  });

  it('makes less of what is a metre across in the stone than of what is the size of the mountain, or there is no scale to it', () => {
    // each of the small ones, from its darkest to its palest
    const small = [
      read('own \\* hue \\* mix\\(#, #, smoothstep'),
      read('mix\\(#, #, smoothstep\\([^)]*fine\\.z\\)\\)'),
      read('mix\\(#, #, smoothstep\\([^)]*s\\.z\\)\\)'),
    ];
    const reach = small.reduce((all, [dark, pale]) => all * (pale / dark), 1);
    // as much together as there is between a thing in the sun and one in the shade, and not that much again
    expect(reach).toBeLessThan(8);
    expect(reach).toBeGreaterThan(3);
    // and no bump of it leans further than the great forms of the face it is on
    const [great] = read('slope = \\(f\\.xy - 0\\.5\\) \\* mix\\(#, #, far\\)');
    const [broken, slab, fine] = read(
      'slope \\+= \\(b\\.xy - 0\\.5\\) \\* mix\\(#, #, smoothstep[^;]*\\) \\+ \\(c\\.xy - 0\\.5\\) \\* #;',
    );
    expect(broken).toBeLessThan(great);
    expect(fine).toBeLessThan(great);
    // what is a clean slab is smoother by half than what is broken, and lies beside it
    expect(slab).toBeLessThan(broken * 0.67);
  });

  it('has blades in its grass as far off as a blade can be told, in a second picture where the first is too fine', () => {
    const [from, to] = read('let next = smoothstep\\(#, #, dist\\)');
    const [gone, last] = read('let told = smoothstep\\(#, #, dist\\)');
    // the one is wholly in before there is any less of the two
    expect(from).toBeLessThan(to);
    expect(to).toBeLessThan(last);
    expect(last).toBeGreaterThanOrEqual(100);
    expect(gone).toBeGreaterThan(last);
    const [near] = read('blade = ldTap\\(w\\.xy, what, mix\\(#, #, litter\\)\\)');
    const [c, s, s2, c2, wide] = read(
      'ldTap\\(vec2f\\(# \\* w\\.x - # \\* w\\.y, # \\* w\\.x \\+ # \\* w\\.y\\), what, #\\)',
    );
    expect(wide / near).toBeGreaterThan(2);
    expect(wide / near).toBeLessThan(4);
    // it is turned and not drawn out, and what it leans to is turned back by as much, or it would be lit from another side than the first
    expect([s2, c2]).toEqual([s, c]);
    expect(Math.hypot(c, s)).toBeCloseTo(1, 2);
    expect(
      read('vec4f\\(# \\* to\\.x \\+ # \\* to\\.y \\+ 0\\.5, # \\* to\\.y - # \\* to\\.x \\+ 0\\.5, b\\.zw\\)'),
    ).toEqual([c, s, c, s]);
  });

  it('has no more of a slope to its tussocks where they are of bracken than the sun can light, or they are black dashes', () => {
    const [grass, close, far] = read('lie \\* mix\\(mix\\(#, mix\\(#, #, smoothstep\\([^)]*\\)\\), clumped\\)');
    for (const lean of [grass, close, far]) expect(lean).toBeLessThanOrEqual(1.3);
  });
});
