# How the picture is made

Read this before anything drawn is changed. `CLAUDE.md` says how the game is
made; this says how it comes to look as it does. Nothing here is read by a rule
of the game: it may all be changed and every level is flown as it was.

What is wanted is a real place, seen as a camera would see it: things that
are worn and dirty in the places that wear, light that comes from somewhere, and
nothing with a clean edge or one flat colour. It is all made by code, on the
player's machine, as the page loads: there is no picture and no model in the
download.

## A frame, from first to last

1. The weather is looked up (`weather.ts`), `light` is written for the hour under it
   (`day.ts`), and `Ours` (`ours.ts`) with them:
   the few numbers our own lines in the shaders are told each frame. Where the
   columns of smoke stand is told once they have been moved.
2. The clouds are drawn into a picture of their own (`cloud-bank.ts`), each
   frame laid over the last eight, and a place that has just come into view
   gone through six times at once, having no last. The picture keeps the shape
   it was made in, and lies on its side on a screen turned since. Then the
   sky's light is baked again if it is due (`sky-light.ts`, `sky-bake.ts`).
   The helicopter is drawn as the light sees it, for its shadow (`heli-cast.ts`).
3. The renderer draws the scene at 0.72 of the screen's pixels each way, one
   sample a pixel, the lens moved by a part of one. The grass, the plants and
   the stones (`cover.ts`) stand in the place of its own grass, and then what
   lies on things and is no thing itself, stains and burnt ground, is laid on
   them (`props/laid-pass.ts`).
4. The water, the haze and the particles are laid on it, the particles thinned
   where they meet something (`soft-edge.ts`), then the helicopter's glass
   (`heli-through.ts`) and the lamps' glare (`halos.ts`); the glow of what is too
   bright is spread (`bloom.ts`), and the film is last (`matter/film.ts`).
5. `settled.ts` lays that over the last few frames, each place looked for where
   it was, and the main rotor (`rotor-disc.ts`) over the result. The rain and the
   lightning come after even that (`falling.ts`), straight on to the screen: laid over
   its last few frames a drop would be a smear of eight.

A game that is held is drawn thirty-two times more and then no more, until
something changes: `state().picture.still`. A picture is taken then, and is the
same to the pixel however it was come to.

## Our lines in the renderer's shaders

The renderer has no options for most of what the land, the leaves, the water and
the sky are made of, so its shaders are changed on their way to the card.
`open-device.ts` stands between the renderer and the device; `splices.ts` finds a
shader by the label the renderer gives it and changes it; `matter/index.ts` is
the list of every change, by name, in the one order they fit together in.
`swap`, `swapAll` and `swapBetween` throw if the line they look for is not there,
and `test/splices.test.ts` tries every one on every shader the renderer has, so a
renderer that has moved on fails a test and not a player. A thing looked for by a
name that never came is in `state().picture.unmet`, which `smoke/lost.spec.ts`
holds to be empty. What the renderer keeps to itself is reached through
`within.ts` and nowhere else.

What is done between two of its passes is asked for at one door, `asPassBegins` in
`passes.ts`, by the name of the pass it goes before. Two things that each took the
encoder over for themselves put one another out, and the picture was black.

A shader is written with its reasons beside it, and none of them is sent to a
player: `scripts/bare-shaders.ts` takes the comments out as the game is built, a
tenth of the whole download. So no line that is looked for may be a comment, of
ours or of the renderer's, which `test/splices.test.ts` holds by trying it all
again with none.

`one-look.ts` keeps it from compiling what no rung of the ladder draws with, and what only a lower
rung does until the first frame is drawn, and `far-foam.ts` puts
right its foam. Each goes when the renderer has its own answer.

## While it boots

Painting is slow, and wants nothing of the page. The ground, the leaves' cards and
what is raised on the hull are painted beside it, on two threads that run the
page's own script again (`aside.ts`, and `PAINTED` in `main.ts`), while the page
builds all that wants no paint. The page stands idle for the thirtieth of a second
they take to begin, since a thread's script and its first canvas both come to it
through the page. A browser that will not have them, or ends one without a word, has
it all done on the page, and is told of on the console: later, and the same picture.

## One sample a pixel

The edges are smooth, and the picture is as fine as the screen, because eight
frames or more are laid over one another. It is what lets the rest be afforded,
and it asks five things of whatever is drawn:

- **What is half there is a scatter of whole pixels,** by `grainAt(in.pos.xy)`,
  which is another scatter each frame and settles into a smooth half. One that is
  fixed to the thing never averages out, and is seen as dots. Nor does one of two
  things far apart in brightness, over any breadth: those are mixed before they are lit.
- **What moves by itself says how far it went** (`stirred.ts`), in the fourth
  number of its colour, or it is looked for in the wrong place and smeared. The
  trees do, and the plants in the rotor's air. Grass does not: its blades are too
  thin to be found again one by one.
- **The helicopter goes by its own frame,** as whatever is in its box does. What
  hangs under it goes with it but along the line it hangs by (`Scene.slungBy`), and its blades are looked for as
  far back as the rotor has turned (`SPUN`).
- **Where things rush past one another the past is let go of** (`SETTLE.apart`,
  `SETTLE.stirs`), on the further side of the edge between them and not on the nearer,
  and what goes by fast has more of its edge put back.
- **What is finer than a pixel is not left to the frames to find.** They find it by
  turns, and it crumbles as it is flown at: the gaps between a tower's boards are
  closed from where they are so fine (`Shutters` in `props/towers.ts`).

A picture is read finer than the frame's own pixels ask for (`matter/finer.ts`),
since there are more on the screen than it was drawn with.

A still picture says nothing of any of this. Whatever moves is looked at a frame
at a time, as it moves, and held to the same instant come to rest.

## The light

`Light` in `day.ts` is one record, written over each frame by `lightAt` for the
hour, which is the game's time and nothing else's. `KEYS` is the day as so many
hours, each lit by hand, and what lies between them is mixed. One light casts a
shadow, the sun's until it has set and then the moon's, and it passes from one to
the other while it is at nothing. A low sun and a low moon are turned up for the
land and not for the sky, as a lens is opened, or level ground had next to none of
either.

The sky is said once, in `matter/air.ts`: what colour it is each way one looks,
and how much of it lies between the eye and a place. The sky itself, the haze, the
smoke and the bake all read it, so the far sea meets the sky with no seam. The
clouds are said once too (`matter/clouds.ts`), and shade the land they stand over.
Their floors are at one height on the whole, each a little over or under the next,
and they are heaped the higher the more of a cloud there is below.
`sky-bake.ts` is that sky blurred, level by level: the last level lights whatever
the sun does not, and the others are what water and paint mirror.

`matter/film.ts` is the last word: the shoulder and the warmth of a film by day,
and by night an eye, which opens to the dark, and sees little colour but in what is
bright. It opens for the shade alone, so what the moon lights still stands out of it;
and the gold of a leaf is told later than the rest, since a leaf with the moon behind
it is as bright as the edge of a lamp's pool, and one was lime beside a grey one.
`test/light-sums.ts` is all of that worked out without a card, and
`test/day.test.ts` holds by it that every hour can be flown in.

What is too bright for the picture glows, close by as the renderer has it and out to
a good part of the screen by `bloom.ts`. A bulb a few pixels across is white
whatever its colour, so what tells a pad's lamp from a tower's is the glare round
it (`halos.ts`), which is never smaller than an eye can find.

By night `lamps.ts` says which lamps light anything on the screen, and
`props/bulbs.ts` draws them. A tree is told of the two that light it most
(`trees/lit.ts`). The beam under the nose is set for whatever it falls on, by how far
off that is and how pale, and goes on to the ground beside a tree that stands higher
than the lamp. A thing that must be found by night gives out light of its own.

## The weather

`weather.ts` says what there is of it at a time of the game: `WEATHERS`, the clear day
and the two others at their height, and `SPELLS`, when each comes in a round of
twenty-six minutes. All of it is worked out from the time and none of it from the last
frame, and the game never reads it: it moves no level's time.

**No pace may be what the weather changes, times the clock.** The clock is all the time
there has been, so a wind that is twice as hard at ten minutes in carries a drop
another five hundred metres in the frame it gets up. What drifts goes at one pace in
any weather (`DECK`, and the caps on the sea), and what the wind carries goes by
`blownBy`, all of the wind there has been summed exactly, times a number that is fixed
for the whole of a spell (`slant`). A storm blows the smoke harder and gusts it no more
(`Skies.blow`): a puff is where the wind of this moment would have it by now, and by
gusts as much greater as the wind it was whipped to and fro.

**A clear day pays nothing for it.** The lines for wet things, storm water, thick air
and the cloud that closes over are `matter/weathered.ts`, and are only in a second build
of each shader. `weather-builds.ts` compiles those once the first frame is drawn, and has
a pass draw with them in place of the first while there is any weather. So every one of
its lines comes to nothing as the weather does, or the change would be seen. A pass that
is to have one says its own layout, and not `auto`. Where a machine will not have one of
them, none of them is used and the sky is held clear: half a picture is worse than none.

Rain wets by the one rule whatever is not a leaf, bark nor the helicopter: darker, for
what drinks it, and smooth, with water lying level where it is flat and rings in that
where the drops fall. Stones and dead wood on the ground are only darkened, as much as
it is. What is the helicopter is told by its lacquer, which nothing else has
(`LACQUER`), and not by where it is: a box round it had the parcel in it, whoever is
winched up, and the pad under its tail. Nothing under the sea is wetted. What is smooth
mirrors the sky as it is drawn and not as it is let light the shade, or a wet pad is
paler than a dry one; and a pool seen from over it has more of it than so thin a water
would, or by day it is a stain. Painted things keep the colour they are seen by apart
(`sfMatte`), and are wetted there.

The sun behind the cloud is mirrored in nothing: `glints` (`day.ts`) goes as the cloud
closes, and every shine of it, on the sea, a pool and wet ground, is multiplied by that.
Lightning is under the cloud, and glints. The light a stroke adds is added to all that the
light is read as, the sky in the water among them (`struck`), but not to what a puff is
coloured by as it is let go (`air`), which it would keep: `airNow` is for what is coloured
afresh each frame.

Under the cloud the lens opens by day and not by night, and the shade is a cooler grey,
which `test/weather-light.test.ts` holds at every hour: the ground, a wood and the sky
are told apart, and nothing goes red or violet.

A drop is a streak from where it was to where it is as the eye goes, standing in the
world and hidden by what is before it, thrown out and down under the rotor. Lightning is
never more than three flashes in a second, which is as many as is safe for eyes that
flashing harms, and one slow glow for a player who has asked for less motion.

## The land

`ground-map.ts` paints the island from straight above at boot, in four quarters:
its colour from what each triangle is, how steep, how high, how wet and what
stands over it. `growth.ts` says what grows on each square of it, cropped grass,
straw, heath or bracken, and how thick the scrub is; the land is painted by it and
the plants stand by it, so they agree. `detail.ts` paints the close tiles, grass,
litter, rock, gravel and sand, which lie in the same texture after the quarters,
and `matter/land.ts` puts the two together by what the ground is and how far off.
Grass has its blades twice, close to and again in a larger picture out to 130 m, or
there was nothing between the near blades and the hill's own mottle. Stone is read
from the side it faces, and in a narrow band where it faces two it is read from both
and mixed: a scatter of the two never evens out, since the one may be in the sun and
the other in shade, and is seen as a weave. Its great forms, the chimneys and the
slabs, are kept stronger than anything a metre across, or a mountain has no size.

Past the edge of the game there are other islands, gone into the haze
(`far-land.ts`): with none, this one was a model on a table.

What the ground's fourth channel holds is kept over a half: Firefox takes the
colour away from a pixel whose fourth number is nothing, and the open land was
black there.

## What grows on it

- **Grass** (`cover-grass.ts` for which, `cover-grass-pass.ts` for how) is kept
  nowhere: each blade is worked out on the card, every frame, from a hash of its
  place, in tiles found from the camera (`cover-tiles.ts`).
- **Plants, stones and dead wood** (`cover-things.ts`): the small ones chosen a
  cell at a time as somebody flies by, the large ones, which give a hillside its
  scale, once for the island. `cover-choice.ts` lists what is in view, and
  `cover-kept.ts` is where nothing may stand: pads, packages, people, flags, fires.
  A plant is let in as a scatter over 28 m of the way or more and is whole before
  it is near (`COMES`), so that nothing is seen to shoot up, and dead leaves lie
  only where the land is painted as a wood's floor. A frond is read by how much of
  its picture a pixel covers, not by the longer way across it, or its leaflets run
  together.
- **Trees** (`trees/`): models of each kind made of cards of leaves, on images
  painted by code (`trees/paint-leaves.ts`). A tree far off has fewer leaves, each
  grown to cover for those that are gone, so nothing pops (`trees/distances.ts`).
  `trees/forest.ts` writes those in view into the groups each frame, and
  `trees/leaf-matter.ts` is how they are lit and how they bend. `TREE_SHAPE` in
  `arena.ts` is what the game flies by, and `test/canopy.test.ts` holds the leaves
  inside it. `trees/stands.ts` gives each the shape of where it stands, bare under
  its crown in a wood and clothed in the open, and `trees/skirts.ts` has shrubs at
  the feet of those at a wood's edge. Beside a fire they are singed
  (`trees/singed.ts`).

All of it bends in one air: `cover-air.ts` is `downwash.ts` and the wind said
again in the shader's language, and a test holds the two to each other. None of it
is solid, so nothing that looks hard stands over 0.6 m where a helicopter can fly.

## The water

`clear-water.ts` has its look, `CLEAR`, with every length in metres, and
`shoreField`, how far each place on the sea is from land. `matter/water.ts` draws
it: the depth's own colour, what it mirrors, the ripples, the surf. What it mirrors
is looked for in the frame itself, so it can only be what is on the screen, and is
never what stands on the near side of it, as the helicopter does. The sea is one
sheet to the horizon, and the land goes on down under it to `BED.depth`. A lake is
drawn over its own squares. The rivers are one sheet over the land's grid
(`river-sheet.ts`), since their runs double back on themselves; `falls.ts` finds
where one goes over an edge, once, and gives it its white and its mist. It is
white from its lip on, and the pool it leaves lies still. It is drawn out in
strands down the way all of it near by goes down (`evened`), not the way each fold
of the sheet faces, or they meet down the middle as on a feather; and it is white
wherever the sheet lands (`landedOf`), or it ends in a hem. Where a pool stands over
a drop the sheet ends well inside the hill, or the swell would carry it out through
the wall, and `cover-things.ts` lays stones along the rim. What
touches a river is put at the height it is drawn at (`scene.waterAt`), and the
helicopter hangs over a level that goes down evenly with it (`Waters.flownAt`);
a square's own level is metres over it at a fall. `mouths.ts` is
how far a river's brown goes on into the sea. `ripples.ts` is what the rotor and the
bucket stir.

Fresh water has more of the sky in it than flat water would, by how its ripples
lean (`SKY_IN`), and that goes by a slope with no least or most to it: held to
either it is two flat tones with an edge between. By night nearly all there is to
see of a lake is the pale sky low down that it mirrors, so it is the calm, paler
thing among the land, and no shadow is cut in it. The one lamp it is lit by is the
beam under the nose, always the first of the scene's (`BEAM_IN`): over deep water
there is no bed for it to light, and it is how high the bucket hangs that it shows.
The path of a high moon (`HIGH`) is short and broad, and is held down near by to
be broken light; that of a low one is long, and is left as the sun's is.

## The helicopter

It is of the sort of a Hughes 500. `heli-lines.ts` has its lines, which the
machine is built to, painted by and lit by; `heli-form.ts` lofts a skin through
them; `heli-mesh.ts` builds it, in its own frame, X ahead and Z up, the skids at
nought. `heli-paint.ts` paints it, unwrapped by nothing: seen from the side, from
above and from each end. `heli-draw.ts` places it, `heli-through.ts` draws what is
seen through, `heli-lamps.ts` its lamps and `heli-mirror.ts` what its lacquer
gives back. Its size for the game, `HELICOPTER.size`, is not the look's to change.

It is drawn a little off how it is flown (`stance.ts`): it bobs at the hover, which is
gone at speed, near the ground and for a player who has asked for less motion, and its
body rises and sinks on its skids, which stay where they are flown to. The game reads
none of that, and a height held is held exactly. What is lit, lamped, hung or cast by
the body goes by its matrix, and so goes with it.

Turning, the rotor is no blades but a disc of smears with no edge to it, the
fainter the brighter what is behind it (`rotor-disc.ts`). It mirrors the sky seen
low, and none of a lamp: a fire to one side made a plate of orange of it. What it casts is a pale
disc too (`matter/rotor-shade.ts`). The rest of its shadow is had
from a picture of it alone, a centimetre to a texel: the sun's map is fifteen, and
had no skids in it. Its belly is lit by the ground it is really over, and its lacquer
mirrors that (`heli-ground.ts`).

## The made things

`props/` has a file for each: pads, bridges, towers, crates, people, the bucket,
the rings and flags, the burnt ground. `props/maker.ts` puts them together from
rolled bars, plates and sheets, `shapes.ts` has the rounded forms, and
`props/coats.ts` the coats: a group's colour is a middling grey, and each corner
says what it is made of, so one group holds concrete beside paint beside rust.
What has no thickness, oil, soil, scorched ground, the dark under a crate, is no mesh
but a stain in a list (`props/laid.ts`). `props/rockfall.ts` is what has come down
across the ends of the bridges, and `props/hoisted.ts` the crate on its line, which hangs where the game has it and not by a swing of its own, and `props/sling.ts` the parcel on its webbing under
the helicopter and `props/slung.ts` the bucket on its cable. Both swing, by one
pendulum (`props/swing.ts`), about the hook and along what the rotor pulls by. The
game has the bucket straight down and fills and empties it there: so its swing is
drawn only, is held off a hillside and to 45 degrees, and is let out near the water,
which it goes into where the game says it does and soon hangs still in. What pours
from it and rings round it goes by where it is drawn (`Scene.bucketFoot`). Over the pad that is wanted stands a beacon
(`props/shaft.ts`), there to be found from afar: it is light in the air, fainter by
night, and thins out as it is come to. Round that pad the lamps are amber, the glare
and what they throw too (`Halos.want`, `Lamps.padWanted`).
`reliefs.ts` is the grain and the flaking too fine to model. A structure is drawn
inside the very blocks it is solid as.

What moves is in a `Mover`, and is written only when it has changed. `props/in-view.ts`
and `view.ts` leave out what is neither on the screen nor casts into it: one
answer, or a thing would go while its shadow stayed.

## Smoke, flame, spray and dust

`effects.ts` emits them into the renderer's particles, by rates in game seconds,
inside a ring a test holds them to, through one list written over each frame
(`bursts.ts`); `matter/smoke.ts` draws them, lit by the hour's air and red from under
by a fire. `pour.ts` is a tankful let go: ropes of water that fall, the splash where
they come down and the steam. `dust.ts` is what the rotor raises off dry ground, of
whatever lies there, which `underfoot.ts` reads from the ground's own picture: it
begins out from the middle, where the pad is that the player has come down to see. Off
wet ground it raises a little mist and nothing else (`wetted`), and off a beach less
the nearer it is to the level of its own water (`Waters.besideAt`). The
dust is lit as the ground there is, which `underfoot.ts` finds by looking toward the
sun for a crown or a hill: lit as in the open, it was the brightest thing in a wood.
`trunks.ts` is what a fire climbs. `column.ts` is the tall smoke over each fire, placed
from the game's time, so that a fire is seen across the island. The renderer draws all
the columns and then every particle, in no order, so a fire beyond another's smoke is
hidden by a sum instead: `column.ts` tells `Ours` how each column leans, and the
shader takes off what stands behind one by how much of it is in the way. Smoke of its
own fire hides nothing so.

## What it may cost

`quality.ts` is the ladder a machine that cannot keep up steps down, a rung at a
time and never back up: first the pixels the scene is drawn with, then the water's
finest ripples, half of what grows, and last the shadows, and fewer of the drops at each. The particles are never
taken, since a fire and a flare are found by them.

A phone (a screen no more than 500 points the short way) has a ladder of its own,
`PHONE_RUNGS`: its points are few and each has two or three pixels, held close, so
by a desk's rungs it was drawn one pixel for eight of its own and looked it. It is
drawn two each way to a point at the top, and steps down through five rungs. The
player may hold either ladder at its top, middle or bottom from the panel
(`Governor.choose`), and it is not stepped down then.

Judge a change at a window of 1728×1000 at 1.5 pixels a point, over a wood and by
a fire at night, which cost the most, on a clear day and in a storm (`?weather=storm`). And look at it from the chase camera, by day,
with the sun low and by night, close to and from afar, still and moving.
