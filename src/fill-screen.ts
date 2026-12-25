/**
 * The game filling a phone's screen, without the browser's bars, which take room that a small screen has none of to spare and lie where the thumbs go. A browser lets a page
 * have the screen only when a finger asks for it, so there is a button for it in the corner while the game is flown by touch. An iPhone's lets no page
 * have it at all, and there the button tells how to put the game on the home screen, from where it is opened with no bars.
 */

/** What of the browser the way goes by: whether it lets a page have the screen, whether the game was opened from the home screen, and whether it is Apple's. */
export interface Browser {
  allowed: boolean;
  installed: boolean;
  apple: boolean;
}

/** How the screen can be filled: asked for, by adding the game to the home screen, or not at all, or not any more than it is. */
export type Way = 'ask' | 'add' | 'none';

export function wayToFill({ allowed, installed, apple }: Readonly<Browser>): Way {
  if (installed) return 'none';
  if (allowed) return 'ask';
  return apple ? 'add' : 'none';
}

/** The browser this is open in. It is asked once, before the screen is filled, or a page filling it would be taken for one opened from the home screen. */
function thisBrowser(): Browser {
  // only Apple's says this of itself, on a phone or a tablet: whether it was opened from the home screen
  const { standalone } = navigator as { standalone?: boolean };
  return {
    allowed: document.fullscreenEnabled === true,
    installed: standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches,
    apple: standalone !== undefined,
  };
}

/** Arrows out to the corners, and in from them. */
const OUT = 'M7 2H2v5M13 2h5v5M7 18H2v-5M13 18h5v-5';
const IN = 'M2 7h5V2M18 7h-5V2M2 13h5v5M18 13h-5v5';

export class FillScreen {
  private readonly button = document.createElement('button');
  private readonly steps = document.createElement('dialog');

  /** The button put in `parent`, if there is anything for it to do. `reading` is called as the steps come up. */
  constructor(parent: HTMLElement, reading: () => void) {
    const { button, steps } = this;
    const way = wayToFill(thisBrowser());
    if (way === 'none') return;
    button.type = 'button';
    button.className = 'fill-screen';
    button.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path /></svg>';
    parent.append(button);
    this.say();
    document.addEventListener('fullscreenchange', () => this.say());
    button.addEventListener('click', () => {
      // a button left focused would be clicked again by the Space that lifts the helicopter
      button.blur();
      if (way === 'add') {
        reading();
        steps.showModal();
      } else if (document.fullscreenElement) void document.exitFullscreen();
      // refused, there is nothing to say that the bars, still there, do not
      else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    });
    if (way !== 'add') return;
    steps.id = 'steps';
    steps.setAttribute('aria-labelledby', 'stepsTitle');
    steps.innerHTML = `
      <h2 id="stepsTitle">Fill the screen</h2>
      <p>An iPhone does not let a web page do this. From the home screen, the game can:</p>
      <ol>
        <li>Tap <b>Share</b>. It may be behind the browser’s <b>•••</b> button.</li>
        <li>Choose <b>Add to Home Screen</b>.</li>
        <li>Open Chopdrop from there.</li>
      </ol>
      <p>It keeps its own best times there, and starts with none.</p>
      <button type="button">Back to the flight</button>`;
    document.body.append(steps);
    steps.querySelector('button')!.addEventListener('click', () => steps.close());
    // its keys are its own: Esc puts it away, and does not bring up the levels as well
    steps.addEventListener('keydown', (e) => e.stopPropagation());
  }

  /** Whether the steps are up, and the game to be held while they are read. */
  get told(): boolean {
    return this.steps.open;
  }

  private say(): void {
    const { button } = this;
    const full = document.fullscreenElement !== null;
    button.title = full ? 'Leave the full screen' : 'Fill the screen';
    button.setAttribute('aria-label', button.title);
    button.querySelector('path')!.setAttribute('d', full ? IN : OUT);
  }
}
