/**
 * What the game is heard by, and the one door to the sound package, artshape-sound: the loops that `voice.ts` says how to hear, and a short sound for each thing the
 * game tells of, or a reason beside it here for having none. It is told what the page is told, and tells the game nothing, so a game is the same game with it
 * off; its chance is its own.
 *
 * A browser lets nothing be heard before the player's first key or tap, so nothing is made before one: `wake` is called at each, and at the first makes the
 * context and asks for the samples, which come from a thread beside the page and are taken in one a frame. Until they have, or in a browser that has no sound
 * or will not give any, everything asked of it is a silence and nothing is thrown.
 */
import { Audio, type Loop } from 'artshape-sound/audio';
import type { GameEvents } from './game';
import { LOUDNESS, type SoundLevel } from './sound-level';
import { RATE, type Made, type ShortName } from './sounds';
import { LOOPS, makeVoice, type LoopName, type Voice } from './voice';
import { lot } from './weather';

export const SOUND = {
  /** The most short sounds at once; past it the oldest is cut. */
  voices: 24,
  /** How quickly a loop comes to what it is asked for, and all of it falls silent or comes back, in seconds. */
  ease: 0.05,
  hush: 0.04,
  /** The least time between two clangs, so that a helicopter held against a tower does not rattle; one half as hard again is heard all the same. */
  clang: 0.35,
  /** How often a scrape and a winch are begun again, each a little before the last has died, and the slowest slide that scrapes. */
  scrape: 0.22,
  winch: 0.42,
  slide: 1.2,
  /** Thunder comes so long after its flash, the nearest and the furthest. */
  thunder: { soonest: 0.7, latest: 3.2 },
} as const;

/** A scale with no wrong notes in it, up from the one the marimba is made at, in half tones: what each ring or opening flown through goes one up. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const bend = (halfTones: number) => 2 ** (halfTones / 12);

/** How it is told of each step of the game: what goes on all the while, and has no event of its own. */
export interface Going {
  readonly helicopter: { readonly landed: boolean; readonly speed: number };
  readonly winch: { readonly spot: string | null };
  readonly finds: { readonly pinged: boolean };
}

export interface SoundOptions {
  /** The browser's context made, which may throw where there is none. */
  context: () => AudioContext;
  /** The samples made, asked for once. */
  make: () => Promise<Made>;
  /** Chance for the takes, the sound's own and never the game's. */
  random: () => number;
  /** The game's clock, in seconds. */
  clock: () => number;
  level: SoundLevel;
}

/** What a test reads of it. */
export interface SoundState {
  /** Whether the browser is giving sound: it has been asked for, by a key or a tap, and is running. */
  awake: boolean;
  level: SoundLevel;
  /** Whether it is silent for being behind the panel, or with the page out of sight. */
  hushed: boolean;
  /** How many of the sounds are in, of how many; none of none until it is woken. */
  loaded: number;
  of: number;
  /** The longest one took to be taken in, in milliseconds. */
  slowest: number;
  /** How each loop is heard now, and how many of them there are going. */
  loops: Voice;
  going: number;
  /** The short sounds sounding now, and the names of the last few begun, the latest last. */
  voices: number;
  played: string[];
}

/** A sound file with no sound in it: its header, and nothing after. */
const EMPTY = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';

/** How many names of what was played are kept, for a test. */
const REMEMBERED = 16;

export class GameSound implements Required<GameEvents> {
  /** What each loop is to be heard as, written into by the page each frame. */
  readonly voice = makeVoice();
  private context: AudioContext | null = null;
  private audio: Audio | null = null;
  /** The last gain of all, after the package's own: what is chosen, or nothing while hushed, come to by degrees. */
  private out: GainNode | null = null;
  /** Refused once by a browser that has none, it is not asked again. */
  private none = false;
  private waiting: Made = [];
  private readonly taken = new Set<string>();
  private of = 0;
  private slowest = 0;
  private readonly loops: Partial<Record<LoopName, Loop>> = {};
  private chosen: SoundLevel;
  private quiet = false;
  private readonly played: string[] = [];
  /** The game's time of the last clang and how hard it was, of the last scrape and the last turn of the winch, and of a level's end. */
  private clanged = -Infinity;
  private hardest = 0;
  private scraped = -Infinity;
  private wound = -Infinity;
  private ended = -Infinity;
  /** The stroke of lightning last heard, or being waited for. */
  private stroke = -1;

  constructor(private readonly from: SoundOptions) {
    this.chosen = from.level;
  }

  /**
   * At each key and tap: at the first the context is made, and at any after it is asked to go on, which it may have been stopped from by a call or a locked
   * screen. A game that is off makes nothing.
   */
  wake(): void {
    if (this.none || this.chosen === 'off') return;
    if (!this.context) {
      try {
        const context = this.from.context();
        this.out = context.createGain();
        this.out.gain.value = this.loudness;
        this.out.connect(context.destination);
        this.audio = new Audio({ context, random: this.from.random, capacity: SOUND.voices, destination: this.out });
        this.context = context;
      } catch (err) {
        this.none = true;
        console.warn('There is no sound here, and the game is played without:', err);
        return;
      }
      this.from.make().then(
        (made) => {
          this.waiting = [...made].reverse();
          this.of = made.length;
        },
        (err: unknown) => console.warn('The sounds could not be made, and the game is played without:', err),
      );
    }
    // one that is refused is asked for again at the next
    if (!this.quiet && this.context.state !== 'running') this.context.resume().catch(() => {});
  }

  /**
   * The browser told that there will be sound, before there is any: the first context of all has it start what it makes sound with, and the page stood still for that,
   * a seventh of a second in Chrome, just as the player first took hold. A clip with nothing in it has it start behind the page's back, and is not played.
   */
  expect(): void {
    if (this.chosen === 'off' || this.context) return;
    const clip = document.createElement('audio');
    clip.preload = 'auto';
    clip.src = EMPTY;
  }

  get level(): SoundLevel {
    return this.chosen;
  }

  /** As loud as this from now on. Turned on, it is by a key or a tap, so it is woken by it. */
  set level(level: SoundLevel) {
    this.chosen = level;
    this.turn();
    this.wake();
  }

  /** Silent while the game is held or out of sight, and as it was after. What is asked of it meanwhile is not kept for then. */
  get hushed(): boolean {
    return this.quiet;
  }
  set hushed(on: boolean) {
    if (on === this.quiet) return;
    this.quiet = on;
    this.turn();
    if (!on) this.wake();
  }

  private get loudness(): number {
    return this.quiet ? 0 : LOUDNESS[this.chosen];
  }
  private turn(): void {
    if (this.context) this.out?.gain.setTargetAtTime(this.loudness, this.context.currentTime, SOUND.hush);
  }

  /** Once a frame drawn: one more of the sounds taken in, if any wait, and each loop asked for what `voice` says. Makes nothing once they are. */
  frame(): void {
    if (!this.audio) return;
    const next = this.waiting.pop();
    if (next) {
      const began = performance.now();
      this.audio.loadSamples(next.name, next.takes, RATE);
      this.taken.add(next.name);
      this.slowest = Math.max(this.slowest, performance.now() - began);
    }
    if (this.context!.state !== 'running') return;
    for (const name of LOOPS) {
      const { gain, pitch, pan } = this.voice[name];
      const loop = this.loops[name];
      if (!loop) {
        if (this.taken.has(name)) this.loops[name] = this.audio.loop(name, { gain: 0, pitch, pan, ease: SOUND.ease });
        continue;
      }
      // a change nobody could hear is not asked for: each is one more thing for the browser to keep
      if (Math.abs(gain - loop.gain) > 0.002 || (gain === 0 && loop.gain !== 0)) loop.gain = gain;
      if (Math.abs(pitch - loop.pitch) > 0.0005) loop.pitch = pitch;
      if (Math.abs(pan - loop.pan) > 0.01) loop.pan = pan;
    }
  }

  /** Once a step of the game: what goes on for as long as it does, and has no event. */
  step({ helicopter: h, winch, finds }: Going): void {
    const t = this.from.clock();
    // a clock put back, by a test, is a game begun again
    if (t < this.scraped) this.scraped = -Infinity;
    if (t < this.wound) this.wound = -Infinity;
    if (h.landed && h.speed > SOUND.slide && t - this.scraped >= SOUND.scrape) {
      this.scraped = t;
      this.play('scrape', Math.min(1, h.speed / 12));
    }
    if (winch.spot !== null && t - this.wound >= SOUND.winch) {
      this.wound = t;
      this.play('winch', 0.8);
    }
    if (finds.pinged) this.play('ping', 0.6);
  }

  /** The lightning as it is drawn now: a stroke not heard yet is, after as long as it is far. The same stroke is as far off every time. */
  flash(n: number, bright: number): void {
    if (bright <= 0 || n === this.stroke) return;
    this.stroke = n;
    const { soonest, latest } = SOUND.thunder;
    const far = lot(n + 0.9);
    this.play('thunder', 1 - 0.55 * far, 1.1 - 0.25 * far, soonest + (latest - soonest) * far);
  }

  /** The bucket put out or taken in: the same hoist, lower as it goes out with the weight on it. */
  bucket(out: boolean): void {
    this.play('hoist', 0.7, out ? 0.9 : 1.15);
  }

  private play(name: ShortName, gain: number, pitch = 1, later = 0): void {
    // nothing is kept for when it can be heard again, or it would all come at once
    if (this.quiet || this.chosen === 'off' || !this.audio || !this.taken.has(name)) return;
    if (this.context!.state !== 'running') return;
    this.audio.play(name, { gain, pitch, at: later > 0 ? this.audio.time + later : undefined });
    if (this.played.length === REMEMBERED) this.played.shift();
    this.played.push(name);
  }
  private note(halfTones: number, gain = 0.45, later = 0): void {
    this.play('note', gain, bend(halfTones), later);
  }

  // ---- what the game tells ----

  /** Low and soft, since what began it is mostly heard on the same step: a parcel, a door, a first ring. */
  started(): void {
    this.note(-12, 0.4);
  }
  /** None: the player did it, by a button, and it is nothing gained. */
  abandoned(): void {}
  loaded(): void {
    this.play('parcel', 0.9);
  }
  delivered(): void {
    this.play('parcel', 0.9, 0.9);
  }
  winched(): void {
    this.play('door', 0.9);
  }
  boarded(): void {
    this.play('door', 0.9);
  }
  passed(ring: number): void {
    this.note(SCALE[Math.min(ring, SCALE.length) - 1], 0.5);
  }
  through(): void {
    this.note(7, 0.5);
  }
  landed(): void {
    this.note(4, 0.45);
  }
  touched(down: number, across: number): void {
    this.play('skids', Math.min(1, 0.25 + 0.1 * down + 0.02 * across), 1.08 - 0.02 * Math.min(8, down));
  }
  knocked(hard: number): void {
    const t = this.from.clock();
    const since = t - this.clanged;
    if (since >= 0 && since < SOUND.clang && hard < 1.5 * this.hardest) return;
    this.clanged = t;
    this.hardest = hard;
    this.play('clang', Math.min(1, 0.2 + hard / 30), 1.05 - 0.004 * Math.min(30, hard));
  }
  scooped(): void {
    this.play('gulp', 0.9);
  }
  dropped(): void {
    this.play('pour', 0.9);
    // the first of it is down by then, on what is burning right under
    this.play('hiss', 0.85, 1, 0.35);
  }
  /** None: it is the end of the pour, whose hiss has been heard since the first of it came down. */
  doused(): void {}
  /** None of its own: a fire out is its level done, told on the same step, and that is heard. */
  fireOut(): void {}
  finished(_level: string, _seconds: number, best: boolean): void {
    this.ended = this.from.clock();
    [0, 4, 7, 12].forEach((n, k) => this.note(n, 0.5, 0.12 + 0.1 * k));
    if (best) this.play('bell', 0.3, bend(12), 0.55);
  }
  collected(): void {
    // on the step a level is done on, by the same opening, the level's own notes are enough
    if (this.ended === this.from.clock()) return;
    [7, 12].forEach((n, k) => this.note(n, 0.45, 0.1 * k));
    this.play('bell', 0.25, bend(7), 0.2);
  }
  found(): void {
    if (this.ended === this.from.clock()) return;
    [12, 16, 19].forEach((n, k) => this.note(n, 0.4, 0.09 * k));
    this.play('bell', 0.25, bend(12), 0.27);
  }

  /** For the test API. */
  state(): SoundState {
    const { loops } = this;
    const of = (name: LoopName) => ({
      gain: loops[name]?.gain ?? 0,
      pitch: loops[name]?.pitch ?? 1,
      pan: loops[name]?.pan ?? 0,
    });
    return {
      awake: this.context?.state === 'running',
      level: this.chosen,
      hushed: this.quiet,
      loaded: this.taken.size,
      of: this.of,
      slowest: this.slowest,
      loops: Object.fromEntries(LOOPS.map((name) => [name, of(name)])) as Voice,
      going: this.audio?.loops ?? 0,
      voices: this.audio?.voices ?? 0,
      played: [...this.played],
    };
  }
}

type Tellers = Partial<Record<string, (...args: unknown[]) => void>>;

/** The game's events told to the page and, after it, to the sound: every one there is, whether or not the page has anything to do with it. */
export function toldBoth(page: GameEvents, sound: Required<GameEvents>): GameEvents {
  const listeners = [page, sound] as unknown as readonly Tellers[];
  const both: Tellers = {};
  for (const name of EVENTS)
    both[name] = (...args) => {
      for (const listener of listeners) listener[name]?.(...args);
    };
  return both;
}
/** Every event there is, once each, which the compiler holds it to. */
const NAMED: Record<keyof GameEvents, true> = {
  started: true, abandoned: true, loaded: true, delivered: true, winched: true, boarded: true, passed: true, through: true, landed: true,
  touched: true, knocked: true, scooped: true, dropped: true, doused: true, fireOut: true, collected: true, found: true, finished: true,
}; // prettier-ignore
export const EVENTS = Object.keys(NAMED) as (keyof GameEvents)[];
