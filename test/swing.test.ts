/** The bucket swinging on its line: behind as the helicopter pulls away, out in a turn, clear of the ground, and in the water where the game has it. */
import { beforeEach, describe, expect, it } from 'vitest';
import { BUCKET, bucketAt, type BucketPose } from '../src/bucket';
import { HOOK } from '../src/heli-lines';
import { Helicopter, IDLE, type Controls, type Ground } from '../src/helicopter';
import { placeFrame } from '../src/matrix';
import { RIGGING } from '../src/props/bucket-mesh';
import type { Stand } from '../src/props/mover';
import { SWUNG, Slung } from '../src/props/slung';
import { seeded } from '../src/random';
import { NO_WATER } from '../src/water';

const flat: Ground = { bounds: { minX: -9000, minY: -9000, maxX: 9000, maxY: 9000 }, heightAt: () => 0 };
const lake: Ground = { ...flat, surfaceAt: () => 0 };
/** Hills as steep as any there are to hang a bucket over, about one in one. */
const hills: Ground = { ...flat, heightAt: (x, y) => 8 * Math.sin(x / 9) * Math.cos(y / 11) + 8 };

const body = new Float32Array(16);
const pose: BucketPose = { out: true, hung: false, full: true, line: 0, bottom: 0 };
let ground: Ground;
let pools: Float32Array[];
let slung: Slung;
let h: Helicopter;
let t = 0;
const over = (g: Ground) => {
  ground = g;
  h = new Helicopter(g);
  pools = [];
  const stand: Stand = () => {
    const pool = new Float32Array(16);
    pools.push(pool);
    return { pool, moved: () => {} };
  };
  slung = new Slung(stand, (x, y) => g.heightAt(x, y));
  t = 0;
};
beforeEach(() => over(flat));

/** The bucket as the game has it now, drawn at the game's time. */
const draw = () => {
  const wet = (ground.surfaceAt?.(h.x, h.y) ?? NO_WATER) !== NO_WATER;
  bucketAt(h, ground.heightAt(h.x, h.y), wet, pose);
  placeFrame(body, 0, h.x, h.y, h.z, h.yaw, h.pitch, h.roll);
  slung.write(body, h.yaw, pose, t);
};
const fly = (seconds: number, controls: Partial<Controls>, each?: () => void, dt = 1 / 60) => {
  for (let k = 0; k < Math.round(seconds / dt); k++) {
    t += dt;
    h.step(dt, { ...IDLE, ...controls });
    draw();
    each?.();
  }
};
const deg = () => (slung.drawn.lean * 180) / Math.PI;
/** How far ahead of the helicopter, by its nose, the bucket's foot is, and how far to its left. */
const ahead = () => slung.foot.x * Math.cos(h.yaw) + slung.foot.y * Math.sin(h.yaw);
const left = () => -slung.foot.x * Math.sin(h.yaw) + slung.foot.y * Math.cos(h.yaw);
/** The lowest of the bucket's round foot, and where along the world that is. */
const edge = () => {
  const m = pools[1];
  return Array.from({ length: 24 }, (_, k) => {
    const [x, y] = [SWUNG.foot * Math.cos((k * Math.PI) / 12), SWUNG.foot * Math.sin((k * Math.PI) / 12)];
    return [0, 1, 2].map((c) => m[c] * x + m[4 + c] * y + m[12 + c]);
  });
};

describe('the bucket on its line', () => {
  it('trails as the helicopter pulls away, swings through ahead of it as it stops, and hangs straight again after', () => {
    h.place(0, 0, 60, 0.6);
    fly(1, {});
    expect(deg()).toBeCloseTo(0, 5);
    let [behind, before] = [0, 0];
    fly(3, { forward: 1 }, () => (behind = Math.min(behind, ahead())));
    expect(behind).toBeLessThan(-1.2);
    fly(5, {}, () => (before = Math.max(before, ahead())));
    expect(before).toBeGreaterThan(1.2);
    fly(20, {});
    expect(deg()).toBeLessThan(0.5);
  });

  it('swings out of a turn, and never past the most there is', () => {
    h.place(0, 0, 60, 0);
    fly(3, { forward: 1 });
    let [out, most] = [0, 0];
    fly(6, { forward: 1, turn: 1 }, () => {
      out = Math.min(out, left());
      most = Math.max(most, deg());
    });
    expect(out).toBeLessThan(-1.5);
    expect(most).toBeGreaterThan(25);
    expect(most).toBeLessThanOrEqual(45);
  });

  it('hangs from the hook by its cable whichever way it swings, at its own size and with its water level with its rim', () => {
    const random = seeded(3);
    h.place(0, 0, 40, 0);
    for (let k = 0; k < 60; k++)
      fly(0.5, { forward: random() * 2 - 1, turn: random() * 2 - 1, lift: 0 }, () => {
        const [cable, bucket, water] = pools;
        const hook = [0, 1, 2].map((c) => body[8 + c] * HOOK[2] + body[12 + c]);
        const wires = [0, 1, 2].map((c) => bucket[8 + c] * (BUCKET.height + RIGGING.meet) + bucket[12 + c]);
        for (let c = 0; c < 3; c++) {
          expect(cable[12 + c]).toBeCloseTo(wires[c], 3);
          expect(cable[12 + c] + cable[8 + c]).toBeCloseTo(hook[c], 3);
          expect(water[12 + c]).toBeCloseTo(bucket[8 + c] * 1.18 + bucket[12 + c], 3);
        }
        for (const o of [0, 4, 8]) expect(Math.hypot(bucket[o], bucket[o + 1], bucket[o + 2])).toBeCloseTo(1, 4);
        // for each metre along the frame it is followed by it goes as far as the cable does
        expect(slung.reach).toBeCloseTo(Math.hypot(...hook.map((v, c) => v - bucket[12 + c])) - HOOK[2], 3);
        // and its foot is that far down it, wherever it has swung to
        const { frame, reach } = slung;
        for (let c = 0; c < 3; c++) expect(frame[12 + c] - frame[8 + c] * reach).toBeCloseTo(bucket[12 + c], 3);
      });
  });

  it('is never in the ground nor up in the skids, flown anyhow low over hills', () => {
    over(hills);
    let [swung, lowest, highest] = [0, Infinity, -Infinity];
    for (let seed = 1; seed <= 6; seed++) {
      const random = seeded(seed);
      h.placeAbove(random() * 200, random() * 200, 4, random() * 6);
      t += 10;
      for (let k = 0; k < 40; k++) {
        const controls = { forward: random() * 2 - 0.6, turn: random() * 2 - 1, lift: random() * 1.2 - 0.6 };
        fly(0.5, controls, () => {
          if (!slung.drawn.hung) return;
          swung = Math.max(swung, deg());
          lowest = Math.min(lowest, pools[1][14] - hills.heightAt(pools[1][12], pools[1][13]));
          highest = Math.max(highest, slung.foot.z + BUCKET.height * Math.cos(slung.drawn.lean));
        });
      }
    }
    expect(swung).toBeGreaterThan(20);
    expect(lowest).toBeGreaterThan(-0.01);
    expect(highest).toBeLessThan(0.05);
  });

  it('is kept under the skids on a short line, however hard the helicopter leans', () => {
    for (const line of [0.1, 0.3, 0.6, 1, 2, 5]) {
      over(flat);
      Object.assign(pose, { hung: true, line, bottom: 20 - line - BUCKET.height });
      placeFrame(body, 0, 0, 0, 20, 0.4, 0.5, 0.66);
      slung.write(body, 0.4, pose, 0);
      const m = pools[1];
      const rim = m[14] + m[10] * BUCKET.height + (BUCKET.width / 2) * Math.hypot(m[8], m[9]);
      expect(rim, `on ${line}`).toBeLessThan(20.01);
      expect(deg(), `on ${line}`).toBeGreaterThan(0.5);
    }
  });

  it('is in the water all the while the game has it there, scooped at speed too, and soon hangs still in it', () => {
    over(lake);
    h.place(0, 0, 9, 0);
    fly(3, { forward: 1 });
    let filled = 0;
    fly(3, { forward: 0.6, lift: -1 }, () => {
      if (pose.bottom >= 0) return;
      filled++;
      expect(Math.min(...edge().map(([, , z]) => z))).toBeLessThan(0);
    });
    expect(filled).toBeGreaterThan(60);
    fly(3, {});
    expect(deg()).toBeLessThan(3);
    expect(slung.foot.z + h.z).toBeCloseTo(-BUCKET.dip, 1);
  });

  it('goes from frame to frame with no jump, into the water and out, and much the same at 30, 60 and 144 frames a second', () => {
    const ends = [30, 60, 144].map((rate) => {
      over(lake);
      h.place(0, 0, 12, 0);
      let was: number[] | undefined;
      const smooth = () => {
        const { x, y, z } = slung.foot;
        if (was) {
          const gone = Math.hypot(x - was[0], y - was[1], z - was[2]) * rate;
          expect(gone, `${rate} a second, at ${t.toFixed(2)} s`).toBeLessThan(13);
        }
        was = [x, y, z];
      };
      fly(3, { forward: 1 }, smooth, 1 / rate);
      fly(2, { forward: 1, lift: -1 }, smooth, 1 / rate);
      fly(3, { turn: 1 }, smooth, 1 / rate);
      fly(1, { forward: 1, lift: 1 }, smooth, 1 / rate);
      return [slung.foot.x, slung.foot.y];
    });
    for (const end of ends) expect(Math.hypot(end[0] - ends[1][0], end[1] - ends[1][1])).toBeLessThan(0.35);
  });

  it('hangs from rest when it is put out, and still while the game is held', () => {
    h.place(0, 0, 40, 0);
    fly(2, { forward: 1 });
    pose.hung = false;
    slung.write(body, h.yaw, pose, t);
    expect(slung.foot).toEqual({ x: 0, y: 0, z: 0 });
    expect(slung.drawn).toEqual({ hung: false, full: false, line: 0, lean: 0 });
    // as soon as it can be: hung where one that had never swung would be
    t += 0.1;
    draw();
    const there = Array.from(pools[1]);
    const fresh = new Slung(
      () => ({ pool: new Float32Array(16), moved: () => {} }),
      () => 0,
    );
    fresh.write(body, h.yaw, pose, t);
    expect(fresh.foot).toEqual(slung.foot);

    for (let k = 0; k < 20; k++) draw();
    expect(Array.from(pools[1])).toEqual(there);
    // no more over than the helicopter's own tilt has it
    expect(deg()).toBeLessThan((Math.max(Math.abs(h.pitch), Math.abs(h.roll)) * 180) / Math.PI + 0.01);
  });
});
