/**
 * The helicopter as the scene draws it: its groups and what each is made of, where each is on a frame, and what the
 * light is told of it. What of it is seen through, its glass, its blurs and the glare of its lamps, is
 * `heli-through.ts`'s.
 */
import type { GroupSurface } from 'artshape-render/game/surface';
import type { Mesh } from 'artshape-render/mesh/types';
import { HELI_LAMPS, beaconAt, strobeAt } from './heli-lamps';
import { BLUR, STRUTS, coneAt } from './heli-lines';
import {
  BARE,
  BARE_ROUGH,
  bareMetal,
  blade,
  BLADES,
  cabin,
  painted,
  rotorArms,
  rotorCore,
  skids,
  tailHub,
} from './heli-mesh';
import { HELICOPTER } from './helicopter';
import { placeFrame, placePart } from './matrix';
import { LACQUER } from './heli-paint';
import { HULL, SCRATCHED } from './reliefs';

type Rgb = [number, number, number];

/** What a group is painted with, as the scene takes it. */
interface Made {
  albedo: Rgb;
  roughness: number;
  surface?: GroupSurface;
  shadow?: boolean;
}
type AddMade = (name: string, mesh: Mesh, paint: Made, matrices?: Float32Array, count?: number) => void;

/** None of it is in the sun's own map, which is too coarse for it: it has one to itself (`heli-cast.ts`). */
const shadow = false;

/**
 * The painted skin: an orange enamel under a hard clear coat, worn through to primer and then aluminium; the rest of
 * its livery is `heli-paint.ts`'s.
 */
const PAINTED: Made = {
  shadow,
  albedo: [0.46, 0.058, 0.0016],
  roughness: 0.42,
  surface: {
    coat: 0.9,
    coatRoughness: LACQUER,
    relief: HULL,
    slope: 1,
    cavity: 0.4,
    space: 'local',
    worn: { colour: [0.3, 0.29, 0.27], metal: 0.7, roughness: 0.5, amount: 0.8 },
  },
};
const BARE_PAINT: Made = {
  shadow,
  albedo: [BARE, BARE, BARE],
  roughness: BARE_ROUGH,
  surface: {
    // it has no coat for this to be seen in, but is known by it to be of the helicopter
    coatRoughness: LACQUER,
    relief: SCRATCHED,
    scale: 1.3,
    slope: 0.35,
    cavity: 0.35,
    space: 'local',
    glow: 1,
    worn: { colour: [0.3, 0.29, 0.275], metal: 0.85, roughness: 0.4, amount: 0.45 },
  },
};

/** Its groups, in the order `drawHelicopter` writes them, which come first of all that moves. */
const GROUPS = ['body', 'metal', 'cabin', 'skids', 'main rotor', 'rotor arms', 'blades', 'tail rotor'] as const;
export const HELICOPTER_GROUPS = GROUPS.length;
/** Which of them its shadow is of: all but the blades, whose shade is worked out in the light (`matter/rotor-shade.ts`). */
export const CASTS: readonly number[] = GROUPS.flatMap((name, k) => (name === 'blades' ? [] : [k]));

export function helicopterGroups(add: AddMade): void {
  add('body', painted(), PAINTED);
  add('metal', bareMetal(), BARE_PAINT);
  add('cabin', cabin(), BARE_PAINT);
  add('skids', skids(), BARE_PAINT);
  add('main rotor', rotorCore(), BARE_PAINT);
  add('rotor arms', rotorArms(), BARE_PAINT);
  add('blades', blade(), BARE_PAINT, new Float32Array(BLADES * 16), BLADES);
  add('tail rotor', tailHub(), BARE_PAINT);
}

/** Where the helicopter is and how it is going, as it is drawn. */
export interface HelicopterPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  rotor: number;
  tailRotor: number;
  /**
   * How fast its rotor turns and how hard it pulls, which say whether its blades are seen or their blur, and how they
   * are bent.
   */
  rotorSpeed?: number;
  thrust?: number;
  /** How far its body is off where it stands on its skids, in metres, up the more they are drawn out and down as they give: none is left out. */
  lift?: number;
}

/** How high the struts of its skids go into its hull, and by how much of themselves the skids are splayed for each metre its body sinks on them. */
const STRUT_TOP = STRUTS[0].top[2];
const SPLAYS = 0.6;

/** Whether its rotor turns too fast for its blades to be told apart. */
const blurs = (pose: Readonly<HelicopterPose>): boolean => (pose.rotorSpeed ?? HELICOPTER.rotorFull) > BLUR.from;

/**
 * Every group where it is, into the first `HELICOPTER_GROUPS` of `pools`, and how many of each there are to draw, into
 * `counts`. Makes nothing.
 */
export function drawHelicopter(pools: readonly Float32Array[], counts: number[], pose: Readonly<HelicopterPose>): void {
  const { mastTop, tailRotorAt } = HELICOPTER.size;
  const body = pools[0],
    blades = pools[6];
  placeFrame(body, 0, pose.x, pose.y, pose.z, pose.yaw, pose.pitch, pose.roll);
  // the skids stay where they are flown to, and their struts reach to the body wherever it is over them, splayed as it sinks
  const lift = pose.lift ?? 0;
  const stands = pools[3];
  stands.set(body);
  for (let k = 0; k < 3; k++) {
    stands[4 + k] *= 1 - lift * SPLAYS;
    stands[8 + k] *= 1 + lift / STRUT_TOP;
    body[12 + k] += body[8 + k] * lift;
  }
  pools[1].set(body);
  pools[2].set(body);
  placePart(pools[4], 0, body, 0, 0, 0, mastTop, 'z', pose.rotor);
  pools[5].set(pools[4]);
  const flap = coneAt(pose.rotorSpeed ?? HELICOPTER.rotorFull, pose.thrust ?? 1);
  for (let k = 0; k < BLADES; k++) {
    placePart(blades, k, body, 0, 0, 0, mastTop, 'z', pose.rotor + (k * Math.PI * 2) / BLADES);
    tip(blades, k, flap);
  }
  placePart(pools[7], 0, body, 0, tailRotorAt[0], tailRotorAt[1], tailRotorAt[2], 'y', pose.tailRotor);
  // turning fast they are only seen as their blur
  const still = !blurs(pose);
  counts[5] = still ? 1 : 0;
  counts[6] = still ? BLADES : 0;
}

/** How many floats the light is told the helicopter by, and where among them is what is under it, which `heli-ground.ts` writes. */
export const TOLD = 20,
  TOLD_UNDER = 16;
const FIN = HELI_LAMPS.findIndex(({ when }) => when === 'beacon');

/**
 * What the light is told of the helicopter, into `out` as `ours.ts` has it: where its hub is and which way is up and
 * ahead of it, from its matrix `body`; how much of a disc its blades are, where they are and how far they turn while an
 * eye is open; and how bright its flashing lamps are at game time `t`, when it is so `dark`. Makes nothing.
 */
export function tellOfHelicopter(
  out: Float32Array,
  body: Float32Array,
  pose: Readonly<HelicopterPose>,
  t: number,
  dark: number,
): void {
  const speed = pose.rotorSpeed ?? HELICOPTER.rotorFull;
  const { mastTop } = HELICOPTER.size;
  for (let k = 0; k < 3; k++) {
    out[k] = body[12 + k] + body[8 + k] * mastTop;
    out[4 + k] = body[8 + k];
    out[8 + k] = body[k];
  }
  // the blades' own shadows run into one another over the first of the speed they are blurred at
  out[3] = Math.min(1, Math.max(0, (speed - BLUR.from * 0.8) / BLUR.from));
  out[7] = pose.rotor;
  out[11] = (speed / 60) * BLUR.open;
  out[12] = strobeAt(t);
  out[13] = beaconAt(t, FIN);
  out[14] = beaconAt(t, FIN + 1);
  out[15] = dark;
}

/** A placement tipped up about its own Y by `by`, so that what lies along its X rises. */
function tip(m: Float32Array, k: number, by: number): void {
  const c = Math.cos(by),
    s = Math.sin(by);
  for (let i = k * 16; i < k * 16 + 3; i++) {
    const x = m[i],
      z = m[i + 8];
    m[i] = x * c + z * s;
    m[i + 8] = z * c - x * s;
  }
}
