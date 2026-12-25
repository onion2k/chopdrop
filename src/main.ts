/**
 * The page: the game drawn, and what the player does to it. Everything that
 * happens on the island happens in `game.ts`; this reads the player's hands,
 * steps the game and the chase camera by the time the frame took, a long one
 * in steps of about a sixtieth of a second (`clock.ts`), and draws the
 * frame on the game path of artshape-render, lit as real surfaces are, by a
 * sun that goes round in twenty minutes and a moon when it is down (`day.ts`).
 * The game opens flying free; Esc or the corner button brings up the panel,
 * and a level done is told by the toast.
 * Every movement, the camera's too, is made in `simulate`, so the same flight
 * gives the same picture, and `draw` only shows where things have got to.
 * There is no game logic here.
 */
import { View } from './view';
import { Bloom } from './bloom';
import { within } from './within';
import { DETAILS, Details } from './detail';
import { standAside, workedAside } from './aside';
import { cardImages } from './card-images';
import { hullLayers } from './heli-paint';
import { makeReliefs } from './reliefs';
import { inWeather, matter } from './matter';
import { openDevice } from './open-device';
import { HeliCast } from './heli-cast';
import { Ours } from './ours';
import { Splices } from './splices';
import { CloudBank } from './cloud-bank';
import { Cover, coverBuilds } from './cover';
import { keptBare } from './cover-kept';
import { CoverLand, asDrawn } from './cover-land';
import { Settled, footAt, sumOf } from './settled';
import { Stance } from './stance';
import { FillScreen } from './fill-screen';
import { RotorDisc } from './rotor-disc';
import { createContext } from 'artshape-render/gpu/context';
import { noFog, type Fog } from 'artshape-render/game/fog';
import { LightPool } from 'artshape-render/game/lights';
import { GameRenderer, type Look, type Post } from 'artshape-render/game/renderer';
import type { Sky } from 'artshape-render/game/sky';
import { CHASE, ChaseCamera, fovFor } from './chase';
import {
  COLLECTIBLES,
  FIRES,
  LEVELS,
  PACKAGES,
  RESCUE_SPOTS,
  STRUCTURES,
  TREE_KINDS,
  TREE_SHAPE,
  theIsland,
} from './arena';
import { watersOf } from './water';
import { Autopilot } from './autopilot';
import { stepsIn } from './clock';
import { DAY, EXPOSURE, SOIL, hourAt, lightAt, makeLight, struck, type Rgb } from './day';
import { Falling } from './falling';
import { Skies, isWeather, makeWeather, strokeAt, type Stroke } from './weather';
import { WeatherBuilds, allOf } from './weather-builds';
import { CLEAR, PLAIN, SHORE, shoreField } from './clear-water';
import { createApi, levelRows } from './debug';
import { bucketInWater } from './bucket';
import { Column } from './column';
import { SHAFT, shaft } from './props/shaft';
import { washStrength } from './downwash';
import { MM_PER_UNIT, PARTICLES, Effects, particleWindAt, rescuePeople, waitingFlares, type Air } from './effects';
import { PATCH } from './fire';
import { frameCost } from './frame-cost';
import { Game } from './game';
import { groundMap, toImages } from './ground-map';
import { HELICOPTER } from './helicopter';
import { FallMist } from './falls';
import { HELICOPTER_GROUPS, TOLD, TOLD_UNDER, tellOfHelicopter } from './heli-draw';
import { BENEATH, HeliGround } from './heli-ground';
import { Halos } from './halos';
import { HeliThrough } from './heli-through';
import { LaidPass } from './props/laid-pass';
import { Hud } from './hud';
import { Input } from './input';
import { FLOODS, LAMPS, Lamps, lampsOn, lit, type Craft, type Seen } from './lamps';
import { onlyLooksOf } from './one-look';
import { Panel } from './panel';
import { Progress, browserStore } from './progress';
import type { Wind } from './wind';
import { Governor, ladderFor, pixelsFor, shareFor } from './quality';
import { seeded } from './random';
import { Ripples, type Stirred } from './ripples';
import { startFlags } from './props/course';
import { Scene, firstOfEach, type Drawn } from './scene';
import { SkyBake } from './sky-bake';
import { SkyLight } from './sky-light';
import { SoftEdge } from './soft-edge';
import { GameSound, toldBoth } from './sound';
import { toggled, type SoundLevel } from './sound-level';
import { makeSounds } from './sounds';
import { fireHeard, VOICE, voiceOf } from './voice';
import { trunksOf } from './trunks';
import { crownsOver, hasBurnt, underfoot, wetted } from './underfoot';
import { TouchView } from './touch-view';

/** The most of what the game has told that the page keeps for the test API to read. */
const EVENTS_KEPT = 500;
/** The longest between two frames, in seconds of the game, that what moves by itself is followed over from the one to the other. */
const FOLLOWED = 0.1;
/** Room for every lamp, fire and flare there is and the helicopter's beam: the renderer is made before they are counted, so this is a little over. */
const LIGHT_CAPACITY = 48,
  EFFECT_CAPACITY = 16;

/**
 * The hour's light, which everything below is lit by: one record, written over each frame by `lightAt`. The renderer holds its
 * arrays, so what is written in them is what is drawn.
 */
const light = makeLight();

/** The water, clear, mirroring the sky of the hour: written over in place for the rung of the ladder the picture is on. */
const WATER = { ...CLEAR, mirrorTint: light.mirror };
/**
 * The look: surfaces lit as real ones are, so the colours in `scene.ts` and `ground-map.ts` are those of the things themselves,
 * and how they look is the light's doing. What the light is at each hour is `day.ts`'s, and here only what does not change
 * with it. The edges of a shadow are softened over about a texel, as the sun's own width does.
 */
const LOOK: Partial<Look> = {
  shading: 'pbr',
  sunDir: light.sunDir,
  sunColour: light.sunColour,
  exposure: EXPOSURE,
  background: light.horizon,
  shadowSoftness: 0.9,
  // how far a lamp carries: down to half at this many metres
  falloffHalf: FLOODS.half,
  clear: WATER,
  // one sample a pixel, its place moved a little each frame: the edges are smoothed over several (`settled.ts`)
  antialias: 'none',
};
/** The sky, for the renderer to know that there is one: all that is in it is read by its shader from the hour's own numbers (`matter/sky.ts`). */
const SKY: Sky = { zenith: light.zenith, horizon: light.horizon };

/**
 * How the frame is brought to the screen: the soft shoulder, which is where the film is laid on (`matter/film.ts`), a little vignette, and the eight-bit steps of a dusk sky
 * dithered away. No grain: it would go by how many frames had been drawn, and a picture of the game wants to be the same picture. The bloom is the hour's.
 */
const POST: Partial<Post> = { tone: 'soft', vignette: 0.1, grain: 0, dither: 1 };

/** The haze: how far it reaches, which is as far as is seen. How thick it lies is the hour's, and its colour the sky's own that way (`matter/air.ts`). */
const HAZE: Partial<Fog> = { base: 0, reach: CHASE.far, cones: 0 };

/**
 * What is done beside the page (`aside.ts`): what is painted while it boots, each a third of a second and more of work that wants nothing but the island, which is
 * built from its recipe again there, since that is sooner done than sent; and the sounds, made once the player acts.
 */
const ASIDE = {
  /** The land's pictures and what they were painted from. */
  ground: async () => {
    const island = theIsland();
    const ground = groundMap(island, watersOf(island), {
      // a palm's is all gaps, and what grows under it is grass
      crowns: TREE_KINDS.map((kind) => TREE_SHAPE[kind].radius * (kind === 'palm' ? 0.5 : 1)),
      // whoever put the towers up has been all round their feet
      trodden: STRUCTURES.filter((b) => b.kind === 'tower').map(({ x, y }) => ({ x, y, reach: 7.5 })),
      // a hidden package is found by its blue against the grass
      grazed: PACKAGES.map(({ x, y }) => ({ x, y, reach: 18 })),
    });
    return { ground, pictures: await toImages(ground) };
  },
  /** The leaves' cards, and what is raised on the surface of things made. */
  things: async () => ({ cards: await cardImages(), reliefs: [...makeReliefs(), ...hullLayers()] }),
  /** Every sound there is. */
  sounds: makeSounds,
};

/** A frame to the browser, so what the page has just said is on the screen before the thread is busy; a hidden page gets no frames, so it waits no longer than a moment for one. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
    setTimeout(resolve, 100);
  });
}

// this script is the page's, and that of the threads beside it
if (typeof document === 'undefined') standAside(ASIDE);
else
  main().catch((err: unknown) => {
    document.getElementById('bootMsg')!.textContent = err instanceof Error ? err.message : String(err);
    console.error(err);
  });

async function main() {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const boot = document.getElementById('boot')!;
  const bootMsg = document.getElementById('bootMsg')!;
  const again = document.getElementById('again')!;
  const stats = document.getElementById('stats')!;
  const help = document.getElementById('help')!;
  // the longest of what is to be waited for, begun before anything
  const painting = workedAside(import.meta.url, ASIDE, 'ground');
  const coating = workedAside(import.meta.url, ASIDE, 'things');

  // ---- the renderer ----

  const ctx = await createContext(canvas);
  /** Whether the card is gone, as when its driver starts again or a laptop wakes: nothing drawn after that is seen, and nothing throws. */
  const card: { lost: boolean } = { lost: false };
  // the game is held where it is, or it would fly on behind a picture that has stopped; to build it all again in place is what a reload does
  void ctx.device.lost.then(() => {
    card.lost = true;
    sound.hushed = true;
    bootMsg.textContent = 'The graphics stopped, and the game with them. Your best times are saved.';
    boot.className = 'lost';
    // not given the keys: one held to climb would press it before it was read
    again.hidden = false;
  });
  again.addEventListener('click', () => location.reload());
  bootMsg.textContent = 'compiling shaders…';
  // first of all that see what is compiled, so that what it has builds of for the weather is what is drawn with
  const inRain = new Splices(inWeather(SHORE.scale));
  const foul = new WeatherBuilds(ctx.device, GPURenderPassEncoder.prototype, (code, label) =>
    inRain.through(code, label),
  );
  // a phone's or a desk's, whichever it is opened on, and that from then on
  const ladder = ladderFor(innerWidth, innerHeight);
  const lowerLooks = onlyLooksOf(
    ctx.device,
    ladder.map((rung) => rung.economy),
  );
  const ours = new Ours(ctx.device);
  const clouds = new CloudBank(ctx.device, innerHeight > innerWidth);
  const cast = new HeliCast(ctx.device);
  const opened = openDevice(ctx.device, {
    splices: new Splices(matter(SHORE.scale)),
    weather: foul,
    ours: ours.buffer,
    clouds: clouds.picture,
    cast: cast.picture,
    layers: DETAILS,
    sharp: 4,
  });
  const softEdge = new SoftEdge(ctx.device);
  const renderer = new GameRenderer(ctx, LIGHT_CAPACITY, EFFECT_CAPACITY, PARTICLES.capacity, MM_PER_UNIT);
  renderer.look = { ...renderer.look, ...LOOK, sky: SKY };
  renderer.post = { ...renderer.post, ...POST };
  renderer.fog = { ...noFog(MM_PER_UNIT), ...HAZE };
  // the smoke and the spray hazed by their own distance, and not by what lies behind them: over open sky that is the
  // far end of the haze, which all but erased a fire's column against the sky, where a player looks for it from afar
  renderer.particleFog = 'own';
  renderer.camera.near = CHASE.near;
  renderer.camera.far = CHASE.far;

  // ---- the game ----

  // the island takes most of a second to build, on the one thread, so the page is given a frame to say so first
  bootMsg.textContent = 'building the island…';
  // what the first frame cannot do without, compiling while the island is built, and not after it
  renderer.setStatic(firstOfEach());
  const through = new HeliThrough(ctx.device, renderer);
  const halos = new Halos(ctx.device, renderer);
  // stains, burnt ground and the water at a hull
  const lies = new LaidPass(ctx.device, renderer);
  cast.prepare(renderer);
  // what lays each frame over the last few, and the main rotor over that
  const rotor = new RotorDisc(EXPOSURE);
  const settled = new Settled(ctx.device, ctx.format, rotor);
  const details = new Details(ctx.device);
  const bloom = new Bloom(ctx.device, renderer);
  const compiling = Promise.all([
    SkyBake.make(ctx.device),
    renderer.prepare(),
    clouds.prepare(opened.noise, ours.buffer),
    settled.ready,
    through.ready,
    halos.ready,
    lies.ready,
    details.ready,
    bloom.ready,
  ]);
  // the ground's cover as well; without it there is still a game, so a machine that will not have it is told so and flown on
  const covering = coverBuilds(ctx.device, renderer).catch((err: unknown) => {
    console.error('The grass and the plants could not be made, and are left out.', err);
    return null;
  });
  await Promise.all([nextFrame(), painting.begun, coating.begun]);
  const query = new URLSearchParams(location.search);
  // ?seed=N makes chance the same from before the game is built, for a test that wants the same game every run
  const seed = query.get('seed');
  // ?weather=rain, storm or clear holds the one, as ?hour= does the light; without it, it comes and goes by the game's time
  const skies = new Skies();
  const wanted = query.get('weather');
  if (isWeather(wanted)) skies.held = wanted;
  /** The weather there is, and the stroke of lightning and the way toward it, written each frame in place. */
  const weather = makeWeather();
  const stroke: Stroke = { n: 0, bolt: 0, sky: 0 };
  const toStroke: Rgb = [0, 0, 1];
  const falling = new Falling(ctx.device, ctx.format);
  /** Whether this machine will not have what the weather is drawn with, and there is none. */
  let none = false;
  /** What the weather is drawn with, compiled for all that has been built. A clear day wants none of it, so the first frame does not wait for it unless it was asked for. */
  const weathered = async () => {
    if (none) return;
    await allOf([foul.prepare(), falling.prepare()]).catch((why: unknown) => {
      // it is only looked at, so a machine that will not have it is told so and flown on under a clear sky
      none = true;
      console.error('The weather could not be made, and the sky is held clear.', why);
      skies.held = 'clear';
      altered = true;
      settled.forget();
    });
  };
  /** How far the light runs ahead of the game's own time, in seconds: none, but for ?hour=N, which begins the day there, and the test API. */
  let ahead = 0;
  const setHour = (hour: number) => {
    ahead = ((hour - DAY.opens) / 24) * DAY.seconds - game.t;
    settled.forget();
  };
  /**
   * What the game has told, written down for the test API, which takes it away as it reads it; the oldest go once
   * there are `EVENTS_KEPT`, so a page left open never keeps more.
   */
  const told: string[] = [];
  const tell = (line: string) => {
    told.push(line);
    if (told.length > EVENTS_KEPT) told.shift();
  };
  // what the player has done, from the browser's storage: a save that cannot be read is said so, and begun afresh
  const progress = new Progress(browserStore());
  if (progress.refused)
    console.warn(
      `The save could not be read (${progress.refused}), so the game starts afresh, and writes over it once a level is done.`,
    );
  // the column of smoke over each fire, placed as sprites each frame from the game's own time
  // with room after it for the falls' mist and the beacon's shaft
  const column = new Column(FIRES, FallMist.sprites + SHAFT.puffs);
  // built before the game, which tells it the end; what its button does is below, where the game is put back
  const hud = new Hud(
    {
      panel: showPanel,
      bucket: toggleBucket,
      again: () => flyAgain(),
    },
    COLLECTIBLES.length + PACKAGES.length,
  );
  // how the helicopter is drawn from how it is flown, told by the game when its skids meet the ground
  const stance = new Stance();
  // what it is heard by, which makes nothing until the player acts, and whose chance is its own
  const sound = new GameSound({
    context: () => new AudioContext(),
    make: () => workedAside(import.meta.url, ASIDE, 'sounds').made,
    random: seeded(5),
    clock: () => game.t,
    level: progress.sound,
  });
  /** As loud as it was last on, for the key that puts it on again. */
  let heardAt = progress.sound;
  function chooseSound(level: SoundLevel) {
    if (level !== 'off') heardAt = level;
    progress.sound = sound.level = level;
    progress.persist();
  }
  const game: Game = new Game({
    ...(seed !== null ? { random: seeded(+seed) } : {}),
    progress,
    events: toldBoth(
      {
        started: (id) => {
          tell(`started ${id}`);
          hud.begun(game.t);
        },
        abandoned: (id) => tell(`abandoned ${id}`),
        loaded: (pad) => tell(`loaded ${pad}`),
        delivered: (pad) => tell(`delivered ${pad}`),
        winched: (id) => tell(`winched ${id}`),
        boarded: (id) => tell(`boarded ${id}`),
        passed: (ring, of) => tell(`passed ${ring} ${of}`),
        through: (label) => tell(`through ${label}`),
        landed: (pad) => tell(`landed ${pad}`),
        touched: (down, across) => {
          stance.touch(down);
          tell(`touched ${down.toFixed(2)} ${across.toFixed(2)}`);
        },
        scooped: () => tell('scooped'),
        // the spray is not told here: it follows the bucket while the game's pour goes, which `emitEffects` reads each frame
        dropped: (fire) => tell(`dropped ${fire}`),
        doused: (fire, out) => tell(`doused ${fire} ${out}`),
        fireOut: (id) => tell(`fire out ${id}`),
        collected: (id, n, of) => {
          tell(`collected ${id} ${n} ${of}`);
          hud.collected(COLLECTIBLES.find((c) => c.id === id)!.name, n, of, game.t);
        },
        found: (id, n, of) => {
          tell(`found ${id} ${n} ${of}`);
          hud.found(n, of, game.t);
        },
        finished: (id, seconds, best, last) => {
          tell(`finished ${id} ${seconds.toFixed(2)}${best ? ' best' : ''}`);
          const level = game.levels.find((l) => l.id === id)!;
          hud.finished(level.kind, seconds, best, game.t, last);
        },
      },
      sound,
    ),
  });
  // a player who has done nothing is shown the way to the first level, or the island is all there is to go by; ?free=1 opens
  // with nothing shown all the same, for a test that wants nothing going from its first frame
  if (progress.fresh && !query.has('free')) game.guide(game.levels[0].id);
  // what is emitted into the renderer's particles, the flames of a fire each on the island's own ground
  const people = rescuePeople(LEVELS);
  const effects = new Effects(
    FIRES,
    people,
    (x, y) => game.island.ground.heightAt(x, y),
    trunksOf(
      game.patchTrees,
      game.island.trees,
      TREE_KINDS.map((kind) => TREE_SHAPE[kind].top),
    ),
  );
  const panel = new Panel(game.levels, game.island.pads, game.collection.collectibles, game.finds.places, {
    guide: (id) => {
      game.guide(id);
      carryOn();
    },
    fly: flyAgain,
    abandon: () => {
      game.abandon();
      carryOn();
    },
    close: carryOn,
    picture: (picture) => {
      progress.picture = picture;
      progress.persist();
      governor.choose(picture);
      takeRung();
      return pictureNow();
    },
    sound: chooseSound,
  });

  // ---- the scene ----

  bootMsg.textContent = 'laying out the land…';
  const scene = new Scene();
  // all that wants no paint first, while the paint is made
  const still = scene.still(game.island, game.solids.blocks);
  const mist = new FallMist(scene.falls);
  renderer.setShoreField(shoreField(game.island, game.waters));
  const { bulbs, floods } = lampsOn(game.island.pads, game.solids.blocks);
  const bare = keptBare({
    pads: game.island.pads,
    packages: PACKAGES,
    people: RESCUE_SPOTS,
    flags: LEVELS.flatMap(startFlags),
    fires: FIRES.flatMap((f) => f.patches),
    blocks: game.solids.blocks,
  });
  const moving = scene.dynamic(game.island, game.patchTrees, bulbs, bare);
  const { cards, reliefs } = await coating.made;
  renderer.setRelief(reliefs);
  renderer.setCardImages(cards);
  const { ground, pictures } = await painting.made;
  await details.ready;
  renderer.setGroundTexture(pictures);
  for (const picture of pictures) picture.close();
  details.bake(opened.ground!, ground.kinds, opened.noise);
  const under = underfoot(ground, {
    heightAt: (x, y) => game.island.terrain.heightAt(x, y),
    levelAt: (x, y) => scene.waterAt(x, y, game.waters.besideAt(x, y)),
    seaLevel: game.island.seaLevel,
    crownAt: crownsOver(game.canopy),
    light,
    pads: game.island.pads,
    patches: FIRES.flatMap((f) => f.patches.map(({ x, y }) => ({ x, y, radius: PATCH.half }))),
    burnt: (k) => hasBurnt(game.fires, k),
  });
  effects.underfoot = wetted(under, weather);
  // waited for here, since the shaders for what gives out light are asked for by the groups handed over next, and are not
  // what the first frame waits for: see `ready`
  const [sky] = await compiling;
  // the sky's light on things is one picture, drawn over as the hour goes
  const skyLight = new SkyLight((hour) => sky.draw(hour));
  renderer.setEnvironment(sky.picture, sky.table, sky.levels);
  renderer.setStatic([...scene.land(ground), ...still]);
  renderer.setDynamic(moving);
  halos.place(bulbs);
  lies.lay(scene.laid);
  renderer.setSunShadow(scene.shadowBox, scene.shadowFit);
  // the lamps, the fires' light, the flares' and the helicopter's own beam, of which there are none at all by day
  const { ground: land } = game.island;
  const lamps = new Lamps(floods, FIRES, people, {
    landAt: (x, y) => land.heightAt(x, y),
    heightAt: (x, y) => Math.max(land.heightAt(x, y), game.crown.heightAt(x, y)),
    distanceAt: (x, y, z) => game.solids.distanceAt(x, y, z),
    paleAt: (x, y, z) => {
      poolAt.x = x;
      poolAt.y = y;
      poolAt.z = z;
      beneath.tell(poolTold, 0, poolAt);
      return 0.2126 * SOIL[0] * poolTold[0] + 0.7152 * SOIL[1] * poolTold[1] + 0.0722 * SOIL[2] * poolTold[2];
    },
  });
  if (lamps.capacity > LIGHT_CAPACITY) throw new Error(`${lamps.capacity} lights are more than ${LIGHT_CAPACITY}`);
  const pool = new LightPool(LIGHT_CAPACITY);
  /** How many of them were handed over at the last frame, for the test API. */
  let shining = 0;
  /** What the light is told of the helicopter, written each frame in place. */
  const craftTold = new Float32Array(TOLD);
  const beneath = new HeliGround(ground, game.island.bounds, game.island.pads, game.solids.blocks, {
    heightAt: (x, y) => land.heightAt(x, y),
    surfaceAt: (x, y) => game.waters.flownAt(x, y),
  });
  /** Where the pool of the helicopter's beam lies, and what the ground is there, written each frame in place. */
  const poolAt = { x: 0, y: 0, z: 0 };
  const poolTold = new Float32Array(BENEATH);
  /** Where the helicopter is, for its beam, written each frame in place. */
  const craft: Craft = { x: 0, y: 0, z: 0, yaw: 0 };

  // the rig's two points are the camera's own, written in place, so nothing is copied each frame
  const input = new Input();
  // a phone shows its touch controls from the start; anything else, once a finger is put on it
  if (matchMedia('(pointer: coarse)').matches) input.by = 'touch';
  input.onBucket = toggleBucket;
  input.onAgain = () => {
    if (!held()) flyAgain();
  };
  input.onSound = () => {
    chooseSound(toggled(sound.level, heardAt));
    panel.tellSound(sound.level);
  };
  // a browser lets nothing be heard before one of these, and some of them count for it only as they end; before anything that would keep them to itself
  for (const act of ['keydown', 'pointerdown', 'pointerup', 'touchend', 'click'])
    addEventListener(
      act,
      () => (!('userActivation' in navigator) || navigator.userActivation.hasBeenActive) && sound.wake(),
      true,
    );
  document.addEventListener('visibilitychange', () => hushed());
  const touchView = new TouchView(input, document.getElementById('stage')!);
  const fillScreen = new FillScreen(document.getElementById('hud')!, () => input.touch.release());
  /** Whether the game is held: behind the panel, or while a player reads how to fill the screen. */
  const held = () => panel.shown || fillScreen.told;
  /** Nothing is heard of a game that is held, nor of one that is not on the screen. */
  function hushed() {
    sound.hushed = held() || document.hidden || card.lost;
  }
  /** The bucket put out or taken in, by its key or its button: the player's to do, and never while the game is held. */
  function toggleBucket() {
    if (held()) return;
    const was = game.bucket.out;
    game.toggleBucket();
    if (game.bucket.out !== was) sound.bucket(!was);
  }
  /** The helicopter put at the start of the level named `id`, nothing begun. */
  function play(id: string) {
    game.moveToStart(id);
    putDown();
  }
  /** The level named `id`, or the last flown, flown again from its start, by the key, the toast's button or the panel's; nothing with none to fly. */
  function flyAgain(id?: string) {
    if (game.again(id)) putDown();
  }
  /** Flying free from home again. */
  function home() {
    game.home();
    putDown();
  }
  /** The page brought after a helicopter put somewhere new: the camera behind it, the lever down and the toast and the panel put away. */
  function putDown() {
    rig.snap(game.helicopter);
    settled.forget();
    input.touch.reset();
    hud.fly();
    carryOn();
  }
  /**
   * The panel up, and the game held behind it. Fingers on the glass are let go, so none is left holding the stick.
   */
  function showPanel() {
    input.touch.release();
    panel.show(
      levelRows(game),
      game.mission.level?.id ?? null,
      pictureNow(),
      sound.level,
      game.collection.ids,
      game.finds.ids,
      progress.earlier.size,
    );
    hud.listing = true;
    document.body.classList.add('listing');
  }
  /** The panel put away, and the game going on from where it was held. */
  function carryOn() {
    panel.hide();
    hud.listing = false;
    document.body.classList.remove('listing');
  }
  /** The autopilot, when the test API has it flying in place of the player; never otherwise. */
  let pilot: Autopilot | null = null;
  /** What the helicopter was flown with at the last step, copied, for the test API. */
  const flown = { forward: 0, turn: 0, lift: 0, strafe: 0 };
  const rig = new ChaseCamera(game.island.ground, game.crown, game.solids);
  rig.snap(game.helicopter);
  const cam = renderer.camera;
  cam.position = rig.position;
  cam.target = rig.target;
  // a player who has asked their machine for less motion is given a level horizon, one width of view and a slow glow for lightning, from when they ask; it is looked at only here,
  // since a browser says that it has changed only where nobody has looked since it did
  const less = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => {
    rig.calm = less.matches;
  };
  less.addEventListener('change', calm);
  calm();

  // ?rung=N puts the picture on a rung of the quality ladder and holds it there; without it, it is as the player chose, or the governor does
  const asked = query.get('rung');
  const governor = new Governor(asked === null ? undefined : +asked, ladder);
  if (asked === null) governor.choose(progress.picture);
  /** How the picture is drawn, for the panel. */
  const pictureNow = () => ({ chosen: progress.picture, down: governor.at, of: ladder.length - 1 });
  let width = 1,
    height = 1;
  /** How many pixels are drawn each way for one of the screen's. */
  let share = 1;
  const resize = () => {
    const dpr = pixelsFor(governor.rung, devicePixelRatio);
    share = shareFor(governor.rung, devicePixelRatio);
    width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    canvas.width = width;
    canvas.height = height;
    const across = Math.round(width * share);
    const down = Math.round(height * share);
    renderer.resize(across, down);
    clouds.lay(across, down);
    // the screen's shape, and not that of the nearest whole number of pixels to its share
    cam.aspect = width / height;
    settled.forget();
  };
  addEventListener('resize', resize);
  /** The picture as its rung has it. */
  function takeRung() {
    renderer.economy = governor.rung.economy;
    Object.assign(WATER, governor.rung.ripples ? CLEAR : PLAIN);
    ours.ripples = governor.rung.ripples ? 1 : 0;
    bloom.wide = governor.rung.economy.shadows !== false;
    falling.share = governor.rung.rain;
    resize();
  }
  takeRung();

  /** What is on the screen, for which lights reach it, its angle written each frame in place. */
  const seen: Seen = { eye: rig.position, toward: rig.target, half: 0 };
  /** The same, asked of what is drawn whole whichever way the camera looks. */
  const view = new View();
  /** What the scene draws besides what is going, handed to it each frame: written in place, so nothing is made. */
  const drawn: Drawn = { fires: game.fires, light, eye: rig.position, view };
  /** Which people are waiting, for their flares, written each frame in place. */
  const waiting = new Uint8Array(people.length);
  /** Where the helicopter is and the water under it, for the rotor's spray, written each frame in place. */
  const air: Air = { x: 0, y: 0, z: 0, level: 0 };
  /** The rings on the water, and what stirs it, written each step in place. */
  const ripples = new Ripples();
  const stirred: Stirred = { x: 0, y: 0, above: Infinity, thrust: 0, dipped: false, bucketX: 0, bucketY: 0 };
  /** The island's wind at the game's time in metres a second, written each frame in place, and as the tuple its `setWind` takes. */
  const blow: Wind = { x: 0, y: 0 };
  const wind: [number, number, number] = [0, 0, 0];
  /** How many sprites the column of smoke drew at the last frame, for the test API. */
  let sprites = 0;
  /** How many bursts the renderer has refused, for the test API: none, while the budget holds. */
  let refused = 0;

  /** Whether anything the picture is drawn from has changed since the last frame, but for the camera and the helicopter, which `settled` asks after itself; and the time and the hour that was drawn at. */
  let altered = true;
  let drawnAt = NaN;
  let drawnHour = NaN;
  /** What each of the scene's groups was seen to hold when last looked into. */
  const sums = new Float64Array(scene.handed.length);

  /**
   * The weather, and the light of the hour under it, worked out from the game's own time, so that a game held behind the panel holds them: the sun and
   * the sky, the haze, a stroke of lightning, and the sky's light on things, drawn again every half a second of it.
   */
  function dawn() {
    skies.at(game.t, weather);
    lightAt(hourAt(game.t + ahead), light, weather);
    foul.on = weather.cover > 0;
    strokeAt(game.t, stroke, weather.storm, rig.calm);
    if (stroke.sky > 0) {
      falling.toward(toStroke, stroke, game.helicopter);
      struck(light, stroke, toStroke, rig.calm);
    }
    ours.weather(weather, light);
    const { look, fog, post } = renderer;
    look.ambient = light.ambient;
    fog.density = light.haze.density;
    fog.height = light.haze.height;
    post.bloom = light.bloom;
    halos.dark = light.dark;
    skyLight.step(light.hour, game.t, skies);
    // the water moves by the game's time, so a game held behind the panel holds it
    renderer.time = game.t;
    renderer.setRings(ripples.data, ripples.count);
  }

  /** The rings on the water after a step, from under the rotor, over a river too, and round the bucket where it is in the water. */
  function ripple() {
    const { helicopter: h, bucket } = game;
    stirred.x = h.x;
    stirred.y = h.y;
    stirred.above = h.z + HELICOPTER.size.mastTop - scene.waterAt(h.x, h.y, game.waters.flownAt(h.x, h.y));
    stirred.thrust = h.thrust;
    stirred.bucketX = h.x + scene.bucketFoot.x;
    stirred.bucketY = h.y + scene.bucketFoot.y;
    stirred.dipped = bucket.out && bucket.hung && bucketInWater(bucket.bottom, game.water.surfaceAt(h.x, h.y));
    ripples.step(game.t, stirred);
  }

  /** Those of the lamps that shine, for what falls of them on the rotor, written each frame in place. */
  const caught = { lights: lamps.lights, count: 0 };
  /** The lamps and all else that throws light by night, those near enough to be seen, handed to the renderer. */
  function shine() {
    const h = game.helicopter;
    craft.x = h.x;
    craft.y = h.y;
    craft.z = h.z;
    craft.yaw = h.yaw;
    lamps.padWanted = game.mission.target;
    halos.want(game.mission.target);
    shining = lamps.step(game.t, light.dark, seen, craft, game.fires, waiting);
    caught.count = shining;
    rotor.turn(h, light, caught, craftTold[13]);
    pool.clear();
    for (let k = 0; k < shining; k++) pool.set(k, lamps.lights[k]);
    renderer.setLights(pool);
    // and the trees, last, which are chosen by what is on the screen and told which of the lamps they are lit by
    scene.forest?.upload(moveTrees, tintTrees, view, lamps.lights, shining, governor.rung.economy.shadows !== false);
  }

  /** The light on the sprites, which are coloured afresh each frame, and so by a stroke of lightning as well. */
  const afresh = { air: light.airNow, dark: 0 };
  /**
   * What the effects emit for a frame of `dt` seconds, handed to the renderer, and the rotor's air for it: a frame of no
   * time, as when the game is paused or held behind the panel, emits nothing and the particles do not move.
   */
  function emitEffects(dt: number) {
    waitingFlares(people, game.mission.level?.id ?? null, game.winch.spot, waiting);
    const h = game.helicopter;
    air.x = h.x;
    air.y = h.y;
    air.z = h.z;
    air.level = scene.waterAt(h.x, h.y, game.waters.besideAt(h.x, h.y));
    air.vx = h.vx;
    air.vy = h.vy;
    air.strength = washStrength(h);
    // the wind is the game's time's, so the same time gives the same smoke, and a game held behind the panel holds it
    particleWindAt(game.t, blow, weather.blows);
    // the water falls from the bucket's bottom while the pour goes, over the ground there, from wherever the bucket has swung to
    const foot = scene.bucketFoot;
    const [px, py] = [h.x + foot.x, h.y + foot.y];
    effects.pouring(game.pour > 0, px, py, h.z + foot.z, game.island.ground.heightAt(px, py), h.vx, h.vy);
    wind[0] = blow.x;
    wind[1] = blow.y;
    renderer.setWind(wind);
    const n = effects.step(dt, game.fires, waiting, rig.position, air, blow, light);
    for (let k = 0; k < n; k++) if (!renderer.emit(effects.records[k])) refused++;
    renderer.setWash(effects.wash(h));
    // the column is where the game's time puts it, so a frame of no time draws it as it stands
    afresh.dark = light.dark;
    sprites = column.step(game.t, game.fires, h, afresh, skies.blow);
    ours.smoke(column.told);
    // the falls' mist after it, and then the beacon, as the scene last placed it
    const misted = mist.write(column.data, sprites, game.t, rig.position, afresh);
    renderer.setSprites(column.data, shaft(column.data, misted, scene.beacon, game.t, light.airNow[1], rig.position));
  }

  /**
   * The trees that have come near or gone, or been leaned, handed over: their groups are among the scene's, from `treesAt`. They are written every
   * frame that one leans or a lamp is lit, and never otherwise than before unless the time, the light, the eye or a patch of fire is another.
   */
  const moveTrees = (k: number, matrices: Float32Array, count: number) =>
    renderer.move(scene.treesAt + k, matrices, count);
  const tintTrees = (k: number, colours: Float32Array) => renderer.tint(scene.treesAt + k, colours);

  const moveMade = (pool: Float32Array, k: number) => {
    if (!scene.changed[k]) return;
    // some are written every frame, moved or not: the helicopter's own, which `settled` asks after, and a few more, looked into once nothing else moves
    if (k >= HELICOPTER_GROUPS && game.t === drawnAt && light.hour === drawnHour) {
      const sum = sumOf(pool, scene.counts[k] * 16);
      if (sum !== sums[k]) altered = true;
      sums[k] = sum;
    }
    renderer.move(k, pool, scene.counts[k]);
  };

  /** Where the helicopter is now, written into the groups the renderer draws, and only the groups that moved. */
  function upload() {
    drawn.bucket = game.bucket;
    drawn.load = game.load;
    drawn.t = game.t;
    const posed = stance.step(game.helicopter, game.t, rig.calm);
    scene.write(posed, game.sway, game.mission, game.collection.ids, game.finds.ids, game.winch, drawn);
    scene.handed.forEach(moveMade);
    lies.write();
    cover?.write(game.t, game.helicopter, light.sunDir, weather.blows);
    tellOfHelicopter(craftTold, scene.pools[0], game.helicopter, game.t, light.dark);
    beneath.tell(craftTold, TOLD_UNDER, game.helicopter);
    ours.carry(craftTold);
    through.write(scene.pools[0], game.helicopter, game.t, light.dark, lit(LAMPS.dusk.first, light.dark));
  }

  /** The camera's lens as the rig has it now, wider at speed, over what the shape of the screen asks for, and leaned; set for every frame drawn, measured ones too, and before anything is written for it, which is chosen by what is in view. */
  function setLens() {
    cam.fov = fovFor(cam.aspect, rig.wide);
    cam.roll = rig.roll;
    cam.update();
    // to a corner of the screen, whichever way it leans
    seen.half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.hypot(1, cam.aspect));
    view.look(seen, light.sunDir);
  }

  let passing = 0;
  /** The scene drawn, a frame of `passing` seconds. */
  const drawScene = (to: GPUTextureView) => {
    cast.draw(craftTold, light.sunDir);
    softEdge.follow(renderer);
    return renderer.frame(to, 'redraw', passing);
  };
  /**
   * The picture settled over several frames, each of `dt` seconds. A game that is held still has a picture that comes to rest, and then no more of
   * the scene is drawn until something changes, `anyway` or by itself.
   */
  function show(target: GPUTextureView, dt: number, anyway = false): boolean {
    const { colour, depth } = within(renderer);
    if (!colour || !depth) return false;
    const [body] = scene.pools;
    const changed = anyway || altered || dt > 0 || game.t !== drawnAt || light.hour !== drawnHour;
    settled.next(changed, cam, body, colour, depth, width, height);
    // how far what moves by itself has gone since the last frame: nowhere, where the game has gone back or a long way on
    const since = game.t - drawnAt;
    altered = false;
    drawnAt = game.t;
    drawnHour = light.hour;
    ours.write(light, game.t, settled.run.phase, share, since > 0 && since < FOLLOWED ? since : 0);
    passing = dt;
    if (cover) cover.share = share;
    const h = game.helicopter;
    // the clouds are settled by themselves, so they have the lens as it is before it is moved a part of a pixel for this frame
    if (!settled.run.resting) clouds.draw(cam, settled.run.fresh);
    const shown = settled.frame(
      target,
      cam,
      body,
      footAt(h.height) - stance.pose.lift,
      scene.slungTo,
      scene.slungBy,
      h.rotor,
      drawScene,
    );
    if (shown) rain(target, depth);
    return shown;
  }

  /** What the rain is told of a frame, written each frame in place. */
  const falls = { rain: 0, wet: 0, slant: 1, time: 0, width: 0, height: 0, ground: 0, mast: HELICOPTER.size.mastTop, lit: [0, 0, 0], dark: 0, lamps: lamps.lights, count: 0 }; // prettier-ignore
  /** The rain and the lightning, over a picture that is otherwise done. */
  function rain(target: GPUTextureView, depth: GPUTexture) {
    const h = game.helicopter;
    falls.rain = weather.rain;
    falls.wet = weather.wet;
    falls.slant = weather.slant;
    falls.time = game.t;
    falls.width = width;
    falls.height = height;
    falls.ground = Math.max(land.heightAt(h.x, h.y), air.level);
    // a drop has the whole of the sky in it, and is seen by being brighter than what is behind it
    const bright = EXPOSURE * Math.max(1.35, 1.15 * light.ambient);
    for (let k = 0; k < 3; k++) falls.lit[k] = light.horizon[k] * bright;
    falls.dark = light.dark;
    falls.count = shining;
    falling.tell(falls, cam, h, stroke);
    falling.draw(target, depth, opened.noise);
  }

  /** Whether a frame is being measured: the frame loop stands still while one is. */
  let measuring = false;

  /**
   * What a frame of the scene as it stands costs, drawn to a texture of our own rather than the canvas, so no wait
   * to be shown is counted. The frame loop draws nothing meanwhile: its frame, sixty times a second, fell in one
   * sample in three and read as a frame taking twice as long.
   */
  async function measureFrame(warm?: number): Promise<number> {
    const target = ctx.device.createTexture({
      label: 'measuring target',
      size: [width, height],
      format: ctx.format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    const to = target.createView();
    measuring = true;
    try {
      return await frameCost(
        () => {
          dawn();
          setLens();
          upload();
          emitEffects(1 / 60);
          shine();
          return show(to, 1 / 60, true);
        },
        () => ctx.device.queue.onSubmittedWorkDone(),
        warm,
      );
    } finally {
      measuring = false;
      target.destroy();
    }
  }

  const from = query.get('hour');
  if (from !== null && Number.isFinite(+from)) setHour(+from);
  dawn();
  const covers = await covering;
  const cover =
    covers &&
    new Cover(ctx.device, renderer, covers, {
      land: new CoverLand(
        game.island,
        asDrawn(
          (x, y) => game.waters.levelAt(x, y),
          (x, y, level) => scene.waterAt(x, y, level),
        ),
        ground,
        bare,
      ),
      map: ground,
      ground: opened.ground!,
      view,
      half: FLOODS.half,
    });
  if (cover) {
    cover.settle(rig.position[0], rig.position[1]);
    cover.write(game.t, game.helicopter, light.sunDir);
    cover.stand();
  }
  lies.stand();
  if (skies.held && skies.held !== 'clear') await weathered();
  if (!card.lost) boot.classList.add('gone');
  stats.hidden = false;
  help.hidden = false;
  hud.show();

  // ---- each frame ----

  /** The steps taken, and the frames drawn, which are fewer where a long frame took several. */
  let frames = 0;
  let drawnFrames = 0;
  let smoothed = 0;
  /** Whose controls the help line names. */
  let helped: Input['by'] | null = null;
  function simulate(dt: number) {
    input.poll();
    // held, nothing moves, the camera neither
    if (held()) return;
    frames++;
    const controls = pilot ? pilot.drive() : input.read(dt);
    flown.forward = controls.forward;
    flown.turn = controls.turn;
    flown.lift = controls.lift;
    flown.strafe = controls.strafe ?? 0;
    game.step(dt, controls);
    // a ping is told on the step it falls due, and the badge reads its ring's age from the game's clock
    if (game.finds.pinged) hud.ping(game.t);
    sound.step(game);
    rig.step(dt, game.helicopter);
    ripple();
  }
  /** What is to be heard all the while, as the helicopter and what is round it are now, from where it is and the way the camera looks. */
  function listen() {
    hushed();
    const { voice } = sound;
    const h = game.helicopter;
    voiceOf(h, voice);
    const [eye, to] = [rig.position, rig.target];
    fireHeard(game.fires, PATCH.burning, h, to[0] - eye[0], to[1] - eye[1], voice.fire);
    voice.rain.gain = VOICE.mix.rain * weather.rain;
    sound.flash(stroke.n, stroke.sky);
    sound.frame();
  }
  function draw(dt: number, emit = true) {
    touchView.draw(held());
    hud.touch = input.by === 'touch';
    if (helped !== input.by) help.dataset.by = helped = input.by;
    hud.draw(game, rig);
    dawn();
    listen();
    setLens();
    upload();
    // held, as when paused, the particles neither are born nor move; a frame drawn with no `emit`, which
    // is the test API's `step`, moves them and bears none
    const passes = held() ? 0 : dt;
    emitEffects(emit ? passes : 0);
    shine();
    const t = performance.now();
    show(ctx.context.getCurrentTexture().createView(), passes);
    smoothed += (performance.now() - t - smoothed) * 0.05;
    if (++drawnFrames % 30 === 0) stats.textContent = `${smoothed.toFixed(1)} ms`;
  }

  /**
   * How long a frame took to draw and have the GPU finish, in milliseconds, as last measured: from when its drawing began to
   * when the queue said it was done, by which a slow machine is told from a slow screen. One frame in `PROBE` is measured, one
   * at a time, so that it costs a promise now and then and never a wait.
   */
  let worked = 0;
  let probing = false;
  const PROBE = 8;
  function probe(began: number) {
    if (probing || drawnFrames % PROBE !== 0) return;
    probing = true;
    void ctx.device.queue.onSubmittedWorkDone().then(() => {
      worked = performance.now() - began;
      probing = false;
    });
  }

  // ---- the test API, and the frame loop ----

  // ?paused=1 starts the game stopped where it was built, so a test sees the
  // same arena every run: no frame of its own has run, and every one after is
  // the test's, of a length it chose
  let paused = query.has('paused');
  let ready = false;
  /** Whether everything there is to be compiled is, the weather's too. */
  let whole = false;
  let bootMs = 0;
  window.game = createApi({
    game,
    ready: () => ready,
    bootMs: () => bootMs,
    paused: () => paused,
    setPaused: (p) => {
      paused = p;
    },
    simulate,
    draw,
    frame: () => frames,
    rig,
    lens: () => ({ roll: cam.roll, fov: cam.fov }),
    setControls: (c) => {
      input.override = c;
    },
    input: () => ({ by: input.by, controls: { ...flown }, lever: input.touch.lever }),
    events: () => told.splice(0),
    home,
    play,
    setHour,
    light: () => ({ hour: light.hour, dark: light.dark, lights: shining, ambient: light.ambient }),
    setWeather: (name) => {
      skies.held = name;
      altered = true;
      settled.forget();
    },
    weather: () => ({ rain: weather.rain, storm: weather.storm, cover: weather.cover, wet: weather.wet, ready: whole && !none, flash: stroke.sky, ...falling.drawn }), // prettier-ignore
    picture: () => ({
      rung: governor.at,
      width,
      height,
      share,
      still: settled.run.resting,
      unmet: whole ? [...opened.missed, ...inRain.missed] : opened.missed,
    }),
    cut: () => settled.forget(),
    screen: () => (panel.shown ? 'panel' : 'flying'),
    toast: () => hud.toast,
    gold: () => scene.gold,
    crates: () => scene.packagesDrawn,
    people: () => scene.peopleDrawn,
    boats: () => scene.boatsDrawn,
    smoke: () => effects.flaring,
    particles: () => ({ live: renderer.particles.live, refused, sprites, ...effects.counts }),
    water: () => ({ rings: ripples.count, ripples: ours.ripples > 0 }),
    ground: () => scene.groundDrawn,
    burnt: () => scene.burntDrawn,
    bucket: () => ({ ...scene.bucketDrawn, foot: { ...scene.bucketFoot } }),
    stance: () => {
      const { pose } = stance;
      const h = game.helicopter;
      return { up: pose.z - h.z, pitch: pose.pitch - h.pitch, roll: pose.roll - h.roll, lift: pose.lift };
    },
    badge: () => hud.badge,
    sound: () => sound.state(),
    rope: () => scene.ropeDrawn,
    radar: () => hud.radarShown,
    setAutopilot: (on, id) => {
      pilot = on ? new Autopilot(game) : null;
      // a package, a structure or a level: their names never clash, and one that is none is refused by name
      if (pilot && id !== undefined) {
        if (game.finds.places.some((p) => p.id === id)) pilot.find = id;
        else if (game.collection.collectibles.some((c) => c.id === id)) pilot.collect = id;
        else pilot.wanted = id;
      }
    },
    measureFrame,
  });

  let last = performance.now();
  const frame = (now: number) => {
    if (card.lost) return;
    requestAnimationFrame(frame);
    const gap = now - last;
    const dt = Math.min(gap / 1000, 1 / 20);
    last = now;
    if (measuring) return;
    if (paused) {
      draw(0);
      return;
    }
    // not while the last of the shaders compile, which slows a machine that is not slow
    if (whole && governor.frame(gap, worked)) takeRung();
    const steps = stepsIn(dt);
    for (let k = 0; k < steps; k++) simulate(dt / steps);
    const began = performance.now();
    draw(dt);
    probe(began);
  };
  bootMs = performance.now();
  requestAnimationFrame(frame);
  // The shaders of what gives out light, and those only a lower rung of the picture is drawn with, are not waited for: they come in
  // as the boot screen fades, on a morning with little lit and with no rung stepped down to, and a machine that has been here before
  // has them within a frame or two. A test waits for them, so that every picture is of the game as it is.
  await renderer.prepare();
  await lowerLooks(within(renderer).scenePipelines);
  settled.forget();
  ready = true;
  sound.expect();
  // and last of all what the weather is drawn with, of which there is none for the first minutes
  await weathered();
  foul.finish();
  // a picture that came to rest in weather before they were in is a dry one
  if (weather.cover > 0) settled.forget();
  whole = true;
}
