/**
 * What a player has found, as it is seen on the island: the gold on every structure collected, and the hidden packages, of which
 * those not found are still where they lie.
 */
import type { Collectible, PackagePlace } from '../arena';
import { place } from '../matrix';
import { CASED, GILT } from './coats';
import { caseMesh } from './crates';
import { railed } from './bridges';
import { railGilt, towerGilt } from './marks';
import { standing, type Mover, type Stand } from './mover';

/**
 * What a structure collected gains: gold, giving out a little light of its
 * own, as the lit ring does. A tower gets a collar of gilded plate round its top, `across` out from the tower on every side, which
 * is clear of the aerials on its faces, and `tall` high, standing `over` above the tower's top; a bridge gets its two rails covered in the same, `rail.in` from its
 * edges and `rail.under` its top. None of it is solid.
 */
export const COLLAR = { across: 0.38, tall: 2.2, over: 0.2 };
export const RAIL_GILT = { in: 0.17, under: 0.46, tall: 0.52, length: 40 };

/** Each package is turned by so many radians for each place before it in the list, so that no two lie the same way. */
const PACKAGE_TURN = 0.7;

/** Which of a list of names are among those handed over, remembered, so that what is drawn by them is written only when they change. Makes nothing. */
class Among {
  readonly has: Uint8Array;
  private told = false;
  constructor(private readonly ids: readonly { id: string }[]) {
    this.has = new Uint8Array(ids.length);
  }
  /** Whether any is among `names` that was not, or was and is not, or nothing has been asked yet. */
  changed(names: readonly string[]): boolean {
    let other = !this.told;
    this.told = true;
    for (let k = 0; k < this.ids.length; k++) {
      const now = names.includes(this.ids[k].id) ? 1 : 0;
      if (now !== this.has[k]) other = true;
      this.has[k] = now;
    }
    return other;
  }
}

/** The gold on the structures collected: a collar round the top of each tower and a cover over each rail. */
export class Gold {
  private readonly names: Among;
  private readonly collars: Mover | undefined;
  private readonly rails: Mover | undefined;

  constructor(
    private readonly collectibles: readonly Collectible[],
    stand: Stand,
  ) {
    this.names = new Among(collectibles);
    const blocks = collectibles.flatMap((c) => c.blocks);
    const towers = blocks.filter((b) => b.kind === 'tower');
    const decks = blocks.filter((b) => b.kind === 'deck');
    if (towers.length > 0) {
      const collar = towerGilt(towers[0].length, COLLAR.tall, COLLAR.across);
      this.collars = stand('collected', collar, GILT, towers.length);
    }
    if (decks.length > 0)
      this.rails = stand('collected rails', railGilt(RAIL_GILT.length, RAIL_GILT.tall), GILT, 2 * decks.length);
  }

  /** The gold on those `collected`, every other placement at no size. A name the game does not have is not drawn. */
  write(collected: readonly string[]): void {
    if (!this.names.changed(collected)) return;
    this.collars?.pool.fill(0);
    this.rails?.pool.fill(0);
    let tower = 0;
    let rail = 0;
    for (let k = 0; k < this.collectibles.length; k++) {
      const won = this.names.has[k] === 1;
      for (const b of this.collectibles[k].blocks) {
        if (b.kind === 'tower') {
          const at = tower++;
          if (won) place(this.collars!.pool, at, b.x, b.y, b.z + b.height + COLLAR.over - COLLAR.tall, b.yaw);
        } else if (b.kind === 'deck')
          for (let side = -1; side <= 1; side += 2) {
            const at = rail++;
            if (!won) continue;
            const out = side * (b.width / 2 - RAIL_GILT.in);
            const x = b.x - Math.sin(b.yaw) * out;
            const y = b.y + Math.cos(b.yaw) * out;
            const z = b.z + b.height - RAIL_GILT.under;
            place(this.rails!.pool, at, x, y, z, b.yaw, railed(b.length) / RAIL_GILT.length, 1, 1);
          }
      }
    }
    this.collars?.moved();
    this.rails?.moved();
  }

  /** How many placements of gold are drawn now. */
  get drawn(): number {
    return (this.collars ? standing(this.collars.pool) : 0) + (this.rails ? standing(this.rails.pool) : 0);
  }
}

/**
 * The hidden packages: a case on each place of one not found. It gives out as much light as
 * makes it as plain in a wood by night as by day, which by day does not show.
 */
export class Packages {
  private readonly names: Among;
  private readonly cases: Mover;

  constructor(
    private readonly places: readonly PackagePlace[],
    stand: Stand,
  ) {
    this.names = new Among(places);
    this.cases = stand('packages', caseMesh(), CASED, places.length);
  }

  /** A case on every place whose package is not among those `found`. A name the game does not have is not a place. */
  write(found: readonly string[]): void {
    if (!this.names.changed(found)) return;
    const cases = this.cases.pool;
    cases.fill(0);
    for (let k = 0; k < this.places.length; k++) {
      const { x, y, z } = this.places[k];
      if (!this.names.has[k]) place(cases, k, x, y, z, k * PACKAGE_TURN);
    }
    this.cases.moved();
  }

  /** How many cases are drawn now. */
  get drawn(): number {
    return standing(this.cases.pool);
  }
}
