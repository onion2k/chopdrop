# Chopdrop

An arcade helicopter game for the browser: fly about, pick deliveries up,
and set them down where they are wanted. TypeScript and Vite, drawn with
WebGPU through [artshape-render](https://github.com/onion2k/artshape-render),
with the physics from
[artshape-physics](https://github.com/onion2k/artshape-physics). Started
from artshape-game-template in October 2026.

## What there is so far

A helicopter, and an island to fly it over, with a camera that chases it:
round behind the nose and into its turns, leaning with it, and looking down
as it comes in to land. It neither leans nor widens for a player whose
machine asks for less motion.
The island is 1,536 units square, land and sea, made once at boot from a
recipe of numbers and the same every time: a coast of bays and beaches,
hills and meadows, a snowy range in the north-west, gullies and valleys
cut where the rain would cut them, lakes, rivers from the hills to the sea,
some seven thousand trees of five kinds, which bow hard away from the
rotor's downwash and thrash in it when the helicopter comes down low over
them, and spring back when it has gone, clear water that is seen to the
bottom in the shallows, with surf along the beaches, white falls in the
rivers and a low swell, which
rings and sprays up under it when it is low over a lake, a river or the
sea, and nine landing pads with home on the south coast. Two
bridges in red steel cross gorges, and five pairs of red and white towers
stand on open ground: they are there in every level, and solid, and each is
collected the first time the helicopter flies under or between it, a toast
telling which and how many, a gold collar or gold rails left to show it.

The game opens flying free from home, with fourteen levels to find and
nothing locked. A level begins where its first step is done, one at a time,
and the best time on each is kept in the browser (those flown before the
helicopter flew by its tilt are set aside, and not lost), the clock at the top of
the screen running from that first step. Five are deliveries. In four a crate waits
on a pad, and landing there and staying while the loader fills straps it
under the helicopter, puts a gold beacon over the pad it is wanted on, and
an arrow at the top of the screen points the way and says how far; land
there and stay, and it is delivered. In the fifth nothing lands: a low hover
over the crate on the hilltop pad hooks it to a line six metres long, on
which it swings and pulls the helicopter about, and it is let down onto the
beach pad, where it unhooks itself once it stands still. Two are ring trials, begun by flying
through a first ring with a chequered flag on it: rings to fly through in
order, the one wanted lit gold, solid enough to knock the helicopter back,
six over the meadow and nine up a river valley. One is a course begun
between the flagged towers: up the gorge and under the bridge, through three
rings over the hills, and down onto the shoulder pad. Three are rescues,
each someone waiting under orange smoke to be flown to the home pad: the
walker in a wood climbs aboard when the helicopter lands beside them, and
the sailor in an inflatable off the east beach and the climber on a ledge,
where nothing can land, are winched up by a low hover held over them for
three seconds. Three are fires, two in woods by the lakes and one in the
northern wood far from water, each under a column of dark smoke that leans
in the wind: B, or the badge by the radar, puts the bucket out, letting it
down into a lake or the sea fills it, and flying over the flames, up to 40 m
over the ground, pours it out along the way, one or two buckets putting out
a fire. Arriving at a fire with the bucket out begins the
level and its clock, and the trees it burns stand black and bare, so the
flames show through them. A fire spreads until
the first water lands on it, and its last three patches go out by themselves.
A level's end is told in a toast with its time, its medal, how far off the next
is and a button to fly it again, and flight carries on. The medal is a gold, a
silver or a bronze by the time, or for a fire by the buckets it took, and a
ribbon is for a level flown without knocking into anything.
**R** puts the level going, or the last one flown, back at its start at any
time. A player who has done nothing yet is shown the way to the first
delivery. Esc, or the corner button, brings up the panel: every level, its
best time, its medal and where it starts, a way shown to any of them or the helicopter
put there, the one going given up, and the structures ticked as collected. Ten packages are hidden in woods across the island, in blue
crates: a radar in the corner pings when one is within 100 m, faster as it
is neared, and landing within 15 m of one finds it. The template's stub,
a sled shoving balls into a hole, was taken out in the second commit, and
the first commit keeps it as the model to copy from.

It is drawn to look like a real place, gritty and worn: a small helicopter
with a crew behind its glass, oil on its flanks and a rotor that blurs, trees
of leaves over grass, stones and dead wood that part in its air, dust off dry
ground and spray off water, and clouds whose shadows cross the land. All of it
is made by code as the page loads, with no picture and no model to download;
[docs/look.md](docs/look.md) says how.

The light is a real sky's, over ground, wood and water in the colours they
are, and it goes round: a day and a night last twenty minutes of flying.
The game opens on a clear morning, the first sunset comes some nine minutes
in, and the dark lasts four or five, under stars and a moon. By night
there are lamps round every pad, up the towers and along the bridges, the
rings and flags show themselves, a fire lights the wood round it and the
smoke over it, and the helicopter carries a landing light that points where
its nose does. The hour is only light: nothing is easier or harder by it,
nothing waits for it, and it is not kept in the save. Adding `?hour=23` to
the address begins at that hour.

Now and then it clouds over and rains, and once in a while there is a storm,
with lightning, whitecaps on the sea and the smoke of the fires blown low. The
first shower comes two and a half minutes in, and a round of weather lasts
twenty-six, so each comes at another hour the next time. It is only looked at,
as the hour is: rain puts out no fire, and a storm does not move the
helicopter. Adding `?weather=rain`, `storm` or `clear` to the address holds the
one. A player whose machine asks for less motion has a slow glow for
lightning, and no flashes. On a machine that cannot keep up the
picture is made plainer by itself, a step at a time.

## How it is played

**W** and **S** fly forward and back, **A** and **D** turn, **Q** and **E**
slide left and right without turning, **Space** climbs and **Shift** comes
down fast; the arrows do what W A S D do. A tap of a turn or a slide is a
nudge, and held a moment it is all of it.

It flies by its tilt. Nose down it gathers way, and nose up it sheds it, so
it has weight: from full speed it takes some 39 m to come to a stop let go
of, and 29 with **S** held, which backs it away after a moment's pause. At
speed it turns by banking, in a wide bend and without skidding, and
tighter the slower it goes; at the hover it turns on the spot. Let go of
everything and it hangs where it is, bobbing a little to look at. The bucket
and the crate swing under it as it goes. Coming down, it is cushioned over the
last few metres and touches gently, sliding on a little if it was still
moving, its skids giving under it, and it lifts off once its rotor has wound up. It starts landed on
the home pad, climbs to a ceiling of 220, above every peak, and sets down on
whatever land is under it: a pad, a field, or a hillside. Flown low at a
hill it goes up over it by itself, slowing for a steep one, unless **Shift**
is held, which sets it down on the slope. Over water it hangs a metre and a half over
the surface and will not land.

On a phone it is flown by touch: a stick under the left thumb, which comes
up wherever the thumb lands, flies forward and back and turns; a lever under
the right, slid anywhere on that side, climbs above the middle, holds the
height at its stop in the middle, and comes down below it, faster the further
it is slid, and stays where it is left. A key pressed goes back to the keys.
The button under the levels' one fills the screen, without the browser's
bars, and gives it back. An iPhone lets no web page do that, so there the
button tells how to put the game on the home screen, where it opens with no
bars and keeps a save of its own.

The game is heard from your first key or tap, which is the soonest a browser
allows. The rotor beats heavier as it is worked, climbing or in a hard turn, and
a fire crackles from the side it is on. M turns the sound off and on, and the
panel has how loud it is; both are remembered. All of it is made by code, with
[artshape-sound](https://github.com/onion2k/artshape-sound).

The picture is as sharp as the machine can draw, and turns itself down if flying
gets slow. The panel (Esc, or the corner button) has a choice of picture to hold
it instead: sharpest, balanced or smoothest flying.

With a gamepad, the left stick flies and turns, the right slides, the
triggers climb and come down, and A or B (cross or circle) puts the bucket
out and takes it in. It takes over when it is used, and a key or a finger takes back. The
panel, and flying a level again, are still worked by a key, a click or a tap.

## What is here

The gates that still have something to hold:

    npm run check:quick    formatting, types, lint, unit tests (the pre-commit hook)
    npm run fuzz           a monkey flies it, and the rules are checked
    npm run perf           boot time, a frame's cost and the download, held to a budget and a baseline
    npm run smoke          the real thing in headless Chromium on the GPU
    npm run look           what it looks like, held to a picture
    npm run determinism    the same seed, flown twice by the autopilot, the same game
    npm run leaks          an hour flown, and nothing kept that keeps growing
    npm run pace           how long the autopilot takes to fly each level, held to a baseline
    npm run check          all of it, and every level played to the end in the page

The bench and the save corpus held the stub, and went with it. Each comes
back from the first commit with the first feature that gives it something
to hold; `CLAUDE.md` says which brings back which.

The line every change goes down is in `CLAUDE.md` too: a spec agreed,
tests seen failing, the change built, every gate run, the result looked at,
a report with evidence, then a commit. A red gate stops the line until it
is fixed, and no baseline is moved to make it green.

## Layout

    src/game.ts        the game without the picture: the island, the helicopter, the mission, the clock
    src/mission.ts     the level going, if any: its steps, parcels picked up and delivered, rings and openings flown through, a landing
    src/starts.ts      what begins a level, with nothing going: a crate loaded, or a start ring or opening flown through
    src/solids.ts      what the helicopter cannot fly into: the bridge, the towers and the rings' tubes, which knock it back
    src/hud.ts         the words on the screen: the hint, what is wanted and where, and the toast at a level's end
    src/panel.ts       the panel: every level, its best time and where it starts, the way shown, and abandon
    src/medals.ts      how well a level was flown: gold, silver or bronze, and how far off the next is
    src/progress.ts    the save: the best time on each level and the structures collected, kept in the browser
    src/collection.ts  the structures collected: an opening flown through, either way
    src/finds.ts       the hidden packages found, and the radar that hears the nearest
    src/water.ts       where the water is, which nothing lands on, and the bucket's fill and drop
    src/clear-water.ts how the water looks, and how far each place on it is from a shore, for the surf
    src/runs.ts        the river nearest each corner of the land's grid, which it is drawn and flown over by
    src/river-sheet.ts the rivers as they are drawn, one sheet over the land's own grid, down with the ground where they fall
    src/far-foam.ts    the renderer's surf put right far off, where it flickered
    src/ripples.ts     the rings on the water, from under the rotor and from the bucket
    src/fire.ts        a fire's patches burning, out or not yet caught, spreading while its level is going
    src/autopilot.ts   a careful pilot that flies the level, which the gates play the game by
    src/helicopter.ts  the player's machine: how it flies over the ground, and its size
    src/main.ts        the page: the frame drawn
    src/input.ts       the keyboard, touch or a gamepad, whichever was used last, as the helicopter's controls
    src/keys.ts        a key as a stick: on over a moment, off sooner, so a tap is a nudge
    src/touch.ts       the touch stick and lever: fingers in, controls out
    src/pad.ts         a gamepad's sticks, triggers and buttons: the browser's list in, controls out
    src/stick.ts       a thumb's push made gentle near the middle, on the glass and on a gamepad
    src/clock.ts       how many steps a frame is taken in, so a slow one is not one long stride
    src/touch-view.ts  the touch controls as the page draws and feeds them
    src/chase.ts       the camera that follows it, above the ground and the treetops, and off the bridge and the towers
    src/canopy.ts      the crowns over a point: the camera keeps out of them as they lean, the autopilot over them
    src/downwash.ts    the air under the rotor, and how it blows at a point
    src/sway.ts        the trees in the downwash: which are moving, and how each leans
    src/tree-grid.ts   the trees sorted into squares, to find those near a point
    src/debug.ts       window.game, the test API
    src/invariants.ts  what must always hold
    src/arena.ts       content: the island's recipe, and the one island built from it
    src/island.ts      the generator: land, water, pads and trees, from a recipe
    src/heightfield.ts heights on a grid, and the algorithms that read one
    src/noise.ts       seeded noise, the same in Node and in the page
    src/scene.ts       the world as it is drawn, put together from what is below
    src/matter/        what things are made of: our lines in the renderer's shaders
    src/trees/         the trees: their leaves, their models, and how many leaves are drawn from how far
    src/props/         the made things: pads, bridges, towers, crates, people, rings, burnt ground
    src/heli-*.ts      the helicopter: its lines, its skin, its paint, its glass and its lamps
    src/cover*.ts      what covers the ground: grass, plants, stones and dead wood
    src/settled.ts     the picture made whole over several frames, each drawn with one sample a pixel
    src/day.ts         the light at any hour of the day and the night
    src/weather.ts     when it rains and storms, how hard, and the lightning
    src/falling.ts     the rain as it is drawn, the lightning, and the mist the rotor lifts
    src/weather-builds.ts  the shaders as they are in weather, kept beside those of a clear day
    src/lamps.ts       what is lit by night, and which of it lights anything on the screen
    src/ground-map.ts  the land's colour, painted from above as the page loads
    src/quality.ts     what the picture gives up on a machine that cannot keep up
    src/voice.ts       what is heard all the while: the rotor by how it is flown, a fire by how near it is
    src/sounds.ts      every sound, as numbers
    src/sound.ts       the sound: what each thing the game tells of is heard as
    src/effects.ts     the particles the page emits: flames, smoke, the rescue's flare, the water's spray
    src/bucket.ts      where the bucket hangs on its line, and when
    src/fill-screen.ts the screen filled on a phone, or how to put the game on its home screen
    public/            what a phone's home screen wants of it: its name, its colours and its icons
    src/stance.ts      the bob of a hover and the give of the skids, which are only drawn
    src/column.ts      the tall column of smoke over a burning fire, seen across the island
    src/wind.ts        the island's wind, gusting and turning once round in six minutes
    src/random.ts      chance, from one seed
    scripts/           the fuzzer, and the determinism, leak and pace gates
    docs/look.md       how the picture is made, to be read before it is changed
    test/              unit tests
    smoke/             Playwright: boots, flies, looks right, within budget
