/** Every change made to the renderer's shaders, put to every shader the renderer has: a renderer that has moved a line is found out here and not on the page. */
import { DRAW_OWN_WGSL, DRAW_WGSL, SPRITE_OWN_WGSL, SPRITE_WGSL } from 'artshape-render/game/particles';
import {
  BRIGHT_WGSL,
  COMPOSITE_WGSL,
  DEPTH_WGSL,
  FOG_MSAA_WGSL,
  FOG_WGSL,
  clearSource,
  sceneSource,
  type SceneVariant,
} from 'artshape-render/game/shaders';
import { SKY_WGSL } from 'artshape-render/game/sky';
import { describe, expect, it } from 'vitest';
import { bare } from '../scripts/bare-shaders';
import { SHORE } from '../src/clear-water';
import { FIRES, theIsland } from '../src/arena';
import { CLOUDS_WGSL } from '../src/cloud-bank';
import { LIT } from '../src/cover-light';
import { Lamps, lampsOn } from '../src/lamps';
import { matter } from '../src/matter';
import { AIR, HAZE } from '../src/matter/air';
import { SKY_BAKED_WGSL } from '../src/sky-bake';
import { Splices, swap, swapAll, swapBetween } from '../src/splices';

/** The label the renderer gives a build of the scene's shader, as its `GameRenderer.key` does. */
const label = (v: SceneVariant) =>
  `game scene ${v.cullLights === false ? 'naive' : 'culled'}-${v.points === false ? 'sun' : 'points'}-${v.shadows === false ? 'flat' : 'shadowed'}` +
  (['patterned', 'flowing', 'textured', 'carded', 'painted', 'swaying', 'surfaced', 'mirrored', 'toon'] as const)
    .map((k) => (v[k] ? `-${k}` : ''))
    .join('');

/** Every build there is of the scene: each kind of group, on every rung, at the one sample a pixel all of it is drawn at. */
const KINDS: SceneVariant[] = [
  {},
  { patterned: true },
  { patterned: true, flowing: true },
  { patterned: true, textured: true },
  { patterned: true, carded: true },
  { surfaced: true },
];
const RUNGS: SceneVariant[] = [true, false].flatMap((cullLights) =>
  [true, false].flatMap((points) => [true, false].map((shadows) => ({ cullLights, points, shadows }))),
);
const all: [string, string][] = [
  ...RUNGS.flatMap((rung) =>
    KINDS.map((kind): [string, string] => [label({ ...rung, ...kind }), sceneSource({ ...rung, ...kind })]),
  ),
  ['game clear', clearSource(true)],
  ['game clear unshadowed', clearSource(false)],
  ['game sky', SKY_WGSL],
  ['game fog', FOG_WGSL],
  ['game fog x4', FOG_MSAA_WGSL],
  ['game bright', BRIGHT_WGSL],
  ['game composite', COMPOSITE_WGSL],
  ['particles draw', DRAW_WGSL],
  ['particles draw fogged', DRAW_OWN_WGSL],
  ['sprites draw', SPRITE_WGSL],
  ['sprites draw fogged', SPRITE_OWN_WGSL],
];

describe('the lines put into the renderer’s shaders', () => {
  it('find their places in every shader the renderer draws with, and there is none that finds no shader', () => {
    const splices = new Splices(matter(SHORE.scale));
    for (const [name, code] of all) expect(splices.through(code, name), name).not.toBe(code);
    expect(splices.missed).toEqual([]);
  });

  it('find them as well with the comments out of the shaders, as they are once the game is built, and make the same of them', () => {
    const splices = new Splices(matter(SHORE.scale));
    for (const [name, code] of all) {
      // no word of a comment may be looked for, by which the game did not start at all when built and was well while it was worked on
      const made = bare(splices.through(bare(code), name));
      expect(made, name).toBe(bare(splices.through(code, name)));
    }
    expect(splices.missed).toEqual([]);
  });

  it('leave no trial’s number in a shader, nor a thing said twice', () => {
    const splices = new Splices(matter(SHORE.scale));
    for (const [name, code] of all) {
      const made = splices.through(code, name);
      expect(made, name).not.toMatch(/NaN|undefined|\$\{/);
      const bound = [...made.matchAll(/@group\((\d)\) @binding\((\d+)\)/g)].map((m) => `${m[1]}.${m[2]}`);
      expect(new Set(bound).size, `${name} binds a place twice: ${bound.join(' ')}`).toBe(bound.length);
      const told = [...made.matchAll(/^(?:fn|struct) (\w+)/gm)].map((m) => m[1]);
      expect(new Set(told).size, `${name} says a thing twice`).toBe(told.length);
    }
  });

  it('leave a shader that is none of theirs as it was', () => {
    expect(new Splices(matter(SHORE.scale)).through(DEPTH_WGSL, 'shadow depth')).toBe(DEPTH_WGSL);
  });

  it('say by name which of them found no line, and in which shader', () => {
    const splices = new Splices(matter(SHORE.scale));
    const moved = SKY_WGSL.replace('  var colour: vec3f;\n', '  var colour = vec3f(0.0);\n');
    expect(moved).not.toBe(SKY_WGSL);
    expect(() => splices.through(moved, 'game sky')).toThrow(/the sky, in game sky: /);
  });

  it('are not two of one name', () => {
    const one = { name: 'one', on: /./, cut: (code: string) => code };
    expect(() => new Splices([one, one])).toThrow('one name');
  });
});

describe('what is said once and read in many places', () => {
  const splices = new Splices(matter(SHORE.scale));
  const made = new Map(all.map(([name, code]) => [name, splices.through(code, name)]));

  it('is one air: the sky, the haze, the smoke hazed by its own distance, the clouds and what lights the shade have the same words for it', () => {
    for (const name of ['game sky', 'game fog', 'game fog x4', 'particles draw fogged', 'sprites draw fogged'])
      expect(made.get(name), name).toContain(AIR);
    expect(SKY_BAKED_WGSL).toContain(AIR);
    expect(CLOUDS_WGSL).toContain(AIR);
    // a column of smoke is hazed as the hill beside it
    for (const name of ['game fog', 'particles draw fogged', 'sprites draw fogged'])
      expect(made.get(name), name).toContain(HAZE);
    // and the haze looks for no shadow, sixteen times a pixel, that nothing in it shows
    expect(made.get('game fog')).not.toContain('for (');
  });

  it('is one lot of clouds: what shades the land, the leaves and the water is under the cloud that is seen over it', () => {
    const says = (code: string, from: string, to: string) =>
      code.slice(code.indexOf(from), code.indexOf(to, code.indexOf(from)));
    const where = says(CLOUDS_WGSL, 'fn mtTold(', '\nfn mtCloud(');
    expect(where).toContain('mtBroad(');
    for (const [name, code] of made)
      if (/^game (scene|clear)/.test(name)) expect(says(code, 'fn mtTold(', '\nfn mtCloud('), name).toBe(where);
  });

  it('is one place to look for a shadow from, on the land, on what is made and on what grows', () => {
    for (const [name, code] of made)
      if (/^game scene .*-shadowed/.test(name)) {
        expect(code, name).toContain('shadows.sun * vec4f(shStand(');
        expect(code, name).toContain('sp.z - shLift()');
      }
    expect(LIT).toContain('sp.z - shLift()');
    // the renderer's own allowance is by how deep its map is, which here was a metre and more. The leaves have their own look, and three of it (`leaf-matter.ts`)
    for (const [name, code] of made) {
      const left = code.split('\n').filter((line) => line.includes('sp.z - shadows.sunParams.y'));
      expect(
        left.filter((line) => !line.includes('let shade =')),
        name,
      ).toEqual([]);
    }
  });

  it('has no lamp that asks for a shadow, since the words for one are out of every shader', () => {
    const { floods } = lampsOn(theIsland().pads, []);
    const lamps = new Lamps(floods, FIRES, [], {
      landAt: () => 0,
      heightAt: () => 0,
      distanceAt: () => Infinity,
      paleAt: () => 0,
    });
    const burning = FIRES.map((f) => ({ states: new Uint8Array(f.patches.length).fill(1), burning: f.patches.length }));
    const { x, y } = theIsland().pads[0];
    const seen = {
      eye: [x, y, 40] as [number, number, number],
      toward: [x + 1, y, 40] as [number, number, number],
      half: Math.PI,
    };
    expect(lamps.step(3, 1, seen, { x, y, z: 30, yaw: 0 }, burning, new Uint8Array(0))).toBeGreaterThan(1);
    for (const light of lamps.lights) expect(light.shadow ?? -1).toBeLessThan(0);
    for (const [name, code] of made) if (/^game scene/.test(name)) expect(code, name).not.toContain('p.shadow >= 0.0');
  });
});

describe('a line changed', () => {
  it('has to be there, and as often as it is said to be', () => {
    expect(swap('a b a', 'a', '$&c')).toBe('$&c b a');
    expect(() => swap('a', 'b', 'c')).toThrow('no line “b”');
    expect(swapAll('a b a', 'a', 'c', 2)).toBe('c b c');
    expect(() => swapAll('a b a', 'a', 'c', 1)).toThrow('2 times and not 1');
    expect(swapBetween('let a = 1; b', 'let a = ', ';', '2')).toBe('let a = 2; b');
    expect(() => swapBetween('let a = 1', 'let a = ', ';', '2')).toThrow('nothing from');
  });
});
