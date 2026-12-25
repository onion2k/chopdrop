/**
 * The game heard, in a real browser: nothing made before the player acts, by key or by tap; the rotor, a delivery, a ring, a knock, a fire and a storm; silent
 * behind the panel, out of sight and turned off, and back as it was; and nothing lost where a browser has no sound. What comes out is listened to as well as what
 * the game says of it: a page of the browser's own is stood between the game and the speakers, which says how loud it is there.
 */
import { chromium, expect, test, type Page } from '@playwright/test';
import { HELICOPTER, HOVER_LIFT } from '../src/helicopter';
import { EDGE, scoop, hoverOver } from './fire';
import { DELIVERIES, SAVE_KEY, events, fingers, ready, start, watch } from './game';

const sound = (page: Page) => page.evaluate(() => window.game!.state().sound);
const step = (page: Page, frames: number) => page.evaluate((n) => window.game!.step(n), frames);

declare global {
  interface Window {
    heard?: { contexts: number; ears: AnalyserNode[] };
  }
}

/** An ear put at the speakers of every context made from now on, and how many there have been. */
const listening = (page: Page) =>
  page.addInitScript(() => {
    const heard = (window.heard = { contexts: 0, ears: [] as AnalyserNode[] });
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor(options?: AudioContextOptions) {
        super(options);
        heard.contexts++;
      }
    };
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      if (to instanceof AudioDestinationNode) {
        const ear = new AnalyserNode(this.context, { fftSize: 8192 });
        connect.call(this, ear);
        heard.ears.push(ear);
      }
      return connect.call(this, to);
    } as typeof AudioNode.prototype.connect;
  });
/** The loudest there is at the speakers in the last sixth of a second. */
const loud = (page: Page) =>
  page.evaluate(() => {
    const ear = window.heard!.ears[0] as AnalyserNode | undefined;
    if (!ear) return 0;
    const of = new Float32Array(ear.fftSize);
    ear.getFloatTimeDomainData(of);
    return of.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  });

/** Everything there is taken in, and the rotor going. */
async function allIn(page: Page) {
  await expect
    .poll(async () => {
      const s = await sound(page);
      return [s.awake, s.of > 20 && s.loaded === s.of, s.going];
    })
    .toEqual([true, true, 7]);
}

/** The game as it stands, given time to be heard: drawn on, a frame at a time, by the page itself. */
const last = async (page: Page) => (await sound(page)).played;

test('makes nothing until a key is pressed, and then the rotor is heard, spooling up as it lifts off', async ({
  page,
}) => {
  const problems = watch(page);
  await listening(page);
  await start(page, { seed: 11, weather: 'clear' });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.heard!.contexts)).toBe(0);
  expect(await sound(page)).toMatchObject({ awake: false, level: 'medium', loaded: 0, going: 0 });
  await page.keyboard.press('w');
  await allIn(page);
  expect(await page.evaluate(() => window.heard!.contexts)).toBe(1);
  await expect.poll(() => loud(page)).toBeGreaterThan(0.03);
  const idle = (await sound(page)).loops;
  expect(idle.idle.gain).toBeGreaterThan(0.4);
  expect(idle.full.gain).toBe(0);
  await page.keyboard.down('Space');
  await expect.poll(async () => (await sound(page)).loops.full.pitch).toBeGreaterThan(0.9);
  await expect.poll(async () => (await sound(page)).loops.idle.gain).toBe(0);
  await page.keyboard.up('Space');
  // each was taken in between two frames, and none of them held one up
  expect((await sound(page)).slowest).toBeLessThan(4);
  // and set down again, the skids are heard
  await page.keyboard.down('Shift');
  await expect.poll(() => last(page), { timeout: 20_000 }).toContain('skids');
  await page.keyboard.up('Shift');
  expect(problems).toEqual([]);
});

test('holds nothing up at the first key, in a browser that has made no sound yet', async ({ baseURL }) => {
  // the first context of all has the browser start what it makes sound with, which held the page for a seventh of a second
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-webgpu'] });
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 800 } });
    await page.addInitScript(() => {
      const Real = window.AudioContext;
      window.AudioContext = class extends Real {
        constructor() {
          const from = performance.now();
          super();
          (window as unknown as { took: number }).took = performance.now() - from;
        }
      };
    });
    await start(page, { seed: 11 });
    await page.waitForTimeout(1000);
    await page.keyboard.press('w');
    expect(await page.evaluate(() => (window as unknown as { took: number }).took)).toBeLessThan(40);
  } finally {
    await browser.close();
  }
});

test('falls silent behind the panel and out of sight, and comes back as it was; and by M, and stays off on coming back', async ({
  page,
}) => {
  const problems = watch(page);
  await listening(page);
  await start(page, { seed: 11, weather: 'clear' });
  await page.keyboard.press('w');
  await allIn(page);
  await expect.poll(() => loud(page)).toBeGreaterThan(0.03);
  await page.keyboard.press('Escape');
  await expect.poll(() => loud(page)).toBeLessThan(1e-3);
  expect((await sound(page)).hushed).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(() => loud(page)).toBeGreaterThan(0.03);

  const hide = (hidden: boolean) =>
    page.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await hide(true);
  await expect.poll(() => loud(page)).toBeLessThan(1e-3);
  await hide(false);
  await expect.poll(() => loud(page)).toBeGreaterThan(0.03);

  await page.keyboard.press('m');
  await expect.poll(() => loud(page)).toBeLessThan(1e-3);
  expect((await sound(page)).level).toBe('off');
  await page.keyboard.press('m');
  expect((await sound(page)).level).toBe('medium');
  await expect.poll(() => loud(page)).toBeGreaterThan(0.03);
  await page.keyboard.press('m');
  await page.reload();
  await ready(page);
  await page.keyboard.press('w');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.heard!.contexts), 'off, it makes nothing at all').toBe(0);
  await page.keyboard.press('m');
  await allIn(page);
  expect(problems).toEqual([]);
});

test('is chosen in the panel by key alone, told there of M, and kept', async ({ page }) => {
  const problems = watch(page);
  await start(page, { seed: 11 });
  await page.keyboard.press('Escape');
  const row = page.getByLabel('Sound');
  await expect(row).toHaveValue('medium');
  await expect(page.locator('#soundKey')).toHaveText('M turns it off and on');
  await row.focus();
  await page.keyboard.press('l');
  await expect(row).toHaveValue('loud');
  expect((await sound(page)).level).toBe('loud');
  // from anywhere else on the panel M is the page's, and the row says so
  await page.locator('#panel .close').focus();
  await page.keyboard.press('m');
  await expect(row).toHaveValue('off');
  await page.keyboard.press('m');
  await expect(row, 'and as loud as it was').toHaveValue('loud');
  const kept = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!) as { sound: string }, SAVE_KEY);
  expect(kept.sound).toBe('loud');
  await page.reload();
  await ready(page);
  expect((await sound(page)).level).toBe('loud');
  expect(problems).toEqual([]);
});

test('hears a delivery, a ring, a knock on it and what is flown through, each as the game tells it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  await start(page, { seed: 11, paused: true, weather: 'clear' });
  await page.keyboard.press('w');
  await allIn(page);
  expect(await last(page), 'nothing has happened yet').toEqual([]);
  const { pickup, drop } = DELIVERIES['first-delivery'];
  const put = (k: number) =>
    page.evaluate((k) => {
      const p = window.game!.content().pads[k];
      window.game!.teleport(p.x, p.y, 0, p.yaw);
    }, k);
  await put(pickup);
  await step(page, 100);
  expect(await events(page)).toContain('started first-delivery');
  // put down by the test, it did not land
  expect(await last(page)).toEqual(['note', 'parcel']);
  await put(drop);
  await step(page, 100);
  expect(await last(page)).toEqual(['note', 'parcel', 'parcel', 'note', 'note', 'note', 'note', 'bell']);

  await page.evaluate(() => window.game!.play('ring-trial'));
  await page.keyboard.down('w');
  for (let f = 0; f < 240 && !(await events(page)).includes('passed 1 6'); f += 5) await step(page, 5);
  await page.keyboard.up('w');
  expect((await last(page)).slice(-2)).toEqual(['note', 'note']);
  // at the tube of the next
  await page.evaluate(
    ([middle, hover]) => {
      const g = window.game!;
      const r = g.state().mission.steps[1] as { x: number; y: number; z: number; yaw: number; opening: number };
      const [ax, ay] = [Math.cos(r.yaw), Math.sin(r.yaw)];
      const [x, y] = [r.x - ax * 15 - ay * (r.opening + 0.8), r.y - ay * 15 + ax * (r.opening + 0.8)];
      g.teleport(x, y, r.z - middle - g.floorAt(x, y), r.yaw);
      g.fly(1, 0, hover);
      g.step(150);
      g.release();
    },
    [HELICOPTER.size.middle, HOVER_LIFT] as const,
  );
  const clangs = (await last(page)).filter((n) => n === 'clang');
  expect(clangs.length).toBeGreaterThan(0);
  expect(clangs.length, 'and not a rattle').toBeLessThan(6);
  expect(problems).toEqual([]);
});

test('hears a fire from the side it is on, the louder the nearer, the bucket and the water; and rain, and thunder', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  await start(page, { seed: 11, paused: true, weather: 'clear' });
  await page.keyboard.press('w');
  await allIn(page);
  const near = (dx: number, dy: number, yaw: number) =>
    page.evaluate(
      ([x, y, yaw]) => {
        const g = window.game!;
        g.chase();
        g.teleport(x, y, 40, yaw);
        g.step(2);
        return g.state().sound.loops.fire;
      },
      [EDGE.x + dx, EDGE.y + dy, yaw] as const,
    );
  expect((await sound(page)).loops.fire.gain, 'from home').toBe(0);
  // east of it and facing north it is on the left, and facing south on the right
  const far = await near(90, 0, Math.PI / 2);
  const by = await near(35, 0, Math.PI / 2);
  expect(far.gain).toBeGreaterThan(0.02);
  expect(by.gain).toBeGreaterThan(1.5 * far.gain);
  expect(by.pan).toBeLessThan(-0.3);
  expect((await near(35, 0, -Math.PI / 2)).pan).toBeGreaterThan(0.3);
  await page.keyboard.press('b');
  expect((await last(page)).at(-1)).toBe('hoist');
  await page.keyboard.press('b');
  await scoop(page);
  expect(await last(page)).toContain('gulp');
  await hoverOver(page, EDGE.x, EDGE.y);
  await step(page, 60);
  expect(await last(page)).toEqual(expect.arrayContaining(['pour', 'hiss']));

  await page.evaluate(() => window.game!.weather('storm'));
  // a round of the lightning's clock or two, some of which have a stroke
  await step(page, 60 * 21);
  await page.evaluate(() => {
    for (let k = 0; k < 60 * 21; k += 5) window.game!.step(5);
  });
  const s = await sound(page);
  expect(s.loops.rain.gain).toBeGreaterThan(0.3);
  expect(s.played).toContain('thunder');
  expect(s.going).toBe(7);
  expect(problems).toEqual([]);
});

test('is played on in silence, with nothing thrown, in a browser that has no sound', async ({ page }) => {
  const thrown: string[] = [];
  page.on('pageerror', (e) => thrown.push(e.message));
  await page.addInitScript(() => delete (window as { AudioContext?: unknown }).AudioContext);
  await start(page, { seed: 11 });
  await page.keyboard.down('Space');
  await expect.poll(() => page.evaluate(() => window.game!.state().helicopter.height)).toBeGreaterThan(3);
  await page.keyboard.up('Space');
  await page.keyboard.press('m');
  await page.keyboard.press('m');
  expect(await sound(page)).toMatchObject({ awake: false, level: 'medium', going: 0 });
  expect(thrown).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('begins at the first tap, comes back after it is stopped by a call, and says nothing of a key', async ({
    page,
  }) => {
    const problems = watch(page);
    await listening(page);
    await start(page, { seed: 11, weather: 'clear' });
    const thumb = await fingers(page);
    await thumb.down(1, 90, 700);
    await thumb.up(1);
    await allIn(page);
    await expect.poll(() => loud(page)).toBeGreaterThan(0.03);
    await page.evaluate(() => (window.heard!.ears[0].context as AudioContext).suspend());
    expect((await sound(page)).awake).toBe(false);
    await thumb.down(1, 90, 700);
    await thumb.up(1);
    await expect.poll(async () => (await sound(page)).awake).toBe(true);
    await page.getByRole('button', { name: /levels/i }).tap();
    await expect(page.locator('#soundKey')).toBeHidden();
    const box = (await page.getByLabel('Sound').boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await page.getByLabel('Sound').selectOption('off');
    expect((await sound(page)).level).toBe('off');
    expect(problems).toEqual([]);
  });
});
