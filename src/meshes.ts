/**
 * The two plain shapes that more than one thing is made of: a flat disc and a ball. The helicopter's are `heli-mesh.ts`'s,
 * the made things' are in `props/`, and the trees' in `trees/`. World units, with Z up, as the renderer has it.
 */
import { MeshBuilder, type Mesh } from 'artshape-render/mesh/types';

/** A flat disc at z = 0, facing up, `radius` round, of `sides` sides. */
export function disc(radius: number, sides: number): Mesh {
  const b = new MeshBuilder();
  const middle = b.vertex(0, 0, 0, 0, 0, 1, 0.5, 0.5);
  for (let k = 0; k < sides; k++) {
    const a = (2 * Math.PI * k) / sides;
    const [x, y] = [Math.cos(a), Math.sin(a)];
    b.vertex(x * radius, y * radius, 0, 0, 0, 1, 0.5 + x / 2, 0.5 + y / 2);
  }
  for (let k = 0; k < sides; k++) b.triangle(middle, middle + 1 + k, middle + 1 + ((k + 1) % sides));
  return b.build();
}

/** A ball `radius` round about the origin, of `sides` sides and `bands` bands from top to bottom, shaded round and not by its faces. */
export function ball(radius: number, sides: number, bands: number): Mesh {
  const b = new MeshBuilder();
  for (let band = 0; band <= bands; band++) {
    const down = (Math.PI * band) / bands;
    for (let k = 0; k < sides; k++) {
      const a = (2 * Math.PI * k) / sides;
      const [x, y, z] = [Math.sin(down) * Math.cos(a), Math.sin(down) * Math.sin(a), Math.cos(down)];
      b.vertex(x * radius, y * radius, z * radius, x, y, z, k / sides, band / bands);
    }
  }
  for (let band = 0; band < bands; band++)
    for (let k = 0; k < sides; k++) {
      const [a, c] = [band * sides + k, band * sides + ((k + 1) % sides)];
      b.quad(a, a + sides, c + sides, c);
    }
  return b.build();
}
