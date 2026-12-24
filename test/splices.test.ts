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
import { COAT_ROUGHNESS, packSurface } from 'artshape-render/game/surface';
import { describe, expect, it } from 'vitest';
import { bare } from '../scripts/bare-shaders';
import { SHORE } from '../src/clear-water';
import { FIRES, theIsland } from '../src/arena';
import { BLADES } from '../src/cover-grass-pass';
import { THINGS } from '../src/cover-things-pass';
import { CLOUDS_WGSL } from '../src/cloud-bank';
import { LIT } from '../src/cover-light';
import { Lamps, lampsOn } from '../src/lamps';
import { HELICOPTER_GROUPS } from '../src/heli-draw';
import { LACQUER } from '../src/heli-paint';
import { inWeather, matter } from '../src/matter';
import { AIR, HAZE } from '../src/matter/air';
import { SKY_BAKED_WGSL } from '../src/sky-bake';
import { Splices, swap, swapAll, swapBetween } from '../src/splices';
import { groups, movers, scene } from './scene-drawn';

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

describe('the lines a shader has only in weather', () => {
  /** With what is grown and lies on the ground, and the clouds, which are ours from the first word and have none but these. */
  const every: [string, string][] = [
    ...all,
    ...[...THINGS, BLADES].map(({ label, code }): [string, string] => [label, code]),
    ['clouds', CLOUDS_WGSL],
  ];
  const builds = () => [new Splices(matter(SHORE.scale)), new Splices(inWeather(SHORE.scale))] as const;

  it('find their places after all the others, with the comments out of the shaders as well, and there is none that finds no shader', () => {
    const [, wet] = builds();
    for (const [name, code] of every)
      expect(bare(wet.through(bare(code), name)), name).toBe(bare(wet.through(code, name)));
    expect(wet.missed).toEqual([]);
  });

  it('are in what is wetted, blown or hazed, and in nothing else: not in the sky, the film nor the glow, and in no shader of a clear day', () => {
    const [dry, wet] = builds();
    const read = 'ours.weather.';
    for (const [name, code] of every) {
      const [fair, foul] = [dry, wet].map((s) => s.through(code, name));
      expect(fair, name).not.toContain(read);
      const none = /^game (?:sky|bright|composite)$|^(?:particles|sprites) draw$|-flowing/.test(name);
      if (none) expect(foul, name).toBe(fair);
      else expect(foul, name).toContain(read);
      // whatever has a face to it is wetted, bark as well as leaves: it was enough that a tree gave to the wind, and its trunk stood dry in the rain
      if (!none && /^(?:game scene|cover)/.test(name)) expect(foul, name).toContain('ours.weather.y');
    }
  });

  it('leave the helicopter dry, whatever of it and wherever it is, and wet all else: it is told by its lacquer, which nothing else has', () => {
    // told by the shape of it, a parcel lifted off a pad had a ruled line sliding over it, the pad under its tail a dry square, and its tail on a hillside a wet one
    const [, wet] = builds();
    const code = wet.through(sceneSource({ surfaced: true }), label({ surfaced: true }));
    const [, its, by] = /\n {2}if \(abs\(sf\.coatRough - ([\d.]+)\) > ([\d.]+)\) \{\n {4}let wx = wxOn\(/
      .exec(code)!
      .map(Number);
    expect(its).toBe(LACQUER);
    for (const [k, { surface }] of movers.entries())
      if (surface)
        expect(Math.abs(packSurface(new Float32Array(16), surface)[2] - its) > by, scene.movers[k]).toBe(
          k >= HELICOPTER_GROUPS,
        );
    for (const [k, { surface }] of groups.entries())
      if (surface)
        expect(Math.abs((surface.coatRoughness ?? COAT_ROUGHNESS) - its), scene.names[k]).toBeGreaterThan(by);
    // all of it is made so, and nothing that is plain is of it
    for (let k = 0; k < HELICOPTER_GROUPS; k++) expect(movers[k].surface, scene.movers[k]).toBeDefined();
    expect(wet.through(sceneSource({}), label({}))).toContain('\n  {\n    let wx = wxOn(');
  });

  it('come and go with the weather by degrees, with nothing that is cut off before it is come to nothing', () => {
    const [, wet] = builds();
    const land = wet.through(
      sceneSource({ patterned: true, textured: true }),
      label({ patterned: true, textured: true }),
    );
    // the sky in the wet land came on at one frame, as its roughness went under a limit
    expect(land).toMatch(/ {2}if \(mirrors > 0\.0\) \{/);
    // the cloud: none of it at nought, all of it at one, and more of it at every step between, wherever it hangs high or low
    const deck = wet.through(CLOUDS_WGSL, 'clouds');
    const line = (name: string) => new RegExp(`let ${name} = ([^;]+);`).exec(deck)![1];
    const smoothstep = (a: number, b: number, v: number) => {
      const s = Math.min(1, Math.max(0, (v - a) / (b - a)));
      return s * s * (3 - 2 * s);
    };
    const sum = (text: string, names: string[]) =>
      // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the sum is the shader's own, and a copy of it here would be another
      new Function(...names, `return ${text.replace(/ours\.weather\.w/g, 'w')};`) as (...v: unknown[]) => number;
    const [come, shut] = [sum(line('come'), ['w']), sum(line('shut'), ['come', 'hangs', 'smoothstep'])];
    for (let hangs = 0; hangs <= 1; hangs += 0.05) {
      const at = (w: number) => shut(come(w), hangs, smoothstep);
      expect(at(0), `${hangs}`).toBe(0);
      expect(at(1), `${hangs}`).toBe(1);
      for (let w = 0.01; w <= 1; w += 0.01) {
        expect(at(w)).toBeGreaterThanOrEqual(at(w - 0.01));
        expect(at(w) - at(w - 0.01)).toBeLessThan(0.08);
      }
    }
  });

  it('have no sun in them that is behind the cloud: not in the sea, nor in a pool, a wet pad or wet ground', () => {
    const [, wet] = builds();
    const LEFT = 'ours.struck.x';
    for (const name of ['game clear', 'game clear unshadowed']) {
      const code = wet.through(clearSource(name === 'game clear'), name);
      expect(code, name).toContain(`lobe = lobe * clouded * ${LEFT};`);
      // the water's own colour goes grey, and how far each colour gets through it is no other for that: the shallows were brown
      expect(code, name).toMatch(/let deep = wxBody\(body\) \*/);
      expect(code.match(/wxBody\(/g), name).toHaveLength(2);
    }
    for (const v of [{}, { surfaced: true }, { patterned: true, textured: true }]) {
      const code = wet.through(sceneSource(v), label(v));
      const made = [...code.matchAll(/sunSpec = [^;]+;/g)].map((m) => m[0]).filter((l) => l.includes('ggx('));
      expect(made.length, label(v)).toBeGreaterThan(0);
      for (const l of made) expect(l, label(v)).toContain(LEFT);
    }
  });

  it('give a pool no more than the sky it mirrors, looked at along the pad: from an approach they were white paint, and hid what is painted on it', () => {
    const [, wet] = builds();
    for (const v of [{}, { surfaced: true }]) {
      const code = wet.through(sceneSource(v), label(v));
      const more = /ours\.weather\.y\) \* \(([^;]+)\);\n/.exec(code)![1];
      const smoothstep = (a: number, b: number, x: number) => {
        const s = Math.min(1, Math.max(0, (x - a) / (b - a)));
        return s * s * (3 - 2 * s);
      };
      // eslint-disable-next-line @typescript-eslint/no-implied-eval -- as the cloud's is, the shader's own sum
      const times = new Function('pool', 'ndv', 'smoothstep', `return ${more};`) as (...of: unknown[]) => number;
      for (let ndv = 0; ndv <= 1; ndv += 0.02) {
        const mirrored = 0.02 + 0.98 * (1 - ndv) ** 5;
        expect(times(0, ndv, smoothstep)).toBe(1);
        expect(mirrored * times(1, ndv, smoothstep), `${ndv}`).toBeLessThan(Math.max(1.001 * mirrored, 0.6));
      }
      expect(times(1, 0.6, smoothstep), 'and from over it, no dark stain').toBeGreaterThan(1.8);
    }
  });

  it('darken a stone and dead wood as they do the ground they lie on, and not as they do a leaf', () => {
    const [, wet] = builds();
    const by = (name: string) => {
      const code = wet.through(every.find(([n]) => n === name)![1], name);
      return +/let f0 = own \* \(1\.0 - ([\d.]+) \* ours\.weather\.y/.exec(code)![1];
    };
    expect(by('cover solids')).toBeGreaterThan(0.39);
    expect(by('cover cards')).toBeLessThan(0.3);
    expect(by('cover grass')).toBeLessThan(0.3);
  });

  it('wet nothing that lies under the sea: its floor had pools on it, and the sun in them, and the stones on it went dark', () => {
    const [, wet] = builds();
    for (const v of [{}, { surfaced: true }, { patterned: true, textured: true }])
      expect(wet.through(sceneSource(v), label(v)), label(v)).toContain(
        'let wet = ours.weather.y * smoothstep(-1.0, 0.0, w.z);',
      );
    const stones = wet.through(every.find(([n]) => n === 'cover solids')![1], 'cover solids');
    expect(stones).toMatch(
      /let f0 = own \* \(1\.0 - [\d.]+ \* ours\.weather\.y \* smoothstep\(-1\.0, 0\.0, world\.z\)\);/,
    );
  });

  it('draw no rings of the drops on the lower rungs, on the land, on things or on the water', () => {
    const [, wet] = builds();
    const names = ['game scene culled-points-shadowed', 'game scene culled-points-shadowed-surfaced', 'game scene culled-points-shadowed-patterned-textured', 'game clear']; // prettier-ignore
    for (const name of names) {
      const lines = wet.through(all.find(([n]) => n === name)![1], name).split('\n');
      const drawn = lines.flatMap((l, k) => (/wxRings\(/.test(l) && !l.startsWith('fn ') ? [k] : []));
      expect(drawn, name).toHaveLength(1);
      expect(`${lines[drawn[0] - 1]}${lines[drawn[0]]}`, name).toContain('ours.ripples > 0.5');
    }
  });

  it('darken the very colour a thing is seen by, painted or not: by what it shines with alone, a wet pad was as pale as a dry one', () => {
    const splices = new Splices(inWeather(SHORE.scale));
    const seen = (v: SceneVariant, colour: string) => {
      const code = splices.through(sceneSource(v), label(v));
      const wetted = code.indexOf(`${colour} *= wx.left;`);
      expect(wetted, label(v)).toBeGreaterThan(0);
      // the sun's light and the sky's are both of what is left of it, so neither is worked out before
      const lit = [...code.matchAll(new RegExp(`${colour} \\* (?:DIFFUSE|mtRound|select\\(sfRound)`, 'g'))].map(
        (m) => m.index,
      );
      expect(lit.length, label(v)).toBeGreaterThanOrEqual(3);
      for (const at of lit) expect(at).toBeGreaterThan(wetted);
    };
    seen({}, 'f0');
    seen({ surfaced: true }, 'sfMatte');
  });

  it('say nothing twice, bind nothing twice and leave no trial’s number', () => {
    const [, wet] = builds();
    for (const [name, code] of every) {
      const made = wet.through(code, name);
      expect(made, name).not.toMatch(/NaN|undefined|\$\{/);
      const told = [...made.matchAll(/^(?:fn|struct) (\w+)/gm)].map((m) => m[1]);
      expect(new Set(told).size, `${name} says a thing twice`).toBe(told.length);
    }
  });

  /** A pace that goes by the weather, whichever way round it is written. */
  const PACED =
    /(?:ours\.time|frame\.spare0|\brun|\bt) \* [^;,]*(?:weather|storm)|(?:weather\.\w|\bstorm)(?:[^;,]*\))? \* (?:ours\.time|frame\.spare0|run)\b/;
  it('go by the time at no pace that the weather changes, or all the time there has been would be changed by it at once', () => {
    for (const fault of [
      'let blown = vec2f(20.0, 10.5) * (1.0 + 1.5 * ours.weather.z) * ours.time;',
      'let blown = vec2f(20.0, 10.5) * (1.0 + ours.weather.z * 1.5) * ours.time;',
      'let blown = vec2f(20.0, 10.5) * ours.time * (1.0 + ours.weather.z);',
      'let q = p - wind * storm * run;',
    ])
      expect(fault).toMatch(PACED);
    const [dry, wet] = builds();
    for (const [name, code] of every) {
      const had = new Set(dry.through(code, name).split('\n'));
      const added = wet
        .through(code, name)
        .split('\n')
        .filter((line) => !had.has(line));
      for (const line of added) expect(line, name).not.toMatch(PACED);
    }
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
