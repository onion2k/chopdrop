/**
 * What the checks themselves are held to. A check that fails for the
 * machine's reasons, and not the game's, is not believed the next time it
 * fails, and every game copied from here found one that did. What they
 * found is held here, so a game that rewrites its config is told what it
 * has dropped.
 */
import { ESLint } from 'eslint';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createFilter } from 'vite';
import config from '../vite.config';

describe('the checks', () => {
  it('give a test thirty seconds, so one that is only slow on a busy machine does not fail', ({ task }) => {
    // read from the runner and not from the config: what is held is the limit this test is itself run under
    expect(task.timeout).toBe(30_000);
  });

  it("lint this checkout, and not another session's worktree under it", async () => {
    const lint = new ESLint();
    for (const file of ['src/game.ts', 'scripts/bench.ts', 'test/game.test.ts', 'smoke/game.ts', 'vite.config.ts'])
      expect(await lint.isPathIgnored(`.claude/worktrees/another/${file}`), file).toBe(true);
    // the game itself is still linted: a config that ignored everything would have passed the lines above
    expect(await lint.isPathIgnored('src/game.ts')).toBe(false);
  });

  it("watch this checkout, and not another session's worktree under it, which reloaded the page in the middle of a test", () => {
    const ignored = config.server?.watch?.ignored as string[];
    const unwatched = createFilter(ignored.filter((pattern) => !pattern.startsWith('!')));
    for (const file of ['tsconfig.json', 'index.html', 'src/game.ts'])
      expect(unwatched(resolve('.claude/worktrees/another', file)), file).toBe(true);
    // the game itself is still watched, and is in a worktree of its own: only the ones under this checkout are left out
    expect(unwatched(resolve('src/game.ts'))).toBe(false);
    expect(unwatched('/elsewhere/.claude/worktrees/one/src/game.ts')).toBe(false);
  });
});
