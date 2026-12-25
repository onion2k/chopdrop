/**
 * What is heard all the while, worked out from how the helicopter is flown and what is round it: how loud each of the seven loops is, how high and to which side.
 * The rotor's own voice is five of them. Its beat comes up from the slow one of the ground to the full one as it spools up, by the turning that is
 * drawn, so that what is seen and heard go together; a slap comes in over it as the blades are asked for more, climbing or held in a hard turn, which is how a player hears that it is working; the turbine
 * whines over both; and air rushes by the faster it goes. The other two are the fires near by, from the side they are on, and the rain. It is all a sum of
 * things that do not jump, written into a record handed in, and it knows nothing of how a sound is made: `sound.ts` hands it to the loops. Without it the
 * rotor would be one noise, and tell a player nothing.
 */
import { HELICOPTER, type Helicopter } from './helicopter';

/** The loops, all there are: the rotor's five, a fire and the rain. */
export const LOOPS = ['full', 'slap', 'idle', 'whine', 'air', 'fire', 'rain'] as const;
export type LoopName = (typeof LOOPS)[number];

/** How a loop is heard: its loudness, how many times as high as it was made, and where, from -1 on the left to 1 on the right. */
export interface Heard {
  gain: number;
  pitch: number;
  pan: number;
}
export type Voice = Record<LoopName, Heard>;

/** One to be written into, silent. */
export const makeVoice = (): Voice =>
  Object.fromEntries(LOOPS.map((name) => [name, { gain: 0, pitch: 1, pan: 0 }])) as Voice;

/** The blades that pass in a second with the rotor at full speed, five to a turn: what the full beat is made at, and the ground's is by the share of it that idling is. */
export const BEAT = {
  full: (HELICOPTER.rotorFull / (2 * Math.PI)) * 5,
  idle: HELICOPTER.rotorIdle / HELICOPTER.rotorFull,
};

/** The voice's numbers: the mix the player chose by ear, of three. */
export const VOICE = {
  mix: { full: 0.65, slap: 1.04, idle: 0.55, whine: 0.11, air: 0.39, fire: 0.9, rain: 0.5 },
  /** Between these shares of full speed the slow beat gives way to the full one. */
  spool: [0.3, 0.75],
  /** What each of climbing, turning and tilting adds to how hard the blades are worked. */
  work: { climb: 0.7, turn: 1, tilt: 0.35 },
  /** How far a worked rotor's beat drops: a very little, as a real one's does. */
  droop: 0.035,
  /** A fire is heard from this near, by each patch that burns. */
  fire: { from: 150, full: 7 },
} as const;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (from: number, to: number, v: number) => {
  const k = clamp((v - from) / (to - from), 0, 1);
  return k * k * (3 - 2 * k);
};

/** What of a helicopter its voice is worked out from. */
export type Flight = Pick<Helicopter, 'rotorSpeed' | 'thrust' | 'vz' | 'yawRate' | 'speed' | 'pitch'>;

/** How hard the blades are being worked, nought to one: climbing, held in a turn, or tilted to gather way or to stop. */
export function workOf(h: Readonly<Flight>): number {
  const { climb, turn, tilt } = VOICE.work;
  const { climbSpeed, cornering, maxPitch } = HELICOPTER;
  const asked =
    (Math.max(0, h.vz) / climbSpeed) * climb +
    ((Math.abs(h.yawRate) * h.speed) / cornering) * turn +
    (Math.abs(h.pitch) / maxPitch) * tilt;
  return Math.min(1, asked) * h.thrust;
}

/** The rotor's voice as the helicopter is flown, into `out`, which is handed back. Makes nothing. */
export function voiceOf(h: Readonly<Flight>, out: Voice): Voice {
  const { mix, spool, droop } = VOICE;
  const turning = h.rotorSpeed / HELICOPTER.rotorFull;
  const work = workOf(h);
  const up = smooth(spool[0], spool[1], turning);
  const fast = Math.min(1, h.speed / HELICOPTER.maxSpeed);
  out.full.gain = mix.full * up * (0.6 + 0.4 * h.thrust * (0.35 + 0.65 * work));
  out.slap.gain = mix.slap * up * (0.22 + 0.78 * work) * 0.8;
  out.full.pitch = out.slap.pitch = Math.max(0.3, turning * (1 - droop * work));
  out.idle.gain = mix.idle * (1 - up);
  out.idle.pitch = Math.min(3, turning / BEAT.idle);
  out.whine.gain = mix.whine * (0.45 + 0.55 * up);
  out.whine.pitch = 0.55 + 0.45 * smooth(0.15, 1, turning) + 0.02 * work;
  out.air.gain = mix.air * fast * fast;
  out.air.pitch = 0.8 + 0.35 * fast;
  return out;
}

interface Place {
  x: number;
  y: number;
  z: number;
}

/** What burns, as this has to know it: where its patches are and which of them do. */
export interface Burns {
  readonly states: Readonly<ArrayLike<number>>;
  readonly place: { readonly patches: readonly Readonly<Place>[] };
}

/**
 * The fires heard at `ear` by one looking along (lookX, lookY), into `out`: louder the nearer and the more of them there is, and from the side it is on, though
 * never all in one ear, and in the middle where it is right under. `burning` is the state a patch burns in. Makes nothing.
 */
export function fireHeard(
  fires: readonly Burns[],
  burning: number,
  ear: Readonly<Place>,
  lookX: number,
  lookY: number,
  out: Heard,
): void {
  const { from, full } = VOICE.fire;
  const look = Math.hypot(lookX, lookY) || 1;
  let much = 0;
  let side = 0;
  for (const { states, place } of fires)
    for (let k = 0; k < states.length; k++) {
      if (states[k] !== burning) continue;
      const dx = place.patches[k].x - ear.x;
      const dy = place.patches[k].y - ear.y;
      const far = Math.hypot(dx, dy, place.patches[k].z - ear.z);
      if (far >= from) continue;
      const near = (1 - far / from) ** 2;
      much += near;
      // to the right of the way looked is along (lookY, -lookX)
      side += (near * (dx * lookY - dy * lookX)) / look / Math.max(far, 25);
    }
  out.gain = VOICE.mix.fire * Math.min(1, Math.sqrt(much / full));
  out.pitch = 1;
  out.pan = much > 0 ? 0.8 * clamp(side / much, -1, 1) : 0;
}
