/**
 * The game as a player gets it: served by Vite, run in Chromium on the real
 * GPU. What the unit tests cannot reach — the renderer, the frame loop, the
 * page — checked for the things that would make it plainly broken: an
 * error, a black screen, a clock the tests cannot stop and step, keys that
 * do not fly the helicopter, a camera that loses it. Each thing a player can
 * do or keep gets a test here as it is built. The game opens flying free, with nothing going: the levels, the toast and
 * the panel are `free.spec.ts`'s and `panel.spec.ts`'s.
 */
import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { CHASE } from '../src/chase';
import { DOWNWASH } from '../src/downwash';
import { HELICOPTER, HOVER_LIFT } from '../src/helicopter';
import { WOOD, fingers, leverTravel, ready, start, watch } from './game';

/** How many frames the page draws in a second. */
function framesInASecond(page: Page) {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let n = 0;
        const began = performance.now();
        const tick = () => {
          n++;
          if (performance.now() - began < 1000) requestAnimationFrame(tick);
          else resolve(n);
        };
        requestAnimationFrame(tick);
      }),
  );
}

/** How much a screenshot has in it: the spread of its brightness, and the share of it that is not near black. */
function content(png: Buffer) {
  const img = PNG.sync.read(png);
  let sum = 0,
    sq = 0,
    lit = 0;
  const n = img.width * img.height;
  for (let i = 0; i < img.data.length; i += 4) {
    const y = 0.2126 * img.data[i] + 0.7152 * img.data[i + 1] + 0.0722 * img.data[i + 2];
    sum += y;
    sq += y * y;
    if (y > 40) lit++;
  }
  const mean = sum / n;
  return { spread: Math.sqrt(sq / n - mean * mean), lit: lit / n };
}

test('boots with no errors and draws the island', async ({ page }, info) => {
  const problems = watch(page);
  await start(page);
  expect(await framesInASecond(page)).toBeGreaterThan(20);
  const shot = await page.screenshot();
  await info.attach('island', { body: shot, contentType: 'image/png' });
  const c = content(shot);
  expect(c.lit, 'share of the screen lit').toBeGreaterThan(0.2);
  expect(c.spread, 'variety in the picture').toBeGreaterThan(20);
  expect(problems).toEqual([]);
});

test('stops where it was built, steps exactly as told, and goes on again', async ({ page }) => {
  // every picture and every figure the gates hold is taken this way, so it is held here first
  const problems = watch(page);
  await start(page, { paused: true });
  const built = await page.evaluate(() => window.game!.state());
  expect(built.t).toBe(0);
  expect(built.frame).toBe(0);
  expect(built.paused).toBe(true);
  const stepped = await page.evaluate(() => {
    window.game!.step(30);
    return window.game!.state();
  });
  expect(stepped.frame, 'a frame a step').toBe(30);
  expect(stepped.t, 'a sixtieth of a second a frame').toBeCloseTo(0.5, 9);
  // paused, the page goes on drawing and the game does not move
  await framesInASecond(page);
  expect(await page.evaluate(() => window.game!.state().frame)).toBe(30);
  await page.evaluate(() => window.game!.resume());
  await expect.poll(() => page.evaluate(() => window.game!.state().frame), { timeout: 5000 }).toBeGreaterThan(40);
  expect(problems).toEqual([]);
});

test('flies by the keyboard', async ({ page }) => {
  // real key events, but the frames are the test's: nothing here waits on a clock
  const problems = watch(page);
  await start(page, { paused: true });
  const state = () => page.evaluate(() => window.game!.state().helicopter);
  const step = (frames: number) => page.evaluate((n) => window.game!.step(n), frames);

  const built = await state();
  expect(built.landed, 'starts landed').toBe(true);
  expect(built.height, 'on the ground').toBe(0);
  const home = await page.evaluate(() => window.game!.content().home);
  expect(built.x, 'on the home pad').toBe(home.x);
  expect(built.y).toBe(home.y);
  expect(built.z, 'on the top of the pad').toBeCloseTo(home.z, 3);

  type State = Awaited<ReturnType<typeof state>>;
  // held until it has done what the key is for, and for no longer than ten seconds: how soon it does is the flight's own
  // business, and its unit tests'
  const until = async (done: (now: State) => boolean) => {
    let now = await state();
    for (let frames = 0; !done(now) && frames < 600; frames += 5) {
      await step(5);
      now = await state();
    }
    return now;
  };

  // high enough that coming down again gets up to the speed it comes down at, before it is eased onto the ground
  await page.keyboard.down('Space');
  const climbed = await until((now) => now.height > 40);
  await page.keyboard.up('Space');
  expect(climbed.height, 'Space climbs').toBeGreaterThan(40);

  const along = (now: State) =>
    (now.x - climbed.x) * Math.cos(climbed.yaw) + (now.y - climbed.y) * Math.sin(climbed.yaw);
  await page.keyboard.down('w');
  const flown = await until((now) => along(now) > 5);
  await page.keyboard.up('w');
  expect(along(flown), 'W moves it along its heading').toBeGreaterThan(5);

  await page.keyboard.down('a');
  const turned = await until((now) => now.yaw - flown.yaw > 0.3);
  await page.keyboard.up('a');
  expect(turned.yaw - flown.yaw, 'A turns it left').toBeGreaterThan(0.3);

  // nothing held: it hangs where it is, to the centimetre
  await step(120);
  const held = await state();
  expect(held.vz, 'let go, it holds still').toBe(0);
  expect(held.landed).toBe(false);
  await step(180);
  expect(Math.abs((await state()).z - held.z), 'and holds its height above the sea').toBeLessThan(0.01);
  // Space and Shift together cancel, to the hover
  await page.keyboard.down('Space');
  await page.keyboard.down('Shift');
  await step(60);
  await page.keyboard.up('Space');
  await page.keyboard.up('Shift');
  expect((await state()).vz, 'Space and Shift together hold still').toBeCloseTo(0, 6);

  // Shift brings it down at the climb speed, eased over the last of the way so it touches down gently
  await page.keyboard.down('Shift');
  await page.evaluate(() => window.game!.events());
  let landed = turned.landed;
  let fastest = 0;
  let touched = 0;
  for (let frames = 0; !landed && frames < 600; frames++) {
    const before = await state();
    await step(1);
    const now = await state();
    landed = now.landed;
    fastest = Math.min(fastest, now.vz);
    if (landed) touched = -before.vz;
  }
  await page.keyboard.up('Shift');
  expect(landed, 'Shift brings it down to the ground').toBe(true);
  expect(fastest, 'at the climb speed').toBeCloseTo(-HELICOPTER.climbSpeed, 1);
  expect(touched, 'and eased: it touches down at about the landing speed').toBeLessThan(HELICOPTER.landSpeed * 1.2);
  expect(touched, 'and no softer than it says').toBeGreaterThan(HELICOPTER.landSpeed - 0.5);
  const [line, ...more] = await page.evaluate(() => window.game!.events());
  expect(line, 'and tells how hard, and how fast across').toMatch(/^touched [01]\.\d\d 0\.\d\d$/);
  expect(Math.abs(Number(line.split(' ')[1]) - touched), 'of the step before, less a step of braking').toBeLessThan(
    0.2,
  );
  expect(more, 'once').toEqual([]);

  // up a little, let go, and it stays where it is, in the air, until Shift
  await page.keyboard.down('Space');
  await until((now) => now.height > 2);
  await page.keyboard.up('Space');
  await step(300);
  const hung = await state();
  expect(hung.landed, 'let go in the air, it stays in the air').toBe(false);
  expect(hung.vz).toBe(0);
  expect(problems).toEqual([]);
});

test('W held low at a hill takes it up over it, still flying, and Shift sets it down on it', async ({ page }) => {
  const problems = watch(page);
  await start(page, { paused: true });
  const heli = () => page.evaluate(() => window.game!.state().helicopter);
  const step = (frames: number) => page.evaluate((n) => window.game!.step(n), frames);
  // a hillside with nothing standing on it, which rises 45 in a hundred along its way
  const foot = () => page.evaluate(() => window.game!.teleport(-324, -396, 4, Math.PI / 2));
  await foot();
  const from = await heli();
  await page.keyboard.down('w');
  for (let f = 0; f < 420; f += 10) {
    await step(10);
    const now = await heli();
    expect(now.landed, `after ${f + 10} frames, at ${now.y.toFixed(0)}`).toBe(false);
  }
  const over = await heli();
  await page.keyboard.up('w');
  expect(over.z - from.z, 'and well up it').toBeGreaterThan(30);
  expect(over.y - from.y).toBeGreaterThan(90);
  expect(over.speed, 'and going on').toBeGreaterThan(15);

  await foot();
  await page.keyboard.down('w');
  await step(120);
  await page.keyboard.down('Shift');
  await step(60);
  expect((await heli()).landed, 'with Shift held it is set down on the slope').toBe(true);
  await page.keyboard.up('Shift');
  await page.keyboard.up('w');
  expect(problems).toEqual([]);
});

test('a tap of A is a nudge, and Q and E slide it left and right as it faces', async ({ page }) => {
  const problems = watch(page);
  await start(page, { paused: true });
  const heli = () => page.evaluate(() => window.game!.state().helicopter);
  const step = (frames: number) => page.evaluate((n) => window.game!.step(n), frames);
  await page.evaluate(() => {
    const { home } = window.game!.content();
    window.game!.teleport(home.x, home.y, 20, 0);
  });
  const before = await heli();
  // held for a tenth of a second, and then until the turn has died away
  await page.keyboard.down('a');
  await step(6);
  await page.keyboard.up('a');
  await step(90);
  const tapped = await heli();
  const degrees = ((tapped.yaw - before.yaw) * 180) / Math.PI;
  expect(degrees, 'a tap turns it a little').toBeGreaterThan(1);
  expect(degrees, 'and only a little').toBeLessThan(5);

  /** How far it has gone to its left, and ahead, since `from`, as it faced then. */
  const gone = (from: typeof before, to: typeof before) => {
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const [c, s] = [Math.cos(from.yaw), Math.sin(from.yaw)];
    return { left: -dx * s + dy * c, ahead: dx * c + dy * s };
  };
  for (const [key, way] of [
    ['q', 1],
    ['e', -1],
  ] as const) {
    const from = await heli();
    await page.keyboard.down(key);
    await step(90);
    expect((await page.evaluate(() => window.game!.state().input)).controls.strafe, `${key} held`).toBe(way);
    await page.keyboard.up(key);
    await step(120);
    const to = await heli();
    expect(gone(from, to).left * way, `${key} slides it that way`).toBeGreaterThan(6);
    expect(Math.abs(gone(from, to).ahead), 'and no other').toBeLessThan(0.01);
    expect(to.yaw, 'facing as it did').toBeCloseTo(from.yaw, 3);
    expect(to.z, 'as high as it was').toBe(from.z);
    expect(to.speed, 'and let go, it stops').toBeLessThan(0.1);
  }
  expect(problems).toEqual([]);
});

test('flies by a gamepad: taken up when it is used, its bucket pressed, a key taking over, and unplugged', async ({
  page,
}) => {
  // no pad can be plugged into a headless browser, so the page is told of one by the browser's own names for it, and
  // what the page does with it is the page's
  const problems = watch(page);
  await page.addInitScript(() => {
    const pad = {
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    let plugged = false;
    Object.assign(window, {
      thePad: {
        plug: () => ((plugged = true), dispatchEvent(new Event('gamepadconnected'))),
        pull: () => ((plugged = false), dispatchEvent(new Event('gamepaddisconnected'))),
        push: (axes: number[]) => (pad.axes = axes),
        press: (k: number, value: number) => (pad.buttons[k] = { pressed: value > 0.5, touched: value > 0, value }),
      },
    });
    navigator.getGamepads = () => [plugged ? (pad as unknown as Gamepad) : null, null, null, null];
  });
  await start(page, { paused: true });
  type ThePad = {
    plug(): void;
    pull(): void;
    push(axes: number[]): void;
    press(k: number, value: number): void;
  };
  const pad = (does: keyof ThePad, ...args: unknown[]) =>
    page.evaluate(
      ([does, args]) => {
        const { thePad } = window as unknown as { thePad: Record<string, (...args: unknown[]) => void> };
        thePad[does](...args);
      },
      [does, args] as const,
    );
  const state = () => page.evaluate(() => window.game!.state());
  const step = (frames: number) => page.evaluate((n) => window.game!.step(n), frames);

  await pad('plug');
  await step(1);
  expect((await state()).input.by, 'lying there, it changes nothing').toBe('keys');
  await expect(page.locator('#help .by-keys')).toBeVisible();
  await expect(page.locator('#help .by-pad')).toBeHidden();

  // the right trigger climbs, and let go of it hangs there
  await pad('press', 7, 1);
  await step(90);
  await pad('press', 7, 0);
  await step(60);
  let s = await state();
  expect(s.input.by).toBe('pad');
  expect(s.helicopter.height, 'climbed').toBeGreaterThan(8);
  expect(s.helicopter.vz, 'and holding').toBe(0);
  await expect(page.locator('#help .by-pad'), 'the help is the pad’s').toBeVisible();
  await expect(page.locator('#help .by-keys')).toBeHidden();

  // the left stick flies and turns, the right slides
  const from = s.helicopter;
  await pad('push', [0, -1, 0, 0]);
  await step(90);
  s = await state();
  expect(s.input.controls).toEqual({ forward: 1, turn: 0, lift: 0, strafe: 0 });
  expect(s.helicopter.speed).toBeGreaterThan(10);
  await pad('push', [-1, 0, 0, 0]);
  await step(60);
  s = await state();
  expect(s.helicopter.yaw - from.yaw, 'turned left').toBeGreaterThan(0.3);
  await pad('push', [0, 0, 1, 0]);
  await step(30);
  expect((await state()).input.controls).toEqual({ forward: 0, turn: 0, lift: 0, strafe: -1 });
  await pad('push', [0.05, -0.05, 0.05, 0.05]);
  await step(1);
  expect((await state()).input.controls, 'let go, drift and all').toEqual({ forward: 0, turn: 0, lift: 0, strafe: 0 });

  // A or B puts the bucket out and takes it in, once a press, and the words say so
  for (const [button, out] of [
    [1, true],
    [0, false],
  ] as const) {
    await pad('press', button, 1);
    await step(5);
    await pad('press', button, 0);
    await step(1);
    expect((await state()).bucket.out, `button ${button}`).toBe(out);
  }
  // pressed behind the panel it does nothing, then or when the panel goes with it still held; and Esc, which is all a
  // player with a pad has for the panel, does not take the controls from the pad
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
  await pad('press', 1, 1);
  await step(5);
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeHidden();
  await step(5);
  s = await state();
  expect(s.bucket.out, 'not from behind the panel').toBe(false);
  expect(s.input.by, 'the pad’s still').toBe('pad');
  await pad('press', 1, 0);
  await step(1);

  // a key takes it back, and the pad takes it again
  await page.keyboard.down('Space');
  await step(10);
  s = await state();
  expect([s.input.by, s.input.controls.lift]).toEqual(['keys', 1]);
  await page.keyboard.up('Space');
  await pad('push', [0, -1, 0, 0]);
  await step(5);
  expect((await state()).input.by).toBe('pad');
  // unplugged with the stick pushed, it is let go of
  await pad('pull');
  await step(1);
  s = await state();
  expect([s.input.by, s.input.controls.forward]).toEqual(['keys', 0]);
  await expect(page.locator('#help .by-keys')).toBeVisible();
  expect(problems).toEqual([]);
});

test('a slow frame is taken in steps of about a sixtieth of a second, and the game keeps time', async ({ page }) => {
  const problems = watch(page);
  await start(page);
  // the page held up for a thirtieth of a second in every frame, as a slower machine would be, for thirty of them
  const { steps, frames, game, real } = await page.evaluate(async () => {
    const g = window.game!;
    const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
    const [from, before] = [await frame(), g.state()];
    let now = from;
    for (let k = 0; k < 30; k++) {
      const until = performance.now() + 33;
      while (performance.now() < until);
      now = await frame();
    }
    const after = g.state();
    return {
      steps: after.frame - before.frame,
      frames: 30,
      game: after.t - before.t,
      real: (now - from) / 1000,
    };
  });
  expect(steps, 'more steps than frames').toBeGreaterThan(frames * 1.5);
  expect(game / steps, 'none longer than a step may be').toBeLessThan(1.1 / 60);
  expect(Math.abs(game - real), 'and no time lost').toBeLessThan(0.1);
  expect(problems).toEqual([]);
});

test('the trees bow as it comes down into a wood, stand once it lands, and bow again as it climbs away', async ({
  page,
}) => {
  // brought down over a wood by Shift, and Space takes it up and away, as a player would
  const problems = watch(page);
  await start(page, { seed: 11, paused: true });
  const step = (frames: number) => page.evaluate((n) => window.game!.step(n), frames);
  const sway = () => page.evaluate(() => window.game!.sway());
  const heli = () => page.evaluate(() => window.game!.state().helicopter);
  const near = await page.evaluate(([w, r]) => window.game!.treesNear(w.x, w.y, r), [WOOD, DOWNWASH.reach] as const);
  expect(near.length, 'trees round the clearing').toBeGreaterThan(20);
  /** How far the trees moving lean, all told. */
  const bowing = (s: { trees: { lean: [number, number] }[] }) =>
    s.trees.reduce((sum, t) => sum + Math.hypot(t.lean[0], t.lean[1]), 0);

  await page.evaluate((w) => window.game!.teleport(w.x, w.y, 12, 0), WOOD);
  await step(60);
  const high = bowing(await sway());
  // Shift held: it comes down into the wood, and the trees bow further as it comes
  await page.keyboard.down('Shift');
  let h = await heli();
  for (let frames = 0; h.height > 4.5 && frames < 300; frames += 10) {
    await step(10);
    h = await heli();
  }
  expect(h.height, 'come down low among the trees').toBeLessThanOrEqual(4.5);
  expect(h.landed).toBe(false);
  const bowed = await sway();
  expect(bowed.count, 'the trees round it moving').toBeGreaterThan(20);
  expect(bowing(bowed), 'bowed further low down than twelve up').toBeGreaterThan(high);
  for (const t of bowed.trees) {
    const [lx, ly] = t.lean;
    if (Math.hypot(lx, ly) < 0.01) continue;
    // every tree that has bowed visibly has bowed away from under the helicopter
    expect(lx * (t.x - h.x) + ly * (t.y - h.y), `tree ${t.index}`).toBeGreaterThan(0);
  }

  // it lands in the clearing, its rotor winds down, and the trees stand again
  for (let frames = 0; !h.landed && frames < 300; frames += 10) {
    await step(10);
    h = await heli();
  }
  await page.keyboard.up('Shift');
  expect(h.landed, 'set down in the clearing by Shift').toBe(true);
  // the camera behind it is over the crowns round it, and what it shows is the wood, not the inside of a tree
  await step(60);
  const cam = await page.evaluate(() => window.game!.state().camera.position);
  for (const t of await page.evaluate(([x, y]) => window.game!.treesNear(x, y, 12), [cam[0], cam[1]] as const)) {
    if (Math.hypot(cam[0] - t.x, cam[1] - t.y) < t.spread)
      expect(cam[2], `over the crown of tree ${t.index}`).toBeGreaterThan(t.z + t.height);
  }
  const seen = content(await page.locator('#view').screenshot());
  expect(seen.spread, 'variety in the picture, not a screen of one green').toBeGreaterThan(20);
  let left = (await sway()).count;
  for (let frames = 0; left > 0 && frames < 900; frames += 60) {
    await step(60);
    left = (await sway()).count;
  }
  expect(left, 'every tree stood up again once the rotor idled').toBe(0);

  // Space: the rotor winds up, the trees bow again as it lifts, and stand once it is out of reach
  await page.keyboard.down('Space');
  await step(30);
  expect((await sway()).count, 'bowing again as it lifts off').toBeGreaterThan(20);
  await step(240);
  left = (await sway()).count;
  for (let frames = 0; left > 0 && frames < 900; frames += 60) {
    await step(60);
    left = (await sway()).count;
  }
  await page.keyboard.up('Space');
  expect((await heli()).height).toBeGreaterThan(DOWNWASH.depth);
  expect(left, 'every tree stood up again and let go').toBe(0);
  expect(problems).toEqual([]);
});

test('a mouse on a desk is not a finger: a click leaves it flown by keys, with no touch controls', async ({ page }) => {
  const problems = watch(page);
  await start(page, { paused: true });
  await page.mouse.click(200, 600);
  await page.mouse.down();
  await page.mouse.move(200, 400);
  await page.mouse.up();
  await page.evaluate(() => window.game!.step(1));
  expect((await page.evaluate(() => window.game!.state())).input.by).toBe('keys');
  await expect(page.locator('#touch')).toBeHidden();
  expect(problems).toEqual([]);
});

test('the chase camera follows, and can be parked and sent back', async ({ page }) => {
  const problems = watch(page);
  await start(page, { paused: true });
  const state = () => page.evaluate(() => window.game!.state());
  /** How far a point is ahead of the helicopter along its heading, and how far above its skids. */
  const ahead = (p: [number, number, number], h: { x: number; y: number; z: number; yaw: number }) =>
    (p[0] - h.x) * Math.cos(h.yaw) + (p[1] - h.y) * Math.sin(h.yaw);

  // over the home pad, which is flat well beyond where the camera sits behind it, so the land does not lift the camera
  const home = await page.evaluate(() => window.game!.content().home);
  await page.evaluate((h) => window.game!.teleport(h.x, h.y, 20, h.yaw), home);
  const placed = await state();
  expect(placed.camera.mode).toBe('chase');
  expect(placed.helicopter.height, 'twenty above the pad').toBeCloseTo(20, 2);
  expect(ahead(placed.camera.position, placed.helicopter), 'fifteen behind').toBeCloseTo(-15, 2);
  expect(placed.camera.position[2] - placed.helicopter.z, 'six and a half above').toBeCloseTo(6.5, 2);

  await page.evaluate(() => {
    window.game!.fly(1, 0, 0);
    window.game!.step(60);
  });
  const followed = await state();
  expect(ahead(followed.camera.position, placed.helicopter), 'it has gone forward with it').toBeGreaterThan(
    ahead(placed.camera.position, placed.helicopter),
  );
  const gap = Math.hypot(
    followed.camera.position[0] - followed.helicopter.x,
    followed.camera.position[1] - followed.helicopter.y,
    followed.camera.position[2] - followed.helicopter.z,
  );
  expect(gap, 'close behind, never lost').toBeGreaterThan(8);
  expect(gap).toBeLessThan(30);

  await page.evaluate((h) => window.game!.look(h.x, h.y), home);
  const parked = await state();
  expect(parked.camera.mode).toBe('parked');
  expect(parked.camera.target[2], 'looking at the pad').toBeCloseTo(home.z, 3);

  // sent back behind one flying as fast as it goes, it is where it settles at that speed: a little further back
  await page.evaluate(() => window.game!.chase());
  const back = await state();
  expect(back.camera.mode).toBe('chase');
  const { helicopter: h, camera } = back;
  expect(ahead(camera.position, h), 'behind it again').toBeLessThan(-15);
  expect(ahead(camera.position, h), 'and no further than at speed').toBeGreaterThan(-20);
  expect(camera.position[2] - h.z, 'and above').toBeCloseTo(6.5, 2);

  await page.evaluate(() => window.game!.release());
  expect(problems).toEqual([]);
});

test('the camera leans into a turn and widens at speed, by key, and does neither for a player who asked for less motion', async ({
  page,
}) => {
  const problems = watch(page);
  await start(page, { paused: true });
  /** Put high over home and flown forward by key for four seconds, then turned hard to the right for one. */
  const flown = async () => {
    await page.evaluate(() => {
      const g = window.game!;
      const { home } = g.content();
      g.teleport(home.x, home.y, 80, home.yaw);
      g.step(1);
    });
    const still = await page.evaluate(() => window.game!.state());
    await page.keyboard.down('KeyW');
    await page.evaluate(() => window.game!.step(240));
    const fast = await page.evaluate(() => window.game!.state());
    await page.keyboard.down('KeyD');
    await page.evaluate(() => window.game!.step(60));
    const turning = await page.evaluate(() => window.game!.state());
    await page.keyboard.up('KeyD');
    await page.keyboard.up('KeyW');
    return { still: still.camera, fast: fast.camera, turning };
  };
  const moving = await flown();
  expect(moving.still.fov, 'as wide as it is, at the hover').toBe(CHASE.fov);
  expect(moving.still.roll, 'and level').toBe(0);
  expect(moving.fast.fov, 'wider at speed').toBeGreaterThan(CHASE.fov + 6);
  expect(moving.fast.fov).toBeLessThanOrEqual(CHASE.fov + CHASE.wide);
  expect(moving.fast.roll, 'and level, flown straight').toBeCloseTo(0, 6);
  expect(moving.turning.helicopter.roll, 'banked to the right').toBeGreaterThan(0.2);
  expect(moving.turning.camera.roll, 'the camera leaned the same way, by less').toBeGreaterThan(0.05);
  expect(moving.turning.camera.roll).toBeLessThan(moving.turning.helicopter.roll / 2);

  // parked straight from that, a view is measured through a level lens of its own width, with no frame drawn between
  const parked = await page.evaluate(async () => {
    const g = window.game!;
    g.look(0, 0);
    await g.measureFrame(1);
    const { camera } = g.state();
    g.chase();
    return camera;
  });
  expect(parked).toMatchObject({ mode: 'parked', fov: CHASE.fov, roll: 0 });

  // asked for while the page is open, as a player does in their system's settings
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // which the browser tells the page of at the next frame it draws
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const calm = await flown();
  expect(calm.turning.helicopter.roll, 'flown the same').toBeGreaterThan(0.2);
  for (const camera of [calm.still, calm.fast, calm.turning.camera]) {
    expect(camera.fov, 'one width of view').toBe(CHASE.fov);
    expect(camera.roll, 'and a level horizon').toBe(0);
  }

  // and from the start, on a page opened by one who has
  await page.reload();
  await ready(page);
  const opened = await flown();
  expect(opened.turning.camera).toMatchObject({ fov: CHASE.fov, roll: 0 });
  expect(problems).toEqual([]);
});

test('the camera stays above the ground it flies over', async ({ page }) => {
  // low over the highest ground there is, with the camera behind it where the land is higher
  const problems = watch(page);
  await start(page, { paused: true });
  const peak = await page.evaluate(() => {
    const g = window.game!;
    const { bounds } = g.content();
    let best = { x: 0, y: 0, z: -Infinity };
    for (let x = bounds.minX; x <= bounds.maxX; x += 24)
      for (let y = bounds.minY; y <= bounds.maxY; y += 24) {
        const z = g.groundAt(x, y);
        if (z > best.z) best = { x, y, z };
      }
    return best;
  });
  const placed = await page.evaluate((p) => {
    const g = window.game!;
    // a few units above the summit, facing away from where the ground falls
    g.teleport(p.x, p.y, 3, 0);
    g.fly(1, 0, 0);
    g.step(120);
    g.release();
    const s = g.state();
    return { camera: s.camera.position, ground: g.groundAt(s.camera.position[0], s.camera.position[1]) };
  }, peak);
  expect(placed.camera[2], 'not under the land').toBeGreaterThanOrEqual(placed.ground + CHASE.minHeight - 1e-6);
  expect(problems).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true });

  test('boots, and nothing is wider than the screen', async ({ page }, info) => {
    const problems = watch(page);
    await start(page);
    await expect(page.locator('#view')).toBeVisible();
    await info.attach('phone', { body: await page.screenshot(), contentType: 'image/png' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400);
    expect(problems).toEqual([]);
  });
});

/** Every part of the touch controls, as boxes on the page, and the screen's size. */
function controlBoxes(page: Page) {
  return page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    boxes: Array.from(
      document.querySelectorAll<HTMLElement>('#touch .base, #touch .knob, #touch .track, #touch .handle'),
    ).map((e) => e.getBoundingClientRect().toJSON() as { left: number; top: number; right: number; bottom: number }),
  }));
}

for (const [name, viewport] of [
  ['upright', { width: 390, height: 844 }],
  ['sideways', { width: 844, height: 390 }],
] as const) {
  test.describe(`flown by touch, ${name}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test('two thumbs fly it: the lever climbs, holds at its stop and stays, and the stick flies and turns', async ({
      page,
    }) => {
      const problems = watch(page);
      await start(page, { seed: 11, paused: true });
      const step = (frames: number) => page.evaluate((n) => window.game!.step(n), frames);
      const state = () => page.evaluate(() => window.game!.state());
      const W = viewport.width,
        H = viewport.height;
      // a phone shows its controls from the start, all on the screen, and nothing wider than it
      await step(1);
      expect((await state()).input.by, 'flown by touch on a phone').toBe('touch');
      await expect(page.locator('#touch')).toBeVisible();
      const { boxes } = await controlBoxes(page);
      for (const b of boxes) {
        expect(b.left).toBeGreaterThanOrEqual(0);
        expect(b.top).toBeGreaterThanOrEqual(0);
        expect(b.right).toBeLessThanOrEqual(W);
        expect(b.bottom).toBeLessThanOrEqual(H);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(W);
      const travel = await leverTravel(page);
      const hand = await fingers(page);

      // untouched, the lever rests at the hover in the middle of its travel, and the helicopter holds still
      expect((await state()).input.lever, 'the lever starts at the hover').toBe(HOVER_LIFT);
      expect(HOVER_LIFT, 'which is the middle').toBe(0);
      // the right thumb slides the lever up: it climbs
      const rx = W - 60,
        ry = H - 160;
      await hand.down(2, rx, ry);
      await hand.move(2, rx, ry - travel / 2);
      expect((await state()).input.lever, 'the lever at the top').toBe(1);
      await step(90);
      let s = await state();
      expect(s.helicopter.height, 'climbing').toBeGreaterThan(4);
      // and down to the stop, where it clicks in and the helicopter holds its height, the thumb kept on it
      await hand.move(2, rx, ry - (HOVER_LIFT * travel) / 2 + 3);
      expect((await state()).input.lever, 'clicked into the stop').toBe(HOVER_LIFT);
      await step(90);
      const held = (await state()).helicopter.z;
      await step(60);
      s = await state();
      expect(s.helicopter.z, 'holding its height at the stop').toBeCloseTo(held, 6);

      // the left thumb comes down anywhere on its side and pushes: forward, then left
      const lx = 120,
        ly = H - 150;
      await hand.down(1, lx, ly);
      await step(1);
      expect((await state()).input.controls, 'landing a thumb asks for nothing').toEqual({
        forward: 0,
        turn: 0,
        lift: HOVER_LIFT,
        strafe: 0,
      });
      await hand.move(1, lx, ly - 70);
      await step(60);
      s = await state();
      expect(s.input.controls.forward, 'pushed up flies forward').toBe(1);
      expect(s.helicopter.speed).toBeGreaterThan(5);
      // with both thumbs down, a third finger, and a second on the lever's side, change nothing
      await hand.down(3, lx + 20, 60);
      await hand.down(4, W - 30, 60);
      await hand.move(3, lx + 80, 200);
      await hand.move(4, W - 30, 260);
      await step(1);
      expect((await state()).input.controls).toEqual({ forward: 1, turn: 0, lift: HOVER_LIFT, strafe: 0 });
      await hand.up(3);
      await hand.up(4);
      // the right thumb lifted, the lever stays where it was left
      await hand.up(2);
      expect((await state()).input.lever, 'the lever stays where it was left').toBe(HOVER_LIFT);
      const yaw = s.helicopter.yaw;
      await hand.move(1, lx - 70, ly);
      await step(60);
      s = await state();
      expect(s.input.controls.turn, 'pushed left turns left').toBe(1);
      expect(s.helicopter.yaw).toBeGreaterThan(yaw + 0.3);
      // lifted, the stick lets go and the lever stays
      await hand.up(1);
      await step(1);
      expect((await state()).input.controls).toEqual({ forward: 0, turn: 0, lift: HOVER_LIFT, strafe: 0 });
      expect(problems).toEqual([]);
    });

    test('a finger taken away by the browser lets go, and so does the page losing its focus', async ({ page }) => {
      const problems = watch(page);
      await start(page, { seed: 11, paused: true });
      const controls = () =>
        page.evaluate(() => {
          window.game!.step(1);
          return window.game!.state().input.controls;
        });
      const hand = await fingers(page);
      const H = viewport.height;
      await hand.down(1, 120, H - 150);
      await hand.move(1, 120, H - 230);
      expect((await controls()).forward).toBe(1);
      // the browser takes the touch for itself, as it does for a system gesture
      await hand.cancel();
      expect((await controls()).forward, 'let go when the touch is taken away').toBe(0);
      // pushed again, and the page loses its focus
      await hand.down(5, 120, H - 150);
      await hand.move(5, 120, H - 230);
      expect((await controls()).forward).toBe(1);
      await page.evaluate(() => dispatchEvent(new Event('blur')));
      expect((await controls()).forward, 'let go when the page loses its focus').toBe(0);
      expect(problems).toEqual([]);
    });

    test('a key flies it by keys and hides the controls, and a touch brings them back', async ({ page }) => {
      const problems = watch(page);
      await start(page, { seed: 11, paused: true });
      const state = () => page.evaluate(() => window.game!.state());
      await page.evaluate(() => window.game!.step(1));
      await expect(page.locator('#touch')).toBeVisible();
      await page.keyboard.down('Space');
      await page.evaluate(() => window.game!.step(30));
      await page.keyboard.up('Space');
      let s = await state();
      expect(s.input.by).toBe('keys');
      expect(s.helicopter.landed, 'Space climbs').toBe(false);
      await expect(page.locator('#touch')).toBeHidden();
      const hand = await fingers(page);
      await hand.down(1, 120, viewport.height - 150);
      await hand.up(1);
      await page.evaluate(() => window.game!.step(1));
      s = await state();
      expect(s.input.by).toBe('touch');
      await expect(page.locator('#touch')).toBeVisible();
      expect(problems).toEqual([]);
    });
  });
}
