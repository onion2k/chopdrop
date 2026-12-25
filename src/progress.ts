/**
 * What the player has done, and where it is kept: the best time on each
 * level, by the level's name, and the structures collected and the packages found, by theirs, in the browser's storage or, for the game run
 * without a page, in memory. Which levels are open is worked out from it and
 * never kept, so a level slotted into the list later opens by the same rule
 * as the rest, and a player's times stay with the levels they were flown on.
 *
 * A save is read as if anyone had written it. One that cannot be read at all
 * is refused, with the reason, and play starts fresh; it is written over only
 * once there is something to keep. A time that is not a time, or a name that is
 * not a level's, is dropped, and the rest kept. A level the game does not
 * list is kept too, as a later game's save would have one. Times flown
 * before the helicopter flew as it does now are set aside, and not shown as
 * the best nor thrown away. Without it a player would lose their times on
 * every visit.
 */

import { PICTURES, type Picture } from './quality';
import { FIRST_LEVEL, SOUND_LEVELS, type SoundLevel } from './sound-level';

/** The key the save is kept under in the browser: given out with the first save, so kept. */
export const KEY = 'chopdrop-save-v1';

export const SAVE = {
  /**
   * The most times a save may bring with it: room for every level there will be, and many more, so a save that has
   * been tampered with to hold thousands is cut short and not carried round in every game. The structures collected
   * are cut short at the same number, which is far more than the game has.
   */
  kept: 64,
};

/**
 * The number of the flight the best times are flown on: one more each time the helicopter is made to fly so differently
 * that a time from before cannot be set beside one from after. The first, which no save says, went where its stick
 * pointed; the second flies by its tilt, and takes about a fifth longer round a course. The times set aside in a save of the
 * second are therefore all of the first's: when this is raised again they are to be kept apart from the second's, which
 * read into the same place would write over them.
 */
export const HANDLING = 2;

/**
 * What a level's name may be, and a structure's: words in small letters and figures, joined by hyphens, as
 * `first-delivery` and `gorge-bridge`.
 */
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The save as it is written: the best time on each level, in seconds, by its name, and the flight they were flown on. */
export interface SaveShape {
  handling: number;
  best: Record<string, number>;
  /** The best times flown before that flight, set aside: kept, and shown nowhere. */
  earlier: Record<string, number>;
  /** The structures collected, by name, in the order they were. */
  collected: string[];
  /** The packages found, by name, in the order they were. */
  found: string[];
  /** The fewest buckets of water each fire has been put out with, by its name. */
  buckets: Record<string, number>;
  /** The levels flown without a knock, by name, in the order they were. */
  clean: string[];
  /** How the player would have the picture drawn. */
  picture: Picture;
  /** How loud the player would have the game. */
  sound: SoundLevel;
}

/** Where the save is kept. */
export interface SaveStore {
  load(): string | null;
  store(json: string): void;
}

/** The browser's storage, and nothing at all where there is none, or it will not be written. */
export function browserStore(key = KEY): SaveStore {
  return {
    load() {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    store(json) {
      try {
        localStorage.setItem(key, json);
      } catch {
        // a browser that will not keep it plays on, and keeps nothing
      }
    },
  };
}

/** A save kept in memory, starting from `json` if given: for the game run without a page. */
export function memoryStore(json: string | null = null): SaveStore & { json: string | null } {
  return {
    json,
    load() {
      return this.json;
    },
    store(next) {
      this.json = next;
    },
  };
}

/** Whether `seconds` is a time a level could be done in. */
function isTime(seconds: unknown): seconds is number {
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0;
}

/** Whether `n` is a number of buckets a fire could be put out with. */
function isCount(n: unknown): n is number {
  return Number.isSafeInteger(n) && (n as number) > 0;
}

export class Progress {
  /** The best time on each level, in seconds, by its name, on the helicopter as it flies now. */
  readonly best = new Map<string, number>();
  /**
   * The best times from before it flew so, by the same names. They were flown on a quicker machine, so held up as the
   * best they could not be beaten; and they are the player's, so they are not thrown away.
   */
  readonly earlier = new Map<string, number>();
  /** The flight the best times were flown on: this one, unless the save is a later game's, whose number is kept. */
  private handling = HANDLING;
  /**
   * The structures collected, by name, in the order they were. Public so that the game's rules can read it; it is
   * added to only through `collect`, which keeps it free of names that are not names and of any twice.
   */
  readonly collected: string[] = [];
  /** The packages found, by name, in the order they were: public to be read, and added to only through `find`. */
  readonly found: string[] = [];
  /** The fewest buckets each fire has been put out with, by its name; added to only through `poured`. */
  readonly buckets = new Map<string, number>();
  /** The levels flown without a knock, by name, in the order they were; added to only through `flownClean`. */
  readonly clean: string[] = [];
  /** How the player would have the picture drawn: chosen for them until they say. It is no part of what they have done. */
  picture: Picture = 'auto';
  /** And how loud the game is, the same. */
  sound: SoundLevel = FIRST_LEVEL;
  /** Why the save in the store could not be read, if it could not; null if it was read, or there was none. */
  readonly refused: string | null = null;

  /** Loaded from the store; loading alone never writes. */
  constructor(private readonly saves: SaveStore = memoryStore()) {
    const json = saves.load();
    if (json !== null) this.refused = this.read(json);
  }

  /** Whether the player has done nothing yet, now or on an earlier flight: one who has to be shown where to begin. */
  get fresh(): boolean {
    return this.best.size + this.earlier.size + this.collected.length + this.found.length === 0;
  }

  /** The level `id` done in `seconds`, kept if it is the best time on it yet; whether it was. */
  record(id: string, seconds: number): boolean {
    if (!NAME.test(id)) throw new Error(`"${id}" is not a level's name`);
    if (!isTime(seconds)) throw new Error(`${String(seconds)} is not a time`);
    const was = this.best.get(id);
    if (was !== undefined && was <= seconds) return false;
    this.best.set(id, seconds);
    return true;
  }

  /** The structure `id` collected; whether it was new. */
  collect(id: string): boolean {
    if (!NAME.test(id)) throw new Error(`"${id}" is not a structure's name`);
    if (this.collected.includes(id)) return false;
    this.collected.push(id);
    return true;
  }

  /** The package `id` found; whether it was new. */
  find(id: string): boolean {
    if (!NAME.test(id)) throw new Error(`"${id}" is not a package's name`);
    if (this.found.includes(id)) return false;
    this.found.push(id);
    return true;
  }

  /** The fire `id` put out with `n` buckets, kept if it is the fewest yet; whether it was. */
  poured(id: string, n: number): boolean {
    if (!NAME.test(id)) throw new Error(`"${id}" is not a level's name`);
    if (!isCount(n)) throw new Error(`${String(n)} is not a number of buckets`);
    if ((this.buckets.get(id) ?? Infinity) <= n) return false;
    this.buckets.set(id, n);
    return true;
  }

  /** The level `id` flown without a knock; whether it was the first time. */
  flownClean(id: string): boolean {
    if (!NAME.test(id)) throw new Error(`"${id}" is not a level's name`);
    if (this.clean.includes(id)) return false;
    this.clean.push(id);
    return true;
  }

  /** The save as it is written. */
  toJSON(): SaveShape {
    return {
      handling: this.handling,
      best: Object.fromEntries(this.best),
      earlier: Object.fromEntries(this.earlier),
      collected: [...this.collected],
      found: [...this.found],
      buckets: Object.fromEntries(this.buckets),
      clean: [...this.clean],
      picture: this.picture,
      sound: this.sound,
    };
  }

  /** The save written to its store. */
  persist(): void {
    this.saves.store(JSON.stringify(this.toJSON()));
  }

  /** The save in `json` taken in, what can be read of it; why it could not be read at all, or null. */
  private read(json: string): string | null {
    let raw: unknown;
    try {
      raw = JSON.parse(json);
    } catch {
      return 'it is not JSON';
    }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return 'it is not a table';
    const { handling, best, earlier, collected, found, buckets, clean, picture, sound } = raw as Record<
      string,
      unknown
    >;
    this.picture = PICTURES.find((p) => p === picture) ?? 'auto';
    this.sound = SOUND_LEVELS.find((l) => l === sound) ?? FIRST_LEVEL;
    this.readNames(collected, this.collected);
    this.readNames(found, this.found);
    this.readNames(clean, this.clean);
    this.readTable(buckets, this.buckets, isCount);
    this.readTable(earlier, this.earlier, isTime);
    // a save from before there were times, the template's own, has none, and is a fresh start and not a broken save
    if (best === undefined) return null;
    if (typeof best !== 'object' || best === null || Array.isArray(best)) return 'its best times are not a table';
    // times flown on an earlier flight, which a save that does not say is, are set aside
    const flown = Number.isSafeInteger(handling) ? (handling as number) : 1;
    this.handling = Math.max(HANDLING, flown);
    this.readTable(best, flown < HANDLING ? this.earlier : this.best, isTime);
    return null;
  }

  /**
   * The numbers in a table in a save, the times or the buckets, by the levels' names, what can be read of them: a field that is not a table is
   * dropped, and in a table each number that is not one of them, each name that is not one, and each past the limit.
   */
  private readTable(field: unknown, into: Map<string, number>, is: (n: unknown) => n is number): void {
    if (typeof field !== 'object' || field === null || Array.isArray(field)) return;
    // read as its own entries, so a name like `__proto__` is a name like any other, and is not a level's
    for (const [id, n] of Object.entries(field)) {
      if (into.size >= SAVE.kept) break;
      if (NAME.test(id) && is(n)) into.set(id, n);
    }
  }

  /**
   * The names kept in a list in a save (the structures collected, the packages found), what can be read of them: a field
   * that is not a list is dropped, and in a list each entry that is not a name, and each repeat, and each past the
   * limit. A name the game does not have is kept, as a later game's save would bring one.
   */
  private readNames(field: unknown, into: string[]): void {
    if (!Array.isArray(field)) return;
    for (const id of field as unknown[]) {
      if (into.length >= SAVE.kept) break;
      if (typeof id === 'string' && NAME.test(id) && !into.includes(id)) into.push(id);
    }
  }
}
