/** Which of the made things are drawn: every one that is on the screen or has its shadow there, until it is too small to be seen, and no more than need be. */
import { describe, expect, it } from 'vitest';
import type { Mesh } from 'artshape-render/mesh/types';
import { fovFor } from '../src/chase';
import { place } from '../src/matrix';
import { InView, reachOf } from '../src/props/in-view';
import { View } from '../src/view';
import { count, group, movers, scene } from './scene-drawn';

/** A number between 0 and 1, spread the same every run: the `k`th by the `n`th of a few ways of spreading them. */
const WAYS = [0.618034, 0.754878, 0.56984, 0.438579, 0.324718, 0.819173, 0.671044, 0.861];
const spread = (k: number, n: number) => ((k + 1) * WAYS[n]) % 1;

/** Things strewn about, each turned and sized its own way. */
function strewn(n: number): Float32Array {
  const all = new Float32Array(n * 16);
  for (let k = 0; k < n; k++)
    place(
      all,
      k,
      (spread(k, 0) - 0.5) * 300,
      (spread(k, 1) - 0.5) * 300,
      spread(k, 2) * 30,
      spread(k, 3) * 6.283,
      0.5 + spread(k, 4) * 2,
    );
  return all;
}
/** A box `w` along x, `d` along y and `h` high, stood on nought: what is asked after here is its corners alone. */
const box = (w: number, d: number, h: number): Mesh => {
  const corners = [0, h].flatMap((z) => [-d / 2, d / 2].flatMap((y) => [-w / 2, w / 2].map((x) => [x, y, z])));
  return {
    positions: Float32Array.from(corners.flat()),
    normals: Float32Array.from(corners.flatMap(() => [0, 0, 1])),
    uvs: new Float32Array(16),
    indices: Uint32Array.of(0, 1, 2, 1, 2, 3, 4, 5, 6, 5, 6, 7),
  };
};
/** Where each corner of a mesh is, placed by the `k`th of `all`. */
const cornersOf = ({ positions: p }: Mesh, all: Float32Array, k: number) => {
  const m = all.subarray(k * 16, k * 16 + 16);
  return Array.from({ length: p.length / 3 }, (_, i) =>
    [0, 1, 2].map((c) => m[c] * p[3 * i] + m[4 + c] * p[3 * i + 1] + m[8 + c] * p[3 * i + 2] + m[12 + c]),
  );
};

describe('what of a group is in view', () => {
  const mesh = box(2, 1, 3);
  const all = strewn(60);

  it('is everything on the screen, or whose shadow is, whichever way the camera looks and wherever the sun is', () => {
    const inView = new InView(all, reachOf(mesh));
    const view = new View();
    let [left, kept] = [0, 0];
    for (let k = 0; k < 400; k++) {
      const [yaw, pitch] = [spread(k, 0) * 6.283, (spread(k, 1) - 0.7) * 1.4];
      const eye = [(spread(k, 2) - 0.5) * 200, (spread(k, 3) - 0.5) * 200, 5 + spread(k, 4) * 40];
      const way = [Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch)];
      const aspect = [16 / 9, 9 / 19, 1, 2.4][k % 4];
      const tall = Math.tan((fovFor(aspect) * Math.PI) / 360);
      const [lift, round] = [0.15 + spread(k, 5) * 1.2, spread(k, 6) * 6.283];
      const sun = [Math.cos(round) * Math.cos(lift), Math.sin(round) * Math.cos(lift), Math.sin(lift)];
      const half = Math.atan(Math.hypot(tall, tall * aspect));
      view.look({ eye, toward: eye.map((e, c) => e + way[c]), half }, sun);
      inView.step(view, false);
      const drawn = new Set<string>();
      for (let i = 0; i < inView.count; i++) drawn.add(inView.drawn.subarray(i * 16, i * 16 + 16).join());
      const right = [Math.sin(yaw), -Math.cos(yaw), 0];
      const up = [-Math.cos(yaw) * Math.sin(pitch), -Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch)];
      const seen = (p: number[]) => {
        const d = p.map((v, c) => v - eye[c]);
        const [x, y, z] = [right, up, way].map((a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]);
        return z > 0.1 && Math.abs(y) < z * tall && Math.abs(x) < z * tall * aspect;
      };
      for (let n = 0; n < all.length / 16; n++) {
        const places = cornersOf(mesh, all, n);
        // its shadow, on ground that lies at its foot
        const foot = all[n * 16 + 14];
        const cast = places.map((p) => p.map((v, c) => v - (sun[c] / sun[2]) * (p[2] - foot)));
        const wanted = places.some(seen) || (sun[2] > 0.13 && cast.some(seen));
        const there = drawn.has(all.subarray(n * 16, n * 16 + 16).join());
        if (wanted) expect(there, `thing ${n} from view ${k}`).toBe(true);
        if (there) kept++;
        else left++;
      }
    }
    // and it is worth the asking
    expect(left).toBeGreaterThan(2 * kept);
  });

  it('is written when it is other than it was, and not when it is the same', () => {
    const moving = strewn(20);
    const inView = new InView(moving, reachOf(mesh));
    const view = new View();
    const look = (yaw: number) =>
      view.look({ eye: [0, 0, 10], toward: [Math.cos(yaw), Math.sin(yaw), 10], half: 0.5 }, [0, 0, 1]);
    look(0);
    expect(inView.step(view, false)).toBe(true);
    look(0);
    expect(inView.step(view, false)).toBe(false);
    // one moved while it is behind the camera is where it was put when the camera comes round to it
    place(moving, 3, -40, 0, 8);
    inView.step(view, true);
    look(Math.PI);
    expect(inView.step(view, false)).toBe(true);
    const at = Array.from({ length: inView.count }, (_, i) => inView.drawn.slice(i * 16 + 12, i * 16 + 15).join());
    expect(at).toContain('-40,0,8');
  });

  it('is never one put away, at no size', () => {
    const some = strewn(4);
    some.fill(0, 16, 32);
    const inView = new InView(some, reachOf(mesh));
    inView.step(undefined, true);
    expect(inView.count).toBe(3);
  });
});

describe('how far off a thing is drawn', () => {
  /** How many pixels of a screen 1000 high something so many metres across is, so far off, through the narrowest lens. */
  const pixels = (across: number, off: number) => (across / off) * (500 / Math.tan((fovFor(16 / 9) * Math.PI) / 360));

  it('is until it is a pixel and a half, whatever its size', () => {
    for (const size of [0.3, 1.5, 24]) {
      const { far } = reachOf(box(size, size * 0.4, size * 0.2));
      expect(pixels(size, far)).toBeCloseTo(1.5, 1);
    }
  });

  it('is by how large it is placed, and by the size it is told of where it is all fine pieces', () => {
    const all = new Float32Array(16);
    const view = new View();
    const small = reachOf(box(1, 1, 1));
    const shown = (scale: number, off: number, reach = small) => {
      place(all, 0, off, 0, 0, 0, scale);
      view.look({ eye: [0, 0, 0], toward: [1, 0, 0], half: 0.5 }, [0, 0, 1]);
      const inView = new InView(all, reach);
      inView.step(view, true);
      return inView.count === 1;
    };
    expect(shown(1, 900)).toBe(true);
    expect(shown(1, 940)).toBe(false);
    expect(shown(3, 2700)).toBe(true);
    expect(shown(1, 200, reachOf(box(1, 1, 1), { across: 0.1 }))).toBe(false);
  });

  it('is measured from where it stands to the furthest of it', () => {
    const { positions, normals, indices } = box(1, 1, 1);
    const off: Mesh = {
      positions: positions.map((v, k) => v + (k % 3 === 0 ? 5 : 0)),
      normals,
      indices,
      uvs: new Float32Array(),
    };
    expect(reachOf(off).size).toBeGreaterThan(5.4);
  });

  it('is never short of where a player can see it from: the crates, the rings, the flags, the packages, the boat and the people', () => {
    // from the far side of the island the largest are seen, and the least of them from further than the radar hears
    for (const [name, least] of [
      ['rings', 3000],
      ['ring next', 3000],
      ['flags', 3000],
      ['boat', 3000],
      ['collected', 3000],
      ['crate', 1200],
      ['packages', 1200],
      ['people', 1200],
    ] as const)
      expect(reachOf(group(name).mesh).far, name).toBeGreaterThan(least);
  });
});

describe('what the scene hands over', () => {
  it('is a pool, a name, a count and a group each, in one order, of the renderer’s own room', () => {
    const lists = [scene.pools, scene.movers, scene.handed, scene.counts, movers];
    for (const list of lists) expect(list).toHaveLength(scene.pools.length);
    expect(scene.changed.length).toBeGreaterThanOrEqual(scene.pools.length);
    movers.forEach((g, k) => {
      expect(scene.handed[k].length, scene.movers[k]).toBe(g.matrices.length);
      expect(count(scene.movers[k]), scene.movers[k]).toBeLessThanOrEqual(g.matrices.length / 16);
    });
  });
});
