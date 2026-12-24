/**
 * The runs of the rivers as the corners of the land's grid have them: for each corner near one, the place on it that is
 * nearest. A run is a line of points with a width, and doubles back on itself, so no walk along it says what the water is
 * at a place beside it; this does. The river is drawn from it (`river-sheet.ts`) and flown over by it (`water.ts`), and
 * worked out apart the two would come not to agree, and a helicopter would hover over water that is not there.
 */
import type { Island } from './island';

/** For each corner of the grid the place on a run that is nearest, and `Infinity` off where there is none within reach. */
export interface Runs {
  /** How far off it is, and where. */
  off: Float32Array;
  nearX: Float32Array;
  nearY: Float32Array;
  /** How high its water is there and half its width: nothing where no run is near. */
  level: Float32Array;
  half: Float32Array;
  /** How much it goes down there, for each metre along. */
  fall: Float32Array;
}

/** The nearest place of `rivers` to each corner of `terrain`, looked for as far off as so many half `widths` of the run and `squares` more. */
export function nearestRuns(
  rivers: Island['rivers'],
  { cols, rows, cell, originX, originY }: Pick<Island['terrain'], 'cols' | 'rows' | 'cell' | 'originX' | 'originY'>,
  { widths, squares }: Readonly<{ widths: number; squares: number }>,
): Runs {
  const count = cols * rows;
  const off = new Float32Array(count).fill(Infinity);
  const [nearX, nearY] = [new Float32Array(count), new Float32Array(count)];
  const [level, half, fall] = [new Float32Array(count), new Float32Array(count), new Float32Array(count)];
  for (const { points: p } of rivers)
    for (let k = 4; k < p.length; k += 4) {
      const [x0, y0, z0, w0] = [p[k - 4], p[k - 3], p[k - 2], p[k - 1]];
      const [dx, dy, dz, dw] = [p[k] - x0, p[k + 1] - y0, p[k + 2] - z0, p[k + 3] - w0];
      const long = dx * dx + dy * dy;
      const reach = widths * Math.max(w0, w0 + dw) + squares * cell;
      const i0 = Math.max(0, Math.ceil((Math.min(x0, x0 + dx) - reach - originX) / cell));
      const i1 = Math.min(cols - 1, Math.floor((Math.max(x0, x0 + dx) + reach - originX) / cell));
      const j0 = Math.max(0, Math.ceil((Math.min(y0, y0 + dy) - reach - originY) / cell));
      const j1 = Math.min(rows - 1, Math.floor((Math.max(y0, y0 + dy) + reach - originY) / cell));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const [x, y] = [originX + i * cell - x0, originY + j * cell - y0];
          const t = long > 0 ? Math.min(1, Math.max(0, (x * dx + y * dy) / long)) : 0;
          const d = Math.hypot(x - dx * t, y - dy * t);
          const v = j * cols + i;
          if (d > reach || d >= off[v]) continue;
          off[v] = d;
          nearX[v] = x0 + dx * t;
          nearY[v] = y0 + dy * t;
          level[v] = z0 + dz * t;
          half[v] = w0 + dw * t;
          fall[v] = Math.abs(dz) / Math.sqrt(long);
        }
    }
  return { off, nearX, nearY, level, half, fall };
}
