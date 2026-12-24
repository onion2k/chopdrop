/**
 * The weather as the page has it, on the real GPU: that a shower comes by itself with the game's clock and goes again, that a clear day is drawn with nothing of
 * it, that it is flown through, on every rung, and that lightning is a glow for a player who has asked for less motion. When it comes and how hard is held in `test/weather.test.ts`, the light
 * under it in `test/weather-light.test.ts`, and where a drop is in `test/falling.test.ts`; how it all looks is `look.spec.ts`'s.
 */
import { expect, test, type Page } from '@playwright/test';
import { LENGTHS, MOST_DROPS } from '../src/falling';
import { RUNGS } from '../src/quality';
import { SPELLS, WEATHERS } from '../src/weather';
import { CLEAR_SKY, WEST_SKY, sceneAfar, smokePixels } from './fire';
import { drawnWith, start, watch } from './game';

/** What the weather is drawn with is compiled after the first frame: this is until it is. */
const brewed = (page: Page) =>
  expect.poll(() => page.evaluate(() => window.game!.state().weather.ready), { timeout: 30_000 }).toBe(true);
const weather = (page: Page) => page.evaluate(() => window.game!.state().weather);

/** The game taken on to `t` seconds, and a frame of it drawn. */
const until = (page: Page, t: number) =>
  page.evaluate((t) => {
    const g = window.game!;
    g.step(Math.max(1, Math.round((t - g.state().t) * 60)));
    return g.state().weather;
  }, t);

test('opens on a clear day, and the first shower builds, rains and goes by itself, with the clock and not without it', async ({
  page,
}) => {
  const problems = watch(page);
  const drawn = await drawnWith(page);
  await start(page, { seed: 11, paused: true });
  await brewed(page);
  const [{ at, lasts }] = SPELLS.each;
  const inWeather = async () => (await drawn()).filter((line) => /, in weather$|falling/.test(line));
  await until(page, at - 1);
  expect(await weather(page)).toMatchObject({ rain: 0, storm: 0, cover: 0, wet: 0, drops: 0, bolt: 0 });
  // a clear day is the very shaders it was before there was any weather, and costs what it cost
  expect(await inWeather()).toEqual([]);

  const building = await until(page, at + 15);
  expect(building.cover, 'the cloud first').toBeGreaterThan(0.2);
  expect(building.rain).toBe(0);
  // and every line of it with the first of the cloud: come in later, they would come in at a jump
  const first = await inWeather();
  expect(first.some((l) => /^clouds, in weather$/.test(l))).toBe(true);
  expect(first.some((l) => /^game scene .*-textured.*, in weather$/.test(l))).toBe(true);
  const raining = await until(page, at + SPELLS.builds + 5);
  expect(raining).toMatchObject({ rain: WEATHERS.rain.rain, cover: 1, wet: WEATHERS.rain.wet, storm: 0, bolt: 0 });
  expect(raining.drops).toBeGreaterThan(1000);
  const lines = await inWeather();
  for (const what of [/^game scene .*-textured.*, in weather$/, /^clouds, in weather$/, /^game clear.*, in weather$/])
    expect(
      lines.some((l) => what.test(l)),
      `${what} among ${lines.join(' | ')}`,
    ).toBe(true);

  // held behind the panel, as everything is
  await page.evaluate(() => window.game!.resume());
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
  const held = await page.evaluate(() => [window.game!.state().t, window.game!.state().weather] as const);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => [window.game!.state().t, window.game!.state().weather] as const)).toEqual(held);
  await page.evaluate(() => window.game!.pause());
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeHidden();

  await until(page, at + lasts + 1);
  expect(await weather(page)).toMatchObject({ rain: 0, cover: 0, wet: 0, drops: 0 });
  await inWeather();
  await page.evaluate(() => window.game!.step(2));
  expect(await inWeather(), 'and the clear day’s own shaders again').toEqual([]);
  expect(await page.evaluate(() => window.game!.state().picture.unmet)).toEqual([]);
  expect(problems).toEqual([]);
});

test('compiles nothing of the weather before the first frame, but where the address asks for some', async ({
  page,
  context,
}) => {
  await context.addInitScript(() => {
    const compiled: { label: string; at: number }[] = ((
      window as unknown as { compiled: { label: string; at: number }[] }
    ).compiled = []);
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const real = GPUDevice.prototype.createRenderPipelineAsync;
    GPUDevice.prototype.createRenderPipelineAsync = function (described) {
      compiled.push({ label: described.label ?? '', at: performance.now() });
      return real.call(this, described);
    };
  });
  const before = async (page: Page) => {
    await brewed(page);
    const { compiled, boot } = await page.evaluate(() => ({
      compiled: (window as unknown as { compiled: { label: string; at: number }[] }).compiled,
      boot: window.game!.bootMs,
    }));
    const its = compiled.filter(({ label }) => /, in weather$|^falling/.test(label));
    expect(its.length, 'the weather’s own').toBeGreaterThan(8);
    return its.filter(({ at }) => at < boot).length;
  };
  const problems = watch(page);
  await start(page, { seed: 11, paused: true });
  expect(await before(page)).toBe(0);
  const wet = await context.newPage();
  const wetProblems = watch(wet);
  await start(wet, { seed: 11, paused: true, weather: 'storm' });
  expect(await before(wet)).toBeGreaterThan(8);
  expect((await weather(wet)).drops, 'and it is raining in the first of them').toBeGreaterThan(1000);
  expect(problems).toEqual([]);
  expect(wetProblems).toEqual([]);
});

test('is held at one by the address or by a test, let go again, and is none for a name that is none', async ({
  page,
}) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true, weather: 'rain' });
  await brewed(page);
  expect(await weather(page)).toMatchObject({ rain: WEATHERS.rain.rain, storm: 0, ready: true });
  const put = (name: 'clear' | 'storm' | null) =>
    page.evaluate((name) => {
      const g = window.game!;
      g.weather(name);
      g.step(1);
      return g.state().weather;
    }, name);
  expect(await put('storm')).toMatchObject({ rain: 1, storm: 1 });
  expect(await put('clear')).toMatchObject({ rain: 0, cover: 0, drops: 0 });
  expect(await put('storm')).toMatchObject({ rain: 1 });
  expect(await put(null), 'the first minutes, which are clear').toMatchObject({ rain: 0, cover: 0 });
  await page.goto('/?seed=11&paused=1&weather=snow');
  await expect.poll(() => page.evaluate(() => window.game?.ready ?? false), { timeout: 60_000 }).toBe(true);
  expect(await weather(page)).toMatchObject({ rain: 0, cover: 0 });
  expect(problems).toEqual([]);
});

test.describe('on a machine that will not have one of its shaders', () => {
  /** What the page says of it, which is all that goes wrong. */
  const TOLD = /The weather could not be made, and the sky is held clear/;
  test.beforeEach(({ context }) =>
    context.addInitScript(() => {
      // eslint-disable-next-line @typescript-eslint/unbound-method
      const real = GPUDevice.prototype.createRenderPipelineAsync;
      GPUDevice.prototype.createRenderPipelineAsync = function (described) {
        if (/-textured.*, in weather$/.test(described.label ?? ''))
          return Promise.reject(new Error(`this machine will not have ${described.label}`));
        return real.call(this, described);
      };
    }),
  );

  test('boots all the same under a clear sky, though the address asks for a storm', async ({ page }) => {
    const problems = watch(page);
    const drawn = await drawnWith(page);
    await start(page, { seed: 11, paused: true, weather: 'storm' });
    await drawn();
    const told = await until(page, SPELLS.each[0].at + SPELLS.builds + 5);
    expect(told).toMatchObject({ rain: 0, storm: 0, cover: 0, wet: 0, drops: 0, ready: false });
    // and none of the rest of them is used, or the trees would be wet on dry land
    expect((await drawn()).filter((l) => /, in weather$/.test(l))).toEqual([]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(TOLD);
  });

  test('still steps its picture down where it cannot keep up', async ({ page }) => {
    const problems = watch(page);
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
    await expect
      .poll(() => page.evaluate(() => window.game!.state().picture.rung), { timeout: 40_000 })
      .toBeGreaterThan(0);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(TOLD);
  });
});

test('raises dust and litter under the rotor on a clear day, and from wet ground no more than a mist', async ({
  page,
}) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true, weather: 'rain' });
  await brewed(page);
  const dust = (name: 'clear' | 'rain') =>
    page.evaluate((name) => {
      const g = window.game!;
      g.weather(name);
      g.teleport(-60, -170, 3, 0.3);
      g.fly(0, 0, 0);
      g.stepDrawn(60);
      let many = 0;
      for (let k = 0; k < 60; k++) {
        g.stepDrawn(1);
        many += g.state().particles.dust;
      }
      return many;
    }, name);
  // what colour the mist is, and that no leaf is in it, is `test/underfoot.test.ts`'s: this is that the page raises it
  const [clear, rain] = [await dust('clear'), await dust('rain')];
  expect(clear).toBeGreaterThan(100);
  expect(rain).toBeGreaterThan(0);
  expect(rain).toBeLessThan(clear * 0.7);
  expect(problems).toEqual([]);
});

test('is flown through by key, no faster and no slower than on a clear day', async ({ page }) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true, weather: 'storm' });
  const flown = (name: 'clear' | 'storm') =>
    page.evaluate((name) => {
      const g = window.game!;
      g.weather(name);
      g.teleport(-150, 70, 30, -0.35);
      g.chase();
      g.fly(1, 0.3, 0);
      g.stepDrawn(240);
      const { x, y, z, yaw } = g.state().helicopter;
      g.release();
      return [x, y, z, yaw];
    }, name);
  const [storm, clear] = [await flown('storm'), await flown('clear')];
  expect(Math.hypot(storm[0] + 150, storm[1] - 70)).toBeGreaterThan(60);
  expect(storm).toEqual(clear);
  await page.evaluate(() => window.game!.weather('storm'));
  await page.evaluate(() => window.game!.resume());
  await page.keyboard.down('KeyW');
  await expect.poll(() => page.evaluate(() => window.game!.state().helicopter.speed)).toBeGreaterThan(5);
  await page.keyboard.up('KeyW');
  expect(problems).toEqual([]);
});

for (const [k, rung] of RUNGS.entries())
  test(`is drawn on rung ${k} of the quality ladder in a storm, by day and by night, with its share of the drops`, async ({
    page,
  }) => {
    const problems = watch(page);
    await page.goto(`/?seed=11&paused=1&rung=${k}&weather=storm`);
    await expect.poll(() => page.evaluate(() => window.game?.ready ?? false), { timeout: 60_000 }).toBe(true);
    for (const hour of [23, 12]) {
      const { weather, picture } = await page.evaluate((h) => {
        const g = window.game!;
        g.hour(h);
        g.teleport(-150, 70, 6, -0.35);
        g.chase();
        g.stepDrawn(60);
        return g.state();
      }, hour);
      expect(picture).toMatchObject({ rung: k, unmet: [] });
      expect(weather.drops).toBeCloseTo(MOST_DROPS * rung.rain, -1);
    }
    expect(problems).toEqual([]);
  });

/** How bright the sky is with lightning, how much it lights the land, and how many lengths of a bolt are drawn, a step at a time over so many seconds of a storm. */
const lightning = (page: Page, seconds: number) =>
  page.evaluate(async (seconds) => {
    const g = window.game!;
    const [told, lit, bolts] = [[], [], []] as number[][];
    for (let k = 0; k < seconds * 60; k++) {
      g.step(1);
      const { weather, light } = g.state();
      told.push(weather.flash);
      lit.push(light.ambient);
      bolts.push(weather.bolt);
      if (k % 120 === 0) await new Promise((done) => setTimeout(done));
    }
    return { told, lit, bolts };
  }, seconds);

test('has lightning in a storm, never more than three flashes in a second', async ({ page }) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true, weather: 'storm' });
  const { told, lit, bolts } = await lightning(page, 40);
  const flashes = told.flatMap((v, k) => (k > 0 && v > told[k - 1] + 0.05 ? [k] : []));
  expect(flashes.length).toBeGreaterThan(3);
  for (const at of flashes) expect(flashes.filter((k) => k >= at && k < at + 60).length).toBeLessThanOrEqual(3);
  expect(Math.max(...told)).toBeGreaterThan(0.9);
  // each with its bolt, and the land lit by it as it is drawn and not only told of
  expect(Math.max(...bolts)).toBe(LENGTHS);
  expect(bolts.every((n, k) => n === 0 || told[k] > 0)).toBe(true);
  const at = told.indexOf(Math.max(...told));
  expect(lit[at]).toBeGreaterThan(Math.min(...lit) + 0.5);
  expect(problems).toEqual([]);
});

test.describe('for a player who has asked for less motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('has a slow glow in the cloud for lightning, and no bolt', async ({ page }) => {
    const problems = watch(page);
    await start(page, { seed: 11, paused: true, weather: 'storm' });
    const { told, lit, bolts } = await lightning(page, 40);
    expect(Math.max(...told), 'there is some').toBeGreaterThan(0.2);
    expect(Math.max(...told)).toBeLessThan(0.4);
    // a flash is a jump from one frame to the next, and there is none
    for (let k = 1; k < told.length; k++) expect(Math.abs(told[k] - told[k - 1])).toBeLessThan(0.02);
    expect(Math.max(...lit)).toBeGreaterThan(Math.min(...lit) + 0.1);
    for (let k = 1; k < lit.length; k++) expect(Math.abs(lit[k] - lit[k - 1])).toBeLessThan(0.05);
    expect(Math.max(...bolts)).toBe(0);
    expect(problems).toEqual([]);
  });
});

for (const [when, hour] of [
  ['day', 10.6],
  ['night', 0.5],
  // the column is darkest against the cloud, or least so, as it gets light
  ['first light', 6],
] as const)
  test(`the west fire is found by its smoke from 450 m in a storm, by ${when}`, async ({ page }) => {
    const problems = watch(page);
    await start(page, { seed: 11, paused: true, weather: 'storm' });
    await page.evaluate((h) => window.game!.hour(h), hour);
    await sceneAfar(page, 450);
    for (const id of ['#stats', '#hud'])
      await page.locator(id).evaluate((el: HTMLElement) => (el.style.display = 'none'));
    const picture = await page.screenshot();
    const [smoke, none] = [await smokePixels(page, picture, WEST_SKY), await smokePixels(page, picture, CLEAR_SKY)];
    const whole = (WEST_SKY.x1 - WEST_SKY.x0) * (WEST_SKY.y1 - WEST_SKY.y0);
    console.log(`smoke in a storm by ${when}: ${smoke} pixels of ${whole}, and ${none} where nothing burns`);
    expect(smoke / whole, 'the west column against the cloud').toBeGreaterThan(0.12);
    expect(none, 'smoke where nothing burns').toBeLessThan(smoke / 20);
    expect(problems).toEqual([]);
  });

test('goes a whole round of it, three spells and the days between, with nothing wrong', async ({ page }) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  await start(page, { seed: 11, paused: true });
  await brewed(page);
  const met = await page.evaluate(async (round) => {
    const g = window.game!;
    const met = { rain: 0, storm: 0, clear: 0 };
    // a step in five drawn, so that every second or so of it has a picture of its own sky
    for (let t = 0; t < round; t += 4) {
      g.step(240);
      const { rain, storm, cover } = g.state().weather;
      if (storm > 0.9) met.storm++;
      else if (rain > 0.5) met.rain++;
      else if (cover === 0) met.clear++;
      if (t % 40 === 0) await new Promise((done) => setTimeout(done, 10));
    }
    return met;
  }, SPELLS.round);
  expect(met.rain).toBeGreaterThan(20);
  expect(met.storm).toBeGreaterThan(20);
  expect(met.clear).toBeGreaterThan(150);
  expect(problems).toEqual([]);
});
