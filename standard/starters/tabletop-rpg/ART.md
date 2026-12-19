# Illustration sources

Briarbell uses original paintings from the built-in image generation tool. No image service is needed to play or edit the theme. [SHAPE.md](SHAPE.md) explains how to recolor and reuse the art.

The files in [art](art/) are the final cropped and resized WebPs. Sharp separated the sheets into transparent tokens, props and frames. All lettering, dice values and game information are rendered at play time. Always resize from the original generation when available. Repeated WebP compression softens detail.

## Generation prompts

These prompts are wrapped for reading. Substitute the following passages for `{style}` and `{layout}`, respectively. Reference names below refer to earlier generations in this list, before conversion. The second stair pass is the one in the game.

```text
Use case: illustration-story. Original high-end hand-painted fantasy adventure game illustration,
wide landscape 16:9 cinematic composition filling the image. Enchanting, dramatic storybook
wilderness, a touch of danger and endearing character. Beautifully stylized gouache, confident
angular brush shapes with dry-brush edges and economical fine ink accents, layered atmospheric
distance, sharp powerful silhouettes, graphic color design. Deep petroleum teal shadow, viridian
blue-green and luminous golden apricot sunbeams, accents of vermilion red. Sophisticated, richly
detailed, very clear at small size. No photo, no 3D render, no anime, no type, no letters, no
watermark, no frame or interface.
```

```text
This is a full-bleed illustration for a game background. VERY IMPORTANT COMPOSITION: stage the
ENTIRE subject of interest in the RIGHT HALF, around 72% across, its head ~32% down the image. The
LEFT 40% is quiet, deeply shaded dark teal forest or rock silhouettes, continuous scenery, no
important subject there. Light and drama on the right, dark framing foliage to the top and lower
corners. No visible adventurers.
```

## bridge

[bridge](art/bridge.webp) · 1592 px wide · quality 75

```text
{style}
{layout}
Our viewpoint is standing very small at the near end of a medieval, moss-covered cobbled arch bridge
above a roaring turquoise river gorge. The showstopper: a GIANT, wonderfully expressive, craggy,
broad moss-and-stone TROLL leans over the bridge from the right, extending one huge upturned palm to
us, expectantly demanding payment. His head is big, with enormous blunt nose, a single small tusk,
raised thick mossy eyebrows over small intense amber glowing eyes, great hanging beard of green
moss, broken crown of little curling tree branches, tiny bright vermilion mushrooms and tufts of
fern on his granite head and back. A brilliant orange-red scarf around his neck with small dangling
brass bells on a string. Immensely heavy and slightly comical, a formidable gatekeeper. A warm
lantern hangs from a stout wooden post at the right. Behind him a golden sun breaks through massive
dark pines and layered mist over the gorge. Across the winding bridge, just LEFT of the troll, in
the far bright peach sky gap near 56% across, rises a SINGLE slender ancient bell tower with a
pointed red roof high on a distant rocky crag and distant birds. Red and orange leaves frame the
foreground, a few flecks of gold drift in air. Strong depth, epic scale, warm rim light on the troll
and thick teal shadows.
```

## party

[fox](art/fox.webp), [raccoon](art/raccoon.webp), [owl](art/owl.webp)

Reference order — bridge

```text
Use case: stylized-concept. The reference is for painterly STYLE ONLY. Create a new WIDE 3:1 aspect
ratio triptych game sprite sheet. EXACTLY THREE big equally sized CIRCULAR portrait medallions in
one horizontal row, centers at 1/6 width, 1/2 width and 5/6 width. Each perfectly round gold frame
fits in its own equally sized square with a narrow margin. Each portrait is a CLOSE-UP HEAD and top
of shoulders of one unique anthropomorphic forest adventurer, expressive and lovable but badass,
with strong shapes readable in a tiny 80px token. They all look slightly to the right in a 3/4 front
view. Fantasy illustrated board game aesthetic. Match the lush hand painted gouache and crisp dark
ink lines, rich saturated jewel colors and warm glowing rim light on fur, simple design. Each frame
is the same handsome slim double-rimmed metal ring of warm weathered gold with tiny rivets. No parts
outside of the circles. Background OUTSIDE the three medallions flat uniform black.
LEFT token: handsome red fox knight, confident slight grin, pointed ears, brilliant orange fur,
creamy white muzzle, crimson scarf and polished steel shoulder armor. Background INSIDE circle is
warm dark burnt red with bright highlights.
MIDDLE token: roguish RACCOON ranger, gray with signature black eye mask and white brows, rakish,
clever smirk, wears a forest green hood up with a small gold feather tucked in the brim, leather
cloak. Background inside circle is rich emerald green.
RIGHT token: striking OWL wizard with huge luminous amber eyes, soft ivory white feathers and little
dark beak, royal purple subtly star-speckled wizard's hat at a jaunty angle, purple collar and small
golden crescent brooch. Background inside circle is luminous indigo-purple.
Must all be the same size, beautiful clear faces very large in their circular frames. No other
objects, no human bodies, no lettering whatsoever, no text, no numbers.
```

## props

[heart](art/heart.webp), [bell](art/bell.webp), [journal](art/journal.webp), [luck](art/luck.webp), [die](art/die.webp), [shield](art/shield.webp)

Reference order — party

```text
Use case: stylized-concept. A sheet of SIX separate fantasy tabletop RPG inventory item
illustrations for a hand-painted woodland board game, using the reference as the art direction for
gold rim lights, brushwork, tactile materials, charming shapes. 3 columns × 2 rows EXACT EVEN GRID,
wide landscape sheet 3:2, six equal SQUARE cells, NO grid lines, no borders. ONE very simple, highly
legible, centered isolated item per cell, large with good negative space margin on every side, NO
overlap. Everything floating against pure featureless solid BLACK, no cast shadows, nothing extends
beyond its own cell. Intricate but bold. Extremely clean silhouettes, beautifully beveled
hand-crafted edges and gold reflections from top left. All readable at 32px. Strictly NO typography,
NO letters or numbers anywhere.
Top left: a plump faceted shiny red ruby HEART gem (heart shape) in a simple thin beveled warm gold
bezel.
Top middle: small polished golden BELL, golden clapper, tied at the top with a jaunty red ribbon.
Top right: leather bound dark chestnut adventure JOURNAL viewed at a slight angle, little brass
corners, small golden leaf stamped into its front cover, vermilion red ribbon bookmark.
Bottom left: a bright emerald FOUR LEAF CLOVER on a graceful short stem, four gorgeous bright green
leaves with thin gold outlines.
Bottom middle: a dark deep teal crystal twenty-sided D20 die with elegant gold bevels between
triangular faces and one blank triangular face in the center. ABSOLUTELY NO NUMBERS.
Bottom right: crossed knight's short steel SWORD and brass SHIELD with a red enamel accent.
Just the six isolated items, considerable black gutters. Absolutely no text anywhere.
```

## frames

[card](art/card.webp), [selected](art/selected.webp), [gold](art/gold.webp)

Reference order — props

```text
Use case: stylized-concept. A sprite atlas of exactly THREE EMPTY HORIZONTAL wide button frames.
Match the reference's hand illustrated woodland fantasy game UI style, crisp painterly ink and
gouache with bright glinting gold, a little antique patina and tactile edges. Square sheet. One long
bar across each row. THREE SEPARATE long rectangular buttons STACKED VERTICALLY, identical widths,
plenty of pure black margin around each. Top frame centered at 19% height, middle at 50%, last at
81%. Front view orthographic. All on PURE FLAT BLACK background, no cast shadows.
TOP: elongated dark peacock teal enamel UI panel with a single narrow raised border of burnished
antique brass, corners slightly chamfered and neatly tipped with little stamped gold leaves, small
bright bevel on top, dark bevel on bottom. Clean, elegant.
MIDDLE: identical dark teal panel SELECTED with luminous warm golden fine double border, and
slightly more ornate gold leaf embossing at the corners. Glistening subtle gold glints on the metal.
BOTTOM: a luminous glowing honey-gold metal wide, horizontal button, blank center for dark text with
small engraved dark gold laurel leaves near the left and right ends and slim metallic gold bevel
edges and depth on bottom edge. Eye-catching and gorgeous.
All 3 must be wide ~5:1 ratio, have straight even horizontal top and bottom, thin straight strokes
and gorgeous polished metal contours, with vast BLANK flat lightly textured centers. Designs at the
very tips only. Please keep simple and subtle, with no central decorations or graphics. Strictly no
text, numbers, symbols, labels or additional objects.
```

## wolf

[wolf](art/wolf.webp) · 1220 px wide · quality 53

Reference order — bridge

```text
{style}
{layout}
Use the reference ONLY to match the art direction, landscape aspect ratio and world of this new
illustration in the same game. Completely different scene, no troll, bridge, or human characters.
The subject is a giant beautiful WHITE WOLF, fierce, regal, expressive and wild in distress. Lying
entangled in black thorny rose brambles in a dark, magical pine forest. The wolf's brilliant white
and gold-rimmed head dominates the right half of the frame, turned to the left towards us. It has
pointed ears, piercing ice blue eyes, a low snarl showing sharp fangs, long fluffy white fur with
graphic curves, golden late afternoon sunlight breaking through the branches behind its ears. A huge
forepaw trapped in an obvious snare of chunky dark violet-black vines with long, sharp thorns, which
wind up in tendrils around it. Intense blue teal shadows and lovely flame orange leaves and red
berries. Mossy ground, red mushrooms, exciting depth, distant forest bathed in mist. Magical and
dangerous. The creature clearly needs our help. No blood, no text. Wide landscape.
```

## mill

[mill](art/mill.webp) · 1070 px wide · quality 50

Reference order — bridge

```text
{style}
{layout}
Use the reference ONLY to match the art direction, landscape aspect ratio and world of this new
illustration in the same game. Completely different scene, no troll, bridge, or human characters.
A dramatic inside view of an abandoned FLOODED water mill in a magical storybook forest. A giant
wooden water wheel spinning out of control dominates the right half of the frame, flinging
glistening drops and white splashes up. Golden shafts of sunlight pour through gaps in the roof
behind it. Turquoise stream racing over the floor, winding perspective into sunlit forest through a
broken timber wall. A VERY CLEAR little rich red treasure strongbox with brass fittings and padlock
floating in the lower right-center near the camera on a wooden plank. Thick coil of rope, a few
floating loaves, burlap flour sacks, moss, ferns, flour dust in air, warm lantern overhead, timber
beams, abandoned medieval grain mill. No people, creatures or faces. Dramatic warm cinematic light.
No text. Horizontal, 16:9.
```

## stair

Intermediate painting

Reference order — bridge

```text
{style}
{layout}
Use the reference ONLY to match the art direction, landscape aspect ratio and world of this new
illustration in the same game. Completely different scene, no troll, bridge, or human characters.
A magical chamber inside the flooded base of a ruined bell tower in a mountainside. The focal point
is a small extremely bright turquoise-blue FIRE SPIRIT with two little shining eyes, flickering
weightless flame-shaped body, hovering low over the water on the right, reflected in dark rippling
blue water. A single prominent antique GOLD KEY with a decorative loop handle rests on a submerged
stone stair just beneath it. Low water-level camera. In the background a winding, broken old stone
staircase leads upward along the RIGHT EDGE to an arched doorway with apricot glow, narrow high
windows, shafts of orange-red sunset contrasting with the bright cyan flame reflection. Jagged black
vines and moss. Racing ripples, water pouring down the steps, magical sparks. Dark mysterious,
stunning, cinematic depth. Left half mostly shadow. No people, no words. Wide 16:9 horizontal.
```

## stair2

[stair](art/stair.webp) · 1200 px wide · quality 53

Reference order — stair

```text
Use case: precise-object-edit. Make only one change to this beautiful 16:9 horizontal illustration,
keeping the style, framing, and entire scene the same. REMOVE the big bronze bell at the top
center-right of the picture, so that more of the arched windows behind it and the warm orange sunset
sunlight show through in that spot. Keep the same dark left interior with near-black deep teal
shadow, rock arches, the stairs on the right, the cyan flame spirit and gold key, the water flooding
the chamber. No visible bell anywhere. No lettering. Do not zoom or crop. Keep original wide 16:9
landscape framing.
```

## gate

[gate](art/gate.webp) · 1200 px wide · quality 58

Reference order — bridge

```text
{style}
{layout}
Use the reference ONLY to match the art direction, landscape aspect ratio and world of this new
illustration in the same game. Completely different scene, no troll, bridge, or human characters.
The Thorn Knight. An imposing animated empty medieval suit of armor guarding a massive locked
round-topped wooden door on a high outdoor platform of a medieval tower. Intimidating medium close
up from below. A beautiful blackened steel closed jousting helmet at top right with a long crimson
plume. Two tiny burning red eyes inside the empty visor, wicked thorny black vines twist up through
the joints of the armor and out of the visor. Red scraps of cloth with bright golden trim. A
gleaming ornate sword in one hand held diagonally. A large battered shield bearing a simple gilded
four-leaf clover motif near its center. Tower stone stairs. Gaps between stone pillars left of him
reveal a mass of deep purple clouds, blazing vermilion and gold sunset on horizon, birds over
distant mountains. Embers rising. Strong, grim, unforgettable mini-boss. A majestic heroic fantasy
composition, clear silhouettes. No troll, no other characters, no blood. Cinematic wide landscape.
```

## belfry

[belfry](art/belfry.webp) · 1360 px wide · quality 69

Reference order — gate

```text
{style}
{layout}
Use the reference ONLY to match the art direction, landscape aspect ratio and world of this new
illustration in the same game. Completely different scene, no troll, bridge, or human characters.
Inside the open belfry as the sun sets. A tender magical reveal. CLOSE VIEW of an ADORABLE little
GOLDEN DRAGON HATCHLING in place of the clapper underneath the lip of a gigantic tarnished
ornamented bronze bell. The little dragon curls around and clings to a dangling thick vertical
silver chain, with a bright lock, that hangs down from inside the giant bell. His sweet expressive
head, big liquid teal eyes, big ears, swept back gleaming copper horns, curled tail and little
translucent folded orange bat wings, golden scales catching light, face the viewer with a vulnerable
look. The dragon is our dominant focal point, fills the MIDDLE RIGHT side, from 30% to 77% height.
The broad flaring beautiful bell rim arcs overhead at the top. Glimmering gold motes and thin wisps
of golden magic rising. Through two open arched windows behind we see a deep lavender sky with a
last vivid brilliant strip of vermilion and gold, distant purple mountain layers and twinkling
lights of a tiny medieval village far below. Moody deep teal silhouette of interior wall on left.
Soft amber light picks out the little face. No other characters, no text, no humans. Stunning
cinematic widescreen 16:9 horizontal scene.
```

## home

[home](art/home.webp) · 1180 px wide · quality 54

Reference order — bridge, party

```text
{style}
References are the same fantasy game. Use image 1 for art direction. Use image 2 to recognize three
party members. Create a NEW wide 16:9 end scene. Unobstructed wonderful triumphant view over the
saved medieval village at DAWN from the hillside. In silhouette from BEHIND three small heroes sit
together on a mossy stone wall in the right foreground taking in the view, golden sunrise rim
lighting them, tender intimate moment. Sitting shoulder to shoulder, little backs to camera:
anthropomorphic fox knight in red cape with bushy orange tail, hooded raccoon in green cloak and
striped tail, little owlet with purple wizard hat. These three little travelers only, NO FRAMES.
Keep ALL THREE heroes in the bottom RIGHT QUADRANT, just silhouettes each ~25% of image height. Tiny
medieval village of homey cottages with red roofs, with glowing warm windows along curling river in
central valley bathed in golden light. Flock of birds. Rolling hills rising to ragged blue mountains
beyond. A glorious golden sunrise and dazzling, otherworldly apricot pink clouds over the village,
amber sun disk about 67% across the image. Dark framing autumn maples and dark pines on edges.
Scarlet roses and shooting sparks drifting. The whole LEFT 1/3 is especially DARK forest silhouettes
with NO important details. No troll or bridge. No text. Horizontal, leave space above heads for the
view. Cinematic, final triumphant shot of a timeless countryside story.
```

## night

[night](art/night.webp) · 1180 px wide · quality 57

Reference order — home

```text
Use case: lighting-weather. Create the ALTERNATIVE ENDING of this exact illustration for the same
game, wide landscape. Preserve the style, framing, cinematic 16:9 horizontal viewpoint, same
landscape, same silhouettes. Change from glorious day to dark and cursed NIGHT. A luminous pale blue
full moon replaces the sun amid the starry deep midnight blue sky, violet cloud wisps. Three tiny
heroes on the right seen from behind huddled together, shoulders slumped, cold silver rim light on
their silhouettes. A MASS of enormous twisted black THORNY BRIARS with LONG sharp thorns has sprung
up in huge coils, like tentacles enveloping the village and mountains, slowly choking the little
cottages below, brambles silhouetted against the deep cool blue moonlight. Only a few tiny amber
windows glowing warm in the distance. Sparse fireflies and shimmering pale sparks on the foreground.
Dark silent mysterious and very sad. Mostly violet, indigo, black and cobalt blue and pale cyan
highlights. Strong storytelling. No rose blossoms, no sunny sky, no other characters, no lettering.
```

## flight

[flight](art/flight.webp) · 1160 px wide · quality 52

Reference order — belfry, home

```text
{style}
Two previous frames are references for the SAME small golden dragon (image 1) and the SAME village
(image 2). New illustration for triumphant ending of game. Show the wonderful golden baby dragon,
now FREED, FLYING very high above the storybook medieval hamlet with a playful triumphant grin,
wings fully outstretched and twisting in the air as he flies toward us, joyous. Head and body of
this dragon and warm rim-lit orange-gold wings all in the RIGHT HALF of the painting, a bright
dominant close shot, focal point at x 72%, y 42%. His curling tail trails golden sparks. Dynamic
sweeping aerial shot of wind and freedom. Bright sky with beautiful sweeping rose pink clouds and
blue sky over tiny red roofs of village, rivers, forest and teal blue mountains FAR below. Framed by
a dark belfry arch with some red leaves and roses on the left third of the picture, where the game
will put text. LEFT THIRD dark. Late gold sun on the horizon. A moment of triumph and joy. Do not
have a chain, lock, other heroes, people or bell in view. No text. Horizontal, 16:9.
```

## song

[song](art/song.webp) · 1170 px wide · quality 53

Reference order — belfry, home

```text
{style}
Use the first reference for the same tiny golden dragon. The second reference shows our same
medieval village. Create a NEW wide 16:9 horizontal illustration, the magical climactic ending. A
tiny golden dragon sings its first song of freedom under a luminous twilight sky. Its head is thrown
back a little, mouth open in a sweet song, eyes blissfully closed, wings held wide like an opera
singer. Perching on an old blue stone parapet amid luscious unfurling deep pink, red and cream
roses, in side view facing to the LEFT. Stage this SUNNY GOLD character prominently in the RIGHT
HALF at x72%, y44%, head about 32% down, endearing gesture and bright flowing shape. A curling
ribbon of golden particles and glowing rose petals swirls away from its lips across the rich indigo
sky. A thousand warm window lights and floating candle lanterns below echo its song in the valley.
Show a lovely wide view of the same distant village at dusk with violet mountain silhouettes and a
golden river in the distance. Across the image like waves, curving thorny rose branches are bursting
into great bright blossoms. Bold graphic shapes. Rich midnight-blue, violet, cobalt and rose,
glowing gold lights of enchanted twilight. The whole LEFT 1/3 is especially DARK forest silhouettes
with NO important details, for game text to go over that part later. No lettering, no musical notes
or glyphs, no chain, no bell, no other characters, no frame. Joyous, tender and magical, wonderful
storybook ending.
```

## tokens

[token-troll](art/token-troll.webp), [token-rope](art/token-rope.webp), [token-wolf](art/token-wolf.webp), [token-key](art/token-key.webp), [token-rose](art/token-rose.webp), [token-wisp](art/token-wisp.webp)

Reference order — props, wolf

```text
Use case: stylized-concept. A NEW set of six adventure reward icons in the exact same art style and
layout as the reference icon sheet, replacing all six objects. Keep the 3 columns by 2 rows, equal
squares, 3:2 horizontal sheet. No background elements or labels. Each is a single bold charming
painterly gouache style board game item, large, detailed, high contrast, with clean edges and a
narrow rim of golden light from the upper left. Generous pure BLACK around each item. Objects stay
centered in their own square. Readable at 36px. Woodland fantasy.
Top LEFT: Troll's favor, a chiseled chunky stone fist giving the thumbs up with a few bright green
moss tufts and a red mushroom on the knuckles.
Top MIDDLE: a beautiful fantasy white wolf's HEAD, 3/4 view turned toward the left, white ear tufts,
black nose and bright blue eye. Only the head and fluffy cheek fur, no neck, no frame.
Top RIGHT: a neat thick looped coil of tan hemp ROPE tied in the middle with a red leather strap,
strong silhouette.
Bottom LEFT: a single stylized ethereal, cute bright cyan turquoise flame-shaped spirit with two
little white dot eyes, flowing curved tips. No other objects.
Bottom MIDDLE: a chunky gleaming antique gold KEY tilted diagonally, elegant filigree large round
handle.
Bottom RIGHT: one magnificent blooming vivid red ROSE, mirroring the red ribbon color, two green
leaves and short stem, a few gold flecks.
Show all SIX illustrations isolated on pure black, 3x2 grid no divider lines. NO writing, NO
letters, NO numbers, NO cast shadows.
```
