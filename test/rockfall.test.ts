/** The rock that has come down round the bridges: where it lies, how high, and that nothing of it is seen where the helicopter could be. */
import { describe, expect, it } from 'vitest';
import { STRUCTURES } from '../src/arena';
import { ROAD } from '../src/props/bridges';
import { SPILT, rockMesh, rockfall } from '../src/props/rockfall';
import { Maker } from '../src/props/maker';
import type { Block } from '../src/solids';
import { island } from './scene-drawn';

const land = (x: number, y: number) => island.terrain.heightAt(x, y);
const sorts = rockfall(STRUCTURES, land, new Maker());
const meshes = [rockMesh(0), rockMesh(1)];

/** Every corner of every rock, as it lies, with where its middle is. */
const rocks = sorts.flatMap((places, sort) =>
  Array.from({ length: places.length / 16 }, (_, k) => {
    const m = places.subarray(k * 16, k * 16 + 16);
    const p = meshes[sort].positions;
    const corners = Array.from({ length: p.length / 3 }, (_, i) =>
      [0, 1, 2].map((c) => m[c] * p[i * 3] + m[4 + c] * p[i * 3 + 1] + m[8 + c] * p[i * 3 + 2] + m[12 + c]),
    );
    return { middle: [m[12], m[13], m[14]], corners };
  }),
);
/** How far along a block and across it a place is, from its middle. */
const within = (b: Block, [x, y]: readonly number[]) => {
  const [c, s] = [Math.cos(b.yaw), Math.sin(b.yaw)];
  return [(x - b.x) * c + (y - b.y) * s, (y - b.y) * c - (x - b.x) * s];
};
const over = (b: Block, p: readonly number[]) => {
  const [a, y] = within(b, p);
  return Math.abs(a) < b.length / 2 && Math.abs(y) < b.width / 2;
};
const decks = STRUCTURES.filter((b) => b.kind === 'deck');

describe('the rock come down round the bridges', () => {
  /** How far along a deck from its middle, toward one end, the slope comes up through the road at a place so far across it. */
  const foot = (b: Block, e: number, y: number) => {
    for (let a = b.length / 2 - 9; a < b.length / 2; a += 0.1)
      if (
        land(b.x + e * a * Math.cos(b.yaw) - y * Math.sin(b.yaw), b.y + e * a * Math.sin(b.yaw) + y * Math.cos(b.yaw)) >
        b.z + ROAD
      )
        return a;
    return b.length / 2;
  };

  it('lies across both ends of every road, where the slope comes down on it, and at the feet of every abutment', () => {
    for (const b of decks)
      for (const e of [-1, 1])
        for (const side of [-1, 1]) {
          const near = rocks.filter(({ middle }) => {
            const [a, y] = within(b, middle);
            return y * side > 0 && Math.abs(y) < 4 && Math.abs(e * a - foot(b, e, y)) < 1.2 && middle[2] > b.z;
          });
          expect(near.length, `${b.name} ${e} ${side}`).toBeGreaterThan(6);
        }
    for (const b of STRUCTURES.filter(({ kind }) => kind === 'abutment')) {
      const near = rocks.filter(
        ({ middle: [x, y, z] }) => Math.hypot(x - b.x, y - b.y) < b.length + b.width && z < b.z + b.height - 1,
      );
      expect(near.length, b.name).toBeGreaterThan(10);
    }
  });

  it('is under the top of what a deck is solid as, wherever it lies on the road, and goes no further along that than the last of it', () => {
    for (const { corners } of rocks)
      for (const p of corners)
        for (const b of decks) {
          if (!over(b, p) || p[2] < b.z || land(p[0], p[1]) > b.z + ROAD) continue;
          const [a, y] = within(b, p);
          expect(p[2], `${b.name} at ${p.join()}`).toBeLessThan(b.z + b.height);
          expect(foot(b, Math.sign(a), y) - Math.abs(a), `${b.name} at ${p.join()}`).toBeLessThan(SPILT.along + 1);
        }
  });

  it('is not hung in the air: every rock goes down to what it lies on', () => {
    for (const { middle, corners } of rocks) {
      const low = Math.min(...corners.map((p) => p[2]));
      const deck = decks.find((b) => over(b, middle) && middle[2] > b.z);
      const floor = Math.max(land(middle[0], middle[1]), deck ? deck.z + ROAD : -Infinity);
      expect(low, middle.join()).toBeLessThan(floor + 0.05);
    }
  });

  /** Whether the ground is near enough level somewhere for a helicopter to be set down. */
  const level = ([x, y]: number[]) =>
    Math.hypot(land(x + 1, y) - land(x - 1, y), land(x, y + 1) - land(x, y - 1)) / 2 < 0.4;

  it('stands no higher off the ground than would be seen under a helicopter that has landed there', () => {
    for (const { corners } of rocks)
      for (const p of corners)
        if (!STRUCTURES.some((b) => over(b, p)) && level(p))
          expect(p[2] - land(p[0], p[1]), p.join()).toBeLessThan(0.6);
  });

  it('is the same every time, and no more than the frame has room for', () => {
    expect(rockfall(STRUCTURES, land, new Maker())).toEqual(sorts);
    expect(rocks.length).toBeLessThan(700);
    for (const { indices, positions } of meshes) {
      expect(indices.length / 3).toBeLessThanOrEqual(64);
      expect(Math.max(...Array.from(positions, Math.abs))).toBeLessThanOrEqual(1);
    }
  });
});
