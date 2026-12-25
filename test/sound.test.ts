/** What the game is heard by: a sound for everything it tells of, nothing before the player acts, nothing kept for later, and never too many at once. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEvents } from '../src/game';
import { seeded } from '../src/random';
import { EVENTS, GameSound, SOUND, toldBoth, type Going } from '../src/sound';
import { BEDS, makeSounds, RATE, SHORT, type Made } from '../src/sounds';
import { LOUDNESS, SOUND_LEVELS, toggled } from '../src/sound-level';
import { LOOPS } from '../src/voice';

/** A stand-in for the package: what was asked of it, and nothing made. */
const asked = vi.hoisted(() => ({
  made: 0,
  capacity: 0,
  loaded: [] as string[],
  played: [] as { name: string; gain: number; pitch: number; at?: number }[],
  loops: [] as { name: string; gain: number; pitch: number; pan: number; sets: number }[],
}));
vi.mock('artshape-sound/audio', () => ({
  Audio: class {
    time = 100;
    voices = 0;
    constructor({ capacity }: { capacity: number }) {
      asked.made++;
      asked.capacity = capacity;
    }
    get loops() {
      return asked.loops.length;
    }
    loadSamples(name: string) {
      asked.loaded.push(name);
    }
    play(name: string, options: { gain: number; pitch: number; at?: number }) {
      asked.played.push({ name, ...options });
    }
    loop(name: string, { gain, pitch, pan }: { gain: number; pitch: number; pan: number }) {
      const loop = { name, sets: 0, was: { gain, pitch, pan } };
      for (const key of ['gain', 'pitch', 'pan'] as const)
        Object.defineProperty(loop, key, {
          get: () => loop.was[key],
          set: (v: number) => {
            loop.was[key] = v;
            loop.sets++;
          },
        });
      asked.loops.push(loop as never);
      return loop;
    }
  },
}));

/** A browser's context, as far as it is used here: refused until the player has acted, if it is to be. */
const browser = () => {
  const gain = { value: 0, to: NaN, setTargetAtTime: (v: number) => (gain.to = v) };
  const context = {
    state: 'suspended',
    currentTime: 0,
    refuses: 0,
    destination: {},
    gain,
    createGain: () => ({ gain, connect: () => undefined }),
    resume: vi.fn(() => {
      if (context.refuses-- > 0) return Promise.reject(new Error('not yet'));
      context.state = 'running';
      return Promise.resolve();
    }),
  };
  return context;
};

const all: Made = [...LOOPS, ...(Object.keys(SHORT) as (keyof typeof SHORT)[])].map((name) => ({ name, takes: [new Float32Array(4)] })); // prettier-ignore
let now = 0;
let context: ReturnType<typeof browser>;
const build = (options: Partial<ConstructorParameters<typeof GameSound>[0]> = {}) =>
  new GameSound({
    context: () => context as never,
    make: () => Promise.resolve(all),
    random: seeded(1),
    clock: () => now,
    level: 'medium',
    ...options,
  });
/** Woken by a key, and drawn until every sound is in. */
const awake = async (options = {}) => {
  const sound = build(options);
  sound.wake();
  await Promise.resolve();
  await Promise.resolve();
  for (let k = 0; k < all.length + 2; k++) sound.frame();
  return sound;
};
const names = () => asked.played.splice(0).map((p) => p.name);
const still: Going = { helicopter: { landed: false, speed: 0 }, winch: { spot: null }, finds: { pinged: false } };

beforeEach(() => {
  now = 50;
  context = browser();
  Object.assign(asked, { made: 0, capacity: 0, loaded: [], played: [], loops: [] });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('before the player acts', () => {
  it('makes nothing, asks for nothing, and takes whatever it is told in silence', () => {
    const make = vi.fn(() => Promise.resolve(all));
    const made = vi.fn();
    const sound = build({ make, context: made });
    sound.frame();
    sound.step({ ...still, finds: { pinged: true } });
    sound.hushed = false;
    for (const name of EVENTS) (sound[name] as (...a: unknown[]) => void)(1, 1, true);
    expect([made.mock.calls.length, make.mock.calls.length, asked.made]).toEqual([0, 0, 0]);
    expect(sound.state()).toMatchObject({ awake: false, loaded: 0, of: 0, going: 0, played: [] });
  });

  it('is woken by the first key or tap, and takes in one sound a frame, the rotor first', async () => {
    const make = vi.fn(() => Promise.resolve(all));
    const sound = build({ make });
    sound.wake();
    sound.wake();
    await Promise.resolve();
    await Promise.resolve();
    expect(make).toHaveBeenCalledTimes(1);
    for (let k = 1; k <= all.length; k++) {
      sound.frame();
      expect(asked.loaded).toHaveLength(k);
    }
    expect(asked.loaded.slice(0, 5)).toEqual(['full', 'slap', 'idle', 'whine', 'air']);
    sound.frame();
    expect(asked.loaded).toHaveLength(all.length);
  });

  it('is asked again at the next where the browser refuses the first', async () => {
    context.refuses = 1;
    const sound = build();
    sound.wake();
    await Promise.resolve();
    expect(sound.state().awake).toBe(false);
    sound.wake();
    expect(sound.state().awake).toBe(true);
    // and stopped by a call, or a locked screen
    context.state = 'interrupted';
    sound.wake();
    expect(sound.state().awake).toBe(true);
  });

  it('makes nothing for a player who has it off, until it is put on', () => {
    const sound = build({ level: 'off' });
    sound.wake();
    expect(asked.made).toBe(0);
    sound.level = 'quiet';
    expect(asked.made).toBe(1);
    expect(context.gain.value).toBe(LOUDNESS.quiet);
  });

  it('is a silence, with nothing thrown and nothing asked twice, in a browser with no sound or whose sounds cannot be made', async () => {
    const none = vi.fn(() => {
      throw new Error('no AudioContext here');
    });
    const sound = build({ context: none });
    sound.wake();
    sound.wake();
    sound.touched(2, 0);
    sound.frame();
    sound.level = 'loud';
    sound.hushed = true;
    expect(none).toHaveBeenCalledTimes(1);
    const broken = await awake({ make: () => Promise.reject(new Error('no thread')) });
    broken.touched(2, 0);
    expect(asked.played).toEqual([]);
  });
});

/** Those that are told of and have no sound, for the reason written beside each in `sound.ts`. */
const SILENT: (keyof GameEvents)[] = ['abandoned', 'doused', 'fireOut'];

describe('what the game tells', () => {
  it('is each heard, but for the three with a reason not to be', async () => {
    const sound = await awake();
    const page = { started: vi.fn(), touched: vi.fn() };
    const both = toldBoth(page, sound) as Required<GameEvents>;
    const quiet: string[] = [];
    for (const name of EVENTS) {
      now += 10;
      asked.played.length = 0;
      (both[name] as (...a: unknown[]) => void)(1, 2, true);
      if (asked.played.length === 0) quiet.push(name);
      for (const { gain, pitch } of asked.played) {
        expect(gain, name).toBeGreaterThan(0);
        expect(gain, name).toBeLessThanOrEqual(1);
        expect(pitch, name).toBeGreaterThan(0);
        expect(pitch, name).toBeLessThanOrEqual(4);
      }
    }
    expect(quiet.sort()).toEqual([...SILENT].sort());
    expect(page.touched).toHaveBeenCalledWith(1, 2, true);
    expect(page.started).toHaveBeenCalledTimes(1);
  });

  it('is a landing as loud as it was hard, and a note for each ring higher than the last', async () => {
    const sound = await awake();
    sound.touched(0.5, 0);
    sound.touched(6, 0);
    expect(asked.played[1].gain).toBeGreaterThan(1.5 * asked.played[0].gain);
    asked.played.length = 0;
    for (let ring = 1; ring <= 14; ring++) sound.passed(ring);
    const pitches = asked.played.map((p) => p.pitch);
    for (let k = 1; k < 11; k++) expect(pitches[k]).toBeGreaterThan(pitches[k - 1]);
    expect(pitches[13], 'and the highest there is after that').toBe(pitches[10]);
  });

  it('is one clang at a time, held against a tower, but a harder knock is heard', async () => {
    const sound = await awake();
    for (let k = 0; k < 60; k++) {
      now += 1 / 60;
      sound.knocked(3);
    }
    expect(names().length).toBeLessThanOrEqual(3);
    sound.knocked(20);
    expect(names()).toEqual(['clang']);
    sound.knocked(20);
    expect(names()).toEqual([]);
    // put back to an earlier time, as a test does, it is not deaf until that comes round again
    now = 0;
    sound.knocked(3);
    expect(names()).toEqual(['clang']);
  });

  it("is the level's notes alone where its last opening collects the structure too", async () => {
    const sound = await awake();
    sound.collected();
    expect(names().length).toBeGreaterThan(0);
    now += 60;
    sound.finished('course', 30, false);
    expect(names()).toEqual(['note', 'note', 'note', 'note']);
    sound.collected();
    sound.found();
    expect(names()).toEqual([]);
    now += 1 / 60;
    sound.collected();
    expect(names().length).toBeGreaterThan(0);
  });

  it('is heard for as long as it goes on: a slide, a winch and the radar', async () => {
    const sound = await awake();
    const going = (over: object) => {
      for (let k = 0; k < 120; k++) {
        now += 1 / 60;
        sound.step({ ...still, ...over });
      }
      return names();
    };
    const scrapes = going({ helicopter: { landed: true, speed: 6 } });
    expect(new Set(scrapes)).toEqual(new Set(['scrape']));
    expect(scrapes.length).toBeGreaterThan(7);
    expect(scrapes.length).toBeLessThan(11);
    // and with the clock put back, as a test does
    now -= 40;
    expect(going({ helicopter: { landed: true, speed: 6 } }).length).toBeGreaterThan(7);
    expect(going({ helicopter: { landed: true, speed: 0.4 } })).toEqual([]);
    expect(going({ helicopter: { landed: false, speed: 20 } })).toEqual([]);
    expect(going({ winch: { spot: 'boat-rescue' } }).length).toBeGreaterThan(3);
    sound.step({ ...still, finds: { pinged: true } });
    expect(names()).toEqual(['ping']);
  });

  it('is thunder once for each stroke, after its flash, and the longer the further off', async () => {
    const sound = await awake();
    const { soonest, latest } = SOUND.thunder;
    for (let n = 0; n < 30; n++) for (let k = 0; k < 20; k++) sound.flash(n, k % 5 === 0 ? 0 : 0.5);
    const thunder = asked.played.map(({ at, gain }) => ({ after: at! - 100, gain }));
    expect(thunder).toHaveLength(30);
    for (const { after } of thunder) {
      expect(after).toBeGreaterThanOrEqual(soonest);
      expect(after).toBeLessThanOrEqual(latest);
    }
    thunder.sort((a, b) => a.after - b.after);
    expect(thunder[29].gain).toBeLessThan(thunder[0].gain);
  });
});

describe('the loops', () => {
  it('are the seven there are and no more, silent as they begin, and then as they are asked for', async () => {
    const sound = await awake();
    expect(asked.loops.map((l) => l.name).sort()).toEqual([...LOOPS].sort());
    expect(asked.loops.every((l) => l.gain === 0)).toBe(true);
    Object.assign(sound.voice.full, { gain: 0.5, pitch: 0.9 });
    Object.assign(sound.voice.fire, { gain: 0.3, pan: -0.6 });
    sound.frame();
    expect(sound.state().loops).toMatchObject({ full: { gain: 0.5, pitch: 0.9 }, fire: { gain: 0.3, pan: -0.6 } });
    expect(asked.capacity).toBe(24);
    expect(asked.loops).toHaveLength(7);
  });

  it('are asked for nothing when nothing has changed that could be heard, and do come to silence', async () => {
    const sound = await awake();
    const full = asked.loops.find((l) => l.name === 'full')!;
    sound.voice.full.gain = 0.5;
    sound.frame();
    const sets = full.sets;
    for (let k = 0; k < 100; k++) {
      sound.voice.full.gain = 0.5 + 0.001 * Math.sin(k);
      sound.frame();
    }
    expect(full.sets).toBe(sets);
    sound.voice.full.gain = 0.0015;
    sound.frame();
    sound.voice.full.gain = 0;
    sound.frame();
    expect(full.gain).toBe(0);
  });
});

describe('held, or out of sight', () => {
  it('falls silent, keeps nothing for later, and is as it was after', async () => {
    const sound = await awake();
    sound.hushed = true;
    expect(context.gain.to).toBe(0);
    sound.finished('course', 30, true);
    sound.flash(3, 1);
    expect(names()).toEqual([]);
    sound.hushed = false;
    expect(context.gain.to).toBe(LOUDNESS.medium);
    expect(names()).toEqual([]);
    sound.touched(1, 0);
    expect(names()).toEqual(['skids']);
  });

  it('is turned down and off by the player, held or not, and not heard while it is off', async () => {
    const sound = await awake();
    sound.level = 'loud';
    expect(context.gain.to).toBe(1);
    sound.hushed = true;
    sound.level = 'quiet';
    expect(context.gain.to, 'behind the panel still').toBe(0);
    sound.hushed = false;
    expect(context.gain.to).toBe(LOUDNESS.quiet);
    sound.level = 'off';
    expect(context.gain.to).toBe(0);
    sound.touched(1, 0);
    expect(names()).toEqual([]);
  });

  it('is off by the key and on again as loud as it was, or as it first is for one who came back with it off', () => {
    for (const level of SOUND_LEVELS) expect(toggled(level, level)).toBe(level === 'off' ? 'medium' : 'off');
    expect(toggled('off', 'loud')).toBe('loud');
  });
});

describe('the sounds themselves', () => {
  const made = makeSounds();

  it('are all there, the same every time, and none is silent, clipped or cut short', () => {
    expect(made.map((m) => m.name)).toEqual(all.map((m) => m.name));
    for (const [k, { name, takes }] of makeSounds().entries()) {
      expect(takes, name).toEqual(made[k].takes);
      for (const take of takes) {
        const most = take.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        expect(most, name).toBeGreaterThan(0.2);
        expect(most, name).toBeLessThanOrEqual(1);
        if (name in SHORT) expect(Math.abs(take[take.length - 1]), `${name}, its end`).toBeLessThan(0.01);
      }
    }
  });

  it('come round with no click, those that are loops, and are as long as they say', () => {
    for (const name of LOOPS) {
      const [loop] = made.find((m) => m.name === name)!.takes;
      expect(loop.length / RATE, name).toBeCloseTo(BEDS[name].seconds, 3);
      let step = 0;
      for (let k = 1; k < loop.length; k++) step = Math.max(step, Math.abs(loop[k] - loop[k - 1]));
      expect(Math.abs(loop[0] - loop[loop.length - 1]), name).toBeLessThanOrEqual(step);
    }
  });

  it('are different takes where there are several, and take up no more than ten megabytes', () => {
    for (const { name, takes } of made)
      for (let k = 1; k < takes.length; k++) expect(takes[k], name).not.toEqual(takes[0]);
    const bytes = made.flatMap((m) => m.takes).reduce((n, t) => n + t.byteLength, 0);
    expect(bytes).toBeLessThan(10e6);
  });
});
