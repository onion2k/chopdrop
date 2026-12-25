/** What the scene's tests share: the island drawn once, and its groups by name. */
import { expect } from 'vitest';
import { LEVELS, STRUCTURES, theIsland } from '../src/arena';
import { groundMap } from '../src/ground-map';
import { lampsOn } from '../src/lamps';
import { Scene, type HelicopterPose } from '../src/scene';
import { watersOf } from '../src/water';

export const pose = (over: Partial<HelicopterPose> = {}): HelicopterPose => ({
  x: 10,
  y: -20,
  z: 6,
  yaw: 0,
  pitch: 0,
  roll: 0,
  rotor: 0,
  tailRotor: 0,
  ...over,
});

export const translation = (m: Float32Array) => [m[12], m[13], m[14]];

export const island = theIsland();
export const ground = groundMap(island, watersOf(island));
export const { bulbs } = lampsOn(island.pads, STRUCTURES);
export const scene = new Scene();
export const groups = scene.static(island, ground, STRUCTURES);
export const movers = scene.dynamic(island, undefined, bulbs);
export const group = (name: string) => {
  const k = scene.names.indexOf(name);
  if (k >= 0) return groups[k];
  const m = scene.movers.indexOf(name);
  expect(m, `a group called ${name}`).toBeGreaterThanOrEqual(0);
  return movers[m];
};
export const triangles = (name: string) => group(name).mesh.indices.length / 3;
export const count = (name: string) => group(name).count ?? group(name).matrices.length / 16;
export const { terrain, surface, sea, seaLevel } = island;
export const n = terrain.cols - 1;
export const LAND = ['land south-west', 'land south-east', 'land north-west', 'land north-east'];
export const nothing = { level: null, next: 0, carrying: false, waiting: -1, target: -1 };
export const deliveries = LEVELS.filter((l) => l.steps[0].kind === 'pickup');
/** Every level that begins with a crate waiting on a pad: those, and the one whose crate is hooked. */
export const crated = LEVELS.filter((l) => l.steps[0].kind === 'pickup' || l.steps[0].kind === 'hook');
export const noSize = (m: Float32Array, k: number) => Array.from(m.subarray(k * 16, k * 16 + 11)).every((v) => v === 0);
export const footOf = (m: Float32Array, k = 0) => [m[k * 16 + 12], m[k * 16 + 13], m[k * 16 + 14]];
