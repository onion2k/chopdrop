/** The test API's reading of the structures collected: what the browser tests will ask the page for. */
import { describe, expect, it } from 'vitest';
import { COLLECTIBLES, FIRES, LEVELS, PACKAGES, RESCUE_SPOTS } from '../src/arena';
import { PATCH } from '../src/fire';
import { ChaseCamera } from '../src/chase';
import { createApi, type DebugHost } from '../src/debug';
import { Game } from '../src/game';
import { HOVER_LIFT } from '../src/helicopter';
import { seeded } from '../src/random';

function api(over: Partial<DebugHost> = {}) {
  const game = new Game({ random: seeded(1) });
  const rig = new ChaseCamera(game.island.ground, game.crown, game.solids);
  const host = {
    game,
    rig,
    lens: () => ({ roll: 0, fov: 40 }),
    ready: () => true,
    bootMs: () => 0,
    paused: () => true,
    toast: () => null,
    gold: () => 0,
    crates: () => 0,
    people: () => 3,
    boats: () => 1,
    smoke: () => 3,
    rope: () => false,
    radar: () => ({ badge: 'quiet', step: 0 }),
    particles: () => ({ live: 7, refused: 0, flames: 1, smoke: 2, flares: 3, spray: 4 }),
    water: () => ({ rings: 5, ripples: true }),
    ground: () => ({ burning: 10, burnt: 0 }),
    burnt: () => ({ trees: 40, pool: 120 }),
    bucket: () => ({ hung: false, full: false, line: 0, lean: 0, foot: { x: 0, y: 0, z: 0 } }),
    stance: () => ({ up: 0, pitch: 0, roll: 0, lift: 0 }),
    badge: () => 'none',
    sound: () => ({ awake: false, played: [] }),
    screen: () => 'flying',
    light: () => ({ hour: 10.5, dark: 0, lights: 0 }),
    picture: () => ({ rung: 0, width: 1280, height: 800, share: 1, still: true }),
    cut: () => {},
    setHour: () => {},
    weather: () => ({ rain: 0, storm: 0, cover: 0, wet: 0, flash: 0, drops: 0, bolt: 0, ready: true }),
    frame: () => 0,
    input: () => ({ by: 'keys', controls: { forward: 0, turn: 0, lift: 0 }, lever: 0 }),
    ...over,
  } as unknown as DebugHost;
  return { game, api: createApi(host) };
}

describe('the test API and the hour', () => {
  it('puts the light at an hour, says what it is, and refuses one that is none', () => {
    const put: number[] = [];
    const { api: a } = api({ setHour: (h) => put.push(h) });
    a.hour(23.5);
    a.hour(0);
    expect(put).toEqual([23.5, 0]);
    expect(a.state().light).toEqual({ hour: 10.5, dark: 0, lights: 0 });
    for (const bad of [-1, 24.5, NaN]) expect(() => a.hour(bad)).toThrow(/hour/);
    expect(put).toHaveLength(2);
  });
});

describe('the test API and the weather', () => {
  it('holds it at one or lets it go again, says what it is, and refuses one there is none of', () => {
    const put: (string | null)[] = [];
    const { api: a } = api({ setWeather: (name) => put.push(name) });
    a.weather('storm');
    a.weather(null);
    expect(put).toEqual(['storm', null]);
    expect(a.state().weather.cover).toBe(0);
    expect(() => a.weather('snow' as 'rain')).toThrow(/no weather called snow/);
    expect(put).toHaveLength(2);
  });
});

describe('the test API and the picture', () => {
  it('begins it afresh wherever the helicopter or the camera is put somewhere else, so the same steps after give the same one', () => {
    let cuts = 0;
    const { api: a } = api({ cut: () => cuts++, setControls: () => {} });
    a.teleport(20, 30, 10);
    a.look(0, 0);
    a.chase();
    expect(cuts).toBe(3);
    a.fly(1, 0, 0);
    a.release();
    expect(cuts, 'and is only flown on otherwise').toBe(3);
    expect(a.state().picture.still).toBe(true);
    a.afresh();
    expect(cuts, 'or where it is asked for').toBe(4);
  });
});

describe('the test API and the structures collected', () => {
  it('says what is collected, in order', () => {
    const { game, api: a } = api();
    expect(a.state().collected).toEqual([]);
    game.progress.collect('gorge-bridge');
    game.progress.collect('shoulder-towers');
    expect(a.state().collected).toEqual(['gorge-bridge', 'shoulder-towers']);
    // a copy, so a test that changes it changes nothing of the game's
    a.state().collected.push('x');
    expect(game.progress.collected).toEqual(['gorge-bridge', 'shoulder-towers']);
  });

  it('lists each collectible with its name, its opening and its blocks, as copies', () => {
    const { api: a } = api();
    const listed = a.content().collectibles;
    expect(listed).toEqual(COLLECTIBLES.map(({ id, name, opening, blocks }) => ({ id, name, opening, blocks })));
    expect(listed[0]).not.toBe(COLLECTIBLES[0]);
    expect(listed[0].opening).not.toBe(COLLECTIBLES[0].opening);
    expect(listed[0].blocks[0]).not.toBe(COLLECTIBLES[0].blocks[0]);
    listed[0].opening.x += 100;
    expect(COLLECTIBLES[0].opening.x).not.toBe(listed[0].opening.x);
    const flagged = listed.find((c) => c.opening.flags)!;
    expect(flagged.opening.flags![0]).not.toBe(COLLECTIBLES.find((c) => c.id === flagged.id)!.opening.flags![0]);
  });
});

describe('the test API and the packages found', () => {
  it('says what is found, in order, as a copy', () => {
    const { game, api: a } = api();
    expect(a.state().found).toEqual([]);
    game.progress.find('east-wood');
    game.progress.find('west-shore-wood');
    expect(a.state().found).toEqual(['east-wood', 'west-shore-wood']);
    a.state().found.push('x');
    expect(game.progress.found).toEqual(['east-wood', 'west-shore-wood']);
  });

  it('says what the radar hears and whether it pinged, as the last step left it', () => {
    const { game, api: a } = api();
    expect(a.state().radar).toEqual({ nearest: -1, pinged: false, badge: 'quiet', step: 0 });
    const p = PACKAGES[0];
    game.helicopter.place(p.x + 60, p.y, 30, 0);
    game.step(1 / 60);
    const { nearest, pinged } = a.state().radar;
    expect(nearest).toBeCloseTo(60, 9);
    expect(pinged).toBe(game.finds.pinged);
  });

  it("says the badge as the page has drawn it and how many crates are drawn, as the page's own say", () => {
    const { api: a } = api({ crates: () => 7, radar: () => ({ badge: 'heard', step: 4 }) });
    expect(a.state().crates).toBe(7);
    expect(a.state().radar).toMatchObject({ badge: 'heard', step: 4 });
  });

  it('lists each package with its place, as copies', () => {
    const { api: a } = api();
    const listed = a.content().packages;
    expect(listed).toEqual(PACKAGES.map(({ id, x, y, z }) => ({ id, x, y, z })));
    expect(listed[0]).not.toBe(PACKAGES[0]);
    listed[0].x += 1;
    expect(PACKAGES[0].x).not.toBe(listed[0].x);
  });

  it('keeps level, structure and package names apart, since the autopilot is told any of them by name', () => {
    const ids = [...LEVELS.map((l) => l.id), ...COLLECTIBLES.map((c) => c.id), ...PACKAGES.map((p) => p.id)];
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('the test API and the rescues', () => {
  it('lists each spot with its place and words, as copies, and its winch is in the level it begins', () => {
    const { api: a } = api();
    const listed = a.content().rescues;
    expect(listed).toEqual(RESCUE_SPOTS.map((spot) => ({ ...spot })));
    expect(listed[0]).not.toBe(RESCUE_SPOTS[0]);
    listed[0].x += 1;
    expect(RESCUE_SPOTS[0].x).not.toBe(listed[0].x);
    // how each is done, and the boat's yaw, which only the boat has
    expect(listed.map((r) => [r.id, r.by])).toEqual([
      ['wood-rescue', 'land'],
      ['boat-rescue', 'winch'],
      ['ledge-rescue', 'winch'],
    ]);
    expect(listed.map((r) => r.yaw !== undefined)).toEqual([false, true, false]);
    a.begin('wood-rescue');
    expect(a.state().mission.steps[0]).toMatchObject({ kind: 'board', who: 'the walker' });
    a.begin('boat-rescue');
    expect(a.state().mission.steps[0]).toMatchObject({ kind: 'winch', who: 'the sailor' });
  });

  it('says who is climbing aboard and how far, as it says who is winched', () => {
    const { game, api: a } = api();
    expect(a.state().board).toEqual({ spot: null, share: 0 });
    const [spot] = RESCUE_SPOTS;
    a.teleport(spot.x + 6, spot.y, 0);
    for (let f = 0; f < 90; f++) game.step(1 / 60, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(a.state().board.spot).toBe('wood-rescue');
    expect(a.state().board.share).toBeCloseTo(game.starts.loading / 3, 6);
    expect(a.state().winch).toEqual({ spot: null, share: 0 });
  });

  it('says who is being winched and how far up, and how many people are standing waiting', () => {
    const { game, api: a } = api();
    expect(a.state().winch).toEqual({ spot: null, share: 0 });
    expect([a.state().people, a.state().smoke, a.state().rope]).toEqual([3, 3, false]);
    expect(a.state().boats).toBe(1);
    const spot = RESCUE_SPOTS.find((r) => r.id === 'ledge-rescue')!;
    a.teleport(spot.x, spot.y, 10);
    for (let f = 0; f < 90; f++) game.step(1 / 60, { forward: 0, turn: 0, lift: HOVER_LIFT });
    expect(a.state().winch.spot).toBe('ledge-rescue');
    expect(a.state().winch.share).toBeCloseTo(game.starts.loading / 3, 6);
    expect(a.state().winch.share).toBeGreaterThan(0.3);
  });
});

describe('the test API and the bucket and the water', () => {
  it('puts the bucket out, takes it in or toggles it, and says whether it is out', () => {
    const { game, api: a } = api();
    expect(a.state().bucket.out).toBe(false);
    expect(a.bucket(true)).toBe(true);
    expect(game.bucket.out).toBe(true);
    expect(a.state().bucket.out).toBe(true);
    expect(a.bucket(true)).toBe(true);
    expect(a.bucket(false)).toBe(false);
    expect(a.bucket()).toBe(true);
    expect(a.bucket()).toBe(false);
    expect(a.state().bucket.out).toBe(false);
  });

  it('says whether the helicopter is over water: never landed there, and landed on the home pad it is not', () => {
    const { api: a } = api();
    expect(a.state().helicopter.overWater).toBe(false);
    const [lake] = a.content().fires.map((f) => f.run.from);
    a.teleport(lake.x, lake.y, 0);
    const now = a.state().helicopter;
    expect([now.overWater, now.landed]).toEqual([true, false]);
    expect(a.floorAt(lake.x, lake.y)).toBeCloseTo(a.groundAt(lake.x, lake.y) + 1.5, 6);
  });
});

describe('the test API and the water bombing', () => {
  it('says the tank: full or not, and how far it is filled', () => {
    const { game, api: a } = api();
    expect(a.state().tank).toEqual({ full: false, filling: 0 });
    game.tank.filling = 1.25;
    expect(a.state().tank).toEqual({ full: false, filling: 1.25 });
    game.tank.filling = 0;
    game.tank.full = true;
    expect(a.state().tank).toEqual({ full: true, filling: 0 });
  });

  it('says how much of the pour is left, 0 when none, and as the game has it', () => {
    const { game, api: a } = api();
    expect(a.state().pour).toBe(0);
    game.pour = 0.4;
    expect(a.state().pour).toBe(0.4);
    game.pour = 0;
    expect(a.state().pour).toBe(0);
  });

  it('says each fire, by its id, how many burn and what state each patch is in, as numbers and as a copy', () => {
    const { game, api: a } = api();
    const listed = a.state().fires;
    expect(listed.map((f) => f.id)).toEqual(FIRES.map((f) => f.id));
    expect(listed[0].burning).toBe(FIRES[0].lit);
    expect(listed[0].patches).toHaveLength(FIRES[0].patches.length);
    expect(listed[0].patches.slice(0, FIRES[0].lit)).toEqual(Array(FIRES[0].lit).fill(PATCH.burning));
    expect(listed[0].patches[FIRES[0].lit]).toBe(PATCH.unburnt);
    game.fire(FIRES[0].id).douse(FIRES[0].patches[0].x, FIRES[0].patches[0].y);
    expect(a.state().fires[0].patches).toContain(PATCH.out);
    expect(a.state().fires[0].burning).toBe(game.fire(FIRES[0].id).burning);
    // a copy: a test that writes to it changes nothing of the game's
    a.state().fires[0].patches[0] = 9;
    expect(game.fire(FIRES[0].id).states[0]).not.toBe(9);
  });

  it("lists each fire's place, as copies, down to its patches and its run", () => {
    const { api: a } = api();
    const listed = a.content().fires;
    expect(listed).toEqual(FIRES.map((f) => ({ ...f })));
    expect(listed[0]).not.toBe(FIRES[0]);
    expect(listed[0].patches).not.toBe(FIRES[0].patches);
    expect(listed[0].patches[0]).not.toBe(FIRES[0].patches[0]);
    expect(listed[0].run).not.toBe(FIRES[0].run);
    expect(listed[0].run.from).not.toBe(FIRES[0].run.from);
    listed[0].patches[0].x += 1;
    expect(FIRES[0].patches[0].x).not.toBe(listed[0].patches[0].x);
  });

  it('begins a fire level by name, and says its steps', () => {
    const { api: a } = api();
    a.begin('south-lake-fire');
    expect(a.state().mission.level).toBe('south-lake-fire');
    expect(a.state().mission.steps.map((s) => s.kind)).toEqual(['arrive', 'fire']);
    expect(a.state().mission.goal).not.toBeNull();
  });
});

describe('the test API and the drawing of particles', () => {
  /** A host that counts the frames simulated and drawn, and the time each was drawn for. */
  const counting = () => {
    const log = { simulated: 0, drawn: [] as [number, boolean][] };
    const over = {
      simulate: () => {
        log.simulated++;
      },
      draw: (dt: number, emit: boolean) => {
        log.drawn.push([dt, emit]);
      },
    };
    return { log, ...api(over) };
  };

  it('plays on a frame at a time with every one drawn, where step draws only the last', () => {
    const { log, api: a } = counting();
    a.step(3);
    // the last frame drawn, with no particle born in it
    expect([log.simulated, log.drawn]).toEqual([3, [[1 / 60, false]]]);
    a.stepDrawn(3);
    expect([log.simulated, log.drawn]).toEqual([
      6,
      [
        [1 / 60, false],
        [1 / 60, true],
        [1 / 60, true],
        [1 / 60, true],
      ],
    ]);
    a.stepDrawn(0);
    expect(log.simulated).toBe(6);
    // drawn in step, so a frame is simulated before it is shown
    const order: string[] = [];
    const { api: b } = api({ simulate: () => order.push('s'), draw: () => order.push('d') });
    b.stepDrawn(2);
    expect(order).toEqual(['s', 'd', 's', 'd']);
  });

  it('says the particles as the page counts them, the live run, what the renderer refused and what each kind emitted', () => {
    const { api: a } = api();
    expect(a.state().particles).toEqual({ live: 7, refused: 0, flames: 1, smoke: 2, flares: 3, spray: 4 });
  });

  it('says the water as it is drawn: the rings on it, and whether it has its finest ripples', () => {
    const { api: a } = api();
    expect(a.state().water).toEqual({ rings: 5, ripples: true });
  });

  it('says the bucket as it is drawn, the badge as it is shown and how many flares are lit', () => {
    const { api: a } = api({
      bucket: () => ({ hung: true, full: true, line: 3, lean: 0.2, foot: { x: -1, y: 0, z: -4 } }),
      stance: () => ({ up: 0.03, pitch: 0.01, roll: 0, lift: 0.05 }),
      badge: () => 'full',
      smoke: () => 2,
    });
    expect(a.state().bucket).toEqual({
      out: false,
      hung: true,
      full: true,
      line: 3,
      lean: 0.2,
      foot: { x: -1, y: 0, z: -4 },
    });
    expect(a.state().stance).toEqual({ up: 0.03, pitch: 0.01, roll: 0, lift: 0.05 });
    expect(a.state().badge).toBe('full');
    expect(a.state().smoke).toBe(2);
    expect(a.state().ground).toEqual({ burning: 10, burnt: 0 });
    // and the trees the scene draws burnt, out of the pool it has for them
    expect(a.state().burnt).toEqual({ trees: 40, pool: 120 });
  });
});
