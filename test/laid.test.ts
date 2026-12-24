/** What lies on things: the picture of stains, the ground that burns, and who has a place in the list of what comes and goes. */
import { describe, expect, it } from 'vitest';
import { sceneSource } from 'artshape-render/game/shaders';
import { FIRES, LEVELS, RESCUE_SPOTS } from '../src/arena';
import { PATCH } from '../src/fire';
import { AFLOAT, BURN, Laid, MARK_FLOATS, PLACES, burntGround, lying, marksOf } from '../src/props/laid';
import { FRAME, LAID_WGSL } from '../src/props/laid-pass';
import { CLEAN, STAIN, stain, stainImage } from '../src/props/stains';
import { Maker } from '../src/props/maker';
import { stoodOn } from '../src/props/parcels';
import { Scene } from '../src/scene';
import { worked } from './worked';
import { deliveries, ground, island, nothing, pose } from './scene-drawn';

const SIDE = 512;
/** The picture as it is painted, a number a colour for each place on it. */
const painted = (() => {
  let data = new Uint8ClampedArray(0);
  stainImage(
    {
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: (image: ImageData) => (data = image.data),
    } as unknown as OffscreenCanvasRenderingContext2D,
    SIDE,
  );
  return data;
})();
const lets = (x: number, y: number) => painted[(y * SIDE + x) * 4 + 1] / CLEAN;

describe('the picture of stains', () => {
  const whole = Object.entries(STAIN).filter(([, [, , wide]]) => wide < 1);

  it('has nothing at the edge of any stain that is laid by itself, so that none is seen for the square it is laid in', () => {
    for (const [name, [u, v, wide, tall]] of whole) {
      const [x0, y0, x1, y1] = [u, v, u + wide, v + tall].map((k) => k * SIDE);
      for (let x = x0; x < x1; x++)
        for (const y of [y0 + 1, y1 - 2]) expect(lets(x, y), `${name} ${x}, ${y}`).toBeGreaterThan(0.97);
      for (let y = y0; y < y1; y++)
        for (const x of [x0 + 1, x1 - 2]) expect(lets(x, y), `${name} ${x}, ${y}`).toBeGreaterThan(0.97);
    }
  });

  it('darkens somewhere in each of them, and goes from dark to clean by degrees and not in dots', () => {
    for (const [name, [u, v, wide, tall]] of whole) {
      let [least, jumps, n] = [1, 0, 0];
      for (let y = v * SIDE + 1; y < (v + tall) * SIDE; y++)
        for (let x = u * SIDE + 1; x < (u + wide) * SIDE; x++) {
          const at = lets(x, y);
          least = Math.min(least, at);
          // a dot is unlike what is on every side of it, where a scratch is like what it runs on into
          const round = [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
          ].map(([i, j]) => at - lets(Math.min(SIDE - 1, x + i), Math.min(SIDE - 1, y + j)));
          if (round.every((d) => d > 0.1) || round.every((d) => d < -0.1)) jumps++;
          n++;
        }
      expect(least, name).toBeLessThan(0.55);
      expect(jumps / n, name).toBeLessThan(0.002);
    }
  });

  it('is brown where it is oil: it lets back more of the red than of the blue', () => {
    const [u, v, wide, tall] = STAIN.oil;
    let [red, blue] = [0, 0];
    for (let y = v * SIDE; y < (v + tall) * SIDE; y++)
      for (let x = u * SIDE; x < (u + wide) * SIDE; x++) {
        red += painted[(y * SIDE + x) * 4];
        blue += painted[(y * SIDE + x) * 4 + 2];
      }
    expect(red).toBeGreaterThan(blue * 1.02);
  });
});

describe('what is laid down', () => {
  it('has a place for each name, the same whoever asks, after the one for what is always there', () => {
    const laid = new Laid();
    expect(laid.shows[0]).toBe(1);
    const a = laid.place('a');
    expect(a).toBeGreaterThan(0);
    expect(laid.place('b')).not.toBe(a);
    expect(laid.place('a')).toBe(a);
    for (let k = 0; k < PLACES - 3; k++) laid.place(`more ${k}`);
    expect(() => laid.place('one too many')).toThrow(/one too many/);
  });

  it('says it has moved when what shows is another, and not otherwise', () => {
    const laid = new Laid();
    laid.moved = false;
    laid.show(3, 0);
    expect(laid.moved).toBe(false);
    laid.show(3, 0.5);
    expect(laid.moved).toBe(true);
  });

  it('is told by how strong each stain is and whose', () => {
    const m = new Maker();
    stain(m, 'oil', [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], { coat: lying(0.4, 7) });
    const { corners, indices } = marksOf(m);
    expect(corners).toHaveLength(4 * MARK_FLOATS);
    expect(indices).toHaveLength(6);
    for (let v = 0; v < 4; v++) {
      expect(corners[v * MARK_FLOATS + 5]).toBeCloseTo(0.4);
      expect(corners[v * MARK_FLOATS + 6]).toBe(7);
    }
  });

  it('is drawn by what the renderer tells of a frame, in the renderer’s own order', () => {
    const theirs = sceneSource().replace(/\/\/[^\n]*\n/g, '\n');
    const from = theirs.indexOf('struct Frame {');
    const said = theirs.slice(from, theirs.indexOf('};', from)).replace(/\s+/g, ' ');
    expect(said.startsWith(`struct Frame { ${FRAME.join(', ')}`)).toBe(true);
    for (const name of ['envSpecular', 'cardImages', 'cardSampler']) {
      const line = new RegExp(`@group\\(0\\) @binding\\(\\d+\\) var ${name}: [^;]+;`);
      expect(sceneSource({ carded: true })).toContain(line.exec(LAID_WGSL)![0]);
    }
  });
});

describe('the ground under fires', () => {
  const patches = FIRES.flatMap((f) => f.patches);
  const places = patches.map((_, k) => k + 1);
  const burnt = burntGround(patches, places, island.terrain);
  const { positions, indices, say, whose } = burnt;
  /** How much of a say any patch has at a corner, 0 to 1. */
  const most = (v: number) => Math.max(...[0, 1, 2, 3].map((k) => say[v * 4 + k])) / 255;

  it('lies on the very triangles of the land that are drawn, a hair over them', () => {
    for (let t = 0; t < indices.length; t += 3) {
      const at = [0, 1, 2].map(
        (c) =>
          (positions[indices[t] * 3 + c] + positions[indices[t + 1] * 3 + c] + positions[indices[t + 2] * 3 + c]) / 3,
      );
      expect(at[2] - island.terrain.heightAt(at[0], at[1])).toBeCloseTo(BURN.over, 2);
    }
  });

  it('is one sheet, no place in it twice, so that where patches meet it is no blacker', () => {
    const seen = new Set<string>();
    for (let t = 0; t < indices.length; t += 3) {
      const key = [0, 1, 2]
        .map((c) => [0, 1, 2].reduce((n, k) => n + positions[indices[t + k] * 3 + c], 0).toFixed(2))
        .join(' ');
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  it('is burnt in the middle of every patch and between two that touch, and not two patches off', () => {
    const near = (x: number, y: number) => {
      let [best, at] = [Infinity, -1];
      for (let v = 0; v < positions.length / 3; v++) {
        const d = Math.hypot(positions[v * 3] - x, positions[v * 3 + 1] - y);
        if (d < best) [best, at] = [d, v];
      }
      return { v: at, d: best };
    };
    patches.forEach((p, k) => {
      const { v } = near(p.x, p.y);
      expect(most(v), `patch ${k}`).toBeGreaterThan(0.65);
      expect(Array.from(whose.subarray(v * 4, v * 4 + 4))).toContain(places[k]);
    });
    const [a, b] = patches;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBe(2 * PATCH.half);
    expect(most(near((a.x + b.x) / 2, (a.y + b.y) / 2).v)).toBeGreaterThan(0.4);
    for (let v = 0; v < positions.length / 3; v++) {
      const d = Math.min(...patches.map((p) => Math.hypot(p.x - positions[v * 3], p.y - positions[v * 3 + 1])));
      if (d > 2 * BURN.reach) expect(most(v)).toBe(0);
    }
  });

  it('is red with embers by night from any way off, and by day in its cracks alone, since the sun is brighter than they are', () => {
    const embers = worked(LAID_WGSL, 'embers') as (hot: number, crack: number, far: number, dark: number) => number;
    const [near, far] = [0, 1];
    // from the air no crack is seen, and what is left at noon is under a tenth of what there is at midnight
    expect(embers(1, 0, far, 0)).toBeLessThan(0.1 * embers(1, 0, far, 1));
    expect(embers(1, 0, far, 1)).toBeGreaterThan(0.05);
    // close to, a crack glows by day as well, and what is between them does not
    expect(embers(1, 1, near, 0)).toBeGreaterThan(1);
    expect(embers(1, 0, near, 0)).toBe(0);
    expect(embers(0, 1, near, 1)).toBe(0);
  });

  it('is little enough to draw for a fire to be nothing much', () => {
    expect(indices.length / 3).toBeLessThan(9000);
  });
});

describe('the scene’s', () => {
  const scene = new Scene();
  scene.static(island, ground);
  scene.dynamic(island);
  const { laid } = scene;
  const shown = (name: string) => laid.shows[laid.place(name)];

  it('dark under a parcel is on each pad where one waits, and goes with it, and is on no pad where one is only set down', () => {
    scene.write(pose(), undefined, nothing, [], []);
    const pads = new Set(deliveries.map((l) => (l.steps[0].kind === 'pickup' ? l.steps[0].pad : -1)));
    island.pads.forEach((_, k) => expect(shown(stoodOn(k)), `pad ${k}`).toBe(pads.has(k) ? 1 : 0));
    // the first of them going, and its parcel aboard
    const [level] = deliveries;
    const [first] = level.steps;
    if (first.kind !== 'pickup') throw new Error('a delivery begins with a pickup');
    scene.write(pose(), undefined, { ...nothing, level, waiting: first.pad }, [], []);
    expect(shown(stoodOn(first.pad))).toBe(1);
    scene.write(pose(), undefined, { ...nothing, level, next: 1, carrying: true, waiting: -1 }, [], []);
    expect(shown(stoodOn(first.pad))).toBe(0);
    scene.write(pose(), undefined, nothing, [], []);
    expect(shown(stoodOn(first.pad))).toBe(1);
  });

  it('water at a hull stays with the boat, as high and as leaning as the swell has it at the time', () => {
    const boats = RESCUE_SPOTS.filter((s) => s.yaw !== undefined);
    expect(laid.boats).toBe(boats.length);
    const heights = new Set<number>();
    for (let t = 0; t < 12; t++) {
      scene.write(pose(), undefined, nothing, [], [], undefined, { t });
      boats.forEach((b, k) => {
        const [x, y, z, yaw, sx, sy] = laid.afloat.subarray(k * AFLOAT.floats);
        expect(x).toBeCloseTo(b.x, 3);
        expect(y).toBeCloseTo(b.y, 3);
        expect(yaw).toBeCloseTo(b.yaw!, 5);
        expect(Math.abs(z)).toBeLessThan(0.17);
        expect(Math.hypot(sx, sy)).toBeLessThan(0.1);
        heights.add(z);
      });
    }
    expect(heights.size).toBeGreaterThan(6);
  });

  it('ground burns outward over some seconds of the game, and is burnt at once when first seen or when time is jumped over', () => {
    const fires = FIRES.map((f) => ({ states: new Uint8Array(f.patches.length) }));
    const patch = () => shown('patch 0');
    const write = (t: number) => scene.write(pose(), undefined, nothing, [], [], undefined, { t, fires });
    fires[0].states[0] = PATCH.burning;
    write(20);
    expect(patch()).toBe(2);
    fires[0].states[0] = PATCH.out;
    write(20.1);
    expect(patch()).toBeGreaterThan(1.8);
    expect(patch()).toBeLessThan(2);
    for (let t = 20.2; t < 30; t += 0.1) write(t);
    expect(patch()).toBe(1);
    fires[0].states[0] = PATCH.unburnt;
    write(40);
    expect(patch()).toBe(0);
    // and a game that is held does not go on burning
    fires[0].states[0] = PATCH.burning;
    write(40.5);
    const was = patch();
    expect(was).toBeGreaterThan(0);
    write(40.5);
    expect(patch()).toBe(was);
  });

  it('list has room to spare for every level there is', () => {
    expect(LEVELS.length).toBeGreaterThan(0);
    expect(laid.place('the next')).toBeLessThan(PLACES / 2);
  });
});
