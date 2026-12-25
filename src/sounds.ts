/**
 * Every sound there is, as numbers: the seven loops `voice.ts` says how to hear, and the short ones that answer something the player sees happen. The rotor is
 * a light turbine machine's, as the one drawn is, chosen by the player's own ear out of three. Nothing with no sound to be seen on the screen has one: the wind, birds and the sea are
 * left out, and there is no music, which would be played over what the rotor tells.
 *
 * They are made from these numbers on a thread beside the page, all at once (`makeSounds`, one of the jobs in `main.ts`), when the player first acts: the
 * dearest of them would each have been a frame lost on the page, just as the helicopter first lifts off.
 */
import { renderLayered, renderLoop, type Layered, type PlainLayer } from 'artshape-sound/layers';
import { bell, marimba } from 'artshape-sound/sounds';
import { seeded } from './random';
import { BEAT, LOOPS, type LoopName } from './voice';

/** The samples a second they are made at. The browser plays them at their own pitch whatever its own is. */
export const RATE = 44100;

/** The same few layers `per` times a second, `count` of them, all alike. */
const beats = (count: number, per: number, layers: PlainLayer[]): Layered['layers'][number] => ({
  kind: 'bounces',
  at: 0,
  gain: 1,
  count,
  gap: 1 / per,
  shrink: 1,
  fade: 1,
  layers,
});

/** One blade going by: a thump under it, a cut of air falling in pitch, and the air closing behind. */
const chop = (
  f: number,
  wake: number,
  q: number,
  decay: number,
  thump: number,
  low: number,
  cut: number,
): PlainLayer[] => [
  {
    kind: 'tone',
    at: 0,
    gain: low * 0.42,
    f: thump * 1.7,
    fEnd: thump,
    glide: 0.012,
    decay: decay * 1.1,
    attack: 0.004,
  },
  { kind: 'noise', at: 0, gain: cut, filter: 'bandpass', f, fEnd: f * 0.55, q, attack: 0.004, decay },
  { kind: 'noise', at: 0.002, gain: cut * 0.35, f: wake, attack: 0.006, decay: decay * 1.4 },
];

/** A steady tone in a loop of a second with no seam: two that fade over one another, in step, since each goes round a whole number of times in the half second between them. */
const held = (f: number, gain: number): PlainLayer[] =>
  [0, 0.5].map((at) => ({ kind: 'tone', at, gain, f: Math.round(f / 2) * 2, decay: 10, sustain: 1, attack: 0.5, length: 1, release: 0.5 })); // prettier-ignore

/** Small sharp sounds that fall as they may, `count` of them over `seconds`. */
const scattered = (
  count: number,
  seconds: number,
  gain: number,
  f: number,
  decay: number,
): Layered['layers'][number] => ({
  kind: 'bounces',
  at: 0,
  gain,
  count,
  gap: seconds / count,
  shrink: 1,
  fade: 1,
  scatter: 0.9,
  layers: [{ kind: 'noise', at: 0, gain: 1, filter: 'bandpass', f, q: 1.1, attack: 0.0005, decay }],
});

/** The loops, each with how many seconds it goes round in: a whole number of beats, or as long as it can be without being known again. */
export const BEDS: Record<LoopName, { seconds: number; sound: Layered }> = {
  full: {
    seconds: 20 / BEAT.full,
    sound: { volume: 0.7, layers: [beats(20, BEAT.full, chop(900, 420, 0.8, 0.011, 92, 0.75, 0.9))] },
  },
  slap: {
    seconds: 20 / BEAT.full,
    sound: {
      volume: 0.6,
      layers: [
        beats(20, BEAT.full, [
          {
            kind: 'noise',
            at: 0,
            gain: 1,
            filter: 'bandpass',
            f: 1700,
            fEnd: 800,
            q: 0.9,
            attack: 0.001,
            decay: 0.006,
          },
        ]),
      ],
    },
  },
  idle: {
    seconds: 5 / (BEAT.full * BEAT.idle),
    sound: { volume: 0.6, layers: [beats(5, BEAT.full * BEAT.idle, chop(520, 300, 0.7, 0.035, 70, 0.5, 0.8))] },
  },
  whine: {
    seconds: 1,
    sound: {
      volume: 0.5,
      layers: [
        ...held(1750, 0.3),
        ...held(2625, 0.12),
        { kind: 'noise', at: 0, gain: 0.25, filter: 'bandpass', f: 1400, q: 1.2, steady: true, length: 1 },
      ],
    },
  },
  air: {
    seconds: 3,
    sound: {
      volume: 0.5,
      layers: [
        { kind: 'noise', at: 0, gain: 0.5, f: 900, q: 0.6, steady: true, length: 3, gusts: [{ cycles: 2, depth: 0.2 }, { cycles: 5, depth: 0.12 }] }, // prettier-ignore
      ],
    },
  },
  // a low roar that breathes, and twigs going in it
  fire: {
    seconds: 4,
    sound: {
      volume: 0.7,
      layers: [
        { kind: 'noise', at: 0, gain: 0.7, f: 420, q: 0.6, steady: true, length: 4, gusts: [{ cycles: 3, depth: 0.3 }, { cycles: 7, depth: 0.2 }] }, // prettier-ignore
        scattered(60, 4, 0.55, 2600, 0.003),
        scattered(22, 4, 0.9, 1300, 0.007),
      ],
    },
  },
  rain: {
    seconds: 3,
    sound: {
      volume: 0.45,
      layers: [
        { kind: 'noise', at: 0, gain: 0.5, filter: 'bandpass', f: 3800, q: 0.4, steady: true, length: 3, gusts: [{ cycles: 2, depth: 0.12 }] }, // prettier-ignore
        scattered(60, 3, 0.35, 5200, 0.002),
      ],
    },
  },
};

/** The short ones, each by its name, with how many takes of it there are, for one heard often enough to be known again. */
export const SHORT = {
  // the skids on the ground: a thud, and the struts ringing a little
  skids: {
    takes: 3,
    sound: {
      volume: 0.8,
      jitter: 0.04,
      layers: [
        { kind: 'tone', at: 0, gain: 0.7, f: 130, fEnd: 60, decay: 0.05 },
        { kind: 'noise', at: 0, gain: 0.5, f: 900, decay: 0.03 },
        { kind: 'modes', at: 0.005, gain: 0.2, modes: [[410, 0.08, 0.3], [930, 0.05, 0.2]] }, // prettier-ignore
      ],
    },
  },
  // and dragged over it, for as long as it slides: one runs into the next
  scrape: {
    takes: 3,
    sound: {
      volume: 0.45,
      layers: [
        { kind: 'noise', at: 0, gain: 0.8, filter: 'bandpass', f: 700, q: 0.8, attack: 0.05, sustain: 1, decay: 0.1, length: 0.32, release: 0.12 }, // prettier-ignore
        { kind: 'grains', at: 0.02, gain: 0.5, count: 160, seconds: 0.28, f: 2100, q: 0.9 },
      ],
    },
  },
  // against a tower or a ring: hollow steel, struck
  clang: {
    takes: 2,
    sound: {
      volume: 0.85,
      jitter: 0.05,
      layers: [
        { kind: 'noise', at: 0, gain: 0.5, f: 2400, decay: 0.006 },
        { kind: 'tone', at: 0, gain: 0.5, f: 150, fEnd: 80, decay: 0.05 },
        { kind: 'modes', at: 0, gain: 0.8, modes: [[287, 0.32, 0.4], [612, 0.24, 0.3], [1043, 0.16, 0.22], [1716, 0.09, 0.14], [2530, 0.05, 0.08]] }, // prettier-ignore
      ],
    },
  },
  // the bucket's hoist, out and in: its catch, and a run of its drum
  hoist: {
    takes: 1,
    sound: {
      volume: 0.5,
      layers: [
        { kind: 'modes', at: 0, gain: 0.6, modes: [[1180, 0.02, 0.4], [2240, 0.012, 0.25]] }, // prettier-ignore
        { kind: 'bounces', at: 0.06, gain: 0.5, count: 9, gap: 0.045, shrink: 1, fade: 0.93, layers: [{ kind: 'modes', at: 0, gain: 1, modes: [[760, 0.008, 0.4], [1900, 0.005, 0.2]] }] }, // prettier-ignore
      ],
    },
  },
  // a person's winch: a motor that strains, so long that one runs into the next
  winch: {
    takes: 1,
    sound: {
      volume: 0.35,
      layers: [
        { kind: 'tone', wave: 'saw', at: 0, gain: 0.3, f: 118, fEnd: 124, attack: 0.06, sustain: 1, decay: 0.2, length: 0.5, release: 0.12, tremolo: { rate: 24, depth: 0.4 } }, // prettier-ignore
        { kind: 'noise', at: 0, gain: 0.25, filter: 'bandpass', f: 980, q: 2.5, attack: 0.06, sustain: 1, decay: 0.2, length: 0.5, release: 0.12 }, // prettier-ignore
      ],
    },
  },
  // the bucket gone full: a gulp and what bubbles up after
  gulp: {
    takes: 2,
    sound: {
      volume: 0.75,
      jitter: 0.03,
      layers: [
        { kind: 'noise', at: 0, gain: 0.7, f: 1800, fEnd: 400, attack: 0.01, decay: 0.12 },
        { kind: 'tone', at: 0.02, gain: 0.4, f: 170, fEnd: 420, glide: 0.06, decay: 0.08 },
        { kind: 'bubbles', at: 0.05, gain: 0.2, count: 24, spread: 0.5, f: 320, ratio: 4 },
      ],
    },
  },
  // a tank let go at once, for as long as the pour lasts
  pour: {
    takes: 1,
    sound: {
      volume: 0.7,
      layers: [
        { kind: 'noise', at: 0, gain: 0.8, f: 2600, fEnd: 900, attack: 0.05, sustain: 1, decay: 0.3, length: 0.95, release: 0.3 }, // prettier-ignore
        { kind: 'noise', at: 0, gain: 0.35, filter: 'highpass', f: 3600, attack: 0.08, sustain: 1, decay: 0.3, length: 0.9, release: 0.35 }, // prettier-ignore
      ],
    },
  },
  // and what it lands on, going to steam
  hiss: {
    takes: 1,
    sound: {
      volume: 0.6,
      layers: [
        { kind: 'noise', at: 0, gain: 0.8, filter: 'highpass', f: 3000, attack: 0.08, decay: 0.45 },
        { kind: 'noise', at: 0, gain: 0.3, filter: 'bandpass', f: 1500, fEnd: 700, q: 0.8, attack: 0.05, decay: 0.3 },
      ],
    },
  },
  // a parcel taken on or put down: wood, and the strap's buckle
  parcel: {
    takes: 2,
    sound: {
      volume: 0.75,
      jitter: 0.04,
      layers: [
        { kind: 'tone', at: 0, gain: 0.5, f: 150, fEnd: 95, decay: 0.05 },
        { kind: 'modes', at: 0, gain: 0.7, modes: [[340, 0.045, 0.4], [690, 0.03, 0.25], [1240, 0.015, 0.12]] }, // prettier-ignore
        { kind: 'modes', at: 0.14, gain: 0.35, modes: [[2300, 0.012, 0.3], [3700, 0.008, 0.2]] }, // prettier-ignore
      ],
    },
  },
  // someone aboard: the cabin door run shut
  door: {
    takes: 1,
    sound: {
      volume: 0.65,
      layers: [
        { kind: 'noise', at: 0, gain: 0.35, filter: 'bandpass', f: 800, fEnd: 1300, q: 1.5, attack: 0.12, decay: 0.08 },
        { kind: 'tone', at: 0.24, gain: 0.7, f: 140, fEnd: 80, decay: 0.045 },
        { kind: 'modes', at: 0.24, gain: 0.5, modes: [[520, 0.03, 0.35], [1370, 0.015, 0.2]] }, // prettier-ignore
      ],
    },
  },
  ping: {
    takes: 1,
    sound: {
      volume: 0.5,
      layers: [
        { kind: 'tone', at: 0, gain: 0.8, f: 1318.5, attack: 0.002, decay: 0.06 },
        { kind: 'tone', at: 0, gain: 0.2, f: 2637, attack: 0.002, decay: 0.03 },
      ],
    },
  },
  thunder: {
    takes: 2,
    sound: {
      volume: 0.95,
      jitter: 0.1,
      layers: [
        { kind: 'noise', at: 0, gain: 0.6, f: 900, fEnd: 120, attack: 0.02, decay: 0.35 },
        { kind: 'noise', at: 0.05, gain: 1, f: 170, fEnd: 70, attack: 0.15, decay: 1.1 },
        { kind: 'bounces', at: 0.3, gain: 0.7, count: 6, gap: 0.36, shrink: 1.05, fade: 0.78, scatter: 0.5, layers: [{ kind: 'noise', at: 0, gain: 1, f: 240, fEnd: 90, attack: 0.06, decay: 0.22 }] }, // prettier-ignore
      ],
    },
  },
  note: { takes: 1, sound: marimba },
  bell: { takes: 1, sound: bell },
} satisfies Record<string, { takes: number; sound: Layered }>;
export type ShortName = keyof typeof SHORT;

/** What is made of them: samples, a list of takes to a name, the loops first, since the rotor is what is waited for. */
export type Made = { name: LoopName | ShortName; takes: Float32Array[] }[];

/** One by its name, its takes. */
function makeOne(name: ShortName, random: () => number): Float32Array[] {
  const { takes, sound }: { takes: number; sound: Layered } = SHORT[name];
  return Array.from({ length: takes }, () => renderLayered(sound, RATE, random));
}

/** All of them made, the same every time: by chance of their own, and none of the game's. */
export function makeSounds(): Made {
  const random = seeded(7);
  return [
    ...LOOPS.map((name) => ({ name, takes: [renderLoop(BEDS[name].sound, BEDS[name].seconds, RATE, random)] })),
    ...(Object.keys(SHORT) as ShortName[]).map((name) => ({ name, takes: makeOne(name, random) })),
  ];
}
