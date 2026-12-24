/**
 * How whoever draws a made thing that moves holds its place in the scene: a pool of placements, sized once, and a word to say
 * that they have been written, since only what has moved is handed to the renderer.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import type { Paint } from './coats';
import type { Told } from './in-view';

export interface Mover {
  /** Sixteen floats a placement, written where they are; one all of noughts is not drawn. */
  readonly pool: Float32Array;
  /** Says that the pool has been written this frame. */
  moved(): void;
}

/**
 * Adds a moving group to the scene: its name, its mesh and paint, how many placements it has, or the placements, and what its
 * mesh does not say of how far off it matters (see `reachOf`).
 */
export type Stand = (name: string, mesh: Mesh, paint: Paint, places?: number | Float32Array, told?: Told) => Mover;

/** Whether placement `k` of a pool is drawn. */
export const stands = (pool: Float32Array, k: number): boolean =>
  pool[k * 16] !== 0 || pool[k * 16 + 5] !== 0 || pool[k * 16 + 10] !== 0;

/** Puts placement `k` away. */
export const putAway = (pool: Float32Array, k = 0): void => {
  pool.fill(0, k * 16, k * 16 + 16);
};

/** How many of the first `n` placements of a pool are drawn. */
export function standing(pool: Float32Array, n = pool.length / 16): number {
  let drawn = 0;
  for (let k = 0; k < n; k++) if (stands(pool, k)) drawn++;
  return drawn;
}
