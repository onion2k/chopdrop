/**
 * The painting that is done beside the page while it boots, on two threads of its own (`src/aside.ts`): that they do it, since a page that fell back on
 * itself would look the same and only be slow, and that a browser which refuses them has the same game, later.
 */
import { expect, test, type Page } from '@playwright/test';
import { rested, standardView, start, watch } from './game';

/** What the page has warned of, and the threads it has begun, as they come. */
function told(page: Page) {
  const warned: string[] = [];
  const threads: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'warning' && m.text().includes('Beside the page')) warned.push(m.text());
  });
  page.on('worker', (w) => threads.push(w.url()));
  return { warned, threads };
}

/** The standard view of a game just booted, by its hash. */
async function drawn(page: Page): Promise<string> {
  await start(page, { seed: 11, paused: true });
  await standardView(page);
  return rested(page);
}

test('the ground and the hull are painted on threads beside the page, and one that is refused them draws the same', async ({
  page,
  context,
}) => {
  const problems = watch(page);
  const { warned, threads } = told(page);
  const beside = await drawn(page);
  expect(threads).toHaveLength(2);
  expect(warned).toEqual([]);
  await page.close();

  const alone = await context.newPage();
  const others = watch(alone);
  const without = told(alone);
  await alone.addInitScript(() => {
    window.Worker = class {
      constructor() {
        throw new Error('refused');
      }
    } as unknown as typeof Worker;
  });
  expect(await drawn(alone)).toBe(beside);
  expect(without.threads).toEqual([]);
  expect(without.warned).toHaveLength(2);
  expect([...problems, ...others]).toEqual([]);
});
