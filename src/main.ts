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
import { createContext } from 'artshape-render/gpu/context';
import { bakeEnvironment, envPipelinesReady } from 'artshape-render/render/env';
import { noFog, type Fog } from 'artshape-render/game/fog';
import { LightPool } from 'artshape-render/game/lights';
import { GameRenderer, type Look, type Post } from 'artshape-render/game/renderer';
import type { Sky } from 'artshape-render/game/sky';
import { CHASE, ChaseCamera, fovFor } from './chase';
import { COLLECTIBLES, FIRES, LEVELS, PACKAGES } from './arena';
import { Autopilot } from './autopilot';
import { stepsIn } from './clock';
import { DAY, EXPOSURE, HAZE_AMBIENT, hourAt, lightAt, makeLight } from './day';
import { CLEAR, PLAIN, SHORE, shoreField } from './clear-water';
import { createApi, levelRows } from './debug';
import { bucketInWater } from './bucket';
import { Column } from './column';
import { MM_PER_UNIT, PARTICLES, Effects, particleWindAt, rescuePeople, waitingFlares, type Air } from './effects';
import { steadyFoam } from './far-foam';
import { frameCost } from './frame-cost';
import { Game } from './game';
import { keepGroundPicture } from './ground-fade';
import { groundMap, toImages } from './ground-map';
import { HELICOPTER } from './helicopter';
import { Hud } from './hud';
import { Input } from './input';
import { FLOODS, Lamps, lampsOn, type Craft, type Seen } from './lamps';
import { withoutToon } from './one-look';
import { Panel } from './panel';
import { Progress, browserStore } from './progress';
import type { Wind } from './wind';
import { Governor, pixelsFor } from './quality';
import { seeded } from './random';
import { Ripples, type Stirred } from './ripples';
import { Scene, firstGround, firstWater, type Drawn } from './scene';
import { SkyLight } from './sky-light';
import { steadyDevice } from './steady-device';
import { TouchView } from './touch-view';

/** The most of what the game has told that the page keeps for the test API to read. */
const EVENTS_KEPT = 500;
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
  // four samples a pixel once the frame loop is running, and not before: see `ready`
  antialias: 'none',
};
/** The sky: from the colour at the level to the colour overhead, and under the level the level's own, so the haze meets it. */
const SKY: Sky = { zenith: light.zenith, horizon: light.horizon, height: 0.5, below: light.horizon };

/**
 * How the frame is brought to the screen: the soft shoulder, which shows a colour as it is until it nears white and
 * then eases it over keeping its hue, no grain, a little vignette, and the eight-bit steps of a dusk sky dithered away. The
 * bloom is the hour's.
 */
const POST: Partial<Post> = { tone: 'soft', vignette: 0.14, grain: 0, dither: 1 };

/**
 * The haze: a mist that lies low and thickens toward the horizon, in the colour of the sky there, so the far coast
 * and the sea fade into it, the sky pales to the horizon, and the sea's cut edge at `CHASE.far` is gone (which also wants
 * the sea to mirror the sky that is over it, and not the one the renderer bakes: see `mirror` in `day.ts`). It is lit by the sun as air is, so `day.ts` works its colour out from the horizon's at every hour, and says how thick it lies.
 */
const HAZE: Partial<Fog> = {
  base: 0,
  colour: light.haze.colour,
  ambient: HAZE_AMBIENT,
  anisotropy: 0,
  reach: CHASE.far,
  steps: 16,
  cones: 0,
};

/** How big the sky's light is baked: 64 across and five blurs of it, which takes the GPU 3.6 ms, and is not told from twice the size, on the land or in the water. */
const SKY_BAKE = { size: 64, mips: 5 };

const canvas = document.getElementById('view') as HTMLCanvasElement;
const boot = document.getElementById('boot')!;
const bootMsg = document.getElementById('bootMsg')!;
const stats = document.getElementById('stats')!;
const help = document.getElementById('help')!;

/** A frame to the browser, so what the page has just said is on the screen before the thread is busy; a hidden page gets no frames, so it waits no longer than a moment for one. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
    setTimeout(resolve, 100);
  });
}

main().catch((err: unknown) => {
  bootMsg.textContent = err instanceof Error ? err.message : String(err);
  console.error(err);
});

async function main() {
  // ---- the renderer ----

  const ctx = await createContext(canvas);
  bootMsg.textContent = 'compiling shaders…';
  keepGroundPicture();
  withoutToon(ctx.device);
  steadyFoam(ctx.device, SHORE.scale);
  const renderer = new GameRenderer(ctx, LIGHT_CAPACITY, EFFECT_CAPACITY, PARTICLES.capacity, MM_PER_UNIT);
  renderer.look = { ...renderer.look, ...LOOK, sky: SKY };
  renderer.post = { ...renderer.post, ...POST };
  renderer.fog = { ...noFog(MM_PER_UNIT), ...HAZE };
  // the smoke and the spray hazed by their own distance, and not by what lies behind them: over open sky that is the
  // far end of the haze, which all but erased a fire's column against the sky, where a player looks for it from afar
  renderer.particleFog = 'own';
  const baking = { ...ctx, device: steadyDevice(ctx.device) };
  const skyLight = new SkyLight(
    ({ skySun: sun, sunSize }) => bakeEnvironment(baking, 'daylight', { ...SKY_BAKE, sun, sunSize }),
    (env) => renderer.setEnvironment(env.specular, env.brdf, env.mips),
  );
  renderer.camera.near = CHASE.near;
  renderer.camera.far = CHASE.far;

  // ---- the game ----

  // the island takes most of a second to build, on the one thread, so the page is given a frame to say so first
  bootMsg.textContent = 'building the island…';
  // what the first frame cannot do without, compiling while the island is built, and not after it
  renderer.setStatic([firstGround(), firstWater()]);
  const compiling = Promise.all([renderer.prepare(), envPipelinesReady(baking.device)]);
  await nextFrame();
  const query = new URLSearchParams(location.search);
  // ?seed=N makes chance the same from before the game is built, for a test that wants the same game every run
  const seed = query.get('seed');
  /** How far the light runs ahead of the game's own time, in seconds: none, but for ?hour=N, which begins the day there, and the test API. */
  let ahead = 0;
  const setHour = (hour: number) => {
    ahead = ((hour - DAY.opens) / 24) * DAY.seconds - game.t;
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
  // what is emitted into the renderer's particles; the game's events tell it a drop, so it is built before the game
  const people = rescuePeople(LEVELS);
  const effects = new Effects(FIRES, people);
  // the column of smoke over each fire, placed as sprites each frame from the game's own time
  const column = new Column(FIRES);
  // built before the game, which tells it the end; what its button does is below, where the game is put back
  const hud = new Hud(
    {
      panel: showPanel,
      bucket: toggleBucket,
    },
    COLLECTIBLES.length + PACKAGES.length,
  );
  const game = new Game({
    ...(seed !== null ? { random: seeded(+seed) } : {}),
    progress,
    events: {
      started: (id) => tell(`started ${id}`),
      abandoned: (id) => tell(`abandoned ${id}`),
      loaded: (pad) => tell(`loaded ${pad}`),
      delivered: (pad) => tell(`delivered ${pad}`),
      winched: (id) => tell(`winched ${id}`),
      boarded: (id) => tell(`boarded ${id}`),
      passed: (ring, of) => tell(`passed ${ring} ${of}`),
      through: (label) => tell(`through ${label}`),
      landed: (pad) => tell(`landed ${pad}`),
      touched: (down, across) => tell(`touched ${down.toFixed(2)} ${across.toFixed(2)}`),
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
      finished: (id, seconds, best) => {
        tell(`finished ${id} ${seconds.toFixed(2)}${best ? ' best' : ''}`);
        const level = game.levels.find((l) => l.id === id)!;
        hud.finished(level.kind, seconds, best, game.t);
      },
    },
  });
  const panel = new Panel(game.levels, game.island.pads, game.collection.collectibles, game.finds.places, {
    guide: (id) => {
      game.guide(id);
      carryOn();
    },
    abandon: () => {
      game.abandon();
      carryOn();
    },
    close: carryOn,
  });

  // ---- the scene ----

  bootMsg.textContent = 'laying out the land…';
  await nextFrame();
  const scene = new Scene();
  const ground = groundMap(game.island, game.waters);
  renderer.setGroundTexture(await toImages(ground));
  // waited for here, since the shaders for what gives out light are asked for by the groups handed over next, and are not
  // what the first frame waits for: see `ready`
  await compiling;
  renderer.setStatic(scene.static(game.island, ground, game.solids.blocks));
  renderer.setShoreField(shoreField(game.island, game.waters));
  const { bulbs, floods } = lampsOn(game.island.pads, game.solids.blocks);
  renderer.setDynamic(scene.dynamic(game.island, game.patchTrees, bulbs));
  renderer.setSunShadow(scene.shadowBox, scene.shadowFit);
  // the lamps, the fires' light, the flares' and the helicopter's own beam, of which there are none at all by day
  const { ground: land } = game.island;
  const lamps = new Lamps(floods, FIRES, people, {
    heightAt: (x, y) => Math.max(land.heightAt(x, y), game.crown.heightAt(x, y)),
    distanceAt: (x, y, z) => game.solids.distanceAt(x, y, z),
  });
  if (lamps.capacity > LIGHT_CAPACITY) throw new Error(`${lamps.capacity} lights are more than ${LIGHT_CAPACITY}`);
  const pool = new LightPool(LIGHT_CAPACITY);
  /** How many of them were handed over at the last frame, for the test API. */
  let shining = 0;
  /** Where the helicopter is, for its beam, written each frame in place. */
  const craft: Craft = { x: 0, y: 0, z: 0, yaw: 0 };

  // the rig's two points are the camera's own, written in place, so nothing is copied each frame
  const input = new Input();
  // a phone shows its touch controls from the start; anything else, once a finger is put on it
  if (matchMedia('(pointer: coarse)').matches) input.by = 'touch';
  input.onBucket = toggleBucket;
  const touchView = new TouchView(input, document.getElementById('stage')!);
  /** The bucket put out or taken in, by its key or its button: the player's to do, and never while the panel is up and the game held behind it. */
  function toggleBucket() {
    if (!panel.shown) game.toggleBucket();
  }
  /** The helicopter put at the start of the level named `id`, nothing begun: the camera behind it, the lever down and the toast and the panel put away. */
  function play(id: string) {
    game.moveToStart(id);
    rig.snap(game.helicopter);
    input.touch.reset();
    hud.fly();
    carryOn();
  }
  /** Flying free from home again: the camera behind the helicopter, the lever down and the toast and the panel put away. */
  function home() {
    game.home();
    rig.snap(game.helicopter);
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
  // a player who has asked their machine for less motion is given a level horizon and one width of view, from when they ask
  const less = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => {
    rig.calm = less.matches;
  };
  less.addEventListener('change', calm);
  calm();

  // ?rung=N puts the picture on a rung of the quality ladder and holds it there; without it, the governor chooses
  const asked = query.get('rung');
  const governor = new Governor(asked === null ? undefined : +asked);
  let width = 1,
    height = 1;
  const resize = () => {
    const dpr = pixelsFor(governor.rung, devicePixelRatio);
    width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    canvas.width = width;
    canvas.height = height;
    cam.aspect = width / height;
    renderer.resize(width, height);
  };
  addEventListener('resize', resize);
  /** The picture as its rung has it. */
  function takeRung() {
    renderer.economy = governor.rung.economy;
    Object.assign(WATER, governor.rung.ripples ? CLEAR : PLAIN);
    resize();
  }
  takeRung();

  /** What is on the screen, for which lights reach it, its angle written each frame in place. */
  const seen: Seen = { eye: rig.position, toward: rig.target, half: 0 };
  /** What the scene draws besides what is going, handed to it each frame: written in place, so nothing is made. */
  const drawn: Drawn = { fires: game.fires, light, eye: rig.position };
  /** Which people are waiting, for their flares, written each frame in place. */
  const waiting = new Uint8Array(people.length);
  /** Where the helicopter is and the water under it, for the rotor's spray, written each frame in place. */
  const air: Air = { x: 0, y: 0, z: 0, level: 0 };
  /** The rings on the water, and what stirs it, written each step in place. */
  const ripples = new Ripples();
  const stirred: Stirred = { x: 0, y: 0, above: Infinity, thrust: 0, dipped: false };
  /** The island's wind at the game's time in metres a second, written each frame in place, and as the tuple its `setWind` takes. */
  const blow: Wind = { x: 0, y: 0 };
  const wind: [number, number, number] = [0, 0, 0];
  /** How many sprites the column of smoke drew at the last frame, for the test API. */
  let sprites = 0;
  /** How many bursts the renderer has refused, for the test API: none, while the budget holds. */
  let refused = 0;

  /**
   * The light of the hour, worked out from the game's own time, so that a game held behind the panel holds it: the sun and
   * the sky, the haze, and the sky's light on things, baked again every five seconds of it and every second or less while the sun is low.
   */
  function dawn() {
    lightAt(hourAt(game.t + ahead), light);
    const { look, fog, post } = renderer;
    look.ambient = light.ambient;
    SKY.height = light.skyHeight;
    fog.density = light.haze.density;
    fog.height = light.haze.height;
    post.bloom = light.bloom;
    skyLight.step(light.hour);
    // the water moves by the game's time, so a game held behind the panel holds it
    renderer.time = game.t;
    renderer.setRings(ripples.data, ripples.count);
  }

  /** The rings on the water after a step, from under the rotor, over a river too, and round the bucket where it is in the water. */
  function ripple() {
    const { helicopter: h, bucket } = game;
    stirred.x = h.x;
    stirred.y = h.y;
    stirred.above = h.z + HELICOPTER.size.mastTop - scene.waterAt(h.x, h.y, game.waters.surfaceAt(h.x, h.y));
    stirred.thrust = h.thrust;
    stirred.dipped = bucket.out && bucket.hung && bucketInWater(bucket.bottom, game.water.surfaceAt(h.x, h.y));
    ripples.step(game.t, stirred);
  }

  /** The lamps and all else that throws light by night, those near enough to be seen, handed to the renderer. */
  function shine() {
    const h = game.helicopter;
    craft.x = h.x;
    craft.y = h.y;
    craft.z = h.z;
    craft.yaw = h.yaw;
    // to a corner of the screen, whichever way it leans
    seen.half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.hypot(1, cam.aspect));
    shining = lamps.step(game.t, light.dark, seen, craft, game.fires, waiting);
    pool.clear();
    for (let k = 0; k < shining; k++) pool.set(k, lamps.lights[k]);
    renderer.setLights(pool);
  }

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
    air.level = scene.waterAt(h.x, h.y, game.waters.levelAt(h.x, h.y));
    // the wind is the game's time's, so the same time gives the same smoke, and a game held behind the panel holds it
    particleWindAt(game.t, blow);
    // the water falls from the bucket's bottom while the pour goes, over the ground there, from wherever the bucket is now
    effects.pouring(game.pour > 0, h.x, h.y, game.bucket.bottom, game.island.ground.heightAt(h.x, h.y));
    wind[0] = blow.x;
    wind[1] = blow.y;
    renderer.setWind(wind);
    const n = effects.step(dt, game.fires, waiting, rig.position, air, blow, light);
    for (let k = 0; k < n; k++) if (!renderer.emit(effects.records[k])) refused++;
    renderer.setWash(effects.wash(h));
    // the column is where the game's time puts it, so a frame of no time draws it as it stands
    sprites = column.step(game.t, game.fires, h, light);
    renderer.setSprites(column.data, sprites);
  }

  /** Where the helicopter is now, written into the groups the renderer draws, and only the groups that moved. */
  function upload() {
    drawn.bucket = game.bucket;
    scene.write(game.helicopter, game.sway, game.mission, game.collection.ids, game.finds.ids, game.winch, drawn);
    scene.pools.forEach((pool, k) => {
      if (scene.changed[k]) renderer.move(k, pool);
    });
  }

  /** The camera's lens as the rig has it now, wider at speed, over what the shape of the screen asks for, and leaned; set for every frame drawn, measured ones too. */
  function setLens() {
    cam.fov = fovFor(cam.aspect, rig.wide);
    cam.roll = rig.roll;
    cam.update();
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
    const view = target.createView();
    measuring = true;
    try {
      return await frameCost(
        () => {
          dawn();
          upload();
          setLens();
          emitEffects(1 / 60);
          shine();
          return renderer.frame(view, 'redraw', 1 / 60);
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
  boot.classList.add('gone');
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
    // held while the panel is up: nothing moves, the camera neither, until it goes
    if (panel.shown) return;
    frames++;
    const controls = pilot ? pilot.drive() : input.read(dt);
    flown.forward = controls.forward;
    flown.turn = controls.turn;
    flown.lift = controls.lift;
    flown.strafe = controls.strafe ?? 0;
    game.step(dt, controls);
    // a ping is told on the step it falls due, and the badge reads its ring's age from the game's clock
    if (game.finds.pinged) hud.ping(game.t);
    rig.step(dt, game.helicopter);
    ripple();
  }
  function draw(dt: number, emit = true) {
    touchView.draw(panel.shown);
    hud.touch = input.by === 'touch';
    if (helped !== input.by) help.dataset.by = helped = input.by;
    hud.draw(game, rig);
    dawn();
    upload();
    setLens();
    // held behind the panel, as when paused, the particles neither are born nor move; a frame drawn with no `emit`, which
    // is the test API's `step`, moves them and bears none
    const held = panel.shown ? 0 : dt;
    emitEffects(emit ? held : 0);
    shine();
    const t = performance.now();
    renderer.frame(ctx.context.getCurrentTexture().createView(), 'redraw', held);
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
    light: () => ({ hour: light.hour, dark: light.dark, lights: shining }),
    picture: () => ({ rung: governor.at, width, height }),
    screen: () => (panel.shown ? 'panel' : 'flying'),
    toast: () => hud.toast,
    gold: () => scene.gold,
    crates: () => scene.packagesDrawn,
    people: () => scene.peopleDrawn,
    boats: () => scene.boatsDrawn,
    smoke: () => effects.flaring,
    particles: () => ({ live: renderer.particles.live, refused, sprites, ...effects.counts }),
    water: () => ({ rings: ripples.count, ripples: WATER.detailPixels > 0 }),
    ground: () => scene.groundDrawn,
    burnt: () => scene.burntDrawn,
    bucket: () => scene.bucketDrawn,
    badge: () => hud.badge,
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
    if (ready && governor.frame(gap, worked)) takeRung();
    const steps = stepsIn(dt);
    for (let k = 0; k < steps; k++) simulate(dt / steps);
    const began = performance.now();
    draw(dt);
    probe(began);
  };
  bootMs = performance.now();
  requestAnimationFrame(frame);
  // The shaders that smooth its edges, and those of what gives out light, are more than a third of all there are to compile, a
  // second of a first visit, so they are not waited for: they come in as the boot screen fades, on a morning with little lit,
  // and a machine that has been here before has them within a frame or two. A test waits for them, so that every picture is
  // of the game as it is.
  renderer.look.antialias = 'msaa';
  await renderer.prepare();
  ready = true;
}
