/**
 * The player's progress: the best time on each level, kept in a store, and which levels are open worked out from it.
 * A save is read as if anyone had written it: what cannot be read is refused by name and play starts fresh, without
 * writing over it until there is something to keep; what can be read is kept, a level's time only ever lowered.
 */
import { describe, expect, it } from 'vitest';
import { HANDLING, KEY, Progress, SAVE, memoryStore } from '../src/progress';

const saved = (best: Record<string, unknown>) => memoryStore(JSON.stringify({ handling: HANDLING, best }));

describe('progress', () => {
  it('is kept under the key given out with the first save', () => {
    expect(KEY).toBe('chopdrop-save-v1');
  });

  it('starts with no times kept and a save nothing refused', () => {
    const p = new Progress(memoryStore());
    expect(p.best.size).toBe(0);
    expect(p.refused).toBeNull();
  });

  it('keeps no notion of which levels are open: every level is open, and nothing is worked out from the times', () => {
    const p = new Progress(memoryStore());
    expect('standing' in p).toBe(false);
    expect('pick' in p).toBe(false);
  });

  it('keeps a level done, says when it is the best yet, and only ever lowers it', () => {
    const p = new Progress(memoryStore());
    expect(p.record('first-delivery', 41.5)).toBe(true);
    expect(p.record('first-delivery', 44)).toBe(false);
    expect(p.best.get('first-delivery')).toBe(41.5);
    expect(p.record('first-delivery', 39.25)).toBe(true);
    expect(p.best.get('first-delivery')).toBe(39.25);
  });

  it('writes what it keeps to its store, and reads it back the same', () => {
    const store = memoryStore();
    const p = new Progress(store);
    p.record('first-delivery', 41.5);
    p.record('over-the-water', 63.75);
    p.persist();
    expect(JSON.parse(store.json!)).toEqual({
      handling: HANDLING,
      best: { 'first-delivery': 41.5, 'over-the-water': 63.75 },
      earlier: {},
      collected: [],
      found: [],
      buckets: {},
      clean: [],
      picture: 'auto',
      sound: 'medium',
    });
    expect([...new Progress(memoryStore(store.json)).best]).toEqual([...p.best]);
  });

  it('never writes on loading, and leaves a save it refused alone until there is something to keep', () => {
    const store = memoryStore('{"best": {"first-delivery": 40}');
    const p = new Progress(store);
    expect(p.refused).toMatch(/not JSON/);
    expect(store.json).toBe('{"best": {"first-delivery": 40}');
    p.record('first-delivery', 45);
    p.persist();
    expect(JSON.parse(store.json!)).toEqual({
      handling: HANDLING,
      best: { 'first-delivery': 45 },
      earlier: {},
      collected: [],
      found: [],
      buckets: {},
      clean: [],
      picture: 'auto',
      sound: 'medium',
    });
  });

  it('refuses by name a save that is not JSON, not a table, or whose times are not a table', () => {
    for (const [json, why] of [
      ['not json', /not JSON/],
      ['[1, 2]', /not a table/],
      ['null', /not a table/],
      ['"best"', /not a table/],
      ['{"best": 41}', /its best times are not a table/],
      ['{"best": [41]}', /its best times are not a table/],
    ] as const) {
      const p = new Progress(memoryStore(json));
      expect(p.refused, json).toMatch(why);
      expect(p.best.size, json).toBe(0);
    }
  });

  it('drops a time that is not a positive number, or a name that is not a level name, and keeps the rest', () => {
    const p = new Progress(
      saved({
        'first-delivery': 40,
        'over-the-water': -3,
        'over-the-range': 'quick',
        'mountain-drop': null,
        'ring-trial': 0,
        'lost-in-the-woods': Infinity,
        'Not A Name': 30,
        '': 30,
        'up-the-valley': 95.5,
      }),
    );
    expect(p.refused).toBeNull();
    expect(Object.fromEntries(p.best)).toEqual({ 'first-delivery': 40, 'up-the-valley': 95.5 });
  });

  it("reaches into nothing with a name that would reach into every table's prototype", () => {
    const p = new Progress(
      memoryStore('{"handling": 2, "best": {"__proto__": {"polluted": 1}, "first-delivery": 40}}'),
    );
    expect(Object.fromEntries(p.best)).toEqual({ 'first-delivery': 40 });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('keeps how loud the player would have the game, on from the start, and takes a loudness it does not know for none', () => {
    const store = memoryStore();
    const p = new Progress(store);
    expect(p.sound).toBe('medium');
    p.sound = 'off';
    expect(p.fresh, 'a choice of sound is nothing flown').toBe(true);
    p.persist();
    expect(new Progress(memoryStore(store.json)).sound).toBe('off');
    for (const odd of ['null', '"deafening"', '0', '{}', '["off"]'])
      expect(new Progress(memoryStore(`{"best": {}, "sound": ${odd}}`)).sound, odd).toBe('medium');
  });

  it('keeps how the player would have the picture, and takes one it does not know for none', () => {
    const store = memoryStore();
    const p = new Progress(store);
    expect(p.picture).toBe('auto');
    p.picture = 'smooth';
    expect(p.fresh, 'a choice of picture is nothing flown').toBe(true);
    p.persist();
    expect(new Progress(memoryStore(store.json)).picture).toBe('smooth');
    for (const odd of ['"finest"', '3', 'null', '["sharp"]'])
      expect(new Progress(memoryStore(`{"best": {}, "picture": ${odd}}`)).picture, odd).toBe('auto');
  });

  it('keeps a level it does not list, as a save written by a later game has, and writes it back', () => {
    const store = saved({ 'first-delivery': 40, 'ring-trial': 52 });
    const p = new Progress(store);
    p.record('over-the-water', 70);
    p.persist();
    expect((JSON.parse(store.json!) as { best: object }).best).toEqual({
      'first-delivery': 40,
      'ring-trial': 52,
      'over-the-water': 70,
    });
  });

  it(`keeps no more than ${SAVE.kept} times from a save, however many it holds`, () => {
    const many: Record<string, number> = {};
    for (let k = 0; k < SAVE.kept * 3; k++) many[`level-${k}`] = 30 + k;
    const p = new Progress(saved(many));
    expect(p.best.size).toBe(SAVE.kept);
    expect(p.best.get('level-0')).toBe(30);
    // and a level the game has is still kept on top of them
    p.record('first-delivery', 40);
    expect(p.best.get('first-delivery')).toBe(40);
  });

  it('refuses to keep a time that is not a positive number, or for a level with no proper name', () => {
    const p = new Progress(memoryStore());
    expect(() => p.record('first-delivery', NaN)).toThrow(/not a time/);
    expect(() => p.record('first-delivery', 0)).toThrow(/not a time/);
    expect(() => p.record('First Delivery', 40)).toThrow(/not a level's name/);
    expect(p.best.size).toBe(0);
  });

  describe('the times flown on an earlier flight', () => {
    const load = (save: object) => new Progress(memoryStore(JSON.stringify(save)));

    it('are set aside, and not kept as the best on this one nor lost, whatever the save says was collected and found', () => {
      const p = load({
        best: { 'first-delivery': 17.4, 'ring-trial': 25.8 },
        collected: ['gorge-bridge'],
        found: ['east-wood'],
      });
      expect(p.refused).toBeNull();
      expect(p.best.size).toBe(0);
      expect(Object.fromEntries(p.earlier)).toEqual({ 'first-delivery': 17.4, 'ring-trial': 25.8 });
      expect([p.collected, p.found]).toEqual([['gorge-bridge'], ['east-wood']]);
      // a slower time is the best yet on this flight
      expect(p.record('first-delivery', 30)).toBe(true);
    });

    it('are written back beside the new ones, and set aside only once', () => {
      const store = memoryStore(JSON.stringify({ best: { 'first-delivery': 17.4 } }));
      const p = new Progress(store);
      p.record('first-delivery', 30);
      p.persist();
      const again = new Progress(memoryStore(store.json));
      expect(Object.fromEntries(again.best)).toEqual({ 'first-delivery': 30 });
      expect(Object.fromEntries(again.earlier)).toEqual({ 'first-delivery': 17.4 });
    });

    it('are read as carefully as the best are, and spoil nothing else if they cannot be', () => {
      const p = load({
        handling: 2,
        best: { 'first-delivery': 30 },
        earlier: { 'ring-trial': -4, 'Not A Name': 3, 'up-the-valley': 38 },
      });
      expect(Object.fromEntries(p.earlier)).toEqual({ 'up-the-valley': 38 });
      for (const earlier of [41, [41], 'none', null]) {
        const q = load({ handling: 2, best: { 'first-delivery': 30 }, earlier });
        expect([q.refused, q.earlier.size, q.best.size]).toEqual([null, 0, 1]);
      }
      const many = Object.fromEntries(Array.from({ length: SAVE.kept * 3 }, (_, k) => [`level-${k}`, 30 + k]));
      expect(load({ best: many }).earlier.size).toBe(SAVE.kept);
    });

    it('are any in a save whose handling is not a number a game could have written', () => {
      for (const handling of [undefined, null, 'two', 1, 0, -2, 1.5, {}])
        expect(load({ handling, best: { 'first-delivery': 17.4 } }).best.size, JSON.stringify(handling)).toBe(0);
    });

    it('are none in a save from a later game, which is played on as it is and keeps its number', () => {
      const store = memoryStore(JSON.stringify({ handling: 7, best: { 'first-delivery': 12 } }));
      const p = new Progress(store);
      expect(p.best.get('first-delivery')).toBe(12);
      p.persist();
      expect((JSON.parse(store.json!) as { handling: number }).handling).toBe(7);
    });
  });

  describe('the structures collected', () => {
    const withCollected = (collected: unknown) => new Progress(memoryStore(JSON.stringify({ best: {}, collected })));

    it('starts with none, and a save from before there were any has none', () => {
      expect(new Progress(memoryStore()).collected).toEqual([]);
      const p = new Progress(memoryStore('{"best":{"first-delivery":40}}'));
      expect(p.collected).toEqual([]);
      expect(p.refused).toBeNull();
    });

    it('keeps one collected, says whether it was new, and keeps them in the order collected', () => {
      const p = new Progress(memoryStore());
      expect(p.collect('shoulder-towers')).toBe(true);
      expect(p.collect('gorge-bridge')).toBe(true);
      expect(p.collect('shoulder-towers')).toBe(false);
      expect(p.collected).toEqual(['shoulder-towers', 'gorge-bridge']);
    });

    it('refuses by name to keep an id that is not a name', () => {
      const p = new Progress(memoryStore());
      expect(() => p.collect('The Bridge')).toThrow(/not a structure's name/);
      expect(p.collected).toEqual([]);
    });

    it('writes them, in order, under the same key, and reads them back', () => {
      const store = memoryStore();
      const p = new Progress(store);
      p.record('first-delivery', 41.5);
      p.collect('west-bridge');
      p.collect('gorge-bridge');
      p.persist();
      expect(JSON.parse(store.json!)).toMatchObject({
        best: { 'first-delivery': 41.5 },
        collected: ['west-bridge', 'gorge-bridge'],
        found: [],
      });
      expect(new Progress(memoryStore(store.json)).collected).toEqual(['west-bridge', 'gorge-bridge']);
      expect(KEY).toBe('chopdrop-save-v1');
    });

    it.each([
      ['a number', 4],
      ['a string', 'gorge-bridge'],
      ['a table', { 'gorge-bridge': true }],
      ['null', null],
    ])('drops a field that is %s, and reads the rest of the save', (_what, field) => {
      const p = new Progress(
        memoryStore(JSON.stringify({ handling: HANDLING, best: { 'first-delivery': 40 }, collected: field })),
      );
      expect(p.refused).toBeNull();
      expect(p.collected).toEqual([]);
      expect(Object.fromEntries(p.best)).toEqual({ 'first-delivery': 40 });
    });

    it('drops an entry that is not a name, and keeps the rest', () => {
      const p = withCollected(['gorge-bridge', 4, null, 'Not A Name', '', 'a--b', ['x'], {}, 'west-bridge']);
      expect(p.collected).toEqual(['gorge-bridge', 'west-bridge']);
    });

    it('drops a duplicate, keeping the first', () => {
      const p = withCollected(['gorge-bridge', 'west-bridge', 'gorge-bridge']);
      expect(p.collected).toEqual(['gorge-bridge', 'west-bridge']);
    });

    it('keeps an id the game does not have, as level names are, and writes it back', () => {
      const store = memoryStore(JSON.stringify({ best: {}, collected: ['from-a-later-game'] }));
      const p = new Progress(store);
      expect(p.collected).toEqual(['from-a-later-game']);
      p.collect('gorge-bridge');
      p.persist();
      expect((JSON.parse(store.json!) as { collected: string[] }).collected).toEqual([
        'from-a-later-game',
        'gorge-bridge',
      ]);
    });

    it(`keeps no more than ${SAVE.kept} from a save, the first of them, however many it holds`, () => {
      const many = Array.from({ length: SAVE.kept * 3 }, (_, k) => `structure-${k}`);
      const p = withCollected(many);
      expect(p.collected).toHaveLength(SAVE.kept);
      expect(p.collected[0]).toBe('structure-0');
      expect(p.collected[SAVE.kept - 1]).toBe(`structure-${SAVE.kept - 1}`);
    });

    it("reaches into nothing with a name that would reach into every table's prototype", () => {
      const p = withCollected(['__proto__', 'constructor', 'gorge-bridge']);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(p.collected).toContain('gorge-bridge');
    });
  });

  describe('the packages found', () => {
    const withFound = (found: unknown) => new Progress(memoryStore(JSON.stringify({ best: {}, collected: [], found })));

    it('starts with none, and a save from before there were any has none', () => {
      expect(new Progress(memoryStore()).found).toEqual([]);
      const p = new Progress(memoryStore('{"best":{"first-delivery":40},"collected":["gorge-bridge"]}'));
      expect(p.found).toEqual([]);
      expect(p.refused).toBeNull();
    });

    it('keeps one found, says whether it was new, and keeps them in the order found', () => {
      const p = new Progress(memoryStore());
      expect(p.find('east-wood')).toBe(true);
      expect(p.find('west-shore-wood')).toBe(true);
      expect(p.find('east-wood')).toBe(false);
      expect(p.found).toEqual(['east-wood', 'west-shore-wood']);
      expect(p.collected).toEqual([]);
    });

    it('refuses by name to keep an id that is not a name', () => {
      const p = new Progress(memoryStore());
      expect(() => p.find('East Wood')).toThrow(/not a package's name/);
      expect(p.found).toEqual([]);
    });

    it('writes them, in order, under the same key, and reads them back', () => {
      const store = memoryStore();
      const p = new Progress(store);
      p.find('east-wood');
      p.find('west-shore-wood');
      p.persist();
      expect((JSON.parse(store.json!) as { found: string[] }).found).toEqual(['east-wood', 'west-shore-wood']);
      expect(new Progress(memoryStore(store.json)).found).toEqual(['east-wood', 'west-shore-wood']);
    });

    it.each([
      ['a number', 4],
      ['a string', 'east-wood'],
      ['a table', { 'east-wood': true }],
      ['null', null],
    ])('drops a field that is %s, and reads the rest of the save', (_what, field) => {
      const p = new Progress(
        memoryStore(
          JSON.stringify({
            handling: HANDLING,
            best: { 'first-delivery': 40 },
            collected: ['gorge-bridge'],
            found: field,
          }),
        ),
      );
      expect(p.refused).toBeNull();
      expect(p.found).toEqual([]);
      expect(p.collected).toEqual(['gorge-bridge']);
      expect(Object.fromEntries(p.best)).toEqual({ 'first-delivery': 40 });
    });

    it('drops an entry that is not a name, and keeps the rest', () => {
      expect(withFound(['east-wood', 4, null, 'Not A Name', '', 'a--b', ['x'], {}, 'west-shore-wood']).found).toEqual([
        'east-wood',
        'west-shore-wood',
      ]);
    });

    it('drops a duplicate, keeping the first', () => {
      expect(withFound(['east-wood', 'west-shore-wood', 'east-wood']).found).toEqual(['east-wood', 'west-shore-wood']);
    });

    it('keeps an id the game does not have, and writes it back', () => {
      const store = memoryStore(JSON.stringify({ best: {}, collected: [], found: ['from-a-later-game'] }));
      const p = new Progress(store);
      expect(p.found).toEqual(['from-a-later-game']);
      p.find('east-wood');
      p.persist();
      expect((JSON.parse(store.json!) as { found: string[] }).found).toEqual(['from-a-later-game', 'east-wood']);
    });

    it(`keeps no more than ${SAVE.kept} from a save, the first of them, however many it holds`, () => {
      const p = withFound(Array.from({ length: SAVE.kept * 3 }, (_, k) => `package-${k}`));
      expect(p.found).toHaveLength(SAVE.kept);
      expect(p.found[0]).toBe('package-0');
      expect(p.found[SAVE.kept - 1]).toBe(`package-${SAVE.kept - 1}`);
    });

    it("reaches into nothing with a name that would reach into every table's prototype", () => {
      const p = withFound(['__proto__', 'constructor', 'east-wood']);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(p.found).toContain('east-wood');
    });
  });
});

describe('the buckets and the clean flights', () => {
  it('keeps the fewest buckets, and each clean flight once, through a save', () => {
    const store = memoryStore();
    const p = new Progress(store);
    expect([p.poured('west-lake-fire', 3), p.poured('west-lake-fire', 3), p.poured('west-lake-fire', 1)]).toEqual([
      true,
      false,
      true,
    ]);
    expect([p.flownClean('ring-trial'), p.flownClean('ring-trial')]).toEqual([true, false]);
    p.persist();
    const again = new Progress(memoryStore(store.json));
    expect(Object.fromEntries(again.buckets)).toEqual({ 'west-lake-fire': 1 });
    expect(again.clean).toEqual(['ring-trial']);
  });

  it('refuses a count that is not one, or a name that is not one', () => {
    const p = new Progress();
    for (const n of [0, -1, 1.5, NaN, Infinity]) expect(() => p.poured('west-lake-fire', n)).toThrow();
    expect(() => p.poured('No', 1)).toThrow();
    expect(() => p.flownClean('No')).toThrow();
  });

  it('drops what a save brings that is not a count or a name, and a field that is not a table or a list', () => {
    const read = (more: object) => new Progress(memoryStore(JSON.stringify({ best: {}, ...more })));
    const p = read({ buckets: { a: 2, b: 0, c: 1.5, d: '3', 'Not One': 1, e: null }, clean: ['a', 'a', 7, 'Not One'] });
    expect(Object.fromEntries(p.buckets)).toEqual({ a: 2 });
    expect(p.clean).toEqual(['a']);
    const none = read({ buckets: [1], clean: { a: 1 } });
    expect([none.refused, none.buckets.size, none.clean.length]).toEqual([null, 0, 0]);
  });
});

describe('a player who has done nothing', () => {
  it('is one with no save, or one that cannot be read, and not one with a time, a structure or a package', () => {
    const fresh = (json: string | null) => new Progress(memoryStore(json)).fresh;
    expect(fresh(null)).toBe(true);
    expect(fresh('{"best": {"first')).toBe(true);
    expect(fresh(JSON.stringify({ handling: HANDLING, best: {} }))).toBe(true);
    expect(fresh(JSON.stringify({ handling: HANDLING, best: { 'ring-trial': 40 } }))).toBe(false);
    // times from before it flew as it does were flown by somebody who knows the way
    expect(fresh(JSON.stringify({ best: { 'ring-trial': 40 } }))).toBe(false);
    expect(fresh(JSON.stringify({ best: {}, collected: ['gorge-bridge'] }))).toBe(false);
    expect(fresh(JSON.stringify({ best: {}, found: ['east-wood'] }))).toBe(false);
  });
});
