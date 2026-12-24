/** What the ground is under the rotor: told by the picture the land is painted by, on the island as it is and on a picture of one kind. */
import { describe, expect, it } from 'vitest';
import { nothingUnder } from '../src/dust';
import { PATCH } from '../src/fire';
import { KINDS } from '../src/ground-map';
import { crownsOver, hasBurnt, underfoot, wetted, type Ground } from '../src/underfoot';
import { WEATHERS } from '../src/weather';
import { FIRES } from '../src/arena';
import { Game } from '../src/game';

/** A picture four squares across a hundred metres, all of one kind, or of none of them, which is snow. */
const made = (kind: keyof typeof KINDS | 'snow') => {
  const kinds = new Uint8ClampedArray(4 * 4 * 4);
  if (kind !== 'snow') for (let k = 0; k < 16; k++) kinds[k * 4 + KINDS[kind]] = 255;
  return { kinds, across: 100 };
};
const dry: Ground = {
  heightAt: () => 20,
  levelAt: () => -Infinity,
  seaLevel: 0,
  crownAt: () => -Infinity,
  light: { sunDir: [0.6, 0, 0.8], dark: 0 },
  pads: [],
  patches: [],
  burnt: () => false,
};
const at = (kind: keyof typeof KINDS | 'snow', ground: Partial<Ground> = {}, x = 10, y = 10) => {
  const out = nothingUnder();
  underfoot(made(kind), { ...dry, ...ground })(x, y, out);
  return out;
};

describe('what goes up', () => {
  it('is all of it off sand and snow, much off earth, and little off grass and stone', () => {
    const [sand, snow, earth, green, stone] = (['sand', 'snow', 'earth', 'green', 'stone'] as const).map(
      (k) => at(k).dust,
    );
    expect(Math.min(sand, snow)).toBeGreaterThan(0.95);
    expect(earth).toBeGreaterThan(0.6);
    expect(earth).toBeLessThan(sand);
    expect(Math.max(green, stone)).toBeLessThan(0.25);
  });

  it('is of its own colour: snow white, and sand paler than earth, and both warm', () => {
    const [sand, snow, earth] = (['sand', 'snow', 'earth'] as const).map((k) => at(k).colour);
    expect(Math.min(...snow)).toBeGreaterThan(1);
    expect(sand[0]).toBeGreaterThan(earth[0]);
    for (const c of [sand, earth]) expect(c[0]).toBeGreaterThan(1.3 * c[2]);
  });

  it('is of what lies there: leaves under trees, straw in the open, and nothing on sand', () => {
    const [open, wood] = [false, true].map((trees) => at('green', { crownAt: () => (trees ? 30 : -Infinity) }));
    expect(wood.litter).toBeGreaterThan(open.litter);
    expect(open.litter).toBeGreaterThan(0);
    expect(at('sand').litter).toBe(0);
  });

  it('is darker close by the trees, where the ground is mould, and as pale as ever a little way off', () => {
    const by = (far: number) => at('earth', { crownAt: (x) => (x > 10 + far ? 30 : -Infinity) }).colour;
    expect(Math.max(...by(4))).toBeLessThan(0.7 * at('earth').colour[0]);
    expect(by(9)).toEqual(at('earth').colour);
  });
});

describe('the light it goes up into', () => {
  /** A tree 12 m high and 3 m round, 6 m from the place toward (x, y). */
  const tree =
    (x: number, y: number): Ground['crownAt'] =>
    (px, py) =>
      Math.hypot(px - 10 - x, py - 10 - y) < 3 ? 32 : -Infinity;

  it('is all of the sun’s in the open, and little where a tree stands between, though none is over the place', () => {
    expect(at('green').shade).toBe(1);
    expect(at('green', { crownAt: tree(6, 0) }).shade).toBeLessThan(0.45);
    // one on the other side of it throws its shade the other way
    expect(at('green', { crownAt: tree(-6, 0) }).shade).toBe(1);
  });

  it('is less yet under the trees, which shut out the sky as well', () => {
    const [behind, under] = [tree(6, 0), () => 32].map((crownAt) => at('green', { crownAt }).shade);
    expect(under).toBeLessThan(behind);
    expect(under).toBeGreaterThan(0.15);
  });

  it('goes by where the sun is, and is a hill’s shade too', () => {
    const over: Ground['crownAt'] = tree(6, 0);
    const from = (sunDir: [number, number, number]) => at('green', { crownAt: over, light: { sunDir, dark: 0 } }).shade;
    expect(from([-0.6, 0, 0.8])).toBe(1);
    expect(from([0.05, 0, 0.998])).toBe(1);
    const hill = (x: number) => (x > 20 ? 60 : 20);
    expect(at('green', { heightAt: hill }).shade).toBeLessThan(0.45);
    expect(at('green', { heightAt: (x) => hill(20 - x) }).shade).toBe(1);
  });

  it('is nearer to all of it by night, when there is no sun to be out of', () => {
    const crownAt = () => 32;
    const night = at('green', { crownAt, light: { sunDir: [0.6, 0, 0.8], dark: 1 } }).shade;
    expect(night).toBeGreaterThan(1.5 * at('green', { crownAt }).shade);
    expect(night).toBeLessThan(1);
  });
});

describe('the crowns, laid out once', () => {
  const game = new Game({});
  const crownAt = crownsOver(game.canopy);

  it('are over a place where a tree’s own are, as high as it stands, and over none far from any', () => {
    const { trees, stride, count } = game.canopy.trees;
    let least = Infinity;
    for (let t = 0; t < count; t += 37) {
      const [x, y] = [trees[t * stride + 1], trees[t * stride + 2]];
      least = Math.min(least, crownAt(x, y) - trees[t * stride + 3]);
    }
    expect(least).toBeGreaterThan(1);
    // over the sea there is nothing
    expect(crownAt(-1200, -1200)).toBe(-Infinity);
  });

  it('are much as the flight has them, over a wood and over open ground', () => {
    let [same, all] = [0, 0];
    for (const { x, y } of FIRES)
      for (let k = 0; k < 400; k++, all++) {
        const [px, py] = [x + (k % 20) * 5 - 50, y + Math.floor(k / 20) * 5 - 50];
        if (crownAt(px, py) > -Infinity === game.crown.heightAt(px, py) > -Infinity) same++;
      }
    expect(same / all).toBeGreaterThan(0.75);
  });
});

describe('where nothing does', () => {
  it('is a pad, which is swept', () => {
    const pads = [{ x: 10, y: 10, radius: 5 }];
    expect(at('earth', { pads })).toMatchObject({ dust: 0, litter: 0 });
    expect(at('earth', { pads }, 16, 10).dust).toBeGreaterThan(0);
  });

  it('is wet ground: the sand the sea has just left, and what is under water', () => {
    expect(at('sand', { heightAt: () => 0.2 }).dust).toBe(0);
    expect(at('sand', { heightAt: () => 0.6 }).dust).toBeLessThan(0.7);
    const under = at('sand', { heightAt: () => -2, levelAt: () => 0 });
    expect(under).toMatchObject({ dust: 0, litter: 0, z: -2, level: 0 });
  });
});

describe('where a fire has been', () => {
  const patches = [{ x: 10, y: 10, radius: 4 }];

  it('is ash, dark and grey, and not before it has', () => {
    const [green, ash] = [false, true].map((burnt) => at('green', { patches, burnt: () => burnt }));
    expect(green.dust).toBeLessThan(0.25);
    expect(ash.dust).toBeGreaterThan(0.6);
    expect(Math.max(...ash.colour)).toBeLessThan(0.25);
    expect(ash.litter).toBeGreaterThan(0);
  });

  it('is told of each patch by the fire it is of', () => {
    const fires = [
      { states: Uint8Array.of(PATCH.unburnt, PATCH.out) },
      { states: Uint8Array.of(PATCH.burning, PATCH.unburnt) },
    ];
    expect([0, 1, 2, 3, 4].map((k) => hasBurnt(fires, k))).toEqual([false, true, true, false, false]);
  });
});

it('is asked of the whole land, off the edges of the picture too, and always has an answer', () => {
  for (const x of [-1e4, -0.001, 0, 49.999, 100, 1e4]) expect(at('sand', {}, x, -x).dust).toBeGreaterThan(0.95);
});

describe('what goes up off ground that is wet', () => {
  const wet = (kind: keyof typeof KINDS, much: number, ground: Partial<Ground> = {}) => {
    const out = nothingUnder();
    wetted(underfoot(made(kind), { ...dry, ...ground }), { ...WEATHERS.clear, wet: much })(10, 10, out);
    return out;
  };

  it('is what goes up off dry ground while there is no rain', () => {
    expect(wet('sand', 0)).toEqual(at('sand'));
    expect(wet('green', 0)).toEqual(at('green'));
  });

  it('is no dust and no litter once it is wet through, but a little of the water on it, as grey as the day, and goes from the one to the other by degrees', () => {
    const through = wet('sand', 1);
    const wood = { crownAt: () => 30 };
    expect(wet('green', 0, wood).litter, 'leaves, under trees').toBeGreaterThan(0.2);
    expect(wet('green', 1, wood).litter).toBe(0);
    expect(through.dust).toBeLessThan(0.2);
    expect(through.colour[2]).toBeGreaterThan(through.colour[0]);
    let was = wet('sand', 0);
    for (let k = 1; k <= 20; k++) {
      const now = wet('sand', k / 20);
      expect(now.dust).toBeLessThan(was.dust);
      expect(was.dust - now.dust).toBeLessThan(0.06);
      was = now;
    }
  });

  it('is nothing off water, which has its own spray', () => {
    expect(wet('sand', 1, { levelAt: () => 22 }).dust).toBe(0);
  });
});
