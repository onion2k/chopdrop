/** The stars, the sun and the moon: round the eye wherever it goes, out at night, and never nearer than the land. */
import { describe, expect, it } from 'vitest';
import { CHASE } from '../src/chase';
import { DAY, lightAt, makeLight } from '../src/day';
import { HEAVENS, Heavens } from '../src/heavens';

const eye: [number, number, number] = [120, -300, 80];
const sized = (m: Float32Array, k: number) => Math.hypot(m[16 * k], m[16 * k + 1], m[16 * k + 2]);
const at = (m: Float32Array, k: number): [number, number, number] => [
  m[16 * k + 12] - eye[0],
  m[16 * k + 13] - eye[1],
  m[16 * k + 14] - eye[2],
];
const shown = (m: Float32Array) => Array.from({ length: m.length / 16 }, (_, k) => k).filter((k) => sized(m, k) > 0);
const light = (hour: number) => lightAt(hour, makeLight());
const made = (hour: number) => {
  const h = new Heavens();
  h.step(eye, light(hour));
  return h;
};

describe('the stars', () => {
  it('are out at night, none by day, and come out a few at a time, the brightest first', () => {
    expect(shown(made(13).stars)).toHaveLength(0);
    expect(shown(made(0.5).stars)).toHaveLength(HEAVENS.stars.count);
    let was = 0;
    let some = 0;
    for (let hour = 20; hour < 24; hour += 0.02) {
      const n = shown(made(hour).stars).length;
      expect(n).toBeGreaterThanOrEqual(was);
      if (n > 0 && n < HEAVENS.stars.count) some++;
      was = n;
    }
    expect(some).toBeGreaterThan(10);
    const early = Array.from({ length: 400 }, (_, k) => made(20 + k * 0.01)).find((h) => shown(h.stars).length >= 5)!;
    const full = made(0.5).stars;
    const mean = (ks: number[]) => ks.reduce((s, k) => s + sized(full, k), 0) / ks.length;
    expect(mean(shown(early.stars))).toBeGreaterThan(1.3 * mean(shown(full)));
  });

  it('stand round the eye at one distance, over the level, inside what the camera can see, each facing it', () => {
    const m = made(0.5).stars;
    for (const k of shown(m)) {
      const d = at(m, k);
      const far = Math.hypot(...d);
      expect(far).toBeCloseTo(HEAVENS.distance, 0);
      expect(d[2]).toBeGreaterThan(0);
      // its own z is toward the eye
      const z = [m[16 * k + 8], m[16 * k + 9], m[16 * k + 10]];
      const facing = -(z[0] * d[0] + z[1] * d[1] + z[2] * d[2]) / (Math.hypot(...z) * far);
      expect(facing).toBeCloseTo(1, 4);
    }
    expect(HEAVENS.distance).toBeLessThan(CHASE.far);
    // and past the island and the sea round it, whichever corner the eye is in
    expect(HEAVENS.distance).toBeGreaterThan(3000);
  });

  it('are the same stars every time, spread over the whole sky and not in rows', () => {
    const [a, b] = [made(0.5).stars, made(0.5).stars];
    expect(a).toEqual(b);
    const quarters = [0, 0, 0, 0];
    for (const k of shown(a)) {
      const d = at(a, k);
      quarters[(d[0] > 0 ? 1 : 0) + (d[1] > 0 ? 2 : 0)]++;
    }
    for (const q of quarters) expect(q).toBeGreaterThan(HEAVENS.stars.count / 6);
  });
});

describe('the sun and the moon', () => {
  const bearing = (m: Float32Array) => {
    const d = at(m, 0);
    const l = Math.hypot(...d);
    return d.map((v) => v / l);
  };

  it('stand where their light comes from', () => {
    for (const hour of [8, 11, 13, 17]) {
      const l = light(hour);
      const s = bearing(made(hour).sun);
      s.forEach((v, k) => expect(v, `${hour}`).toBeCloseTo(l.sunDir[k], 4));
    }
    const l = light(1.2);
    bearing(made(1.2).moon).forEach((v, k) => expect(v).toBeCloseTo(l.sunDir[k], 4));
  });

  it('rise and set through the horizon, the sun by day and the moon by night, and are not drawn far under it', () => {
    for (let hour = 0; hour < 24; hour += 0.1) {
      const h = made(hour);
      const up = hour > DAY.rise && hour < DAY.set;
      if (up) expect(shown(h.sun), `${hour}`).toHaveLength(1);
      if (shown(h.sun).length) expect(bearing(h.sun)[2] > 0, `${hour}`).toBe(up);
    }
    expect(shown(made(0.5).sun)).toHaveLength(0);
    expect(shown(made(13).moon)).toHaveLength(0);
    expect(shown(made(0.5).moon).length).toBeGreaterThan(0);
  });

  it('are the same size for as long as they are over the level, so neither is ever seen to come or go but by the horizon', () => {
    const h = new Heavens();
    let [risen, was] = [0, [0, 0]];
    // a frame at a time, right round
    for (let f = 0; f <= DAY.seconds * 60; f += 1) {
      const l = light((f / (DAY.seconds * 60)) * 24);
      h.step(eye, l);
      const now = [sized(h.sun, 0), sized(h.moon, 0)];
      [l.sunAt, l.moonAt].forEach((at, k) => {
        if (f > 0 && Math.abs(now[k] - was[k]) > 1e-3 * HEAVENS.distance * HEAVENS.moon) {
          risen++;
          expect(at[2], `${l.hour.toFixed(2)}`).toBeLessThan(HEAVENS.under + 0.01);
        }
      });
      was = now;
    }
    // each comes and goes once, under it
    expect(risen).toBe(4);
  });

  it('go round with the eye, so neither is ever come any nearer to', () => {
    const h = new Heavens();
    h.step(eye, light(13));
    const was = bearing(h.sun);
    const other: [number, number, number] = [-600, 500, 200];
    h.step(other, light(13));
    const d = [h.sun[12] - other[0], h.sun[13] - other[1], h.sun[14] - other[2]];
    d.forEach((v, k) => expect(v / Math.hypot(...d)).toBeCloseTo(was[k], 6));
  });
});

it('writes nothing while there is nothing to see of it, and says when it has', () => {
  const h = new Heavens();
  h.step(eye, light(0.5));
  expect(h.changed).toEqual({ stars: true, sun: true, moon: true });
  h.step(eye, light(13));
  expect(h.changed.stars).toBe(true);
  h.step(eye, light(13));
  expect(h.changed.stars).toBe(false);
  expect(h.changed.moon).toBe(false);
  expect(h.changed.sun).toBe(true);
});
