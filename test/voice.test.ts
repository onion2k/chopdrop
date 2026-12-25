/** What is heard all the while: the rotor by how it is flown, the fires by how near they are, and never a jump in either. */
import { describe, expect, it } from 'vitest';
import { Helicopter, HELICOPTER, HOVER_LIFT, IDLE, type Controls } from '../src/helicopter';
import { PATCH } from '../src/fire';
import { seeded } from '../src/random';
import { BEAT, fireHeard, LOOPS, makeVoice, VOICE, voiceOf, workOf } from '../src/voice';
import { flatGround } from './helpers';

const flying = () => {
  const ground = { ...flatGround(), bounds: { minX: -9000, minY: -9000, maxX: 9000, maxY: 9000 } };
  return new Helicopter(ground, { x: 0, y: 0, yaw: 0 });
};
const fly = (h: Helicopter, seconds: number, controls: Partial<Controls>, dt = 1 / 60) => {
  for (let k = 0; k < Math.round(seconds / dt); k++) h.step(dt, { ...IDLE, ...controls });
};
const heard = (h: Helicopter) => structuredClone(voiceOf(h, makeVoice()));

describe('the rotor', () => {
  it('beats slowly on the ground, and has come up to its full beat as it leaves it', () => {
    const h = flying();
    fly(h, 2, {});
    const idle = heard(h);
    expect(idle.idle.gain).toBeCloseTo(VOICE.mix.idle, 2);
    expect(idle.idle.pitch).toBeCloseTo(1, 2);
    expect([idle.full.gain, idle.slap.gain, idle.air.gain]).toEqual([0, 0, 0]);
    fly(h, 4, { lift: 1 });
    const up = heard(h);
    expect(up.idle.gain).toBe(0);
    expect(up.full.pitch).toBeGreaterThan(0.95);
    expect(up.whine.pitch, 'and the turbine with it').toBeGreaterThan(idle.whine.pitch + 0.3);
  });

  it('is heard to work: harder climbing and in a hard turn than flying level, and least coming down', () => {
    const h = flying();
    h.place(0, 0, 60, 0);
    fly(h, 4, { lift: HOVER_LIFT });
    const hover = heard(h);
    fly(h, 1.5, { lift: 1 });
    const climb = heard(h);
    fly(h, 6, { forward: 1 });
    const level = heard(h);
    fly(h, 2, { forward: 1, turn: 1 });
    const turn = heard(h);
    h.place(0, 0, 150, 0);
    fly(h, 3, { lift: -1 });
    const down = heard(h);
    expect(climb.slap.gain).toBeGreaterThan(1.8 * hover.slap.gain);
    expect(turn.slap.gain).toBeGreaterThan(1.4 * level.slap.gain);
    expect(down.full.gain).toBeLessThan(hover.full.gain + 1e-6);
    expect(turn.full.pitch, 'and droops a hair').toBeLessThan(level.full.pitch);
    expect(level.air.gain).toBeGreaterThan(20 * hover.air.gain);
  });

  for (const rate of [30, 60, 144])
    it(`never jumps, in loudness or in pitch, flown anyhow at ${rate} frames a second`, () => {
      const random = seeded(rate);
      const h = flying();
      const voice = makeVoice();
      let was = heard(h);
      let most = 0;
      let controls: Controls = { ...IDLE };
      for (let k = 0; k < 90 * rate; k++) {
        if (random() < 1.2 / rate)
          controls = {
            forward: Math.floor(random() * 3) - 1,
            turn: Math.floor(random() * 3) - 1,
            lift: Math.floor(random() * 3) - 1,
            strafe: Math.floor(random() * 3) - 1,
          };
        h.step(1 / rate, controls);
        voiceOf(h, voice);
        for (const name of LOOPS) {
          const { gain, pitch } = voice[name];
          expect(gain, name).toBeGreaterThanOrEqual(0);
          expect(gain, name).toBeLessThanOrEqual(VOICE.mix[name] + 1e-9);
          expect(pitch, name).toBeGreaterThan(0.25);
          expect(pitch, name).toBeLessThanOrEqual(3);
          // as the rotor spools up, the quickest there is: 2.8 of its full speed a second, over a rise that is steepest at 3.3 to one
          expect(Math.abs(gain - was[name].gain) * rate, `${name}, its loudness`).toBeLessThan(9.4 * VOICE.mix[name]);
          // the rotor spools up at 2.8 of its full speed a second at the most, and the ground's beat, made at the share of it that idling is, by as much of its own
          if (gain > 0.05 * VOICE.mix[name])
            expect(Math.abs(pitch - was[name].pitch) * rate, `${name}, its pitch`).toBeLessThan(
              name === 'idle' ? 3 / BEAT.idle : 3,
            );
          most = Math.max(most, name === 'slap' ? gain : 0);
        }
        was = structuredClone(voice);
      }
      expect(most, 'and it was worked hard at some time').toBeGreaterThan(0.6 * VOICE.mix.slap);
    });

  it('is worked no harder than there is to work it, and not at all with no pull', () => {
    const all = { rotorSpeed: HELICOPTER.rotorFull, thrust: 1, vz: 12, yawRate: 1.7, speed: 26, pitch: 0.5 };
    expect(workOf(all)).toBe(1);
    expect(workOf({ ...all, thrust: 0 })).toBe(0);
  });
});

describe('a fire', () => {
  const at = (x: number, y: number, states: number[] = [PATCH.burning]) => ({
    states,
    place: { patches: states.map(() => ({ x, y, z: 20 })) },
  });
  const hear = (fires: ReturnType<typeof at>[], look = [0, 1], z = 20) => {
    const out = { gain: 9, pitch: 9, pan: 9 };
    fireHeard(fires, PATCH.burning, { x: 0, y: 0, z }, look[0], look[1], out);
    return out;
  };

  it('is louder the nearer it is, not heard from 150 m, and not at all where none burns', () => {
    const gains = [150, 149, 100, 50, 10, 0].map((d) => hear([at(0, d)]).gain);
    expect(gains[0]).toBe(0);
    expect(gains[1]).toBeLessThan(0.01);
    for (let k = 1; k < gains.length; k++) expect(gains[k]).toBeGreaterThan(gains[k - 1]);
    expect(hear([at(0, 10, [PATCH.out, PATCH.unburnt])])).toEqual({ gain: 0, pitch: 1, pan: 0 });
    expect(hear([])).toEqual({ gain: 0, pitch: 1, pan: 0 });
  });

  it('is as far off from high over it as from beside it', () => {
    expect(hear([at(0, 0)], [0, 1], 120).gain).toBeCloseTo(hear([at(0, 100)]).gain, 9);
    expect(hear([at(0, 0)], [0, 1], 180).gain).toBe(0);
  });

  it('is louder the more of it burns, up to a most', () => {
    const one = hear([at(0, 40)]).gain;
    const ten = hear([at(0, 40, Array<number>(10).fill(PATCH.burning))]).gain;
    expect(ten).toBeGreaterThan(1.8 * one);
    expect(hear([at(0, 0, Array<number>(20).fill(PATCH.burning))]).gain).toBe(VOICE.mix.fire);
  });

  it('is heard from the side it is on, whichever way is looked, and from the middle right under', () => {
    expect(hear([at(60, 0)]).pan).toBeCloseTo(0.8);
    expect(hear([at(-60, 0)]).pan).toBeCloseTo(-0.8);
    expect(hear([at(-60, 0)], [0, -3]).pan).toBeCloseTo(0.8);
    expect(hear([at(0, 60)]).pan).toBeCloseTo(0);
    expect(Math.abs(hear([at(1, 0)]).pan)).toBeLessThan(0.05);
    expect(hear([at(60, 0), at(-60, 0)]).pan).toBeCloseTo(0);
  });
});
