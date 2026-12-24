/** The picture settled over its frames: where in a run each one is, when it is at rest, and what is found again where it was. The laying down itself is the graphics card's, and is held by pictures. */
import { Camera } from 'artshape-render/gpu/camera';
import { describe, expect, it } from 'vitest';
import { coneAt } from '../src/heli-lines';
import { bareMetal, blade, painted, rotorArms, rotorCore } from '../src/heli-mesh';
import { HELICOPTER } from '../src/helicopter';
import { placeFrame } from '../src/matrix';
import { aboutAt, footAt, furtherAt, level, placeAt, Run, SETTLE, SPUN, sumOf, weightAt } from '../src/settled';
import { times, undo, wide } from '../src/wide';

/** What the lens is moved by at each frame of a run of `n` with something moving, or with nothing. */
const places = (run: Run, n: number, moving: boolean) =>
  Array.from({ length: n }, () => {
    run.next(moving);
    return run.at;
  });

describe('where in its run a frame is', () => {
  it('goes by the frames drawn since the last cut, whatever was drawn before it', () => {
    const fresh = new Run();
    const long = new Run();
    places(long, 77, true);
    places(long, 9, false);
    long.cut();
    expect(places(long, 50, true)).toEqual(places(fresh, 50, true));
    expect(long.phase).toBe(fresh.phase);
  });

  it('is not moved on by frames in which nothing changed, of which a page draws as many as it has time for', () => {
    const [none, some] = [new Run(), new Run()];
    const before = [places(none, 5, true), places(some, 5, true)];
    expect(before[0]).toEqual(before[1]);
    places(some, 13, false);
    expect(places(none, 5, true)).toEqual(places(some, 5, true));
  });

  it('begins again at the first place once nothing changes, whatever it was at, and is at rest after so many', () => {
    for (const moved of [1, 7, 40]) {
      const run = new Run();
      places(run, moved, true);
      const still = places(run, SETTLE.rest, false);
      expect(still).toEqual(Array.from({ length: SETTLE.rest }, (_, k) => k));
      expect(run.last, 'the last of them is drawn').toBe(true);
      expect(run.resting).toBe(false);
      run.next(false);
      expect(run.resting).toBe(true);
      expect(run.last).toBe(false);
      places(run, 500, false);
      expect(run.resting, 'and it stays so').toBe(true);
      run.next(true);
      expect(run.resting, 'until something moves').toBe(false);
    }
  });

  it('is not at rest while anything moves, nor just after a cut', () => {
    const run = new Run();
    places(run, SETTLE.rest * 2, true);
    expect(run.resting).toBe(false);
    places(run, SETTLE.rest + 1, false);
    expect(run.resting).toBe(true);
    run.cut();
    expect(run.resting).toBe(false);
    // what is drawn after a cut is drawn by the frame, though nothing the page knows of has changed since
    run.next(false);
    expect(run.still).toBe(0);
    expect(run.fresh).toBe(true);
    run.next(false);
    expect(run.still).toBe(1);
    expect(run.fresh).toBe(false);
  });
});

describe('where in a pixel a frame is drawn', () => {
  it('is all over it by turns, and as much to one side as to the other', () => {
    const all = Array.from({ length: SETTLE.rest }, (_, n) => placeAt(n));
    expect(new Set(all.map(String)).size).toBe(SETTLE.rest);
    for (const k of [0, 1]) {
      for (const p of all) expect(Math.abs(p[k])).toBeLessThanOrEqual(0.5);
      expect(Math.abs(all.reduce((sum, p) => sum + p[k], 0) / all.length)).toBeLessThan(0.03);
    }
    // any eight one after another have something in every quarter of it
    for (let from = 0; from + 8 <= all.length; from++) {
      const quarters = new Set(all.slice(from, from + 8).map(([x, y]) => (x < 0 ? 0 : 1) + (y < 0 ? 0 : 2)));
      expect(quarters.size, `from ${from}`).toBe(4);
    }
  });

  it('leaves no pixel of the screen with little drawn near it, though the scene is drawn at half of them each way', () => {
    for (const share of [1, 0.72, 0.6, 0.5]) {
      let least = Infinity,
        most = 0;
      // the pixels of the screen, by where in one of the drawn their middles fall
      for (let j = 0; j < 12; j++)
        for (let i = 0; i < 12; i++) {
          let sum = 0;
          for (let n = 0; n < SETTLE.rest; n++) {
            const [x, y] = placeAt(n);
            for (let b = -2; b <= 2; b++)
              for (let a = -2; a <= 2; a++)
                sum += weightAt(((a + 0.5 + x - i / 12) / share) ** 2 + ((b + 0.5 + y - j / 12) / share) ** 2);
          }
          least = Math.min(least, sum);
          most = Math.max(most, sum);
        }
      expect(least, `${share}`).toBeGreaterThan(SETTLE.rest * share * share * 0.6);
      expect(most / least, `${share}`).toBeLessThan(1.6);
    }
  });
});

describe('where the rotor is, which is looked for as far back as it has turned', () => {
  const { mastTop } = HELICOPTER.size;
  /** Every corner of a mesh, tipped up by `cone` about the hub and stood `up`, as how far out it is and how far over the hub. */
  const corners = ({ positions: p }: { positions: Float32Array }, up: number, cone = 0) =>
    Array.from({ length: p.length / 3 }, (_, i) => {
      const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
      const c = Math.cos(cone), s = Math.sin(cone); // prettier-ignore
      return { out: Math.hypot(x * c - z * s, y), up: z * c + x * s + up };
    });
  const within = ({ out, up }: { out: number; up: number }) =>
    out < SPUN.reach && up > -SPUN.under - out * SPUN.droop && up < SPUN.over;

  it('has every part of a blade in it, hanging at rest and lifted as fast as one is seen, and the arms that hold it', () => {
    for (const cone of [coneAt(HELICOPTER.rotorIdle, 0), coneAt(9, 1)])
      expect(corners(blade(), 0, cone).filter((c) => !within(c))).toEqual([]);
    expect(corners(rotorArms(), 0).filter((c) => !within(c) && c.up > -SPUN.under)).toEqual([]);
  });

  it('has nothing in it that stands still, nor so has any blade to strike', () => {
    for (const mesh of [painted(), bareMetal()]) expect(corners(mesh, -mastTop).filter(within)).toEqual([]);
    expect(corners(rotorCore(), 0).some(within), 'and the hub is in it').toBe(true);
  });
});

describe('what is found again where it was', () => {
  const camera = new Camera();
  camera.position = [1260.5, -940.25, 61];
  camera.target = [1249, -930, 57];
  camera.fov = 55;
  camera.aspect = 1.728;
  camera.near = 0.5;
  camera.far = 6000;

  it('is found to a hundredth of a pixel, near and far, as far out as the island goes', () => {
    camera.update();
    const [through, back, both] = [wide(), wide(), wide()];
    times(through, camera.projection, camera.view);
    expect(undo(back, through)).toBe(true);
    times(both, through, back);
    for (let k = 0; k < 16; k++) expect(both[k]).toBeCloseTo(k % 5 === 0 ? 1 : 0, 6);
    const single = new Float32Array(both);
    for (const [x, y, z] of [
      [0.9, -0.9, 0.95],
      [-0.4, 0.7, 0.9999],
    ]) {
      const at = [0, 1, 3].map((r) => single[r] * x + single[r + 4] * y + single[r + 8] * z + single[r + 12]);
      expect(Math.abs(at[0] / at[2] - x) * 1296).toBeLessThan(0.01);
      expect(Math.abs(at[1] / at[2] - y) * 750).toBeLessThan(0.01);
    }
  });

  it('is let go of on the further side of an edge alone, by the depths there, as far off as a thing is passed', () => {
    camera.update();
    const { projection } = camera;
    const deep = (off: number) => (projection[10] * -off + projection[14]) / off;
    const [from, whole] = SETTLE.behind;
    for (const off of [8, 30, 60, 200]) {
      // its own side, and the next of its faces
      expect(furtherAt(deep(off), deep(off))).toBe(0);
      expect(furtherAt(deep(off + 0.1), deep(off)), `${off} m off`).toBeLessThan(from);
      // and the ground behind it, or another of its legs across from the first
      expect(furtherAt(deep(off * 1.3), deep(off))).toBeCloseTo(0.3, 1);
      expect(furtherAt(deep(off * 1.3), deep(off))).toBeGreaterThan(whole);
      expect(furtherAt(1, deep(off)), 'and the sky').toBeGreaterThan(whole);
    }
  });

  it('is nowhere for a matrix that nothing undoes', () => {
    expect(undo(wide(), new Float64Array(16))).toBe(false);
  });

  it('on the helicopter is all of it down to its skids once it is off the ground, and never the ground under it', () => {
    // the tubes of its skids are nine centimetres thick, and stand on the ground at nought
    expect(footAt(0), 'landed, its skids are as still as what they stand on').toBeGreaterThan(0.09);
    expect(footAt(0.25)).toBeLessThan(0);
    expect(footAt(40)).toBe(footAt(0.25));
    for (let height = 0; height < 1; height += 0.01) {
      expect(footAt(height) + height, `${height}`).toBeGreaterThan(0.05);
      expect(footAt(height + 0.01)).toBeLessThanOrEqual(footAt(height));
    }
    const frame = new Float32Array(16);
    placeFrame(frame, 0, 1, 2, 3, 0.4, 0.1, -0.1);
    expect(undo(wide(), frame)).toBe(true);
  });
});

describe('what hangs under the helicopter', () => {
  it('goes where that goes and turns as it turns, and hangs straight however it leans', () => {
    const leaning = new Float32Array(16);
    placeFrame(leaning, 0, 30, -12, 9, 0.7, 0.35, -0.3);
    const upright = new Float32Array(16);
    placeFrame(upright, 0, 30, -12, 9, 0.7, 0, 0);
    const hung = wide();
    level(hung, leaning);
    const at = (m: ArrayLike<number>, x: number, y: number, z: number) =>
      [0, 1, 2].map((k) => m[k] * x + m[k + 4] * y + m[k + 8] * z + m[k + 12]);
    expect(at(hung, 0, 0, -6).map((v) => +v.toFixed(5))).toEqual([30, -12, 3]);
    // its nose is pressed down by its lean, but it is the same way it points
    const [x, y] = at(hung, 1, 0, 0);
    const [ux, uy] = at(upright, 1, 0, 0);
    expect(Math.atan2(y + 12, x - 30)).toBeCloseTo(Math.atan2(leaning[1], leaning[0]), 6);
    expect(Math.hypot(x - ux, y - uy)).toBeLessThan(0.15);
  });
});

describe('what a list of numbers holds', () => {
  const held = Float32Array.from({ length: 64 }, (_, k) => Math.sin(k) * 300);
  it('is the same written over with the same, and other when any one of them is, or two change places', () => {
    const was = sumOf(held, 64);
    expect(sumOf(Float32Array.from(held), 64)).toBe(was);
    for (let k = 0; k < 64; k++) {
      const other = Float32Array.from(held);
      other[k] += 0.001;
      expect(sumOf(other, 64), `the ${k}th`).not.toBe(was);
      [other[k], other[(k + 1) % 64]] = [held[(k + 1) % 64], held[k]];
      expect(sumOf(other, 64), `the ${k}th and the next`).not.toBe(was);
    }
  });

  it('is no more than is asked after, and is other for a longer list of nothing', () => {
    const longer = new Float32Array(80);
    longer.set(held);
    expect(sumOf(longer, 64)).toBe(sumOf(held, 64));
    longer[70] = 5;
    expect(sumOf(longer, 64)).toBe(sumOf(held, 64));
    expect(sumOf(new Float32Array(16), 16)).not.toBe(sumOf(new Float32Array(32), 32));
  });

  it('has the range of the colours round a place move smoothly from one drawn pixel to the next', () => {
    // the middle, along one side, of a row of drawn pixels every other one of which is light, as the shader works it out
    const light = (n: number) => (n % 2 === 0 ? 1 : 0);
    const middleAt = (p: number) => {
      const q = Math.floor(p);
      let [sum, all] = [0, 0];
      for (let k = q - 1; k <= q + 1; k++) {
        const w = aboutAt(k + 0.5 - p);
        sum += light(k) * w;
        all += w;
      }
      return sum / all;
    };
    let most = 0;
    for (let p = 2; p < 6; p += 0.01) most = Math.max(most, Math.abs(middleAt(p + 0.01) - middleAt(p)));
    expect(most).toBeLessThan(0.02);
    expect(aboutAt(1.5)).toBe(0);
    expect(aboutAt(0)).toBe(1);
  });
});
