/** The air that bends what grows: the rotor's is the downwash the trees and the game have, held to it by working out the shader's own lines, and the wind's gusts cross the land as the wind blows. */
import { describe, expect, it } from 'vitest';
import { AIR_WGSL, blowsAt, carriedAt } from '../src/cover-air';
import { DOWNWASH, washAt, washStrength } from '../src/downwash';
import { HELICOPTER } from '../src/helicopter';
import { windYaw } from '../src/wind';

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The right-hand side of `let name = …;` in the shader, as a sum of plain numbers. */
const line = (name: string): string => {
  const found = new RegExp(`let ${name} = ([^;]*);`).exec(AIR_WGSL);
  if (!found) throw new Error(`the shader works out no “${name}”`);
  return found[1];
};
/** Such a sum worked out, by the names in it: its calls, its four signs and its one comparison, and nothing else. */
function sum(text: string, names: Record<string, number>): number {
  const words = text.match(/[\w.]+|[-+*/(),<]/g) ?? [];
  let at = 0;
  const one = (): number => {
    const word = words[at++];
    if (word === '(') return closed()[0];
    if (/^[\d.]+$/.test(word)) return Number(word);
    if (words[at] !== '(') {
      if (!(word in names)) throw new Error(`the shader has a “${word}” there`);
      return names[word];
    }
    at++;
    const given = closed();
    if (word === 'smoothstep') return smoothstep(given[0], given[1], given[2]);
    if (word === 'select') return given[2] ? given[1] : given[0];
    throw new Error(`the shader calls “${word}” there`);
  };
  const times = (): number => {
    let v = one();
    while (words[at] === '*' || words[at] === '/') v = words[at++] === '*' ? v * one() : v / one();
    return v;
  };
  const plus = (): number => {
    let v = times();
    while (words[at] === '+' || words[at] === '-') v = words[at++] === '+' ? v + times() : v - times();
    if (words[at] !== '<') return v;
    at++;
    return v < plus() ? 1 : 0;
  };
  const closed = (): number[] => {
    const out = [plus()];
    while (words[at++] === ',') out.push(plus());
    return out;
  };
  return plus();
}
const worked = (names: Record<string, number>): number => sum(line('felt'), names) * sum(line('blown'), names);

describe('the rotor’s air', () => {
  it('blows on the grass as it does on the trees, at every distance and from every height', () => {
    const wash = { x: 0, y: 0, down: 0 };
    let most = 0;
    for (const z of [0.5, 3, 8, 14, 22, 29])
      for (let d = 0.05; d < DOWNWASH.reach; d += 0.37) {
        const h = { x: 0, y: 0, z, rotorSpeed: HELICOPTER.rotorFull, thrust: 0.8 };
        washAt(h, d, 0, 0, wash);
        const names = { 'rotor.w': washStrength(h), 'rotor.z': z + HELICOPTER.size.mastTop, 'foot.z': 0, d };
        expect(worked(names)).toBeCloseTo(wash.x, 3);
        most = Math.max(most, wash.x);
      }
    expect(most).toBeGreaterThan(0.5);
    expect(AIR_WGSL).toContain(`d < ${DOWNWASH.reach.toFixed(4)}`);
  });

  it('comes on by degrees as the rotor takes hold, and is all of it by twice the least there is', () => {
    let last = 0;
    for (let thrust = 0; thrust <= 1; thrust += 0.002) {
      const now = blowsAt({ x: 0, y: 0, z: 0, rotorSpeed: HELICOPTER.rotorFull, thrust });
      expect(now - last).toBeGreaterThanOrEqual(0);
      expect(now - last).toBeLessThan(0.02);
      last = now;
    }
    expect(blowsAt({ x: 0, y: 0, z: 0, rotorSpeed: HELICOPTER.rotorFull, thrust: 1 })).toBe(1);
  });
});

describe('the gusts', () => {
  it('go the way the wind blows at the time, at their own speed, over the whole of the island alike', () => {
    const [before, after] = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ];
    for (const t of [0, 17, 90, 200, 359, 1000, 5000]) {
      carriedAt(t - 0.01, 9, before);
      carriedAt(t + 0.01, 9, after);
      const [vx, vy] = [(after.x - before.x) / 0.02, (after.y - before.y) / 0.02];
      expect(vx).toBeCloseTo(9 * Math.cos(windYaw(t)), 2);
      expect(vy).toBeCloseTo(9 * Math.sin(windYaw(t)), 2);
    }
    // a place is told apart from another only by where it is, so none is blown on by a faster gust for being further out
    expect(AIR_WGSL).toContain('(foot.xy - gust.xy) / wind.w');
  });

  it('are never carried out of the numbers a shader can hold, however long it is flown', () => {
    const out = { x: 0, y: 0 };
    for (let t = 0; t < 36000; t += 97) {
      carriedAt(t, 9, out);
      expect(Math.hypot(out.x, out.y)).toBeLessThan(1100);
    }
  });
});
