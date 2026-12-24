/** What lights a tree: which of the lamps it is told of, and the lines its light is put into the renderer's shaders by. */
import { sceneSource } from 'artshape-render/game/shaders';
import { describe, expect, it } from 'vitest';
import { FIRES, RESCUE_SPOTS, STRUCTURES, theIsland } from '../src/arena';
import { FLOODS, Lamps, lampsOn } from '../src/lamps';
import { LAMPS, LAMP_BITS, leafMatter, woodMatter } from '../src/trees/leaf-matter';
import { LitBy, type Lamp } from '../src/trees/lit';

const lamp = (at: number[], more: Partial<Lamp> = {}): Lamp => ({ position: at, radius: 100, intensity: 10, ...more });
/** Which lamps a tree 5 m about the origin is told of, by their places, the brightest first. */
const told = (...lamps: Lamp[]): number[] => {
  const lit = new LitBy(FLOODS.half);
  lit.set(lamps, lamps.length);
  const both = lit.choose(0, 0, 0, 5);
  return [both % 2 ** LAMP_BITS, Math.floor(both / 2 ** LAMP_BITS)].filter((k) => k > 0).map((k) => k - 1);
};

describe('the lamps a tree is told of', () => {
  it('are the two that light it the most, the brighter first, and none that do not reach it', () => {
    expect(told()).toEqual([]);
    expect(told(lamp([120, 0, 0]))).toEqual([]);
    expect(told(lamp([40, 0, 0]), lamp([20, 0, 0]), lamp([30, 0, 0]))).toEqual([1, 2]);
    expect(told(lamp([40, 0, 0], { intensity: 200 }), lamp([20, 0, 0]))).toEqual([0, 1]);
  });

  it('leave out a second too dim beside the first to be seen', () => {
    expect(told(lamp([10, 0, 0], { intensity: 100 }), lamp([80, 0, 0], { intensity: 1 }))).toEqual([0]);
  });

  it('count a lamp with a beam only where the beam falls, and by any of the tree that is in it', () => {
    const beam = (direction: number[], x = 40): Lamp => lamp([x, 0, 0], { direction, cone: [8, 26] });
    expect(told(beam([-1, 0, 0]))).toEqual([0]);
    expect(told(beam([1, 0, 0]))).toEqual([]);
    expect(told(beam([0, 0, -1]))).toEqual([]);
    // its middle is past the edge of the beam, and its side is not
    const turned = (degrees: number) => [-Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180), 0];
    expect(told(beam(turned(30)))).toEqual([0]);
    expect(told(beam(turned(40)))).toEqual([]);
    // a beam that shines another way does not put out the lamp that does light it
    expect(told(lamp([10, 0, 0], { intensity: 900, direction: [1, 0, 0], cone: [8, 26] }), lamp([30, 0, 0]))).toEqual([
      1,
    ]);
    // the helicopter's own, from inside the tree
    expect(told(beam([1, 0, 0], 3))).toEqual([0]);
  });

  it('can be any of those there are on the island, and are refused if there are more than can be told', () => {
    const { floods } = lampsOn(theIsland().pads, STRUCTURES);
    const { capacity } = new Lamps(floods, FIRES, RESCUE_SPOTS, {
      landAt: () => 0,
      heightAt: () => 0,
      distanceAt: () => 99,
      paleAt: () => 0,
    });
    expect(capacity).toBeLessThanOrEqual(LAMPS);
    const lamps = Array.from({ length: LAMPS }, (_, k) => lamp([90 - k, 0, 0]));
    expect(told(...lamps)).toEqual([LAMPS - 1, LAMPS - 2]);
    expect(Math.fround(LAMPS + 2 ** LAMP_BITS * LAMPS)).toBe(LAMPS + 2 ** LAMP_BITS * LAMPS);
    expect(() => told(...lamps, lamp([1, 0, 0]))).toThrow('can be told of');
  });
});

describe('the lines a tree’s light is put in by', () => {
  const carded = sceneSource({ patterned: true, carded: true });
  const patterned = sceneSource({ patterned: true });
  /** The scene's source as it comes to the trees, which are last but for what nothing of theirs meets. */
  it.each([
    ['leaves', leafMatter, carded, 'let cardLayer = clamp('],
    ['leaves', leafMatter, carded, '  out.pattern = pattern;\n'],
    ['leaves', leafMatter, carded, '  out.pos = frame.viewProj * world;\n'],
    ['wood', woodMatter, patterned, '  let n = normalize(in.normal);\n'],
    ['wood', woodMatter, patterned, '  out.pattern = pattern;\n'],
    ['wood', woodMatter, patterned, '  out.pos = frame.viewProj * world;\n'],
  ])('of the %s are missed when the renderer has moved one, and not left out unsaid', (_, cut, code, line) => {
    expect(cut(code)).not.toBe(code);
    expect(code).toContain(line);
    expect(() => cut(code.replace(line, line.replace(' = ', '  =  ')))).toThrow('no line');
  });
});
