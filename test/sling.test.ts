/** The parcel hung under the helicopter: on the ground, lifted off it, in a hard turn, over an edge and come down with. */
import { beforeEach, describe, expect, it } from 'vitest';
import { HOOK } from '../src/heli-lines';
import { placeFrame } from '../src/matrix';
import { CRATE } from '../src/props/crates';
import { SLING, Sling, slingMesh } from '../src/props/sling';

const { side, height } = CRATE;
const DT = 1 / 60;
const body = new Float32Array(16);
const crate = new Float32Array(16);
const legs = new Float32Array(16);
let sling: Sling;
let t = 0;
beforeEach(() => {
  sling = new Sling(height, side);
  t = 0;
});

/** The parcel written a step on, `room` over the ground with the helicopter tilted so; whether it has any legs. */
const hang = (room: number, { yaw = 0.7, pitch = 0, roll = 0, z = room, by = DT } = {}): boolean => {
  placeFrame(body, 0, 30, -40, z, yaw, pitch, roll);
  t += by;
  return sling.write(crate, legs, body, yaw, room, t);
};
/** Where a place on a mesh is, by its placement. */
const placed = (m: Float32Array, x: number, y: number, z: number) =>
  [0, 1, 2].map((c) => m[c] * x + m[4 + c] * y + m[8 + c] * z + m[12 + c]);
const corners = (z: number) =>
  [-1, 1].flatMap((x) => [-1, 1].map((y) => placed(crate, (x * side) / 2, (y * side) / 2, z)));
const lowest = () => Math.min(...corners(0).map(([, , z]) => z));
const hook = () => placed(body, ...HOOK);
/** How far over it hangs from straight down. */
const over = () => Math.acos(Math.min(1, crate[10] / Math.hypot(crate[8], crate[9], crate[10])));

describe('the parcel under the helicopter', () => {
  it('is up between the skids with none of a sling to be seen while it stands on the ground', () => {
    expect(hang(0)).toBe(false);
    expect(lowest()).toBeCloseTo(SLING.rests, 3);
    expect(Math.hypot(crate[0], crate[1])).toBeCloseTo(SLING.tucked.size, 3);
    expect(over()).toBeCloseTo(0, 5);
  });

  it('is whole in the air, clear of the skids, on legs from its lid to the hook that are no longer than two metres', () => {
    expect(hang(20)).toBe(true);
    for (const o of [0, 4, 8]) expect(Math.hypot(crate[o], crate[o + 1], crate[o + 2])).toBeCloseTo(1, 5);
    for (const [, , z] of corners(height)) expect(z).toBeLessThan(20 - 0.5);
    // the legs' own mesh is one tall, with its feet at the lid's corners and its head at the hook
    placed(legs, 0, 0, 1).forEach((v, c) => expect(v).toBeCloseTo(hook()[c], 4));
    const foot = placed(legs, side / 2, side / 2, 0);
    placed(crate, side / 2, side / 2, height).forEach((v, c) => expect(v).toBeCloseTo(foot[c], 4));
    expect(Math.hypot(...foot.map((v, c) => v - hook()[c]))).toBeLessThan(2.05);
    const { positions, indices } = slingMesh(side);
    expect(Math.max(...Array.from(positions).filter((_, k) => k % 3 === 2))).toBeCloseTo(1, 1);
    expect(indices.length / 3).toBeLessThan(400);
  });

  it('stands on the ground until the sling is drawn out as the helicopter lifts off, and again as it comes down, and is never under it', () => {
    const up = Array.from({ length: 240 }, (_, k) => (k * 4) / 240);
    for (const room of [...up, ...up.slice().reverse()]) {
      hang(room, { pitch: 0.12, roll: 0.1 });
      expect(lowest(), `${room} up`).toBeGreaterThan(0);
      if (room < SLING.long + height - HOOK[2]) {
        // stood on it, and level
        expect(lowest()).toBeLessThan(0.1);
        expect(over()).toBeLessThan(0.03);
      }
    }
  });

  it('says how far under the skids it reaches, which is nought where it is up between them and nought when there is none', () => {
    expect(sling.reach).toBe(0);
    hang(0);
    expect(sling.reach).toBe(0);
    hang(20);
    // as far down as its foot is, near enough
    expect(sling.reach).toBeGreaterThan(20 - lowest() - 0.15);
    expect(sling.reach).toBeLessThan(20 - lowest() + 0.15);
    sling.rest();
    expect(sling.reach).toBe(0);
  });

  it('goes from one place to the next without a jump, whatever the helicopter does short of being put somewhere else', () => {
    let was: number[] | undefined;
    for (let k = 0; k < 600; k++) {
      const room = 1.5 + 6 * Math.abs(Math.sin(k / 90));
      hang(room, { pitch: 0.3 * Math.sin(k / 40), roll: 0.5 * Math.sin(k / 55), yaw: 0.7 + k / 200 });
      const at = [crate[12], crate[13], crate[14] - room];
      if (was) expect(Math.hypot(...at.map((v, c) => v - was![c])), `step ${k}`).toBeLessThan(0.2);
      was = at;
    }
  });

  it('swings: it lags as the helicopter banks, goes past where it ends up, and hangs with it after, less far over', () => {
    hang(30);
    let most = 0;
    hang(30, { roll: 0.5 });
    expect(over()).toBeLessThan(0.05);
    for (let k = 0; k < 90; k++) {
      hang(30, { roll: 0.5 });
      most = Math.max(most, over());
    }
    for (let k = 0; k < 900; k++) hang(30, { roll: 0.5 });
    expect(over()).toBeGreaterThan(0.25);
    expect(over()).toBeLessThan(0.5);
    expect(most).toBeGreaterThan(over() + 0.05);
    // to the side the helicopter's own belly is swung to
    const up = placed(crate, 0, 0, 1).map((v, c) => v - crate[12 + c]);
    expect(up[0] * body[8] + up[1] * body[9]).toBeGreaterThan(0);
  });

  it('comes to rest again when the helicopter is steady', () => {
    hang(30, { roll: 0.5 });
    for (let k = 0; k < 900; k++) hang(30);
    expect(over()).toBeLessThan(0.01);
  });

  it('is where it would hang at once when time has been jumped over, forward or back, and is not swung through it', () => {
    hang(30);
    hang(30, { roll: 0.4, by: 5 });
    const there = over();
    for (let k = 0; k < 60; k++) hang(30, { roll: 0.4 });
    expect(over()).toBeCloseTo(there, 3);
    hang(30, { by: -4 });
    expect(over()).toBeCloseTo(0, 5);
  });

  it('is let down by degrees when the ground drops away under it, and lifted at once where it comes up', () => {
    hang(2);
    const near = crate[14] - 2;
    hang(40);
    expect(crate[14] - 40).toBeGreaterThan(near - 0.2);
    for (let k = 0; k < 60; k++) hang(40);
    expect(crate[14] - 40).toBeCloseTo(HOOK[2] - SLING.long - height, 3);
    hang(1.6);
    expect(lowest()).toBeGreaterThan(0);
  });
});
