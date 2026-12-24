/**
 * What may be on the screen from where the camera is, asked of anything the renderer draws whole whichever way it looks: the trees, the
 * made things, the people. One answer, so that nothing goes from the picture by one rule while its shadow stays by another.
 *
 * It is a cone and not the screen's own four sides: from the eye to the furthest corner of the screen, whichever way the horizon leans.
 * What casts into the picture is in it as well, though it stands behind the camera, since a shadow with nothing to throw it was seen to go
 * out as the camera turned.
 */

/** Where the camera is, a place it looks toward, and the angle from there to a corner of the screen, in radians. */
export interface Sight {
  readonly eye: ArrayLike<number>;
  readonly toward: ArrayLike<number>;
  half: number;
}

/** How far along the ground, at the most, a shadow is followed for each metre its thing stands: a sun lower than this has little light to be missed. */
const LONGEST = 8;

export class View {
  private readonly eye = new Float64Array(3);
  private readonly way = new Float64Array(3);
  private cos = 1;
  private sin = 0;
  /** How many times it has been another view than the last, by which whoever writes what is in it knows to write it again. */
  looks = 0;
  /** What it was last given, to know that by. */
  private readonly was = new Float64Array(10).fill(NaN);
  /** How far a shadow goes across the ground for each metre up, as a length and by its two ways. */
  private flat = 0;
  private sx = 0;
  private sy = 0;

  /** The camera, and the way to what casts the shadows, a unit long; for this frame, once its lens is set. */
  look({ eye, toward, half }: Readonly<Sight>, sun: ArrayLike<number>): void {
    const { way, was } = this;
    let long = 0;
    let same = was[9] === half;
    was[9] = half;
    for (let k = 0; k < 3; k++) {
      if (was[k] !== eye[k] || was[k + 3] !== toward[k] || was[k + 6] !== sun[k]) same = false;
      was[k] = eye[k];
      was[k + 3] = toward[k];
      was[k + 6] = sun[k];
      this.eye[k] = eye[k];
      way[k] = toward[k] - eye[k];
      long += way[k] * way[k];
    }
    if (!same) this.looks++;
    long = Math.sqrt(long) || 1;
    for (let k = 0; k < 3; k++) way[k] /= long;
    const wide = Math.min(half, Math.PI / 2);
    this.cos = Math.cos(wide);
    this.sin = Math.sin(wide);
    this.flat = Math.min(LONGEST, 1 / Math.max(1 / LONGEST, sun[2]));
    this.sx = -sun[0] * this.flat;
    this.sy = -sun[1] * this.flat;
  }

  /** How far from the eye a place is, in metres. */
  distance(x: number, y: number, z: number): number {
    const { eye } = this;
    return Math.sqrt((x - eye[0]) ** 2 + (y - eye[1]) ** 2 + (z - eye[2]) ** 2);
  }

  /** Whether any of a thing that reaches `reach` about a place may be on the screen. */
  sees(x: number, y: number, z: number, reach: number): boolean {
    const { eye, way } = this;
    const dx = x - eye[0];
    const dy = y - eye[1];
    const dz = z - eye[2];
    const along = dx * way[0] + dy * way[1] + dz * way[2];
    const across = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along));
    // how far it is outside the cone, or as good as: behind the eye that is less than how far it is off, which leaves nothing out
    return across * this.cos - along * this.sin <= reach + 1e-9;
  }

  /**
   * Whether any of the shadow of such a thing may be: from the thing itself to where its shadow has gone `drop` metres down. It is
   * asked of the middle of that way and of all it reaches from there.
   */
  shades(x: number, y: number, z: number, reach: number, drop: number): boolean {
    const down = drop / 2;
    return this.sees(
      x + this.sx * down,
      y + this.sy * down,
      z - down,
      reach + down * Math.sqrt(1 + this.flat * this.flat),
    );
  }
}
