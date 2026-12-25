# Chopdrop: working on it

An arcade helicopter game: fly about, pick deliveries up and set them down
where they are wanted. TypeScript, Vite, and WebGPU through
[artshape-render](https://github.com/onion2k/artshape-render), with the
physics from [artshape-physics](https://github.com/onion2k/artshape-physics) and the sound
from [artshape-sound](https://github.com/onion2k/artshape-sound).
The README says what the game is; this file says how it is made, and
[docs/look.md](docs/look.md) how the picture is, which is read before anything
drawn is changed. The house rules in `~/.claude/CLAUDE.md` apply too.

The helicopter is built, and the island it flies over: flown from the
keyboard, by touch or by a gamepad, with a chase camera, over land and sea made at boot
from a recipe, its trees bowing in the rotor's downwash, seven structures
(two bridges and five pairs of towers) that stand solid in every level and
are collected by flying through them, and fourteen levels: five
deliveries, one of them by a crate on a line, two ring trials, a course, three rescues and three fires. The
game opens flying free from home, nothing locked: a level begins where its
first step is done, on a pad with a crate waiting, through a start ring or
the towers, by landing beside a person waiting or holding a hover over one
who waits where nothing can land, to be winched up, by a hover held low over the crate that is hooked, or by arriving within
60 m of a fire with the bucket out, one at a time, and the best
time on each is kept in a save, with the structures collected and the ten
hidden packages found, a radar in the corner pinging faster as one is
neared. Nothing lands on water: over a lake, the sea or a river the
helicopter hangs 1.5 m over the surface. The bucket is put out and taken in
by the player (B, or the badge beside the radar), filled by being let down
into a lake or the sea, and emptied by itself over a fire; the fires burn
in flames and smoke drawn by the renderer's particles, blown by a wind that
gusts and turns once round in six minutes. It is drawn to look like a real
place, gritty and not cartoony, lit by a sun and a moon that go round in twenty
minutes of the game, with lamps by night, under weather that comes and goes, rain
and a storm in a round of twenty-six minutes, and all of it is made by code as the
page loads. The plan the game was first
built by has all landed, and there is no physics. What is being built now,
the handling, the look and the wash made better, is in
`~/.claude/plans/expressive-jumping-waterfall-of-5fc72fa8-7302-45e4-8110-d7c9b8d242c0.md`,
its milestones ticked as they land. The template's stub, a sled
shoving balls into a hole, was taken out in the second commit. The first commit, `eda26d8`, has the
stub and every gate that held it: it is the model to copy from, and
`git show eda26d8:<path>` reads any of it.

## The factory

This repo is a line that turns ideas into a browser game that loads fast,
draws fast and has no bugs, one feature at a time, and it holds those three
properties as numbers. Every change goes down the same line: a spec agreed,
tests written and seen failing, the change built, every gate run, the result
looked at, the report made with evidence, then a commit. The line does not
skip a station, and it stops when a gate is red: a red gate is fixed before
anything else lands, never skipped with `--no-verify` and never made green
by moving its baseline.

The three properties, and what holds each:

- **Bug free.** Every rule that must always hold is in `src/invariants.ts`,
  and the fuzzer hunts for it. Every bug found becomes a test that would
  have caught it and, where it is a rule, an invariant. The same seed gives
  the same game, so every failure can be played again.
- **Loads fast.** Boot time and the gzipped download are measured by
  `npm run perf` in headless Chromium and held to a budget and a baseline.
- **Draws fast.** A frame's cost at the standard view is measured by the
  same gate. A feature that cannot fit the budget gets a rung the game steps
  down to on a slower machine, not a pass.

## Budgets

Numbers, held by gates, on this machine at 1280×800:

| Property                                                                                                                                                              | Budget                       | Held by |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ------- |
| Boot, page start to the frame loop running                                                                                                                            | 3000 ms                      | `perf`  |
| Download, scripts and styles gzipped                                                                                                                                  | 400 kB; baseline to the byte | `perf`  |
| A frame drawn, the least of 24 at the standard view                                                                                                                   | 8 ms                         | `perf`  |
| The same in a 1728×1000 window at 1.5 pixels a point, at noon, by night with the lamps lit, over a fire by night, out over the sea, and over both of those in a storm | 8 ms                         | `perf`  |

A budget is what the game may cost at all; a baseline is what it cost at
the last commit, held both ways, so a step toward a budget is noticed as
much as a step over it. The perf tolerances are the measured wobble of a
headless boot and a GPU frame, and say so in `smoke/judging.ts`. The
download does not wobble, so it is held to the byte: a change that adds to
it writes the perf baseline again and says by how much, and one that
should not have is looked into. The boot held is a warm one. The gate tells
a cold one beside it, in a browser with no shaders compiled, as a player's
first visit is: 2.7 s here, most of the 3 s it may take, and most of that is compiling
shaders. The painting is done on two threads beside the page (`src/aside.ts`)
while it builds the rest, and no shader is compiled that nothing is drawn with, nor
before the first frame one that only a lower rung is (`src/one-look.ts`). Firefox and Safari take up to
half as long again and twice as long, so what the first
frame has to compile is weighed before it is added. The renderer compiles a
thing's shaders when it is first handed one, so a speck of each kind there is
is handed over before the island is built (`firstOfEach`), and the first frame
waits for those and for our own; those of what gives out light come in behind it,
as the boot screen fades, and `window.game.ready` is true once they are. What the
weather is drawn with is last of all, after `ready`, and `state().weather.ready` is true once that is in:
it is compiled before the first frame only where the address asks for weather.

The game itself is held too, played by the autopilot:

| Property                                              | Held to                                            | Held by       |
| ----------------------------------------------------- | -------------------------------------------------- | ------------- |
| Each level flown to its end, game minutes, median 1-4 | `scripts/pace-baseline.json`, each ± 2%, both ways | `pace:check`  |
| Each fire put out, in drops                           | the same file, to the drop; its time is told       | `pace:check`  |
| The same seed played twice is the same game           | seeds 1-14, 5400 frames, hashed every 300          | `determinism` |
| What is kept stays bounded over fifteen game minutes  | ceilings in `scripts/leaks.ts`                     | `leaks:check` |

The autopilot flies the same way every run and, with nothing in the game
drawing on chance yet, on every seed, so the pace does not wobble and is
held close; `pace.ts` says why, and why a fire is held by its drops: its clock
runs for seconds when one drop is enough and minutes when it is not, so a small
change to the flight carried one between 5 s and 161 s. The first commit also held the physics'
frame against reference arithmetic (`bench`, baseline ± 15%), which comes
back with the first body.

## Commands

    npm run dev            the game at http://localhost:5202
    npm run check:quick    formatting, types, lint, unit tests (the pre-commit hook)
    npm run check          all of it: check:quick, test:slow, fuzz, determinism, leaks, pace, then smoke with perf and look
    npm run test:slow      the autopilot's long sweeps, which check:quick runs one case of each, to stay under half a minute
    npm test               unit tests (Vitest, test/)
    npm run fuzz           the game played at random, rules checked; -- --seed N plays one failure again,
                           -- --level ID begins one level at once on every seed
    npm run perf           boot, frame and download held to smoke/perf-baseline.json and the budget;
                           a big window's frames by day, by night and over the sea held to the budget; a cold boot, in a
                           browser with no shaders compiled, and the chase and downwash views' frames told, not held
    npm run smoke          the game in headless Chromium on the real GPU (Playwright, smoke/)
    npm run look           the scenes held to the pictures in smoke/screens, to the pixel
    npm run determinism    seeds flown twice by the autopilot, the same each time
    npm run leaks          an hour flown, watching what is kept (leaks:check, in the check, is fifteen minutes,
                           the least that reaches the last fire)
    npm run pace           game minutes to fly each level to its end (pace:check holds them; -- --update writes them)

A unit test is allowed thirty seconds, and `vitest.config.ts` says why: the
limit is there to catch a test that never ends.

`npm run perf:update`, `npm run look:update` and `npm run pace:check --
--update` write a baseline again. Only
through `/gate-moved`, only for a change meant to move it, and the commit
says why. Look at every picture.

## How the code is laid out

- `src/game.ts` is the game without the picture: the island, the
  helicopter, the trees it has set swaying, the level going if one is, and
  its clock, a step at a time; `begin`, `abandon`, `again` (`flown`, the last level flown, or one named, put back at
  its start with its fire lit and the bucket in and empty), `guide` (the level the
  HUD shows the way to the start of), `home`, and `last`, the level last
  done. It knows nothing of the renderer or the page; what happens in it is
  told through the `GameEvents` handed in. With nothing going,
  `src/starts.ts` says when the helicopter has done a level's first step:
  a full load on a crate's pad, a start ring or opening flown through, a
  landing held beside a person or a hover held over one, or a fire arrived
  at with the bucket out (`FIRE.near`), which a fire put out or given up
  does not begin again until the bucket goes in or the helicopter leaves
  (`Starts.spent`); a pad a
  level ended on starts nothing until the helicopter lifts off.
  `src/water.ts` is the water: `watersOf` says where any water is, a lake,
  the sea or a river, which the helicopter hangs `HOVER_OVER_WATER` over
  and never lands on, by a level (`flownAt`) that goes down a river evenly, as it is drawn, both of them from
  `src/runs.ts`; `openWaterOf` the lakes and the sea alone, which a
  bucket fills in. The tank is the helicopter's and no level's: with the
  bucket out (`game.setBucket`), its bottom under open water for
  `SCOOP.time` fills it. Full, over the flames (`DROP.over` of a burning
  patch) and within `DROP.high` of the ground, it pours for `DROP.pour`,
  putting out every burning patch within `DROP.splash` of the helicopter as
  it flies on; `game.pour` is what is left of it. `src/fire.ts` is a fire's
  patches, unburnt, burning or out: spread on a fixed beat while its level
  is going (`SPREAD`) until a pour puts any of it out (`hit`), after which it
  never grows and its last `EMBERS.left` go out by themselves, one each
  `EMBERS.each` seconds; and lit again at its start
  `FIRE.relight` after its level stops or its last change; the trees
  standing on each patch (`treesOnPatches`, by `PATCH.half`), drawn burnt
  while it burns or is out; the places are `FIRES` in `arena.ts`, each lit
  with `FIRE_LIT` patches, a pass through which puts out most of them.
  `src/mission.ts` is the level going, or none: `begin` starts it with its
  first step done, and its steps are done in order (a parcel picked up, a
  parcel dropped, a ring or an opening flown through, a landing), the
  loading that fills while the helicopter is landed on the pad it is wanted
  on (`onPad`, said once), a ring or a gate passed by one rule, `crossed`,
  the helicopter's middle crossing its opening the way it faces, and the
  clock from the first step; the levels themselves are content, `LEVELS` in
  `arena.ts`, each known by an `id` that is a name.
  `src/load.ts` is a crate on a line: a point with weight, `LOAD.line` under the
  helicopter's hook, swung in steps of its own (`LOAD.step`) so that it is the same at any frame
  rate, stood on the ground, floated on water, knocked off the structures (`loadSolids`, those
  blocks grown by its size) and let through one it is caught on. It is flown and not
  only drawn: its pull (`tugX`, `tugY`, no more than `LOAD.tugMost`) goes to the helicopter each step, across and never down, so a
  height held is held. Loaded (`carry`), the helicopter is slower (`HELICOPTER.loaded`) and cannot land. `game.holdLoad` is the
  one place that hooks and lets go, by the step the level is at: `setdown` going is hooked, and anything else is not. The bucket stays in meanwhile.
  `src/solids.ts` is what the helicopter cannot enter, the structures'
  blocks, kept, and the level's ring tubes, handed to it as the ground is:
  it is pushed out and knocked back. It also says how far a point is from
  the nearest block, for the camera.
- `src/helicopter.ts` is the player's machine: the flight, and the numbers
  and size in `HELICOPTER`, said once. It is handed a ground, an edge and
  the height of what it can stand on at every point, not the island. It flies
  by its tilt: the stick asks for a speed, the speed for a push, the push for a
  tilt, which takes a moment to come, and it is the tilt it has that pushes
  (`fly`). At speed the bank makes the turn, no tighter than `cornering`, and
  the nose goes round with it; at the hover the tail rotor does. S held stops it
  shorter than letting go, and stands `stand` seconds before it backs away. The
  way down is held to what the `cushion` can brake (`climb`), so it touches at
  about `landSpeed`, and sliding, it is rubbed to a stop. Its tilt is taken off it
  near the ground (`tiltShare`), or its skids would go in, and there it is slowed
  outright by what that tilt would have done, and gathers way slowly. A slide
  leaves the nose alone. Flown on at land that rises into its way, with the lift not held down, it looks ahead, climbs
  over it, and eases off for one too steep to climb at that speed (`over`); nothing else moves it from a height held. `thrust`, 0 to 1, is
  how hard the rotor is pulling, which lift-off waits on and the wash is
  multiplied by; `touched`, true for the step its skids meet the ground, with how
  fast down and across, is told as the game's `touched` event. Both are there
  for what is moved, heard or thrown up by it.
- `src/main.ts` is the page. It draws the frame, and turns the game's
  events into words on the screen through `src/hud.ts`: the hint while
  flying free, the way to a start when shown it, the objective, the arrow
  and distance to what is wanted, the loader, the corner button to the
  panel, and the toasts, a level's end or a structure collected, queued and
  each shown for game seconds (`TOAST`), a level's longer, with a button to fly it again, and put away as another
  begins. R does the same. A save with nothing in it (`progress.fresh`) is shown the way to the first level. `src/panel.ts` is the panel (Esc or the
  corner button): every level, its best time and where it starts, "Show the
  way", "Fly from its start" and "Abandon", and the structures ticked as collected, holding the
  game while it is up. `src/scene.ts` draws a crate on the pad of every
  delivery not going, a chequered flag at every start, a gold collar on
  each collected tower and gold rails on each collected bridge, and a blue
  crate on every package not found, the fires' ground glowing or burnt, and
  the bucket on its line while it is in use (`src/bucket.ts`). The HUD's
  corner badges are the radar and the tank. `src/effects.ts` is what the
  page emits into the renderer's particles each frame it draws, by rates in
  game seconds: the flames, the smoke, the rescues' flares, a drop's spray
  and the spray the rotor throws off any water under it, held inside the
  pool's ring by a test, and the rotor's air handed to the renderer as a
  wash. Particles move only when a frame is drawn, so they are emitted in
  `draw`, and `step(n)`, which draws once, emits none. `src/column.ts` is
  the tall column of smoke over each burning fire, the renderer's sprites
  placed from the game's time, which costs the ring nothing and is drawn
  however far off the camera is, so the fires are seen across the island.
  The particles and sprites are hazed by their own distance
  (`particleFog: 'own'`): hazed by what lay behind them, a column against
  open sky was lost to the far end of the haze. The renderer lights neither,
  so both are lit here, by the hour's `air`, and red from under by a fire at
  night.
  A frame that took longer than about a sixtieth of a second is stepped in
  equal parts no longer than that (`stepsIn`, `src/clock.ts`), so `state().frame`
  counts steps and not frames drawn. There is no game logic here.
  `src/input.ts` turns keys, touch or a gamepad into `Controls`, whichever
  was used last, written into one object: the turn and the slide by key are
  eased by `src/keys.ts`, so that a tap is a nudge; a pad is worked out in
  `src/pad.ts` from what the browser lists, looked at once a step by
  `poll`, held behind the panel or not; the stick and the lever are worked
  out in `src/touch.ts`, which has no slide, fed
  fingers as numbers and tested headless, and drawn and fed by the page in
  `src/touch-view.ts`; `src/chase.ts` is the camera
  rig, stepped with the game so the pictures repeat. It is carried along by
  the helicopter's own speed, so that what it eases is the view and not the
  flying: it swings round behind the nose and aims into the turn, falls back
  with the nose down, and with it up falls back and aims lower (`flare`), or the
  tail it takes down was off the bottom of the screen as it stopped, and low and
  slow, with room all round it (`roomRound`), it falls back and aims lower, to show the ground under
  the skids and still what is ahead: it is not raised or brought nearer, which
  put the helicopter's own body over that ground, and it takes a climb slowly
  for one, so a height held by taps does not shake the view. It gives the page the lens as well, leaned by a share of
  the bank and widened at speed (`roll` and `wide`, put on the renderer's
  camera for each frame drawn or measured), and neither of those, nor an aim
  that follows a climb, for a player who has asked for less motion (`calm`).
  It is handed the ground
  so that it stays above it, the crowns (`game.crown`, a `Canopy` from
  `src/canopy.ts`: each crown as it stands, leaned as the sway has it this
  step, spread by its height) so that it is never in a tree,
  looking ahead along its nose, and along the way it is really going, an arc
  in a turn and backward when it backs, to rise in
  time, and the solids, so that a structure between it and the helicopter
  draws it in, and one too near behind tilts its line up or down by the
  least that leaves it room, no further out than it was; and its aim is pulled back wherever the
  helicopter would leave the view (`keepInView`).
- **What is drawn** is all in [docs/look.md](docs/look.md): the light and the sky,
  the land and what grows on it, the water, the helicopter, the made things, how a
  frame is put together out of several, and our lines in the renderer's shaders.
  Four things of it are the game's business. No rule of the game reads any of it.
  Where things stand is the game's, and what is drawn is drawn there: a tree
  within its `TREE_SHAPE`, a structure within its blocks, the helicopter to its
  `HELICOPTER.size`. The light goes by the game's time (`day.ts`, `hourAt`), as all
  that moves in the picture does, and the weather with them (`weather.ts`, `weatherAt`), so the same steps give the same picture. And
  nothing that is only drawn looks solid where a helicopter can fly, nor hides what
  a player has to find.
- `src/stance.ts` is the helicopter as it is drawn from how it is flown: the bob of a hover and the give of its
  skids, which `game.ts`'s `touched` sets going. It and the bucket's swing (`src/props/swing.ts`) are drawn only: the
  camera, the rules and the save go by the helicopter as flown and the bucket straight under it. `state().stance`
  and `state().bucket` (`lean`, `foot`) say how they are drawn, as of the last frame that was.
- `src/quality.ts` is the ladder the picture steps down on a machine that
  cannot keep up, two seconds of slow frames to a rung, four at the most, and
  never back up: first the pixels the scene is drawn with, then what the lamps
  light, the water's finest ripples and half of what grows, then the shadows; and fewer of the drops of rain at each.
  Never the particles, which a fire and a flare are found by. The game does not
  know of it. `?rung=N` holds one. A phone has a ladder of its own, five rungs and finer (`PHONE_RUNGS`, `ladderFor`), and the
  player may hold the picture from the panel, sharpest, balanced or smoothest (`choose`), kept in the save as `picture`.
- `src/sound.ts` is what the game is heard by, and the one door to `artshape-sound`: a short sound for each of the `GameEvents`, or a reason beside it
  for having none (`toldBoth` hands every event to the page and then to it, and the compiler holds it to all of them), and the seven loops, set once a
  frame drawn from what `src/voice.ts` works out: the rotor's five by how it is flown (`voiceOf`), the fires by how near and to which side (`fireHeard`), and
  the rain. The game reads none of it, and its chance is its own. Nothing of it is made before the player's first key or tap (`wake`): then the context, and
  the samples, from the numbers in `src/sounds.ts`, all at once on a thread beside the page (`ASIDE.sounds`), taken in one a frame. It is silent while the game
  is held or the page hidden (`hushed`), and what happens then is not kept for after. How loud it is, `src/sound-level.ts`, is the player's: a row on
  the panel, M, and `sound` in the save. A browser with no sound plays on in silence.
- `src/downwash.ts` is the air under the rotor: `washAt` says how it blows
  at a point, from where the helicopter is, how fast its rotor turns and how
  hard it is pulling (`thrust`).
  `src/sway.ts` is the trees in it, a pool of those moving, sized once, each
  sprung back upright and let go when it is still, taking the wash three
  quarters up each tree (`SWAY.crown`), so a helicopter hovering just over
  a wood bows it; `trees/forest.ts` leans them from their feet by what it says.
  The autopilot flies over `game.canopy`, the crowns upright and bounded by
  the lean they had before the wash grew (`flightLean`), so its way over a
  wood does not move with the trees. Both find the trees near a point through
  `src/tree-grid.ts`, the trees sorted into squares once.
- `src/debug.ts` is `window.game`, the test API: time, the seed, the
  helicopter (`fly`, whose fourth number, left out, is the slide, and
  whose lift of `HOVER_LIFT`, nothing, holds the
  height, as letting go does; `release`; `teleport`, which takes a height above the
  floor, where the skids rest, and not a height above the sea), the ground
  (`groundAt`, and `floorAt`, which on a slope is higher, so a test that
  wants a height above the sea takes the floor from it), what is on the
  island (`content`: the pads, home, the bounds, the ceiling and the
  structures), the level (`state().mission`, `events()`, which takes what
  the game has told, as lines like `started ring-trial`, `through under the
bridge`, `landed 6` and `touched 0.90 0.00`, the skids down, which
  `events` in `smoke/game.ts` leaves out for a test of anything else; `play`, which puts the helicopter at a level's
  start with nothing begun, `begin`, which begins it at once, `abandon`,
  `guide` and `home`; and `state().mission`, `guided`, `last` and `blocked`),
  the levels and the save (`levels`, `save`), what is on the screen
  (`state().screen`, flying or the panel, and `state().toast`), the trees (`treesNear`, each with its height and
  spread as drawn, and `sway`:
  which are moving and how each leans), the
  camera (`look` parks it, `chase` sends it back, and `state().camera` has
  its lens as drawn, the lean and the width), the light (`hour`, which puts
  it at one, and `state().light`: the hour, how dark it is and how many lights
  are lit), the weather (`weather`, which holds one or, with `null`, lets it come and go again, and
  `state().weather`; a test that steps past the first two and a half minutes is in the rain unless it holds `clear`), the picture's rung and size, and whether it has come to rest
  (`state().picture`), how it is being flown
  (`state().input`: keys, touch or pad, the controls read and the lever) and
  measuring. Real fingers come from `fingers` in `smoke/game.ts`, through
  Chromium's touch protocol, several at once. Each thing
  put on the island gains here what a test needs to place it and read it
  back.
- `src/invariants.ts` lists the rules that must always hold;
  `scripts/fuzzer.ts` plays the game at random and checks them.
- Content lives in `arena.ts`: the island's recipe, with every number
  named, the one island built from it once, and the structures, each a
  block with a name and a kind. The generator is `island.ts`, the same for
  any recipe, which drops the trees from the ground the recipe clears; `heightfield.ts` is the grid it
  works on, sampled on the triangles that are drawn, and the algorithms
  that read a grid (the flood, the flow, the distances); `noise.ts` is the
  seeded noise. Chance comes from `random.ts`, handed in. `scene.ts` is the
  world as drawn, put together from `props/`, `trees/` and the helicopter's own
  files; `matrix.ts` places, tilts and spins.
- `src/progress.ts` is the save: the best time on each level by its
  name, and the structures collected by theirs, kept under
  `chopdrop-save-v1`, read as if anyone had written it. `handling` in it is the
  flight its times were flown on (`HANDLING`): a save from an earlier one has its
  times set aside in `earlier`, kept and not raced against, since a level takes
  longer or shorter than it did, and the panel says so until there is a new one.
  A change to the flight that moves the pace by much raises it, and must keep the
  times already in `earlier` apart from those it sets aside.
  `buckets` in it is the fewest each fire has been put out with, and `clean` the
  levels flown with no knock.
  `src/medals.ts` is how well a level was flown, a gold, a silver or a bronze: by
  the level's `par` in `arena.ts`, seconds set from the autopilot's, which has a
  silver on each, or for a fire by its buckets, one, two or more (`medalOf`), and
  how far off the next is (`toNext`). A medal is worked out from the save and
  never kept in it. `game.ts` counts the buckets and the knocks from a level's
  beginning, and `last` and the `finished` event carry them.
  `src/collection.ts` is what has been collected: each structure's opening
  watched by `crossed`, either way through, whatever is going.
  `src/finds.ts` is the hidden packages found: landed within `FIND.reach`
  of one finds it, and the radar hears the nearest unfound within
  `RADAR.range`, its pings falling due in game time by `radarInterval`.
- There is no physics yet. `artshape-physics` stays pinned in
  `package.json`, and `src/physics.ts` comes back as the one door to it with
  the first body; nothing else imports the package. A change it needs goes
  in that repo, with a version bump here.

## Skills

In `.claude/skills`, and they come with every game copied from the
template: **/feature** builds one, spec and tests first; **/bug** fixes one,
reproduction first; **/gate-moved** decides what a moved baseline means
before anything is written; **/commit** commits in the house style.

## Bringing the gates back

The stub was the subject of most of the gates, so they went with it rather
than stand there holding nothing: a gate that holds nothing is worse than
none, because it looks like it does. Each comes back from `eda26d8` with
the first feature that gives it something to hold, in the same change, with
its `package.json` script, its place in `npm run check` and its unit tests:

- **The physics, the bench and the body invariants** (`src/physics.ts`,
  `scripts/bench.ts`, `scripts/benching.ts`), with the first body on the
  island, a delivery most likely.
  The invariants and the fuzzer came back with the helicopter; the
  autopilot, determinism, leaks, pace and the play-through
  (`smoke/progress.spec.ts`, every level in turn) with the first level; the
  save (`test/saves/`) with the levels. The leak watch reads the
  heap and the memory behind typed arrays, which Node keeps apart: a pool
  kept for ever is in the second, and reading the heap alone let 345 MB of
  them by.

## Model features

- **The helicopter**, for anything a player flies or that moves: its flight
  in `helicopter.ts`, handed the island's ground by `game.ts` and held
  between that and its ceiling; drawn by `scene.ts` as a group per colour
  and one per rotor, placed by `placeFrame` and `placePart`; followed by
  `chase.ts`, above the ground and the treetops and never losing it; flown
  by `input.ts`; read and set by `debug.ts`; ruled by `invariants.ts`,
  and by its `FlightWatch`, stepped beside it, which holds the slip under 10° above
  14 m/s and clear of anything solid, that it does not climb on the ground
  unasked, and that a hill it had the time to climb does not set it down (`RISE`); the camera by `checkCamera`; played by the fuzzer's actions, the camera stepped beside
  it;
  flown by key, by touch and by a stand-in gamepad in
  `smoke/game.spec.ts`, and pictured in
  `smoke/look.spec.ts` (`chase.png`, `turning.png`, `banked.png` and
  `coming-down.png` for what the camera shows of the way it is flown, and
  `clearing.png` for the camera over a wood; the line that names its
  controls in `help.png` and `help-pad.png`, and put away in every other
  picture).
- **The mission**, for anything the player is asked to do: a kind of step
  in `mission.ts`, the steps of each level in `LEVELS`, stepped by
  `game.ts` after the helicopter and told through `GameEvents`; the crate
  and the beacon drawn by `scene.ts` from where it has got to; put into
  words by `hud.ts`; read and begun through `debug.ts`; ruled by
  `checkMission`; flown by the autopilot and by the fuzzer's "wanted pad";
  flown through by key and by touch in `smoke/free.spec.ts`, and pictured
  (`level-loading.png`, `level-carrying.png`, `toast.png`, and on a
  phone).
- **The slung crate**, for a load that is felt: `hook` and `setdown` steps in `mission.ts` (`HOOK`, `inHook`; `SETDOWN`, `isDown`, by the crate's
  foot standing still on the slab and not by the helicopter), told as `loaded` and `delivered`; begun by `starts.ts`; swung by `load.ts`; the level
  `down-to-the-beach`, from pad 8, which no other level uses, to pad 5; the crate, its legs and its cable drawn by `props/hoisted.ts` where the game has them, and
  followed as the picture settles by `slungTo` and `slungBy`; shown by the chase camera, which falls back and aims lower with one on (`loadBack`, `loadAim`);
  worded and its loader by `hud.ts`; read by `debug.ts` (`state().load`); flown by the autopilot (`PILOT.gentle`, `PILOT.lower`); ruled by `checkLoad`
  and by `test/load.test.ts` (no longer than its line, never in the ground, the same at 30, 60 and 144 frames a second) and `test/slung.test.ts`; hooked, swung at a
  structure and set down by the fuzzer's "to a hook", "swing run" and "set it down"; flown by key and touch in `smoke/slung.spec.ts` and by the play-through;
  pictured (`slung-flying.png`, `slung-night.png`, `slung-lowered.png`, `slung-phone.png`).
- **The structures**, for anything that stands on the island: built by
  `bridgeAt` or `towersAt` in `arena.ts`, a collectible in `COLLECTIBLES`
  with an `id` kept in saves, a name for the words, its opening and its
  blocks, each block in `STRUCTURES` with a name a broken rule says and a
  kind the scene paints by; placed by script and pinned in
  `test/levels.test.ts` (dry ground, the feet, the room under a deck, 150
  apart, every level's way clear of it or through its opening); the trees
  cleared from round it by the recipe's `trees.clear`; collected by
  `collection.ts`, told through `GameEvents`, kept by `progress.ts`, ruled
  by `checkCollection`, and flown through by the fuzzer's "through a
  structure" and the autopilot's `collect`; solid in `solids.ts`, ruled by `checkSolids`; drawn
  static by `scene.ts` in the chosen paint; kept off by the camera, ruled
  by `checkCamera`; gone round, over or out from under by the autopilot's
  `detour`; read by `debug.ts` (`content().structures`); flown at and set
  down on by the fuzzer's "structure run" and "onto a structure", and turned
  close beside by its "turning by a structure", for the camera; held on
  the ground, clear of the trees, with room under the deck, and clear of
  every other level's way, in `test/levels.test.ts`; pictured
  (`course-bridge.png`, `course-towers.png`, `camera-drawn-in.png`,
  `camera-over.png`, `course-phone.png`, `collected-towers.png`,
  `collected-bridge.png`, `collected-far.png`, `panel-structures.png`), and
  every picture that can see one written again.
- **The hidden packages**, for anything found by searching: places in
  `PACKAGES` (`arena.ts`), found by script and pinned in
  `test/levels.test.ts` (inland, a clearing to land in, a wood round it,
  140 apart); found by `finds.ts`, told through `GameEvents`, kept by
  `progress.ts`, ruled by `checkFinds`; drawn by `scene.ts`, heard by the
  HUD's badge; read through `debug.ts` (`state().found`, `state().radar`,
  `content().packages`); come down by, within and just past the reach, by
  the fuzzer's "to a package"; flown to by the autopilot's `find`; found by
  key and touch in `smoke/find.spec.ts`, all ten by the play-through;
  pictured (`package-near.png`, `package-chase.png`, `radar-quiet.png`,
  `radar-heard.png`, `found-toast.png`, `panel-packages.png`).
- **The rescue**, for a level begun by landing or by holding a hover: a
  `board` step in `mission.ts` (landed within `BOARD.reach` for
  `BOARD.hold`) where the helicopter can land, a `winch` step (`WINCH`,
  `inWindow`) where it cannot, each said once and filled by the mission's
  loading or, to begin one, by `starts.ts`; the spots in `RESCUE_SPOTS`
  (`arena.ts`), each saying `by` which, found by script and pinned in
  `test/levels.test.ts`, each level ending on the home pad; the walker in
  the wood, the sailor in an inflatable off the east beach and the climber
  on the ledge, `beach-rescue` retired and kept in saves; the person, the
  flare, the boat and the rope drawn by `scene.ts`, the words by `hud.ts`;
  landed beside or held still in the window by the autopilot; landed
  beside and hovered over by the fuzzer's "beside a person" and "to a
  rescue"; flown by key and touch in `smoke/rescue.spec.ts` and by the
  play-through; pictured (`rescue-far.png`, `rescue-waiting.png`,
  `rescue-boarding.png`, `rescue-winch.png`, `boat-far.png`,
  `rescue-going.png`, `rescue-toast.png`).
- **The fire**, for a level begun by what it is done with, and for
  anything drawn in particles: `arrive` and `fire` steps in `mission.ts`,
  the patches in `fire.ts` and the tank in `water.ts`, stepped by
  `game.ts` and begun by `starts.ts`; the places in `FIRES` (`arena.ts`),
  found by script and pinned in `test/levels.test.ts` (dry, in a wood, a
  run of open water by it, a pass through its middle putting out 6 or more
  of the 10 lit); flown by the autopilot, the bucket put out near the water
  and the fire and stowed between, dipped at the hover inside the fire's
  run and poured through the middle of what burns at 30 m; ruled by
  `checkTank`, `checkFires` and `FireWatch` (once hit it never gains a patch), and by
  `test/levels.test.ts`, which has a pilot with an unsteady aim put each out in two buckets 99 times in a hundred; dipped, let down and flown over by the
  fuzzer's "dip", "the bucket", "let down onto water" and "over a fire";
  the ground and the bucket drawn by `scene.ts`, the flames and smoke by
  `effects.ts` and `column.ts`, blown by `src/wind.ts`, the words, the
  loader and the bucket's badge by `hud.ts`, worked by B (`input.ts`) or
  the badge; read through
  `debug.ts` (`state().tank`, `fires`, `particles`, `bucket`, `badge`,
  `ground`, and `content().fires`); flown by key and touch in
  `smoke/fire.spec.ts` and put out by the play-through, its column held to
  be seen from 450 m; its frame told by the perf gate over the west fire;
  pictured with `stepDrawn` (`fire-from-afar.png`, `fire-far.png`,
  `fire-near.png`, `fire-chase.png`, `fire-drop.png`, `fire-burnt.png`,
  `fire-pour.png`, `bucket-dipped.png`,
  `fire-going.png`, `fire-phone.png`, the badge in `bucket-in.png`,
  `bucket-out.png` and `bucket-full.png`, and the wind in `wind-fire.png`
  and `wind-flare.png`).
- **The swing and the stance**, for anything that gives or swings and is only looked at: stepped by the game's time as a
  frame is drawn, put where it would hang where that is jumped over (`SWING.jump`); the bucket in `props/slung.ts`, the
  parcel in `props/sling.ts`, the skids and the hover in `stance.ts`; ruled by `test/swing.test.ts` (never in the ground
  or the skids, in the water when the game has it there, no jump at any frame rate), `test/sling.test.ts` and
  `test/stance.test.ts`; flown by key in `smoke/swing.spec.ts`; pictured (`bucket-swung.png`, `skids-down.png`).
- **The sound**, for anything heard: a new thing that happens is a `GameEvents`, a method of `GameSound` and a sound in `SHORT` (`sounds.ts`); one that goes on
  is a loop in `LOOPS` and `BEDS` with its numbers in `VOICE`, and must not jump; the knock off a tower told by `game.ts` as `knocked`, no less than `KNOCK`, and
  counted by the fuzzer; read by `debug.ts` (`state().sound`: awake, how loud, each loop, the last sixteen played); ruled by `test/voice.test.ts`
  (no jump in loudness or pitch over random flying, at 30, 60 and 144 frames a second), `test/sound.test.ts` (every event heard or with a reason not to be, one
  clang at a time, seven loops and twenty-four short sounds at the most, none clipped, no click as a loop comes round) and the saves; listened to at the
  speakers by key and by tap in `smoke/sound.spec.ts`. How it sounds is a person's to say: the rotor's voice was chosen by ear out of three.
- **The filled screen**, for anything asked of the phone and not of the game: `wayToFill` in `fill-screen.ts` says whether
  the browser is asked (`ask`), the player is told how to use the home screen (`add`, an iPhone) or nothing is offered;
  the game held while the steps are read (`held` in `main.ts`); the manifest and the icons in `public/`, everything in it
  by where it is from the page; ruled by `test/fill-screen.test.ts`; tapped, with an iPhone stood in for, in
  `smoke/fill.spec.ts`; pictured (`fill-steps-upright.png`, `fill-steps-sideways.png`). That the bars go is seen only on a real phone.
- **The choice of picture**, for a setting: a row over the levels in `panel.ts`, its words `pictureWords`, applied and
  kept by the page (`picture` in `main.ts`), read from the save with a default (`progress.ts`); its keys kept from the
  flying's; ruled by `test/quality.test.ts` and the saves; worked by key and by tap, and every phone rung drawn, in
  `smoke/picture.spec.ts`; a big phone's frame held to the budget by the perf gate; pictured in the `panel` pictures and
  `phone-sharp.png`.
- **The course**, for a level of more than one kind of step: `gate` and
  `land` steps in `mission.ts`, a gate passed by the ring's rule with a
  rectangle for its opening; put into words by `hud.ts`; flown by the
  autopilot; flown through by the fuzzer's "through the gate", and by a run
  of openings that ends on the pad wanted, started on the course by
  `fuzz -- --level`; flown by key and touch in `smoke/course.spec.ts`, and
  finished by the play-through.
- **The rings**, for anything solid or flown through: a `ring` step in
  `mission.ts`, its tube a solid in `solids.ts` that `game.ts` sets for the
  level; drawn by `scene.ts` (lit when wanted, white after, gone once
  passed); flown by the autopilot along its axis; ruled by `checkSolids`;
  flown at and through by the fuzzer's "ring run" and "through the ring";
  the courses held to their rules in `test/levels.test.ts`; flown by key
  and touch in `smoke/rings.spec.ts`; pictured (`rings.png`,
  `rings-valley.png`, `rings-phone.png`).
- **A level**, for anything a player can finish: its steps in `LEVELS`,
  its name in players' saves; the times of its medals in `PARS`, held to the
  autopilot's pace by `test/medals.test.ts`, and its medal and ribbon on its
  toast (`toast-medal.png`, `toast-medal-phone.png`) and its row; begun by its first step through `starts.ts`,
  its start drawn by `scene.ts` (a crate, or a flag); a row on the panel
  (`panel.ts`), its best time kept by `game.ts` through `progress.ts` and
  ruled by `checkProgress`; flown to by the autopilot's `wanted`; begun,
  shown the way to and abandoned by the fuzzer's "to a start", "show the
  way", "abandon" and "again", which comes back with a save; timed by `pace`, from
  home, on its own clock, flown in turn by `determinism` and `leaks`, and
  finished by the play-through through the panel; its pads pinned in
  `test/levels.test.ts`; the panel pictured (`panel.png`,
  `panel-phone.png`) and worked in `smoke/panel.spec.ts`, flown again by key, button and tap in `smoke/again.spec.ts`, and its starts
  in `first-way.png`, `free.png`, `start-ring.png`, `start-towers.png` and `guided.png`.
- **The island**, for anything on the land: its recipe in `arena.ts`,
  generated by `island.ts` from `heightfield.ts` and `noise.ts`, once, at
  boot. Its ground, the land and the water over it and the pads' tops, is
  what the helicopter and the camera stand on, on the very triangles that
  are drawn; `scene.ts` draws it as a group for each surface and each kind
  of water, the pads and the trees; `debug.ts` reads it through `content()`
  and `groundAt`; the invariants hold the helicopter to its ground; the
  fuzzer flies it, off the pads and onto them, and low at rising land, over it and, let down, onto it.
- **The trees**, for scenery there are thousands of: placed by habitat in
  `island.ts`, their heights and widths `TREE_SHAPE` in `arena.ts`, which the
  camera and the autopilot keep clear of (`canopy.ts`) and
  `test/canopy.test.ts` holds what is drawn to; drawn by `trees/`, a few models a
  kind made of cards of leaves, fewer of them the further off, those in view
  written into the renderer's groups each frame by `trees/forest.ts`.
- **What covers the ground**, for anything small that grows or lies on it and is
  only looked at: which stands where by `growth.ts`, `cover-grass.ts` and
  `cover-things.ts`, nowhere that `cover-kept.ts` keeps bare; drawn by the
  `cover-*` passes, bent by the air `cover-air.ts` says; ruled by the `cover`
  tests, of which one holds that nothing hard stands where it would be flown into.
- **The downwash**, for anything the rotor's air moves: `washAt` in
  `downwash.ts`, taken by `sway.ts` for the trees, which `game.ts` steps
  after the helicopter; leaned by `trees/forest.ts` with `lean`; read by `debug.ts`
  (`sway`); ruled by `checkSway` in `invariants.ts`, against the wash it
  was last stepped in; played by the fuzzer's forest run; brought down into
  a wood by key in `smoke/game.spec.ts`; pictured in `downwash.png` and
  `downwash-wood.png`, the spray in `spray.png`; its frames told by the perf
  gate in the wood at `WOOD` (`smoke/game.ts`), over a wood bowed and over
  the west lake with the spray up.
- **The water**, for anything drawn on it or under it: its look and its shore
  in `clear-water.ts`, drawn by `matter/water.ts`, its rings in `ripples.ts`, its
  falls in `falls.ts`, its sheets and bed in `scene.ts`, `river-sheet.ts` and
  `ground-map.ts`, its sky from `day.ts`; what floats on it stands
  deeper than the swell drops, as the boat does; read by `debug.ts`
  (`state().water`); ruled by `test/clear-water.test.ts`,
  `test/river-sheet.test.ts` (no dry notch, no edge to be seen, nothing hung in
  the air), `test/far-foam.test.ts` and `test/ripples.test.ts`; its shaders held to be in before the first frame, and
  drawn on every rung, in `smoke/light.spec.ts`; stirred over a lake and a river
  in `smoke/fire.spec.ts`; its frame out over the sea held to the budget by the
  perf gate; pictured (`water-beach.png`, `water-river.png`,
  `water-sunset.png`, `water-dusk.png`, `water-far.png`, `water-rings.png`,
  `water-fall.png`, `water-outlet.png`, `water-bend.png`).
- **The light**, for anything that changes with the hour, or must be seen by
  night: worked out by `day.ts` from the game's time and never read by the
  game; the lamps put where they stand by `lampsOn` and lit by `Lamps`; what
  gives out light painted with a `glow`, and the lamps' bulbs in `props/bulbs.ts`; the smoke, the spray and
  the columns coloured by the hour's `air`; set and read by `debug.ts` (`hour`,
  `state().light`), and by `?hour=N`; ruled by `test/day.test.ts` (no jump in
  light or shadow between one frame and the next, never too dark to fly by),
  and `test/lamps.test.ts` (no light left out that lights anything on the
  screen); run round the clock for days, on every rung, and slowed until it
  steps down by itself, in `smoke/light.spec.ts`; its frame held to the budget
  by the perf gate by night and over a fire; pictured (`light-dawn.png`,
  `light-noon.png`, `light-sunset.png`, `light-dusk.png`, `light-night.png`,
  `light-low-sun.png`, `night-pad.png`, `night-rings.png`, `night-towers.png`,
  `night-fire.png`, `night-flare.png`, `night-package.png`, `night-phone.png`,
  `rung-least.png` and `rung-least-night.png`).
- **The weather**, for anything that comes and goes with the game's clock and is only looked
  at: when and how hard in `weather.ts`, a pure sum of the time that nothing under
  `game.ts` reads; put into the light by `lightAt` and `struck` (`day.ts`), into the wind by `Skies.blow`, into what
  the rotor raises by `wetted`; into the shaders by `matter/weathered.ts`, in the second builds
  `weather-builds.ts` keeps, and where a machine refuses one the sky is held clear; its drops, its lightning and its mist drawn by `falling.ts`; a share of the drops to each rung; held by
  `?weather=` and by `debug.ts` (`weather`, `state().weather`); ruled by `test/weather.test.ts` (no jump
  over two rounds, never three flashes passed in a second), `test/weather-light.test.ts` (flown in at
  every hour), `test/falling.test.ts` (no drop carried further than a frame's fall, after two hours as after two minutes),
  `test/weather-builds.test.ts` and `test/splices.test.ts`; a spell let come and go, every rung,
  and a round of it run through, in `smoke/weather.spec.ts`; its frames held to the budget by the perf gate; pictured (`rain.png`,
  `rain-coming.png`, `rain-pad.png`, `rain-pad-night.png`, `rain-sea.png`, `storm.png`, `storm-sea.png`, `storm-night.png`, `storm-phone.png`).
- **The stub's ball**, for a body: a body kind in `arena.ts`, drawn by
  `scene.ts`, banked by `game.ts`, counted by `invariants.ts`, read by
  `debug.ts`, and pictured, all in `eda26d8`.
- **The autopilot** (`src/autopilot.ts`), for anything a gate plays the
  game by: it flies the level as a careful player would, through the same
  `Controls`, drawing on no chance; `drive()` is read by the page when the
  test API turns it on. Each thing a player is asked to do must be flown
  by it, or the pace, determinism, leak and play-through gates stop
  reaching the game.
- **The gates** that are here now are each a model for the next: the perf gate
  (`smoke/perf.spec.ts`, its judging in `smoke/judging.ts`), the look gate
  (`smoke/look.spec.ts`, seen to fail a small button), the fuzzer (seen to
  fail a helicopter let past its ceiling, and one let past its top speed), and
  the frame's measuring (`src/frame-cost.ts`). A gate is trusted once it has
  been seen to fail what it is for.

## Rules for the code

- **No tight coupling.** A module takes what it needs as arguments or
  options. It does not import game state, and lower modules do not import
  content. `main.ts` is the only place that wires everything together.
  `test/layers.test.ts` holds who may import `arena.ts`'s content.
- **Chance is handed in.** `Game` takes a `random`; nothing in `src/` calls
  `Math.random` itself.
- **Nothing is made each frame.** Pools are sized once and written into;
  the renderer's groups are fixed and `move` writes them. A per-frame
  allocation is a frame-time bug and a garbage-collection stutter.
- **Nothing is kept for ever.** A list, map or cache that is added to has to
  be emptied somewhere, and its ceiling named in `scripts/leaks.ts`, which
  comes back with the first one.
- **Loading is the first frame's business.** Everything the first frame
  needs is built before `ready`; everything else after it. A dependency is
  weighed against the download budget before it is added.
- **Every kind of thing is handled everywhere.** A new body kind, event,
  save field or scene has to work in every path it can reach.
- **Save compatibility.** A new field needs a default in `progress.ts`
  and a save in the new shape in `test/saves/`; the corpus test fails until
  it is there. A level's `id` is in players' saves: it is never changed.
- **Match the style.** Comments are full sentences in the house voice,
  saying why and not what. Prettier decides the formatting.

## Definition of done

The nine points of the guardrails kit, under _Definition of done_ in
`~/projects/guardrails/GUARDRAILS.md`. Here, they mean: unit
tests in `test/`, a test in `smoke/` through the test API, the perf figures
before and after in the report and within budget, `measureFrame` in any
other scene touched, and a picture in `smoke/look.spec.ts`. An action in
the fuzzer and a rule in the invariants for anything a player can do.
Every gate still to come back that the change gives something to hold is
brought back and handed it, as above: a size in `scripts/leaks.ts` for
anything kept, a stage in the play-through for anything a player can
finish. `npm run check` green, and `npm run fuzz -- --seeds 1-24` clean.

## Edge-case checklist

For anything new in the arena, check what it does:

- **the helicopter:** flown into, landed on, hovered over, caught in its
  downwash, lifted and carried by it
- **a delivery:** picked up, carried, set down where it is wanted and where
  it is not, dropped from height or at speed, picked up again after a drop,
  and two wanted at once
- **height:** on the ground, at the most the helicopter can climb to, and at
  rest in the air
- **the land and the edge of the world:** hills, water and the edge flown
  at, carried past, dropped over, in the corners; never left inside the
  land
- **the camera:** following at full speed, behind something tall, under
  something low, and with no room behind the helicopter
- **save:** saved, reloaded, and loaded from an old save without the field
- **scale:** many at once, at capacity; and what it costs a frame at that
  many
- **the hour and the weather:** by night, with the sun low, in rain and in a storm:
  still found, and still told from what is behind it
- **phone:** narrow screen, touch where there is no keyboard, and a slower
  GPU: which rung it steps down to

## Verifying in a browser

Use headless Playwright (`start()` in `smoke/game.ts`) for anything seen or
measured; the in-app browser pane pauses when hidden. Control time through
the API: `pause()`, `seed(n)`, then `step(frames)`, never a timeout, or
`stepDrawn(frames)` where particles are to be seen, which draws every
frame so that they move with the game; fly
with `fly()` or real keys, and take a fixed view with `look()`. Never
write over the player's save: a test's goes in through
`start(page, { save })`, which boots flying free at home with nothing
begun, and with nothing shown the way to, as `?free=1` has it, unless `shown` is asked for: a test begins a level by doing its first step, or with `begin(id)`.

## Commits

Commit only when asked, through `/commit`: a sentence summary in the house
voice, a body saying what changed and why, two commits when a refactor and
a feature land together. The pre-commit hook runs `check:quick`.
