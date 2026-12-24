/** The main rotor as it is seen turning: that its disc is where the blades are, is found from any place on the screen, and trails behind them. */
import { Camera } from 'artshape-render/gpu/camera';
import { describe, expect, it } from 'vitest';
import { drawHelicopter, HELICOPTER_GROUPS } from '../src/heli-draw';
import { BLUR } from '../src/heli-lines';
import { BLADES, blade } from '../src/heli-mesh';
import { HELICOPTER } from '../src/helicopter';
import { placeFrame } from '../src/matrix';
import { EDGE_ON, OVER, PAINT, RotorDisc, coneAt, coveredAt, darkAt, lowAt, rimAt, thickAt } from '../src/rotor-disc';

const { rotorRadius, mastTop } = HELICOPTER.size;
const LIGHT = {
  sunDir: [0.3, 0.2, 0.93],
  sunColour: [3, 2.9, 2.6],
  horizon: [0.6, 0.7, 0.9],
  ambient: 0.8,
  dark: 0,
};
const pose = (more = {}) => ({
  x: 310,
  y: -220,
  z: 41,
  yaw: 0.7,
  pitch: 0.12,
  roll: -0.2,
  rotor: 1.1,
  tailRotor: 0,
  rotorSpeed: HELICOPTER.rotorFull,
  thrust: 1,
  ...more,
});
const dark = { count: 0, lights: [] };

/** The disc's numbers as they are handed over, for the helicopter so and seen from there. */
function told(
  h: ReturnType<typeof pose>,
  eye: [number, number, number],
  lamps: Parameters<RotorDisc['turn']>[2] = dark,
) {
  const camera = new Camera();
  camera.position = eye;
  camera.target = [h.x, h.y, h.z + 2];
  camera.fov = 52;
  camera.aspect = 1.728;
  camera.near = 0.5;
  camera.far = 6000;
  camera.update();
  const craft = new Float32Array(16);
  placeFrame(craft, 0, h.x, h.y, h.z, h.yaw, h.pitch, h.roll);
  const disc = new RotorDisc();
  disc.turn(h, LIGHT, lamps);
  const data = new Float32Array(disc.floats + 3).fill(NaN);
  disc.write(data, 3, camera, craft);
  return { data: data.subarray(3), camera, craft };
}

/** Where on the disc, in metres about its hub, a place on the screen is, nearest first: as the shader finds it, from the same numbers. */
function found(data: Float32Array, x: number, y: number) {
  const at = (o: number, k = 0) => data[o + k];
  const w = at(OVER.x, 3) * x + at(OVER.y, 3) * y + at(OVER.far, 3);
  const eye = [0, 1, 2].map((k) => at(OVER.eye, k));
  const way = [0, 1, 2].map((k) => (at(OVER.x, k) * x + at(OVER.y, k) * y + at(OVER.far, k)) / w - eye[k]);
  const c = at(OVER.lens, 3);
  const [ee, dd, p] = [eye[0] ** 2 + eye[1] ** 2, way[0] ** 2 + way[1] ** 2, eye[0] * way[0] + eye[1] * way[1]];
  const a = way[2] ** 2 - c * c * dd;
  const b = eye[2] * way[2] - c * c * p;
  const root = Math.abs(c) * Math.sqrt(Math.max(0, way[2] ** 2 * ee + eye[2] ** 2 * dd - 2 * eye[2] * way[2] * p - c * c * (dd * ee - p * p))); // prettier-ignore
  return [(-b - root) / a, (-b + root) / a]
    .filter((t) => t > 0 && (eye[2] + t * way[2]) * c > 0)
    .sort((s, t) => s - t)
    .map((t) => {
      const local = [0, 1, 2].map((k) => eye[k] + t * way[k]);
      const deep = [0, 1, 2].reduce((sum, k) => sum + at(OVER.deep, k) * local[k], at(OVER.deep, 3));
      return { local, z: at(OVER.lens, 0) + at(OVER.lens, 1) / deep };
    });
}

describe('the disc', () => {
  it('is found from the screen where it is, and as deep as the scene has it, from behind, from beside, from under and near its own level', () => {
    const h = pose();
    for (const eye of [
      [298, -230, 47],
      [310, -206, 45],
      [303, -214, 30],
      [320, -230, 44.4],
    ] as [number, number, number][]) {
      const { data, camera, craft } = told(h, eye);
      const cone = data[OVER.lens + 3];
      for (const r of [0.8, 2.5, rotorRadius])
        for (let turn = 0; turn < 6.28; turn += 0.7) {
          const local = [Math.cos(turn) * r, Math.sin(turn) * r, cone * r];
          const [lx, ly, lz] = [local[0], local[1], local[2] + mastTop];
          const world = [0, 1, 2].map((k) => craft[k] * lx + craft[k + 4] * ly + craft[k + 8] * lz + craft[k + 12]);
          const m = camera.viewProjection;
          const clip = [0, 1, 2, 3].map((k) => m[k] * world[0] + m[k + 4] * world[1] + m[k + 8] * world[2] + m[k + 12]);
          const hits = found(data, clip[0] / clip[3], clip[1] / clip[3]);
          const near = Math.min(...hits.map((q) => Math.hypot(...q.local.map((v, k) => v - local[k]))));
          expect(near, `${eye.join()} at ${r}, ${turn}`).toBeLessThan(0.02);
          const hit = hits.find((q) => Math.hypot(...q.local.map((v, k) => v - local[k])) === near)!;
          expect(hit.z).toBeCloseTo(clip[2] / clip[3], 5);
        }
    }
  });

  it('is drawn when the blades are not, and stands where they stood: no jump as the one gives way to the other', () => {
    const pools = Array.from({ length: HELICOPTER_GROUPS }, () => new Float32Array(16 * 16));
    const counts = pools.map(() => 0);
    const tips = blade().positions;
    let tip = 0;
    for (let v = 0; v < tips.length; v += 3) if (tips[v] > tips[tip]) tip = v;
    for (const thrust of [0, 1]) {
      const h = { ...pose({ rotorSpeed: BLUR.from - 1e-6, thrust }), x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
      drawHelicopter(pools, counts, h);
      const blades = pools[6];
      const high = blades[2] * tips[tip] + blades[6] * tips[tip + 1] + blades[10] * tips[tip + 2] + blades[14];
      expect(told(h, [-12, 0, 6]).data[OVER.eye + 3], 'the blades themselves').toBe(0);
      const over = { ...h, rotorSpeed: BLUR.from + 1e-6 };
      expect(told(over, [-12, 0, 6]).data[OVER.eye + 3], 'their blur').toBe(1);
      expect(Math.abs(mastTop + coneAt(over.rotorSpeed, thrust) * rotorRadius - high), `${thrust}`).toBeLessThan(0.06);
    }
  });

  it('is coned up as it pulls, more the harder, and never lies so flat that it cannot be found', () => {
    expect(coneAt(HELICOPTER.rotorFull, 1)).toBeGreaterThan(coneAt(HELICOPTER.rotorFull, 0));
    expect(coneAt(HELICOPTER.rotorFull, 1)).toBeGreaterThan(coneAt(BLUR.from, 1));
    for (let speed = BLUR.from + 0.01; speed <= HELICOPTER.rotorFull; speed += 0.05)
      expect(Math.abs(told(pose({ rotorSpeed: speed }), [298, -230, 47]).data[OVER.lens + 3])).toBeGreaterThan(5e-4);
  });

  it('is lit by the lamps it is near, and by none that shines the other way or is out of reach', () => {
    const h = pose();
    const lamp = (more: object) => ({
      count: 1,
      lights: [{ position: [310, -220, 38], radius: 34, colour: [1, 0.8, 0.6], intensity: 5, ...more }],
    });
    const lit = (lamps: object) => told(h, [298, -230, 47], lamps as never).data[OVER.lamp];
    expect(lit(dark)).toBe(0);
    expect(lit(lamp({}))).toBeGreaterThan(0);
    expect(lit({ ...lamp({}), count: 0 })).toBe(0);
    expect(lit(lamp({ position: [400, -220, 38] }))).toBe(0);
    expect(lit(lamp({ direction: [0, 0, -1], cone: [8, 26] }))).toBe(0);
    expect(lit(lamp({ direction: [0, 0, 1], cone: [8, 26] }))).toBeGreaterThan(0);
  });

  it('has a lamp’s light on its paint and mirrors none of it, or by a fire at night it is a plate of orange', () => {
    const h = pose();
    const fire = {
      count: 1,
      lights: [{ position: [310, -200, 30], radius: 90, colour: [1, 0.4, 0.1], intensity: 60 }],
    };
    const [by, off] = [fire, dark].map((lamps) => told(h, [298, -230, 47], lamps as never).data);
    // one lamp to a side of it is not a whole sky of its colour, which is what the disc mirrors seen low
    for (let k = 0; k < 4; k++) expect(by[OVER.sky + k]).toBe(off[OVER.sky + k]);
    expect(by[OVER.lamp]).toBeGreaterThan(1);
    // and one frame's lamps are not left lying for the next
    const disc = new RotorDisc();
    const { camera, craft } = told(h, [298, -230, 47]);
    const data = new Float32Array(disc.floats);
    for (const lamps of [fire, dark]) disc.turn(h, LIGHT, lamps as never);
    disc.write(data, 0, camera, craft);
    expect(data[OVER.lamp]).toBe(0);
    const { wgsl } = disc;
    expect(wgsl.match(/over\.lamp/g)).toHaveLength(1);
    expect(wgsl).toMatch(/light = paint \* \([^;]*over\.lamp\.rgb[^;]*;/);
  });
});

describe('a blade’s blur', () => {
  const gap = (Math.PI * 2) / BLADES;
  it('covers each place on the disc for as much of the time, all the way round, as the blades cover of it', () => {
    for (const swept of [0.13, 0.3, 0.45])
      for (const wide of [0.05, 0.2]) {
        let sum = 0;
        const n = 4000;
        for (let k = 0; k < n; k++) sum += coveredAt(((k + 0.5) / n - 0.5) * gap, wide, swept, gap);
        expect(sum / n).toBeCloseTo(wide / gap, 3);
      }
  });

  it('trails behind the blade, which turns toward greater angles, and does not go before it', () => {
    expect(coveredAt(-0.2, 0.05, 0.45, gap)).toBeGreaterThan(0.05);
    expect(coveredAt(0.2, 0.05, 0.45, gap)).toBe(0);
    // and the angle it is drawn from is the rotor's own
    expect(told(pose({ rotor: 2.3 }), [298, -230, 47]).data[OVER.turn]).toBeCloseTo(2.3, 6);
  });

  it('at full speed ends where the next begins, and slower is as short as the blades it came from were sharp', () => {
    const swept = (rotorSpeed: number) => told(pose({ rotorSpeed }), [298, -230, 47]).data[OVER.turn + 1];
    const aFrame = HELICOPTER.rotorFull / 60;
    expect(swept(HELICOPTER.rotorFull)).toBeCloseTo(aFrame, 5);
    expect(swept(BLUR.from + 1e-6)).toBeLessThan((0.51 * BLUR.from) / 60);
    let was = 0;
    for (let speed = BLUR.from + 0.01; speed <= HELICOPTER.rotorFull; speed += 0.1) {
      expect(swept(speed)).toBeGreaterThan(was);
      was = swept(speed);
    }
  });

  it('is a disc that turns, and not five paddles that jump: no place on it is by turns dark and clear from one frame to the next', () => {
    const aFrame = HELICOPTER.rotorFull / 60;
    for (const [r, low] of [1.5, 2.6, 3.6, 4.1].flatMap((r) => [0, 0.5, 1].map((low) => [r, low]))) {
      let [least, most, sum] = [1, 0, 0];
      const n = 240;
      for (let k = 0; k < n; k++) {
        const share = darkAt((((k * aFrame) / gap + 0.5) % 1) * gap - gap / 2, r, aFrame, gap, low);
        [least, most, sum] = [Math.min(least, share), Math.max(most, share), sum + share / n];
      }
      expect((most - least) / 2, `${r} out, ${low}`).toBeLessThan(0.6 * sum);
      expect(most - least, `${r} out, ${low}`).toBeLessThan(0.4);
      expect(least, `${r} out, ${low}`).toBeGreaterThan(0.45 * sum);
    }
  });
});

describe('what is seen of the disc', () => {
  const gap = (Math.PI * 2) / BLADES;
  const aFrame = HELICOPTER.rotorFull / 60;

  it('is a blur that thickens where a blade is, and no pane: much thinner between the smears than on them, however low it is seen from', () => {
    for (const r of [1.5, 2.6, 3.4])
      for (const low of [0, 0.5, 1]) {
        const round = Array.from({ length: 200 }, (_, k) => darkAt((k / 200 - 0.5) * gap, r, aFrame, gap, low));
        expect(Math.min(...round), `${r} out, ${low}`).toBeLessThan(0.55 * Math.max(...round));
      }
  });

  it('is thickest in the middle of a smear and thin at both its ends, with as much of it in all', () => {
    const all = Array.from({ length: 1000 }, (_, k) => thickAt((k + 0.5) / 1000));
    expect(all.reduce((sum, v) => sum + v / 1000, 0)).toBeCloseTo(1, 3);
    for (const end of [0, 1]) expect(thickAt(end)).toBeLessThan(0.4 * thickAt(0.5));
  });

  it('goes to nothing at the paths of the tips with no edge there, the longer about it the lower it is seen from', () => {
    for (const [low, most] of [
      [0, 0.6],
      [1, 0.2],
    ]) {
      expect(rimAt(rotorRadius, low)).toBe(0);
      expect(rimAt(rotorRadius - 1, low), 'and is all there within it').toBe(1);
      for (let r = 0; r < rotorRadius; r += 0.01)
        expect(rimAt(r, low) - rimAt(r + 0.1, low), `${r} out, ${low}`).toBeLessThan(most);
    }
  });

  it('has no hoop of paint round it: the bands at the tips are not much brighter than the blades that carry them', () => {
    const bright = ([r, g, b]: readonly number[]) => 0.21 * r + 0.72 * g + 0.07 * b;
    for (const band of [PAINT.band, PAINT.tip]) expect(bright(band)).toBeLessThan(2.5 * bright(PAINT.blade));
  });
});

describe('the disc seen edge on', () => {
  it('has its beacon’s glow on it, as bright as the beacon is', () => {
    const h = pose(),
      disc = new RotorDisc();
    const data = new Float32Array(disc.floats);
    for (const glow of [0, 0.4, 1]) {
      disc.turn(h, LIGHT, dark, glow);
      disc.write(data, 0, { ...told(h, [298, -230, 47]).camera } as never, told(h, [298, -230, 47]).craft);
      expect(data[OVER.turn + 3]).toBeCloseTo(glow, 6);
    }
  });

  it('comes on by degrees as the eye comes down to it, and not at all from over it, where the blades are seen', () => {
    for (const [side, from] of [
      [-1, EDGE_ON.over],
      [1, EDGE_ON.under],
    ] as const) {
      expect(lowAt(side)).toBe(0);
      expect(lowAt(side * from)).toBe(0);
      expect(lowAt(side * 1e-9)).toBeCloseTo(1, 6);
      let was = 0;
      for (let z = from; z > 0; z -= 0.005) {
        expect(lowAt(side * z)).toBeGreaterThanOrEqual(was);
        expect(lowAt(side * z) - was).toBeLessThan(0.03);
        was = lowAt(side * z);
      }
    }
  });
});
