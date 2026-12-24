/**
 * What is worked out beside the page while it boots, each job on a thread of its own, so that a second of painting does not stand in the way of
 * another second of building. The thread runs the very script the page does, which the browser has already, so that nothing more is fetched for it; the page's
 * says at its end which of the two it is. Where there is no such thread, or it breaks, the job is done on the page: later, and the same.
 */
export type Jobs = Record<string, () => unknown>;
type Done<J extends Jobs, K extends keyof J> = Awaited<ReturnType<J[K]>>;
/** What a thread says back: what it made, or why it could not. */
type Said = { made: unknown } | { failed: string };

/** What a thread says first of all: that it is there, and at its job. */
export const BEGUN = 'begun';

/**
 * How long a thread has to begin, and to answer once it has, in milliseconds, before it is taken for lost: the page waits for what it makes, and one that
 * the browser ended without a word would keep it waiting for good. The longest job is a second's work, and several times that on a slow machine.
 */
const PATIENCE = { begin: 3000, answer: 15_000 } as const;

/** Everything in `value` that can be handed to another thread, and not copied for it, each once. */
export function moved(value: unknown, into: Transferable[] = []): Transferable[] {
  if (value === null || typeof value !== 'object') return into;
  const whole = ArrayBuffer.isView(value) ? value.buffer : value;
  if (whole instanceof ArrayBuffer || (typeof ImageBitmap !== 'undefined' && whole instanceof ImageBitmap)) {
    if (!into.includes(whole)) into.push(whole);
  } else for (const part of Object.values(value)) moved(part, into);
  return into;
}

const failed = (err: unknown): Said => ({ failed: err instanceof Error ? err.message : String(err) });

/** The thread's own half of it: the job called `name` done, and what is to be said back. */
export async function answering<J extends Jobs>(jobs: J, name: keyof J): Promise<Said> {
  try {
    return { made: await jobs[name]() };
  } catch (err) {
    return failed(err);
  }
}

/** This thread's whole life, when it is not the page: the one job it is asked for. */
export function standAside(jobs: Jobs): void {
  self.onmessage = async ({ data }: MessageEvent<string>) => {
    try {
      // a thread's first canvas comes to it from the page, as its script does, so it is got while the page stands idle for it
      new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })?.getImageData(0, 0, 1, 1);
      self.postMessage(BEGUN);
      const said = await answering(jobs, data);
      (self as unknown as Worker).postMessage(said, moved(said));
    } catch (err) {
      // what is thrown here is told to nobody by itself, and the page would wait for it
      self.postMessage(failed(err));
    }
  };
}

/**
 * The job called `name` done on a thread that runs `script`, or on this one where it cannot be: what it `made`, and when it had `begun`. The page
 * has to stand idle until then, some thirtieth of a second, for a thread's script comes to it through the page's own.
 */
export function workedAside<J extends Jobs, K extends keyof J & string>(
  script: string,
  jobs: J,
  name: K,
  Thread: typeof Worker = globalThis.Worker,
): { begun: Promise<void>; made: Promise<Done<J, K>> } {
  let begin = () => {};
  const begun = new Promise<void>((resolve) => (begin = resolve));
  const said = new Promise<Said>((resolve) => {
    let thread: Worker | undefined;
    const end = (what: Said) => {
      clearTimeout(lost);
      thread?.terminate();
      begin();
      resolve(what);
    };
    let lost = setTimeout(end, PATIENCE.begin, { failed: 'it never began' });
    try {
      thread = new Thread(script, { type: 'module' });
      thread.onmessage = ({ data }: MessageEvent<Said | typeof BEGUN>) => {
        if (data !== BEGUN) return end(data);
        clearTimeout(lost);
        lost = setTimeout(end, PATIENCE.answer, { failed: 'it never answered' });
        begin();
      };
      thread.onmessageerror = () => end({ failed: 'what it made could not be read' });
      thread.onerror = (e) => {
        e.preventDefault();
        end({ failed: e.message });
      };
      thread.postMessage(name);
    } catch (err) {
      end(failed(err));
    }
  });
  const made = said.then((what) => {
    if ('made' in what) return what.made as Done<J, K>;
    console.warn(`Beside the page, ${name} could not be done (${what.failed}), and is done on it.`);
    return jobs[name]() as Done<J, K>;
  });
  return { begun, made };
}
