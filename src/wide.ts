/**
 * Matrices worked out in double numbers, for what has to be found again to a part of a pixel from a camera a kilometre out: in single ones
 * the last few pixels of it are lost, and a still picture shakes. They are laid out as everyone else's here, column by column, are written
 * into and never made anew, and are handed to the browser in single numbers once nothing large is left in them.
 */
export type Wide = Float64Array;

export const wide = (): Wide => new Float64Array(16);

/** out = a × b, the second of them done first; out is neither. */
export function times(out: Wide, a: ArrayLike<number>, b: ArrayLike<number>): void {
  for (let c = 0; c < 16; c += 4)
    for (let r = 0; r < 4; r++)
      out[c + r] = a[r] * b[c] + a[r + 4] * b[c + 1] + a[r + 8] * b[c + 2] + a[r + 12] * b[c + 3];
}

/** out = what undoes m; whether anything does. */
export function undo(out: Wide, m: ArrayLike<number>): boolean {
  const s0 = m[0] * m[5] - m[4] * m[1],
    s1 = m[0] * m[6] - m[4] * m[2],
    s2 = m[0] * m[7] - m[4] * m[3],
    s3 = m[1] * m[6] - m[5] * m[2],
    s4 = m[1] * m[7] - m[5] * m[3],
    s5 = m[2] * m[7] - m[6] * m[3];
  const c5 = m[10] * m[15] - m[14] * m[11],
    c4 = m[9] * m[15] - m[13] * m[11],
    c3 = m[9] * m[14] - m[13] * m[10],
    c2 = m[8] * m[15] - m[12] * m[11],
    c1 = m[8] * m[14] - m[12] * m[10],
    c0 = m[8] * m[13] - m[12] * m[9];
  const det = s0 * c5 - s1 * c4 + s2 * c3 + s3 * c2 - s4 * c1 + s5 * c0;
  if (!det) return false;
  const k = 1 / det;
  out[0] = (m[5] * c5 - m[6] * c4 + m[7] * c3) * k;
  out[1] = (-m[1] * c5 + m[2] * c4 - m[3] * c3) * k;
  out[2] = (m[13] * s5 - m[14] * s4 + m[15] * s3) * k;
  out[3] = (-m[9] * s5 + m[10] * s4 - m[11] * s3) * k;
  out[4] = (-m[4] * c5 + m[6] * c2 - m[7] * c1) * k;
  out[5] = (m[0] * c5 - m[2] * c2 + m[3] * c1) * k;
  out[6] = (-m[12] * s5 + m[14] * s2 - m[15] * s1) * k;
  out[7] = (m[8] * s5 - m[10] * s2 + m[11] * s1) * k;
  out[8] = (m[4] * c4 - m[5] * c2 + m[7] * c0) * k;
  out[9] = (-m[0] * c4 + m[1] * c2 - m[3] * c0) * k;
  out[10] = (m[12] * s4 - m[13] * s2 + m[15] * s0) * k;
  out[11] = (-m[8] * s4 + m[9] * s2 - m[11] * s0) * k;
  out[12] = (-m[4] * c3 + m[5] * c1 - m[6] * c0) * k;
  out[13] = (m[0] * c3 - m[1] * c1 + m[2] * c0) * k;
  out[14] = (-m[12] * s3 + m[13] * s1 - m[14] * s0) * k;
  out[15] = (m[8] * s3 - m[9] * s1 + m[10] * s0) * k;
  return true;
}
