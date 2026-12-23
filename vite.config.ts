import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { defineConfig } from 'vite';

/**
 * Where the two packages actually are: inside node_modules when installed,
 * and a checkout elsewhere on the disk when linked for working on both at
 * once. The dev server has to be allowed to serve from there, and its
 * watcher told not to ignore them.
 */
const at = (pkg: string) => dirname(createRequire(import.meta.url).resolve(`${pkg}/package.json`));
const packages = ['artshape-render', 'artshape-physics'];

export default defineConfig({
  server: {
    port: 5202,
    strictPort: true,
    // a worktree under .claude is another session's checkout of all of this: its tsconfig written or its page changed
    // reloaded this one's page, in the middle of whatever was being flown. It is named from here, since a server run in
    // a worktree has .claude/worktrees in the path of every file of its own
    watch: {
      ignored: [`${import.meta.dirname}/.claude/worktrees/**`, ...packages.map((p) => `!**/node_modules/${p}/**`)],
    },
    fs: { allow: ['.', ...packages.map(at)] },
  },
  optimizeDeps: { exclude: packages },
});
