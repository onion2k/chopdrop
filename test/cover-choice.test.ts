/** What is drawn of the cover from where the eye is: never more than there is room for, in the thickest wood on the widest screen, and never a hole where somebody has just flown to. */
import { Camera } from 'artshape-render/gpu/camera';
import { describe, expect, it } from 'vitest';
import { CHASE, fovFor } from '../src/chase';
import { CoverChoice, KEPT } from '../src/cover-choice';
import { SHAPES } from '../src/cover-meshes';
import { TOLD } from '../src/cover-store';
import { REACH } from '../src/cover-things';
import { theIsland } from '../src/arena';
import { HELICOPTER } from '../src/helicopter';
import { View } from '../src/view';
import { cornersOf, spread, theGround } from './cover-ground';

const { land, shapes } = theGround();
const { terrain } = theIsland();
const choice = new CoverChoice(land, shapes);

/** A camera `up` metres over (x, y), looking `yaw` and `down`. */
function from(
  x: number,
  y: number,
  up: number,
  yaw: number,
  down: number,
  aspect: number,
  fov = fovFor(aspect),
): Camera {
  const camera = new Camera();
  const z = terrain.heightAt(x, y) + up;
  camera.position = [x, y, z];
  camera.target = [
    x + 20 * Math.cos(yaw) * Math.cos(down),
    y + 20 * Math.sin(yaw) * Math.cos(down),
    z - 20 * Math.sin(down),
  ];
  camera.fov = fov;
  camera.aspect = aspect;
  camera.update();
  return camera;
}
/** What throws a shadow into what `camera` sees, by a sun low enough for them to be long. */
const view = new View();
const lowSun = [0.9, 0.4, 0.15];
const shadesOf = (camera: Camera, sun: number[]): View => {
  const tall = Math.tan((camera.fov * Math.PI) / 360);
  view.look(
    { eye: camera.position, toward: camera.target, half: Math.atan(Math.hypot(tall, tall * camera.aspect)) },
    sun,
  );
  return view;
};

describe('the things in view', () => {
  it('are never too many for the list, in the thickest places there are, on the widest screen', () => {
    // where the most is, by what the blocks and the cells hold
    const places: [number, number, number][] = [];
    for (let k = 0; k < 900; k++) {
      const [x, y] = [land.originX + 150 + 1236 * spread(k, 0), land.originY + 150 + 1236 * spread(k, 1)];
      const q = Math.floor((y - land.originY) / land.cell) * land.squares + Math.floor((x - land.originX) / land.cell);
      if (land.sea[q] > 0) places.push([x, y, land.shade[q]]);
    }
    places.sort((a, b) => b[2] - a[2]);
    let [seen, cast] = [0, 0];
    for (const [x, y] of [...places.slice(0, 60), ...places.filter((_, i) => i % 6 === 0)]) {
      choice.fill(x, y);
      expect(choice.unfilled()).toBeGreaterThan(REACH);
      // with the lens as wide as it goes at speed
      for (const aspect of [1.6, 21 / 9, 32 / 9])
        for (let a = 0; a < 6.28; a += 0.8)
          for (const [up, down] of [
            [6, 0.2],
            [35, 0.5],
          ]) {
            const camera = from(x, y, up, a, down, aspect, fovFor(aspect, CHASE.wide));
            choice.choose(camera.position, camera.viewProjection, 1, shadesOf(camera, lowSun));
            expect(choice.seen.over + choice.cast.over).toBe(0);
            seen = Math.max(seen, choice.seen.total);
            cast = Math.max(cast, choice.cast.total);
          }
    }
    // half as many again before any would be left out, and yet not a list many times too long
    expect(seen).toBeLessThan(KEPT.drawn / 1.5);
    expect(cast).toBeLessThan(KEPT.cast / 1.5);
    expect(seen).toBeGreaterThan(KEPT.drawn / 4);
  }, 30000);

  it('are listed a run after another, each thing once, and each in view and near enough', () => {
    const camera = from(116, -280, 14, 0.6, 0.3, 1.6);
    choice.fill(116, -280);
    choice.choose(camera.position, camera.viewProjection, 1, null);
    const { seen, list, things } = choice;
    expect(seen.total).toBeGreaterThan(500);
    expect(choice.total).toBe(seen.total);
    expect(new Set(list.subarray(0, seen.total)).size).toBe(seen.total);
    let at = 0;
    for (let k = 0; k < seen.many.length; k++) {
      expect(seen.starts[k]).toBe(at);
      for (let i = at; i < at + seen.many[k]; i++) {
        expect(things.shapes[list[i]]).toBe(Math.floor(k / 3));
        const [x, y, z, , reach] = things.told.subarray(list[i] * TOLD, list[i] * TOLD + 5);
        const [ex, ey, ez] = camera.position;
        expect(Math.hypot(x - ex, y - ey, z - ez)).toBeLessThan(reach);
      }
      at += seen.many[k];
    }
    expect(SHAPES.length * 3).toBe(seen.many.length);
  });

  it('are none of them left out while any of it is on the screen, on the level or on a hillside', () => {
    let looked = 0;
    for (const [x, y] of [
      [116, -280],
      [-150, 60],
      [-97, -318],
      [40, -120],
    ])
      for (const yaw of [0.3, 1.9, 3.6, 5.2]) {
        const camera = from(x, y, 7, yaw, 0.35, 1.6);
        choice.fill(x, y);
        choice.choose(camera.position, camera.viewProjection, 1, null);
        const { things } = choice;
        const there = new Set(choice.list.subarray(0, choice.seen.total));
        const m = camera.viewProjection;
        const onScreen = ([px, py, pz]: readonly [number, number, number]): boolean => {
          const at = (r: number) => m[r] * px + m[4 + r] * py + m[8 + r] * pz + m[12 + r];
          const w = at(3);
          return w > 0 && Math.abs(at(0)) < w && Math.abs(at(1)) < w;
        };
        const [ex, ey, ez] = camera.position;
        for (let k = 0; k < things.shapes.length; k++) {
          const [px, py, pz, , reach] = things.told.subarray(k * TOLD, k * TOLD + 5);
          // what a cell no longer has is still in its place, and said nowhere to be there
          if (there.has(k) || !choice.holdsThing(k) || Math.hypot(px - ex, py - ey, pz - ez) >= Math.min(reach, 60))
            continue;
          looked++;
          for (const corner of cornersOf(shapes, things, k, 1))
            if (onScreen(corner))
              throw new Error(`a ${SHAPES[things.shapes[k]]} at ${px}, ${py} is left out, and seen`);
        }
      }
    expect(looked).toBeGreaterThan(2000);
  });

  it('are thinned evenly by the share that is asked for, the same ones each time, and all gone at none', () => {
    const camera = from(116, -280, 14, 0.6, 0.3, 1.6);
    choice.fill(116, -280);
    const at = (density: number) => {
      choice.choose(camera.position, camera.viewProjection, density, null);
      return new Set(choice.list.subarray(0, choice.total));
    };
    const [whole, half, quarter] = [at(1), at(0.5), at(0.25)];
    expect(half.size / whole.size).toBeGreaterThan(0.4);
    expect(half.size / whole.size).toBeLessThan(0.6);
    expect(quarter.size / whole.size).toBeLessThan(0.33);
    for (const k of quarter) expect(half.has(k)).toBe(true);
    for (const k of half) expect(whole.has(k)).toBe(true);
    expect(at(0).size).toBe(0);
  });

  it('throw a shadow though they are off the screen, if it falls on it, and none where none is asked for', () => {
    const camera = from(116, -280, 14, 0.6, 0.3, 1.6);
    choice.fill(116, -280);
    // a sun behind the camera, by which what is behind it throws its shadow on ahead
    choice.choose(camera.position, camera.viewProjection, 1, shadesOf(camera, [-0.8, -0.5, 0.33]));
    const lit = choice.cast.total;
    const seen = new Set(choice.list.subarray(0, choice.seen.total));
    const off = [...choice.list.subarray(choice.seen.total, choice.total)].filter((k) => !seen.has(k)).length;
    expect(lit).toBeGreaterThan(30);
    expect(off).toBeGreaterThan(0);
    choice.choose(camera.position, camera.viewProjection, 1, null);
    expect(choice.cast.total).toBe(0);
  });
});

describe('the cells about the eye', () => {
  it('are all filled at once where it is put down, as far as anything in them is seen', () => {
    for (const [x, y] of [
      [-300, 200],
      [116, -280],
      [410, -239],
    ]) {
      choice.fill(x, y);
      expect(choice.unfilled()).toBeGreaterThan(REACH);
    }
  });

  it('are filled before they can be seen, flown as fast as it will go, any way, at twenty frames a second', () => {
    const fps = 20;
    for (const yaw of [0, 0.4, Math.PI / 4, 2.2, 4]) {
      let [x, y] = [-Math.cos(yaw) * 300, -Math.sin(yaw) * 300];
      choice.fill(x, y);
      let [most, sum] = [0, 0];
      for (let k = 0; k < 20 * fps; k++) {
        // the camera swings about behind it as well
        x += (Math.cos(yaw) * HELICOPTER.maxSpeed * 1.3) / fps;
        y += (Math.sin(yaw) * HELICOPTER.maxSpeed * 1.3) / fps;
        choice.fill(x, y);
        most = Math.max(most, choice.fills);
        sum += choice.fills;
        expect(choice.unfilled()).toBeGreaterThan(REACH);
      }
      // it does go on filling, a row at a time for all the way it has come
      expect(sum).toBeGreaterThan(80 * KEPT.across);
      // and never so many in one frame that it is felt
      expect(most).toBeLessThan(30);
    }
  });
});
