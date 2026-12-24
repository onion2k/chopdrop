/**
 * Nothing is made as the scene is written: a frame that made lists had the garbage collector stop the game for some of them. Seen by
 * standing in for what makes them while it is written, since a heap's size is the collector's to say. Its own file, since it does.
 */
import { describe, expect, it, vi } from 'vitest';
import { COLLECTIBLES, FIRES, LEVELS, PACKAGES, STRUCTURES, theIsland } from '../src/arena';
import { BUCKET } from '../src/bucket';
import { PATCH } from '../src/fire';
import { Lamps, lampsOn } from '../src/lamps';
import { lightAt, makeLight } from '../src/day';
import { SPRITE_STRIDE } from 'artshape-render/game/particles';
import { SHAFT, shaft } from '../src/props/shaft';
import { Scene } from '../src/scene';
import { View } from '../src/view';

// the helicopter is written by a file of its own, which has its own tests to answer to
vi.mock('../src/heli-draw', async (original) => ({
  ...(await original<typeof import('../src/heli-draw')>()),
  drawHelicopter: () => undefined,
}));

/** What makes a list out of another, each of which fails while `make` runs, and says which it was. */
function making(make: () => void): string[] {
  const made: string[] = [];
  const undo: (() => void)[] = [];
  const spy = (on: object, name: string) => {
    const was = (on as Record<string, (...a: unknown[]) => unknown>)[name];
    (on as Record<string, unknown>)[name] = function (this: unknown, ...a: unknown[]) {
      made.push(name);
      return was.apply(this, a);
    };
    undo.push(() => ((on as Record<string, unknown>)[name] = was));
  };
  for (const name of ['map', 'filter', 'flatMap', 'slice', 'concat', 'forEach']) spy(Array.prototype, name);
  for (const name of ['map', 'filter', 'slice', 'subarray'])
    spy(Object.getPrototypeOf(Float32Array.prototype) as object, name);
  spy(Array, 'from');
  spy(Object, 'entries');
  try {
    make();
  } finally {
    for (const u of undo) u();
  }
  return made;
}

describe('a frame of the scene', () => {
  const island = theIsland();
  const { bulbs, floods } = lampsOn(island.pads, STRUCTURES);
  const rescue = LEVELS.find((l) => l.id === 'boat-rescue')!;
  const delivery = LEVELS[0];

  it('makes nothing, with a crate carried, somebody winched, the bucket out, a fire burning, every lamp lit and the camera turning', () => {
    const scene = new Scene();
    scene.dynamic(island, undefined, bulbs);
    const lists = [...scene.pools, ...scene.handed];
    const view = new View();
    const light = makeLight();
    lightAt(0.5, light);
    const seen = {
      eye: [0, 0, 60] as [number, number, number],
      toward: [0, 0, 0] as [number, number, number],
      half: 0.6,
    };
    const pose = { x: 0, y: 0, z: 50, yaw: 0, pitch: 0, roll: 0, rotor: 0, tailRotor: 0, rotorSpeed: 1, thrust: 0.5 };
    const going = { level: delivery, next: 1, carrying: true, waiting: -1, target: 1 };
    const winching = { spot: rescue.id as string | null, share: 0 };
    const fires = FIRES.map((f) => ({
      states: new Uint8Array(f.patches.length).fill(PATCH.burning),
      burning: f.patches.length,
    }));
    const bucket = { out: true, hung: true, full: true, line: 3, bottom: 50 - 3 - BUCKET.height };
    const [collected, found] = [COLLECTIBLES.map((c) => c.id), PACKAGES.slice(1).map((p) => p.id)];
    const [none, some]: [string[], string[]] = [[], collected];
    const drawn = { fires, bucket, light, eye: seen.eye, t: 0, view };
    const spots = LEVELS.map((l) => l.steps[0]).filter((s) => s.kind === 'winch' || s.kind === 'board');
    const lamps = new Lamps(floods, FIRES, spots, {
      landAt: () => 0,
      heightAt: () => 0,
      distanceAt: () => 100,
      paleAt: () => 0,
    });
    const waiting = new Uint8Array(spots.length).fill(1);
    const sprites = new Float32Array(SHAFT.puffs * SPRITE_STRIDE);
    const frame = (k: number) => {
      const a = k * 0.13;
      seen.eye[0] = Math.cos(a) * 200;
      seen.eye[1] = Math.sin(a) * 200;
      pose.x = Math.cos(a) * 150;
      pose.y = Math.sin(a) * 150;
      pose.yaw = a;
      going.carrying = k % 3 > 0;
      going.level = k % 50 < 25 ? delivery : rescue;
      winching.share = (k % 100) / 99;
      bucket.hung = k % 40 < 30;
      drawn.t = k / 60;
      view.look(seen, light.sunDir);
      scene.write(pose, undefined, going, k % 20 < 10 ? none : some, k % 30 < 15 ? none : found, winching, drawn);
      lamps.step(drawn.t, light.dark, seen, pose, fires, waiting);
      shaft(sprites, 0, scene.beacon, drawn.t, light.air[1], seen.eye);
    };
    for (let k = 0; k < 120; k++) frame(k);
    const made = making(() => {
      for (let k = 120; k < 420; k++) frame(k);
    });
    expect([...new Set(made)]).toEqual([]);
    const now = [...scene.pools, ...scene.handed];
    lists.forEach((list, k) => expect(now[k]).toBe(list));
  });
});
