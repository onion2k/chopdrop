/** What is worked out beside the page: that it comes back as it was made, and is made on the page where there is no other thread to be had. */
import { describe, expect, it, vi } from 'vitest';
import { BEGUN, answering, moved, standAside, workedAside, type Jobs } from '../src/aside';

/** A thread that is none: what it is asked it answers by `answer`, a turn later. */
class Stood {
  static made: Stood[] = [];
  static begins = true;
  static answer: (name: unknown) => unknown = () => undefined;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { preventDefault(): void }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  over = false;
  constructor(
    readonly script: string,
    readonly options: unknown,
  ) {
    Stood.made.push(this);
  }
  postMessage(name: unknown) {
    void Promise.resolve().then(async () => {
      if (Stood.begins) this.onmessage?.({ data: BEGUN });
      const said = await Stood.answer(name);
      if (said === 'broken') this.onerror?.({ preventDefault() {} });
      else if (said === 'unreadable') this.onmessageerror?.();
      else this.onmessage?.({ data: said });
    });
  }
  terminate() {
    this.over = true;
  }
}
const Thread = Stood as unknown as typeof Worker;
/** What comes of it, however it is come by. */
const made: <J extends Jobs, K extends keyof J & string>(
  ...told: Parameters<typeof workedAside<J, K>>
) => ReturnType<typeof workedAside<J, K>>['made'] = (...told) => workedAside(...told).made;

describe('what is worked out beside the page', () => {
  const jobs = { twice: () => ({ of: new Float32Array([1, 2]) }), bad: () => Promise.reject(new Error('no canvas')) };

  it('is done by the same script, each job on a thread that is ended when it has answered', async () => {
    Stood.made = [];
    Stood.answer = (name) => answering(jobs, name as 'twice');
    const here = vi.fn();
    const got = await made('/main.js', { twice: () => (here(), jobs.twice()) }, 'twice', Thread);
    expect(Array.from(got.of)).toEqual([1, 2]);
    expect(here).not.toHaveBeenCalled();
    expect(Stood.made).toHaveLength(1);
    expect(Stood.made[0]).toMatchObject({ script: '/main.js', options: { type: 'module' }, over: true });
  });

  it('is done on the page where the thread breaks, or the job fails on it, or there are none', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    Stood.answer = () => 'broken';
    expect(Array.from((await made('/main.js', jobs, 'twice', Thread)).of)).toEqual([1, 2]);
    // and is told of, or nobody would know that it was never done aside
    expect(warned.mock.calls.flat().join(' ')).toContain('twice');
    // what fails there and not here is a thread with less to it, as one with no canvas
    Stood.answer = () => answering(jobs, 'bad');
    expect(await made('/main.js', { bad: () => 'done here' }, 'bad', Thread)).toBe('done here');
    expect(await made('/main.js', { a: () => 1 }, 'a', undefined as unknown as typeof Worker)).toBe(1);
    const none = class {
      constructor() {
        throw new Error('not allowed');
      }
    } as unknown as typeof Worker;
    expect(await made('/main.js', { a: () => 2 }, 'a', none)).toBe(2);
  });

  it('is said to have begun once the thread is at it, or cannot be, since a page that is busy holds up a thread that is not', async () => {
    let answer = (_: unknown) => {};
    Stood.answer = () => new Promise((resolve) => (answer = resolve));
    const { begun, made } = workedAside('/main.js', jobs, 'twice', Thread);
    await begun;
    answer(await answering(jobs, 'twice'));
    expect(Array.from((await made).of)).toEqual([1, 2]);
    // one that never begins is not waited for after it is known to have broken
    Stood.begins = false;
    Stood.answer = () => 'broken';
    await workedAside('/main.js', jobs, 'twice', Thread).begun;
    // nor is one that says nothing at all
    vi.useFakeTimers();
    Stood.answer = () => new Promise(() => {});
    const lost = workedAside('/main.js', jobs, 'twice', Thread);
    await vi.advanceTimersByTimeAsync(5000);
    await lost.begun;
    expect(Array.from((await lost.made).of)).toEqual([1, 2]);
    vi.useRealTimers();
    Stood.begins = true;
  });

  it('is done on the page where a thread begins and is never heard of again, or what it made cannot be read', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers();
    Stood.answer = () => new Promise(() => {});
    const lost = workedAside('/main.js', jobs, 'twice', Thread);
    const [thread] = Stood.made.slice(-1);
    await vi.advanceTimersByTimeAsync(5000);
    // it has begun, and may be slow: it is not given up for that
    expect(thread.over).toBe(false);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(thread.over).toBe(true);
    expect(Array.from((await lost.made).of)).toEqual([1, 2]);
    vi.useRealTimers();
    Stood.answer = () => 'unreadable';
    expect(Array.from((await made('/main.js', jobs, 'twice', Thread)).of)).toEqual([1, 2]);
    expect(warned).toHaveBeenCalledTimes(2);
  });

  it('says so when what it made cannot be handed over, as where there is no room for it, and does not go silent', async () => {
    const said: unknown[] = [];
    const thread = {
      onmessage: null as ((e: { data: string }) => Promise<void>) | null,
      postMessage: (what: unknown) => {
        if (typeof what === 'object' && what !== null && 'made' in what) throw new Error('out of memory');
        said.push(what);
      },
    };
    vi.stubGlobal('self', thread);
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext = () => null;
      },
    );
    standAside(jobs);
    await thread.onmessage!({ data: 'twice' });
    // nor when it has no canvas to begin with
    vi.stubGlobal('OffscreenCanvas', undefined);
    await thread.onmessage!({ data: 'twice' });
    vi.unstubAllGlobals();
    expect(said).toEqual([
      BEGUN,
      { failed: 'out of memory' },
      { failed: expect.stringContaining('OffscreenCanvas') as string },
    ]);
  });

  it('fails as it would have on the page, when it fails there too', async () => {
    Stood.answer = () => answering(jobs, 'bad');
    await expect(made('/main.js', jobs, 'bad', Thread)).rejects.toThrow('no canvas');
  });

  it('is handed over and not copied, each thing once, however deep it lies', () => {
    const [a, b] = [new Float32Array(4), new Uint8ClampedArray(8)];
    const half = new Uint8Array(a.buffer, 4, 4);
    expect(moved({ a, deep: [{ b }, null, 'word', 3, undefined], half })).toEqual([a.buffer, b.buffer]);
  });
});
