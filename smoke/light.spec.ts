/**
 * The day and the night as the page has them, on the real GPU: that the light goes round with the game's clock and stops with
 * it, that the lamps come on and go off, and that the picture steps down when it is put on a lower rung. What the light is at each
 * hour is held in `test/day.test.ts` and which lamps shine in `test/lamps.test.ts`; how it all looks is `look.spec.ts`'s.
 */
import { expect, test, type Page } from '@playwright/test';
import { DAY } from '../src/day';
import { RUNGS, pixelsFor } from '../src/quality';
import { start, watch } from './game';

test('opens in the morning with no lamp lit, and the hour goes on with the game and stops with it', async ({
  page,
}) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true });
  const light = () => page.evaluate(() => window.game!.state().light);
  const opening = await light();
  expect(opening.hour).toBeCloseTo(DAY.opens, 1);
  expect(opening).toMatchObject({ dark: 0, lights: 0 });
  // an hour of the light is so many seconds of the game
  const hour = (DAY.seconds / 24) * 60;
  await page.evaluate((n) => window.game!.step(n), hour);
  const later = await light();
  expect(later.hour).toBeCloseTo(opening.hour + 1, 2);
  // held behind the panel, as everything is
  await page.evaluate(() => window.game!.resume());
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
  const held = await light();
  await page.waitForTimeout(400);
  expect((await light()).hour).toBe(held.hour);
  expect(problems).toEqual([]);
});

test('by night the lamps and the beam are lit, and by day they are out again', async ({ page }) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true });
  const at = (hour: number) =>
    page.evaluate((h) => {
      const g = window.game!;
      g.hour(h);
      g.step(1);
      return g.state().light;
    }, hour);
  const night = await at(23.9);
  expect(night.dark).toBe(1);
  // the helicopter stands on its pad: the beam, and the pad's own at the least
  expect(night.lights).toBeGreaterThan(1);
  // midnight comes and goes as any other hour does
  await page.evaluate(() => window.game!.step(600));
  const after = await page.evaluate(() => window.game!.state().light);
  expect(after.hour).toBeLessThan(1);
  expect(after.dark).toBe(1);
  expect(await at(9)).toMatchObject({ dark: 0, lights: 0 });
  expect(problems).toEqual([]);
});

test('goes on lighting the island through days on end: the sky is baked again and again, and never fails', async ({
  page,
}) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true });
  // three days of it, an hour's tenth at a time, which is a bake a step: the browser compiles the bake again once it has run a
  // few hundred times, and what it made of the renderer's own code threw at every one after, and the sky's light went out
  await page.evaluate(async () => {
    const g = window.game!;
    for (let k = 0; k < 720; k++) {
      g.hour((k / 10) % 24);
      g.step(1);
      // what a bake reads back is waited for, so that hundreds of them are not under way at once
      if (k % 20 === 0) await new Promise((done) => setTimeout(done, 20));
    }
  });
  expect(problems).toEqual([]);
});

test('begins at the hour asked for in the address', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/?seed=11&paused=1&hour=23');
  await expect.poll(() => page.evaluate(() => window.game?.ready ?? false), { timeout: 60_000 }).toBe(true);
  const light = await page.evaluate(() => window.game!.state().light);
  expect(light.hour).toBeCloseTo(23, 1);
  expect(light.dark).toBe(1);
  expect(problems).toEqual([]);
});

/** What the page draws with, written down as it draws: the label of each pipeline set and each batch of drawing begun, once each and in order. */
async function drawnWith(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const told = new Set<string>();
    (window as unknown as { drawnWith: Set<string> }).drawnWith = told;
    const pass = GPURenderPassEncoder.prototype;
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const { setPipeline } = pass;
    pass.setPipeline = function (pipeline) {
      told.add(pipeline.label);
      setPipeline.call(this, pipeline);
    };
    const device = GPUDevice.prototype;
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const { createCommandEncoder } = device;
    device.createCommandEncoder = function (described) {
      told.add(`begun ${described?.label ?? ''}`);
      return createCommandEncoder.call(this, described);
    };
  });
  // what has been written down since it was last asked for
  return () =>
    page.evaluate(() => {
      const { drawnWith: told } = window as unknown as { drawnWith: Set<string> };
      const lines = [...told];
      told.clear();
      return lines;
    });
}

/** What each rung draws with, from its pipelines' names: whether its edges are smoothed and how, and whether it has lamps, shadows and its water. */
const DRAWN = [
  { msaa: true, fxaa: false, lamps: true, shadows: true, water: true },
  { msaa: false, fxaa: true, lamps: true, shadows: true, water: true },
  { msaa: false, fxaa: true, lamps: false, shadows: true, water: true },
  { msaa: false, fxaa: false, lamps: false, shadows: false, water: true },
];
const readDrawn = (lines: string[]) => ({
  msaa: lines.some((l) => l.endsWith('-x4')),
  fxaa: lines.some((l) => l.includes('fxaa')),
  lamps: lines.some((l) => l.includes('points')),
  shadows: lines.some((l) => l.includes('shadow depth')) && lines.some((l) => l.includes('shadowed')),
  water: lines.some((l) => l === 'game clear' || l === 'game clear unshadowed'),
});

test('compiles the shaders of the one look it has, and none of the toon one’s', async ({ page }) => {
  const problems = watch(page);
  await page.addInitScript(() => {
    const told: string[] = [];
    (window as unknown as { compiled: string[] }).compiled = told;
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const compile = GPUDevice.prototype.createRenderPipelineAsync;
    GPUDevice.prototype.createRenderPipelineAsync = function (described) {
      told.push(described.label ?? '');
      return compile.call(this, described);
    };
  });
  await start(page, { seed: 11, paused: true });
  const compiled = await page.evaluate(() => (window as unknown as { compiled: string[] }).compiled);
  expect(compiled.filter((l) => l.startsWith('game scene')).length).toBeGreaterThan(20);
  expect(compiled.filter((l) => l.includes('toon'))).toEqual([]);
  expect(problems).toEqual([]);
});

test('has the sky’s light on everything from the first frame a player sees', async ({ page }) => {
  const problems = watch(page);
  const drawn = await drawnWith(page);
  await start(page, { seed: 11, paused: true });
  const lines = await drawn();
  // until it is baked whatever is in the shade is black, and on a first visit that was most of a second of it
  expect(lines).toContain('begun env bake');
  expect(lines).toContain('begun game frame');
  expect(lines.indexOf('begun env bake')).toBeLessThan(lines.indexOf('begun game frame'));
  expect(problems).toEqual([]);
});

test('has its water from the first frame a player sees, its shaders asked for before the island is built and waited for', async ({
  page,
}) => {
  const problems = watch(page);
  await page.addInitScript(() => {
    const ready = new Map<string, number>();
    (window as unknown as { builtAt: Map<string, number> }).builtAt = ready;
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const compile = GPUDevice.prototype.createRenderPipelineAsync;
    GPUDevice.prototype.createRenderPipelineAsync = function (described) {
      const made = compile.call(this, described);
      void made.then(() => ready.set(described.label ?? '', performance.now()));
      return made;
    };
  });
  await start(page, { seed: 11, paused: true });
  const { water, began } = await page.evaluate(() => {
    const { builtAt } = window as unknown as { builtAt: Map<string, number> };
    return { water: builtAt.get('game clear') ?? Infinity, began: window.game!.bootMs };
  });
  // asked for with the rest of the scene, it came in after the frame loop began: on a first visit, dry sea beds for most of a second
  expect(water).toBeLessThan(began);
  expect(problems).toEqual([]);
});

for (const [k, rung] of RUNGS.entries())
  test(`is drawn on rung ${k} of the quality ladder, by day and by night, with nothing wrong`, async ({ page }) => {
    const problems = watch(page);
    const drawn = await drawnWith(page);
    await page.goto(`/?seed=11&paused=1&rung=${k}`);
    await expect.poll(() => page.evaluate(() => window.game?.ready ?? false), { timeout: 60_000 }).toBe(true);
    await drawn();
    for (const hour of [23, 12]) {
      await page.evaluate((h) => {
        window.game!.hour(h);
        window.game!.step(30);
      }, hour);
      // what the renderer really draws with, and not what it was asked to
      expect(readDrawn(await drawn()), `at ${hour}`).toEqual(DRAWN[k]);
    }
    const { picture, ripples, view } = await page.evaluate(() => {
      const { width, height } = document.querySelector<HTMLCanvasElement>('#view')!;
      const s = window.game!.state();
      return { picture: s.picture, ripples: s.water.ripples, view: { width, height } };
    });
    const pixels = pixelsFor(rung, 1);
    expect(picture).toEqual({ rung: k, width: 1280 * pixels, height: 800 * pixels });
    expect(view).toEqual({ width: 1280 * pixels, height: 800 * pixels });
    expect(ripples, 'the finest ripples, which go with the pixels').toBe(rung.ripples);
    expect(problems).toEqual([]);
  });

test('steps its picture down by itself on a machine that cannot keep up, all the way, and is still flown', async ({
  page,
}) => {
  const problems = watch(page);
  const drawn = await drawnWith(page);
  // a frame that takes a machine so slow a fifteenth of a second, which is this one held up as each is handed over
  await page.addInitScript(() => {
    const queue = GPUQueue.prototype;
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const { submit } = queue;
    queue.submit = function (buffers) {
      if (window.game?.ready) for (const from = performance.now(); performance.now() - from < 65;);
      submit.call(this, buffers);
    };
  });
  await start(page, { seed: 11 });
  const at = () => page.evaluate(() => window.game!.state().picture);
  expect((await at()).rung).toBe(0);
  await expect.poll(async () => (await at()).rung, { timeout: 40_000 }).toBe(RUNGS.length - 1);
  const { pixels } = RUNGS[RUNGS.length - 1];
  expect(await at()).toEqual({ rung: RUNGS.length - 1, width: 1280 * pixels, height: 800 * pixels });
  await drawn();
  await page.waitForTimeout(500);
  expect(readDrawn(await drawn())).toEqual(DRAWN[RUNGS.length - 1]);
  expect(problems).toEqual([]);
});
