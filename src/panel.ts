/**
 * The panel, over the island dimmed: a row for each level with its name, the best time on it, the medal that has, a ribbon if it has been flown clean and where it starts, and
 * on each row a button, "Show the way", which points the HUD's arrow at the start, or "Abandon" on the row of the
 * level going, and beside it "Fly from its start", which puts the helicopter there. Esc or the HUD's corner button brings it up mid-flight and Esc or its cross puts it away; the game is
 * held behind it. Under the levels is a list of the structures, each ticked once it is collected, with how many of them,
 * and under that the hidden packages: how many are found, and a dot for each, filled gold as it is.
 * Over the levels is how the picture is to be drawn, for a player who would not have it chosen for them, and how loud the game is.
 * It is built once, from the levels, the pads, the structures and the packages, and written only when it is shown. It asks the page
 * to show the way, to abandon or to close. Without it a player would have nowhere to find what there is to fly, nor a
 * way to give a level up.
 */
import type { LevelRow } from './debug';
import { CLEAN, MEDAL_ICON, MEDAL_NAMES, RIBBON_ICON, clock, startWords, type PadWords } from './hud';
import type { LevelKind, Step } from './mission';
import { PICTURES, type Picture } from './quality';
import { SOUND_LEVELS, type SoundLevel } from './sound-level';

/** What the panel's buttons do, which is the page's to say: show the way to a level, by its name; fly one from its start; abandon; or close the panel and carry on. */
export interface PanelActions {
  guide: (id: string) => void;
  fly: (id: string) => void;
  abandon: () => void;
  close: () => void;
  /** The picture to be drawn so from now on; and how it is then, to be told. */
  picture: (picture: Picture) => PictureNow;
  /** The game as loud as this from now on. */
  sound: (level: SoundLevel) => void;
}

/** How the picture is drawn: as the player chose, and how many steps down from the best there is, of how many. */
export interface PictureNow {
  chosen: Picture;
  down: number;
  of: number;
}

const PICTURE_NAMES: Record<Picture, string> = {
  auto: 'Automatic',
  sharp: 'Sharpest',
  balanced: 'Balanced',
  smooth: 'Smoothest flying',
};

const SOUND_NAMES: Record<SoundLevel, string> = { off: 'Off', quiet: 'Quiet', medium: 'Medium', loud: 'Loud' };

/** What is said under the choice of picture: what it does, and for the one that chooses by itself, what it has come to. */
export function pictureWords({ chosen, down, of }: Readonly<PictureNow>): string {
  switch (chosen) {
    case 'auto':
      return down === 0
        ? 'As sharp as it goes, unless flying gets slow'
        : `Turned down ${down} of ${of} ${of === 1 ? 'step' : 'steps'}, to keep flying smooth`;
    case 'sharp':
      return 'Always. It may be slow, and uses more battery';
    case 'balanced':
      return 'Always. Less sharp, and easier to draw';
    case 'smooth':
      return 'Always. The plainest, and the easiest to draw';
  }
}

/**
 * The subtitle: how many levels are done, and the two ways a level is found; or, for a player back with `earlier` times
 * from before the helicopter flew as it does and none since, why there are none, or it would look like a save lost.
 */
export function panelSubtitle(rows: readonly { best: number | null }[], earlier = 0): string {
  const done = rows.filter((row) => row.best !== null).length;
  if (done === 0 && earlier > 0)
    return `${done} of ${rows.length} done · it flies differently now, so best times start afresh`;
  return `${done} of ${rows.length} done · land on a crate or fly a start, anywhere`;
}

/**
 * The label a kind of level wears on its row, or null for one that wears none: a rescue, "Rescue", and a fire, "Fire",
 * since their names ("Wood rescue", "Fire by the west lake") say where and not always what, and their starts are a
 * person and a fire and not a pad.
 */
export function kindLabel(kind: LevelKind): string | null {
  return kind === 'rescue' ? 'Rescue' : kind === 'fire' ? 'Fire' : null;
}

/**
 * The icon beside a kind's label, drawn as the HUD's button is: strokes and fills in the text's own colour. A rescue's is
 * a figure with one arm up and a fire's a flame; the kinds with no label have none.
 */
const ICONS: Partial<Record<LevelKind, string>> = {
  rescue:
    '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="5" r="2.2" /><path d="M9 8.2v5.3M9 13.5l-2.6 4.5M9 13.5l2.6 4.5M9 10.2L5.8 12.6M9 10.2l3.4-5.4" /></svg>',
  fire: '<svg viewBox="0 0 20 20" aria-hidden="true"><path class="flame" d="M10 1.8c.6 3-1.8 4.4-3.2 6.4C5.5 10 5.2 11.6 5.8 13.2c.6 1.6 2 2.7 4.2 2.9 2.6.2 4.6-1.5 4.6-4.1 0-1.5-.6-2.5-1.3-3.5.1 1-.4 1.8-1.1 2.2.3-2.6-.1-6.2-2.2-8.9z" /></svg>',
};
export function kindIcon(kind: LevelKind): string {
  return ICONS[kind] ?? '';
}

/** The structures section as words: its heading, how many are collected, and each by name without "the" with whether it is. */
export interface StructureRows {
  heading: string;
  count: string;
  items: { name: string; got: boolean }[];
}

/**
 * What the structures section says: each of `all`, in the game's order, by its name without the "the" it is spoken with,
 * got if its id is in `collected`; and the count of those the game has, so a name a later game's save brought is not one.
 */
export function structureRows(
  all: readonly { id: string; name: string }[],
  collected: readonly string[],
): StructureRows {
  const items = all.map(({ id, name }) => ({ name: name.replace(/^the /, ''), got: collected.includes(id) }));
  return { heading: 'Structures', count: `${items.filter((i) => i.got).length} of ${items.length}`, items };
}

/** The packages line as words: its heading, how many are found, the line whole, and a dot for each, true once found. */
export interface PackageRows {
  heading: string;
  count: string;
  line: string;
  dots: boolean[];
}

/**
 * What the packages line says: a dot for each of `all`, in the game's order, true if its id is in `found`; and the count
 * of those the game has, so a name a later game's save brought, or one named twice, is not one.
 */
export function packageRows(all: readonly { id: string }[], found: readonly string[]): PackageRows {
  const dots = all.map(({ id }) => found.includes(id));
  const count = `${dots.filter(Boolean).length} of ${dots.length}`;
  return { heading: 'Packages', count, line: `Packages · ${count}`, dots };
}

export class Panel {
  private readonly root: HTMLElement;
  private readonly rows: HTMLElement[] = [];
  private readonly sub: HTMLElement;
  private readonly structureCount: HTMLElement;
  private readonly structureItems: HTMLElement[] = [];
  private readonly packs: HTMLElement;
  private readonly packCount: HTMLElement;
  private readonly packDots: HTMLElement[] = [];
  private readonly close: HTMLButtonElement;
  private readonly picture: HTMLSelectElement;
  private readonly pictureNow: HTMLElement;
  private readonly sound: HTMLSelectElement;
  /** The levels by their names, in the order of the rows, so a button says which it is for. */
  private readonly ids: string[];
  private open = false;
  /** The level going, as the panel was last shown it, so a button says which it does. */
  private going: string | null = null;

  constructor(
    levels: readonly { id: string; name: string; kind: LevelKind; steps: readonly Step[] }[],
    pads: readonly PadWords[],
    private readonly structures: readonly { id: string; name: string }[],
    private readonly packages: readonly { id: string }[],
    private readonly actions: PanelActions,
  ) {
    this.ids = levels.map((level) => level.id);
    this.root = document.createElement('div');
    this.root.id = 'panel';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="sheet" role="dialog" aria-label="Levels">
        <button type="button" class="close" aria-label="Back to the flight" title="Back to the flight (Esc)">✕</button>
        <h1>Chop<b>drop</b></h1>
        <div class="sub"></div>
        <div class="setting"><label for="picture">Picture</label><select id="picture" aria-describedby="pictureNow">${PICTURES.map((p) => `<option value="${p}">${PICTURE_NAMES[p]}</option>`).join('')}</select><span id="pictureNow"></span></div>
        <div class="setting"><label for="sound">Sound</label><select id="sound" aria-describedby="soundKey">${SOUND_LEVELS.map((l) => `<option value="${l}">${SOUND_NAMES[l]}</option>`).join('')}</select><span id="soundKey">M turns it off and on</span></div>
        <div class="rows"></div>
        <div class="structures"><h3>Structures<span class="n"></span></h3><div class="list"></div></div>
        <div class="packs"><h3>Packages<span class="n"></span></h3><div class="dots"></div></div>
      </div>`;
    document.body.append(this.root);
    const list = this.root.querySelector('.rows')!;
    levels.forEach((level, k) => {
      const row = document.createElement('div');
      row.className = 'row';
      const kind = kindLabel(level.kind);
      if (kind) row.classList.add(level.kind);
      row.innerHTML = `<div class="name"><span class="label"></span>${kind ? `<span class="kind">${kindIcon(level.kind)}${kind}</span>` : ''}<span class="best" hidden></span><span class="medal" hidden>${MEDAL_ICON}<span class="what"></span></span><span class="clean" title="${CLEAN}" hidden>${RIBBON_ICON}Clean</span><span class="now" hidden>· going</span></div><div class="where"></div><div class="does"><button type="button" class="way"></button><button type="button" class="fly"></button></div>`;
      row.querySelector('.label')!.textContent = level.name;
      row.querySelector('.where')!.textContent = startWords(level, pads);
      row.querySelector('.way')!.addEventListener('click', () => this.press(k));
      row.querySelector('.fly')!.addEventListener('click', () => actions.fly(this.ids[k]));
      list.append(row);
      this.rows.push(row);
    });
    const things = this.root.querySelector('.structures .list')!;
    for (const { name } of structureRows(structures, []).items) {
      const item = document.createElement('div');
      item.className = 'item';
      item.innerHTML = `<span class="mark"></span><span class="what"></span>`;
      item.querySelector('.what')!.textContent = name;
      things.append(item);
      this.structureItems.push(item);
    }
    const dots = this.root.querySelector('.packs .dots')!;
    for (let k = 0; k < packages.length; k++) {
      const dot = document.createElement('span');
      dot.className = 'd';
      dots.append(dot);
      this.packDots.push(dot);
    }
    this.packs = this.root.querySelector('.packs')!;
    this.packCount = this.root.querySelector('.packs .n')!;
    this.structureCount = this.root.querySelector('.structures .n')!;
    this.sub = this.root.querySelector('.sub')!;
    this.picture = this.root.querySelector('#picture')!;
    this.sound = this.root.querySelector('#sound')!;
    this.pictureNow = this.root.querySelector('#pictureNow')!;
    this.picture.addEventListener('change', () => this.tellPicture(actions.picture(this.picture.value as Picture)));
    this.sound.addEventListener('change', () => actions.sound(this.sound.value as SoundLevel));
    // their keys are their own, or Space and the arrows, which fly, would not work them; but Esc is the panel's still
    for (const choice of [this.picture, this.sound])
      choice.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') e.stopPropagation();
      });
    this.close = this.root.querySelector('.close')!;
    this.close.addEventListener('click', () => actions.close());
    addEventListener('keydown', (e) => {
      // a key the HUD has already acted on is its own
      if (e.defaultPrevented || !this.open) return;
      if (e.key !== 'Escape') return;
      e.preventDefault();
      actions.close();
    });
  }

  /** Whether it is up: the game is held behind it. */
  get shown(): boolean {
    return this.open;
  }

  /**
   * Up over the island, with each level as `rows` say, and the one named `going` marked, with a button to abandon it
   * in place of the one that shows the way and one to start it again; the structures ticked that `collected` names; and the packages' dots filled
   * for those `found` names, written afresh each time, with how the `picture` is drawn, how loud the `sound` is and how many times an `earlier` flight left. The first row's button has
   * the focus, so Tab and Enter work.
   */
  show(
    rows: readonly LevelRow[],
    going: string | null,
    picture: Readonly<PictureNow>,
    sound: SoundLevel,
    collected: readonly string[] = [],
    found: readonly string[] = [],
    earlier = 0,
  ): void {
    rows.forEach((row, k) => {
      const el = this.rows[k];
      const best = el.querySelector<HTMLElement>('.best')!;
      best.hidden = row.best === null;
      best.textContent = row.best === null ? '' : clock(row.best);
      const medal = el.querySelector<HTMLElement>('.medal')!;
      medal.hidden = row.medal === null;
      if (row.medal) {
        medal.dataset.medal = row.medal;
        medal.querySelector('.what')!.textContent = MEDAL_NAMES[row.medal];
      }
      el.querySelector<HTMLElement>('.clean')!.hidden = !row.clean;
      const now = row.id === going;
      el.classList.toggle('going', now);
      el.querySelector<HTMLElement>('.now')!.hidden = !now;
      el.querySelector('.way')!.textContent = now ? 'Abandon' : 'Show the way';
      el.querySelector('.fly')!.textContent = now ? 'Start again' : 'Fly from its start';
    });
    this.sub.textContent = panelSubtitle(rows, earlier);
    const words = structureRows(this.structures, collected);
    this.structureCount.textContent = words.count;
    words.items.forEach(({ got }, k) => {
      const item = this.structureItems[k];
      item.classList.toggle('got', got);
      item.querySelector('.mark')!.textContent = got ? '✓' : '';
    });
    const packs = packageRows(this.packages, found);
    this.packCount.textContent = packs.count;
    this.packs.setAttribute('aria-label', packs.line);
    packs.dots.forEach((got, k) => this.packDots[k].classList.toggle('got', got));
    this.tellPicture(picture);
    this.tellSound(sound);
    this.going = going;
    this.root.hidden = false;
    // from its top, where the cross is, which a phone has no key in place of: left scrolled down, it came up with no way out to be seen
    this.root.querySelector('.sheet')!.scrollTop = 0;
    this.open = true;
    this.rows[0].querySelector('button')!.focus({ preventScroll: true });
  }

  private tellPicture(now: Readonly<PictureNow>): void {
    this.picture.value = now.chosen;
    this.pictureNow.textContent = pictureWords(now);
  }

  /** How loud it is now, which a key may have changed while the panel is up. */
  tellSound(level: SoundLevel): void {
    this.sound.value = level;
  }

  /** Put away. */
  hide(): void {
    this.root.hidden = true;
    this.open = false;
  }

  /** The first button on row `k` pressed: abandon, if the level on it is going, and otherwise show the way to it. */
  private press(k: number): void {
    const id = this.ids[k];
    if (id === this.going) this.actions.abandon();
    else this.actions.guide(id);
  }
}
