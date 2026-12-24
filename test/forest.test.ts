/** The trees as drawn: which, where, how leaned, and how many. */
import { MATERIAL_STRIDE, PATTERN_STRIDE } from 'artshape-render/game/renderer';
import { beforeEach, describe, expect, it } from 'vitest';
import { TREE_KINDS, TREE_SHAPE } from '../src/arena';
import { HELICOPTER } from '../src/helicopter';
import { TREE_STRIDE } from '../src/island';
import { FLOODS } from '../src/lamps';
import { SHADE_ENDS, partFor, partsOf, shareAt } from '../src/trees/distances';
import { Forest, WIDE } from '../src/trees/forest';
import { LEAF, SHADOW, SINGE, SINGES, TOLD, WOOD_MARK } from '../src/trees/leaf-matter';
import type { Lamp } from '../src/trees/lit';
import { treeModels } from '../src/trees/models';
import { SKIRT, skirtsOf } from '../src/trees/skirts';
import { Stands } from '../src/trees/stands';
import { View } from '../src/view';
import { DT, islandSway, thickestWood } from './helpers';
import { island, movers, pose, scene, terrain } from './scene-drawn';

const { trees, treeCount } = island;
const models = treeModels(TREE_KINDS);
const newForest = () =>
  new Forest({ kinds: TREE_KINDS, trees, stride: TREE_STRIDE, count: treeCount, half: FLOODS.half });
const nameOf = (t: number) => TREE_KINDS[trees[t * TREE_STRIDE]];

/** What the renderer was handed of a group: as the forest hands it, and kept as the renderer keeps it. */
interface Handed {
  matrices: Float32Array;
  colours: Float32Array;
  count: number;
}
const SUN = [0.4, 0.3, Math.sqrt(1 - 0.25)];

/** A forest, looked at. */
class Seen {
  readonly view = new View();
  readonly handed = new Map<string, Handed>();
  moves = 0;
  constructor(readonly forest = newForest()) {
    this.forest.groups.forEach((_, k) =>
      this.handed.set(this.forest.names[k], { matrices: new Float32Array(), colours: new Float32Array(), count: 0 }),
    );
  }
  from(eye: number[], toward: number[], half = 0.7, lamps: Lamp[] = [], shadows = true): this {
    this.view.look({ eye, toward, half }, SUN);
    return this.again(lamps, shadows);
  }
  again(lamps: Lamp[] = [], shadows = true): this {
    const { forest, handed } = this;
    this.moves = 0;
    forest.upload(
      (k, matrices, count) => {
        this.moves++;
        expect(count * 16, forest.names[k]).toBeLessThanOrEqual(matrices.length);
        Object.assign(handed.get(forest.names[k])!, { matrices: matrices.slice(0, count * 16), count });
      },
      (k, colours) => (handed.get(forest.names[k])!.colours = colours.slice()),
      this.view,
      lamps,
      lamps.length,
      shadows,
    );
    return this;
  }
  /** Every placement drawn whose group's name is like `name`, by where its foot is. */
  drawn(name: RegExp): Map<string, { group: string; m: number[]; told: number; colour: number[] }> {
    const out = new Map<string, { group: string; m: number[]; told: number; colour: number[] }>();
    for (const [group, { matrices, colours, count }] of this.handed) {
      if (!name.test(group)) continue;
      for (let k = 0; k < count; k++) {
        const m = Array.from(matrices.subarray(k * 16, k * 16 + 16));
        const at = m.slice(12, 14).join();
        expect(out.has(at), `${group} has a tree another has`).toBe(false);
        const colour = Array.from(colours.subarray(k * MATERIAL_STRIDE, k * MATERIAL_STRIDE + 4));
        out.set(at, { group, m, told: colour[3], colour });
      }
    }
    return out;
  }
}
const at = (t: number) => [1, 2].map((k) => Math.fround(trees[t * TREE_STRIDE + k])).join();
const LEAVES = /leaves$/;
const WOOD = /(wood|sticks)$/;
const CAST = /shadow$/;

const wood = thickestWood();
const over = [wood.x - 60, wood.y - 40, island.ground.heightAt(wood.x, wood.y) + 40];
const seen = new Seen();
beforeEach(() => void seen.from(over, [wood.x, wood.y, over[2] - 40]));

describe('the trees', () => {
  it('move, after the helicopter, a group for each model at each detail, and are not among what stands still', () => {
    const { names, groups } = scene.forest!;
    expect(new Set(names).size).toBe(names.length);
    expect(scene.movers.slice(scene.treesAt, scene.treesAt + names.length)).toEqual(names);
    expect(movers.slice(scene.treesAt, scene.treesAt + names.length)).toEqual(groups);
    expect(scene.names.filter((name) => names.includes(name))).toEqual([]);
    expect(scene.pools).toHaveLength(movers.length);
    movers.forEach((g, k) => expect(g.matrices).toBe(scene.pools[k]));
    // nothing is handed over that there is nothing to draw of
    for (const g of groups) expect(g.mesh.indices.length).toBeGreaterThan(0);
  });

  it('are each one model of its kind, and a group has room for every tree of its model and no more', () => {
    const { forest } = seen;
    const rooms = new Map<string, number>();
    forest.groups.forEach((g, k) => {
      const model = models.find((m) => forest.names[k].startsWith(`${m.name} `))!;
      const room = g.matrices.length / 16;
      expect(rooms.get(model.name) ?? room, forest.names[k]).toBe(room);
      rooms.set(model.name, room);
      expect(g.materials).toHaveLength(room * MATERIAL_STRIDE);
      expect(g.patterns).toHaveLength(room * PATTERN_STRIDE);
    });
    TREE_KINDS.forEach((kind, index) => {
      let total = 0;
      for (let t = 0; t < treeCount; t++) if (trees[t * TREE_STRIDE] === index) total++;
      const room = models.filter((m) => m.kind === index).reduce((sum, m) => sum + (rooms.get(m.name) ?? 0), 0);
      expect(room, kind).toBe(total);
    });
  });

  it('say what they are to the shader, and cast by what only casts', () => {
    const { groups, names } = seen.forest;
    groups.forEach((g, k) => {
      const says = g.patterns!.subarray(0, PATTERN_STRIDE);
      expect(g.shadow, names[k]).toBe(CAST.test(names[k]));
      expect(!!g.card, names[k]).toBe(!WOOD.test(names[k]));
      if (WOOD.test(names[k])) expect(says[3]).toBe(WOOD_MARK);
      else
        expect([says[0], says[2], Math.floor(says[3])], names[k]).toEqual([0, 1, CAST.test(names[k]) ? SHADOW : LEAF]);
    });
  });

  it('are drawn once each, leaves and wood, wherever they may be on the screen, and nowhere else', () => {
    const leaves = seen.drawn(LEAVES);
    const sticks = seen.drawn(WOOD);
    let [drawn, bare] = [0, 0];
    for (let t = 0; t < treeCount; t++) {
      const [x, y, z, size] = [1, 2, 3, 5].map((k) => trees[t * TREE_STRIDE + k]);
      const { top, radius } = TREE_SHAPE[nameOf(t)];
      const middle = (top * size) / 2;
      // surely on it, and surely not
      if (seen.view.sees(x, y, z + middle, 0)) expect(leaves.has(at(t)), `tree ${t}`).toBe(true);
      if (!seen.view.sees(x, y, z + middle, (radius + top) * size + 3))
        expect(leaves.has(at(t)), `tree ${t}`).toBe(false);
      if (!leaves.has(at(t))) continue;
      drawn++;
      if (!sticks.has(at(t))) bare++;
      else expect(sticks.get(at(t))!.m).toEqual(leaves.get(at(t))!.m);
      if (nameOf(t) !== 'bush') expect(sticks.has(at(t)), `tree ${t}’s wood`).toBe(true);
    }
    expect(drawn).toBeGreaterThan(1000);
    expect(drawn).toBe(leaves.size);
    expect(bare).toBeLessThan(drawn / 2);
  });

  it('stand where the island put them, turned as it said, as tall as the game has them or a little less, with their feet in the ground', () => {
    const leaves = seen.drawn(LEAVES);
    for (let t = 0; t < treeCount; t++) {
      const [x, y, z, yaw, s] = [1, 2, 3, 4, 5].map((k) => trees[t * TREE_STRIDE + k]);
      expect(Math.abs(z - terrain.heightAt(x, y))).toBeLessThan(0.5);
      const m = leaves.get(at(t))?.m;
      if (!m) continue;
      expect(m[14]).toBeLessThan(z);
      expect(m[14]).toBeGreaterThan(z - 0.1);
      const wide = Math.hypot(m[0], m[1]);
      expect(m[0]).toBeCloseTo(Math.cos(yaw) * wide, 4);
      expect(m[1]).toBeCloseTo(Math.sin(yaw) * wide, 4);
      expect(wide / s).toBeGreaterThan(WIDE[0] - 1e-4);
      expect(wide / s).toBeLessThan(WIDE[1] + 1e-4);
      expect(m[10] / s).toBeGreaterThan(0.929);
      expect(m[10] / s).toBeLessThanOrEqual(1.00001);
    }
  });

  it('are drawn from the mesh with leaves enough for how far off each is, the nearest first', () => {
    const { eye } = { eye: over };
    for (const [group, { matrices, count }] of seen.handed) {
      if (!LEAVES.test(group)) continue;
      const model = models.find((m) => group.startsWith(`${m.name} `))!;
      const parts = partsOf(model.least);
      const names = ['leaves', 'half its leaves', 'some leaves', 'few leaves', 'fewest leaves'];
      let last = 0;
      for (let k = 0; k < count; k++) {
        const m = matrices.subarray(k * 16, k * 16 + 16);
        const far = Math.hypot(...[0, 1, 2].map((q) => m[12 + q] + m[8 + q] * model.middle - eye[q]));
        const share = shareAt(far, model.least);
        const mine = names.indexOf(group.slice(model.name.length + 1));
        expect(parts[mine], `${group} at ${far} m`).toBeGreaterThanOrEqual(share - 1e-9);
        // and not from one with a great many it does not want, but for a hair's breadth either side of where it is changed
        const nearer = partFor(shareAt(far * 0.998, model.least), parts);
        expect([partFor(share, parts), nearer], `${group} at ${far} m`).toContain(mine);
        expect(far).toBeGreaterThan(last - 41);
        last = far;
      }
    }
  });

  it('cast while any of their shadow may be in the picture, though they stand out of it, and none where there are none to cast', () => {
    const shades = seen.drawn(CAST);
    expect(shades.size).toBeGreaterThan(200);
    const leaves = seen.drawn(LEAVES);
    let behind = 0;
    for (const where of shades.keys()) if (!leaves.has(where)) behind++;
    expect(behind).toBeGreaterThan(0);
    for (const [where, { m }] of leaves) {
      const far = Math.hypot(m[12] - over[0], m[13] - over[1], m[14] - over[2]);
      if (far < SHADE_ENDS - 20) expect(shades.has(where)).toBe(true);
    }
    seen.again([], false);
    expect(seen.drawn(CAST).size).toBe(0);
    expect(seen.drawn(LEAVES).size).toBe(leaves.size);
  });

  it('are each their own colour, none of it brighter than paint can be, and as light as the island says', () => {
    const byKind = new Map<string, number[]>();
    for (const [where, { colour }] of seen.drawn(LEAVES)) {
      const t = placeOf.get(where)!;
      for (const c of colour.slice(0, 3).map((v) => Math.floor(v) / TOLD.colour)) {
        expect(c).toBeGreaterThan(0.01);
        expect(c).toBeLessThan(0.5);
      }
      const list = byKind.get(nameOf(t)) ?? [];
      list.push((colour[0] + colour[1] + colour[2]) / TOLD.colour);
      byKind.set(nameOf(t), list);
    }
    expect(byKind.size).toBeGreaterThan(3);
    for (const [kind, light] of byKind)
      if (light.length > 50) expect(Math.max(...light) / Math.min(...light), kind).toBeGreaterThan(1.3);
  });

  it('are not written again while nothing has moved, and make no new arrays when they are', () => {
    seen.again();
    expect(seen.moves).toBe(0);
    const pools = seen.forest.groups.map((g) => g.matrices);
    const kept = new Set<Float32Array>();
    const look = () =>
      seen.forest.upload(
        (_, m) => void kept.add(m),
        (_, c) => void kept.add(c),
        seen.view,
        [],
        0,
      );
    for (let k = 0; k < 40; k++) {
      seen.view.look({ eye: over, toward: [wood.x + Math.cos(k) * 90, wood.y + Math.sin(k) * 90, 0], half: 0.7 }, SUN);
      look();
    }
    const after = kept.size;
    for (let k = 0; k < 40; k++) {
      seen.view.look({ eye: over, toward: [wood.x + Math.cos(k) * 90, wood.y + Math.sin(k) * 90, 0], half: 0.7 }, SUN);
      look();
    }
    // the same views again are handed over in the same arrays
    expect(kept.size).toBe(after);
    seen.forest.groups.forEach((g, k) => expect(g.matrices).toBe(pools[k]));
  });

  it('are drawn nowhere while hidden, and as they were when they are not', () => {
    const [where, was] = [...seen.drawn(LEAVES)][3];
    const t = placeOf.get(where)!;
    seen.forest.hide(t, true);
    seen.again();
    for (const name of [LEAVES, WOOD, CAST]) expect(seen.drawn(name).has(where)).toBe(false);
    seen.forest.hide(t, false);
    seen.again();
    expect(seen.drawn(LEAVES).get(where)).toEqual(was);
  });
});

/** Each tree by where it stands, as it is found among those drawn. */
const placeOf = new Map(Array.from({ length: treeCount }, (_, t) => [at(t), t] as const));

describe('the trees by night', () => {
  const lamp = (x: number, y: number, z: number, more: Partial<Lamp> = {}): Lamp => ({
    position: [x, y, z],
    radius: 60,
    intensity: 20,
    ...more,
  });
  it('are told the lamps that light them, and by day of none', () => {
    for (const { told } of seen.drawn(LEAVES).values()) expect(told).toBe(0);
    const z = island.ground.heightAt(wood.x, wood.y) + 8;
    seen.again([lamp(-9000, 0, 0), lamp(wood.x, wood.y, z)]);
    let lit = 0;
    for (const { m, told } of seen.drawn(LEAVES).values()) {
      const far = Math.hypot(m[12] - wood.x, m[13] - wood.y);
      expect([0, 2]).toContain(told);
      if (told) lit++;
      if (far < 25) expect(told).toBe(2);
      if (far > 90) expect(told).toBe(0);
    }
    expect(lit).toBeGreaterThan(20);
    // and are forgotten when it goes out
    seen.again();
    for (const { told } of seen.drawn(LEAVES).values()) expect(told).toBe(0);
  });
});

describe('the trees in the downwash', () => {
  const source = {
    x: wood.x,
    y: wood.y,
    z: island.ground.heightAt(wood.x, wood.y) + 4,
    rotorSpeed: HELICOPTER.rotorFull,
    thrust: 1,
  };

  it('lean from their feet, leaves, wood and shadow alike, as the sway says, every other where it stood, and stand up again to the bit', () => {
    const parts = [LEAVES, WOOD, CAST];
    const were = parts.map((name) => seen.drawn(name));
    const sway = islandSway();
    let time = 0;
    for (let f = 0; f < 120; f++) sway.step(DT, source, (time += DT));
    expect(sway.count).toBeGreaterThan(20);
    seen.forest.bow(sway);
    seen.again();
    const moving = new Map<string, number>();
    for (let k = 0; k < sway.count; k++) moving.set(at(sway.tree[k]), k);
    let leaned = 0;
    parts.forEach((name, p) => {
      for (const [where, { m }] of seen.drawn(name)) {
        const was = were[p].get(where)?.m;
        const k = moving.get(where);
        if (!was) continue;
        if (k === undefined) {
          expect(m).toEqual(was);
          continue;
        }
        leaned++;
        // the foot, and the axes across the ground, are where they were
        for (const o of [0, 1, 2, 3, 4, 5, 6, 7, 11, 12, 13, 14, 15]) expect(m[o], `${where}, ${o}`).toBe(was[o]);
        // the up axis tipped by the lean and shortened by the press, so the top moves and the foot does not
        expect(m[8]).toBeCloseTo(sway.leanX[k] * was[10], 5);
        expect(m[9]).toBeCloseTo(sway.leanY[k] * was[10], 5);
        expect(m[10]).toBeCloseTo(was[10] * (1 - sway.squash[k]), 5);
      }
    });
    expect(leaned).toBeGreaterThan(60);
    // flown away and out of reach, until the last of them is still and let go
    const away = { ...source, z: HELICOPTER.ceiling };
    for (let f = 0; f < 600 && sway.count > 0; f++) sway.step(DT, away, (time += DT));
    expect(sway.count).toBe(0);
    seen.forest.bow(sway);
    seen.again();
    parts.forEach((name, p) => {
      const now = seen.drawn(name);
      for (const [where, { m }] of were[p]) expect(now.get(where)?.m, where).toEqual(m);
    });
    // and nothing is written after
    seen.forest.bow(sway);
    seen.again();
    expect(seen.moves).toBe(0);
  });

  it('say how fast they lean, beside their colour and never in it, and that they stand still when they do', () => {
    const colourOf = (told: number[]) => told.slice(0, 3).map(Math.floor);
    const goingOf = (told: number[]) => told.slice(0, 3).map((v) => (v - Math.floor(v) - 0.5) * 2 * TOLD.fastest);
    const still = seen.drawn(LEAVES);
    for (const { colour } of still.values()) expect(goingOf(colour)).toEqual([0, 0, 0]);
    const sway = islandSway();
    let time = 0;
    for (let f = 0; f < 20; f++) sway.step(DT, source, (time += DT));
    seen.forest.bow(sway);
    const leaned = seen.again().drawn(LEAVES);
    let [checked, fastest] = [0, 0];
    for (let k = 0; k < sway.count; k++) {
      const where = at(sway.tree[k]);
      const [now, was] = [leaned.get(where), still.get(where)];
      if (!now || !was) continue;
      expect(colourOf(now.colour)).toEqual(colourOf(was.colour));
      // so many metres a second for each metre up it: what the sway has, by how large the tree is
      const rate = [sway.leanXRate[k], sway.leanYRate[k], -sway.squashRate[k]];
      goingOf(now.colour).forEach((v, c) => expect(v).toBeCloseTo(rate[c] * was.m[10], 2));
      fastest = Math.max(fastest, Math.hypot(rate[0], rate[1]) * was.m[10]);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
    expect(fastest).toBeGreaterThan(0.3);
    expect(fastest).toBeLessThan(TOLD.fastest * 0.9);
  });

  it('are leaned by the scene, which is handed the sway, and by nothing else it writes', () => {
    const { forest } = scene;
    const handed = () => {
      let n = 0;
      forest!.upload(
        () => n++,
        () => {},
        seen.view,
        [],
        0,
      );
      return n;
    };
    scene.write(pose());
    handed();
    scene.write(pose({ x: 40 }));
    expect(handed()).toBe(0);
    const sway = islandSway();
    for (let f = 1; f <= 30; f++) sway.step(DT, source, f * DT);
    scene.write(pose(), sway);
    expect(handed()).toBeGreaterThan(0);
  });
});

describe('the shrubs at the feet of a wood’s edge', () => {
  const standing = { trees, stride: TREE_STRIDE, count: treeCount, low: TREE_KINDS.indexOf('bush') };
  const skirts = { land: island, bare: [], shapes: TREE_SHAPE };
  const { first, at: shrubs } = skirtsOf(new Stands(standing), standing, TREE_KINDS, skirts);
  // a tree that has some, with its neighbours in the wood and the rest of the island’s beside it
  const t = first.findIndex((k, n) => first[n + 1] - k > 1);
  const [x, y] = [1, 2].map((k) => trees[t * TREE_STRIDE + k]);
  const own = Array.from({ length: first[t + 1] - first[t] }, (_, k) => {
    const o = (first[t] + k) * SKIRT.stride;
    return [shrubs[o], shrubs[o + 1]].join();
  });
  const skirted = new Seen(
    new Forest({ kinds: TREE_KINDS, ...standing, half: FLOODS.half, skirts, patches: [{ x, y }] }),
  );
  const z = island.ground.heightAt(x, y);
  const look = (off: number) => skirted.from([x - off, y, z + 12], [x, y, z + 1], 1.2);

  it('are drawn with the trees, which stand as they did without them, and not from so far off that they are lost under them', () => {
    look(40);
    const bare = new Seen().from([x - 40, y, z + 12], [x, y, z + 1], 1.2).drawn(WOOD);
    expect(bare.size).toBeGreaterThan(5);
    for (const [where, { m }] of skirted.drawn(WOOD)) expect(m).toEqual(bare.get(where)?.m);
    for (const where of own) expect(skirted.drawn(LEAVES).get(where)?.group).toMatch(/^bush/);
    for (const where of own) expect(skirted.drawn(CAST).has(where)).toBe(true);
    look(SKIRT.seen + 20);
    expect(skirted.drawn(LEAVES).has(at(t))).toBe(true);
    for (const where of own) expect(skirted.drawn(LEAVES).has(where)).toBe(false);
  });

  it('do as their tree does: bow with it and say so, are singed with it, and are gone with it', () => {
    look(40);
    const sway = islandSway();
    const source = { x: x - 5, y: y - 4, z: z + 6, rotorSpeed: HELICOPTER.rotorFull, thrust: 1 };
    for (let f = 1; f <= 40; f++) sway.step(DT, source, f * DT);
    const k = Array.from(sway.tree.subarray(0, sway.count)).indexOf(t);
    expect(k).toBeGreaterThanOrEqual(0);
    skirted.forest.bow(sway);
    skirted.forest.burn(0, true);
    let leaves = skirted.again().drawn(LEAVES);
    for (const where of own) {
      const { m, told, colour } = leaves.get(where)!;
      expect(Math.abs(m[8])).toBeGreaterThan(0.01);
      expect(m[8] / m[10]).toBeCloseTo(sway.leanX[k] / (1 - sway.squash[k]), 4);
      expect(m[9] / m[10]).toBeCloseTo(sway.leanY[k] / (1 - sway.squash[k]), 4);
      expect(told).toBe(SINGE * SINGES);
      expect(colour[0] % 1).not.toBe(0.5);
    }
    skirted.forest.hide(t, true);
    leaves = skirted.again().drawn(LEAVES);
    for (const where of [at(t), ...own]) expect(leaves.has(where)).toBe(false);
    skirted.forest.hide(t, false);
    skirted.forest.burn(0, false);
    skirted.forest.bow(islandSway());
    leaves = skirted.again().drawn(LEAVES);
    for (const where of own) {
      const { m, told, colour } = leaves.get(where)!;
      expect([m[8], m[9], told, colour[0] % 1]).toEqual([0, 0, 0, 0.5]);
    }
  });
});
