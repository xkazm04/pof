# Art for The Ember Trail

I used the built-in image generation tool for this original artwork. The pass establishes the world. The cast sheet establishes the characters. I split the sheets, resized the art and encoded the WebP files with Sharp. The game places the titles, choices, numbers, lighting effects and weather at runtime.

| Source | Files in `art/` | Image references |
| --- | --- | --- |
| The pass | [`pass.webp`](art/pass.webp) | None |
| Traveler and companions | [`hero.webp`](art/hero.webp), [`fox.webp`](art/fox.webp), [`owl.webp`](art/owl.webp) | None |
| Item atlas | [`items.webp`](art/items.webp) | Cast sheet |
| Frame kit | [`brass.webp`](art/brass.webp), [`silver.webp`](art/silver.webp), [`choice.webp`](art/choice.webp), [`ornament.webp`](art/ornament.webp) | Pass and cast sheet |
| Hare and fire | [`hare.webp`](art/hare.webp), [`goldfire.webp`](art/goldfire.webp), [`skyfire.webp`](art/skyfire.webp) | Cast sheet |
| The lantern | [`keeper.webp`](art/keeper.webp) | Cast sheet |
| Bridge | [`bridge.webp`](art/bridge.webp) | Pass |
| Crystal lake | [`mine.webp`](art/mine.webp) | Pass |
| Camp | [`camp.webp`](art/camp.webp) | Pass |
| Storm gate | [`storm.webp`](art/storm.webp) | Pass |
| Beacon | [`beacon.webp`](art/beacon.webp) | Pass |
| Fog | [`fog.webp`](art/fog.webp) | Pass |
| Harbor | [`harbor.webp`](art/harbor.webp) | Pass |

## Generation prompts

The pass is opaque. The character, object and frame sheets use transparency. These are the prompts used to create the images, with line breaks for reading. You can rename characters or retune the game without regenerating them.

### The pass

```text
Original gorgeous professional 16-bit pixel art game BACKGROUND ONLY. Super wide 3:1 landscape panorama. A
side-on peaceful fantasy mountain pass at a blazing golden sunset. A dramatic, luminous sky with a round
buttery pale yellow setting sun in the EXACT horizontal center at 45% height. Sweeping peach, warm salmon
and rose pink clouds streak a dusky lavender to indigo upper sky, few tiny stars. Luminous hazy layers of
jagged violet-blue mountain ranges descend toward the center into a deep central valley, a winding golden
river like a ribbon far below. A slender fantasy stone beacon tower with conical roof stands silhouetted
atop a remote mountain spire slightly right of sun at 62% width, its roof thin and readable. Beautiful deep
teal and midnight blue pine trees frame both outer edges. Near the bottom a narrow horizontal walkable
grassy cliff ledge crosses the whole screen left to right with a very flat ochre dirt trail across it at 81%
height. Keep the middle 70% of that trail clear for sprites I will add later. Little clumps of coral flowers
and pixel wild grasses backlit gold on the edges, dark rocky soil and silhouettes at very bottom. Epic airy
distance, rich contrast between bright inviting luminous center and cool dark edges. Exquisite crisp retro
sprite art like a handcrafted 480 x 160 pixel game environment scaled up by nearest neighbor. Intentional
blocky square pixel clusters, stepped edges, clean pixel dithering, layered atmospheric depth, limited color
ramps, absolutely no smooth gradients or antialias. Full bleed illustration. No characters, no people, no
animals, no user interface, no lettering, no symbols, no frame, no foreground
buildings.
```

### Traveler and companions

```text
Original pixel art sprite sheet, very wide panorama aspect ratio 3:1. ON TRANSPARENT BACKGROUND, exactly
THREE separate complete full body sprites evenly spaced, side by side in 3 square cells of equal width. Use
only a single row. Padded margins, nothing cut off. Characters stand on same baseline. NO GROUND, NO SHADOW,
NO scenery, no labels, no border. Beautiful premium 16-bit pixel art fantasy JRPG, big visible square pixels
like each character is 64 pixels tall, pixels scaled up by nearest neighbor, crisp dark plum pixel outlines,
flat stepped shading clusters, limited palette with highlights, high detail but very readable expressive
chibi adventurers, two and a half heads tall, bright sunset gold rim lights.

Left third: a single young adult heroic traveler in profile looking RIGHT, windblown dark brown tousled hair
fringe, proud cute face with one big dark eye, wearing a vivid scarlet RED HOOD up and bright long red
mantle with gold trim billowing to the LEFT, dark teal tunic, belts, tall brown leather boots. Holding a
little square brass lantern in the outstretched hand on the RIGHT. The lantern is glowing bright yellow, no
outer glow. Firm stance. 
Middle third: a big majestic magical fluffy IVORY WHITE FOX spirit with large pointed ears, looking LEFT and
up with one large bright turquoise eye, elegant curved neck and tiny red markings on cheek, red cord collar
with brass bell. Sitting on haunches. Enormous plumy curling fox tail rising up on the right, with a bright
luminous MINT CYAN tip like a magic flame. 
Right third: a charming stout little OWL KNIGHT with brown and cream feathers and round face, gold eyes, in
a blue steel medieval sallet helmet with yellow feather plume, bronze-edged armor, blue scarf, holding a
round blue shield with gold star, faces LEFT.
Each one a single isolated silhouette in a separate third, generous space between. They are companions in
the same game. Absolutely no text, no fuzzy pixels, no blurring, no framing, no ambient
glows.
```

### Item atlas

```text
Create a SQUARE transparent pixel art item icon sheet for a fantasy turn-based adventure game. Use this
character art as a reference ONLY for chunky pixel style, color and objects. Draw 16 separate large icons in
a perfect 4x4 grid. Center each inside an imaginary square cell, generous equal transparent padding on all
sides. No frame or tiles, no text, no labels, no numbers. Each icon should look like a lovingly designed
inventory icon from a beautiful 16-bit pixel art game. Hard, sharp chunky pixel clusters with dark indigo
outer pixel outline and a few bright sparkles. Simple iconic silhouette, rich palette. Pixel art intended
for display 32x32. Everything fully visible. 
First row from left to right: one vivid orange-yellow golden flame with a white hot center; a big golden
round jingle bell with tiny red cord bow on top; brown leather hiking boot with white wing; a beautiful
square metal lantern with golden light like the traveler's.
Second row: a turquoise mint ghost flame like the fox's tail; an ornate blue and gold shield with central
star like the owl knight's; rolled parchment treasure map with red ribbon; a very ornate purplish red
leather CLOSED adventure journal with gold compass rose on cover and blue
bookmark.
Third row: golden feather quill; a single blue luminous crystal cluster; a tightly coiled rope; a golden
star with a trail of stardust.
Fourth row: small wooden sailboat red sails; an orange lit camping fire with logs; a grey stone beacon tower
with yellow light in top window and blue cone roof; a leafy green sprig with red
berries.
Crisp stepped edges on every shape with deliberately large square pixels, consistent iconic proportions.
Must be strictly 4 columns of 4 rows on TRANSPARENT background.
```

### Frame kit

```text
Generate the ornamental UI kit that goes with this pixel art fantasy game world. A SQUARE transparent sheet
containing EXACTLY FOUR SEPARATE ASSETS, arranged top to bottom. Gorgeous crisp authentic 16-bit pixel art.
Mostly thin, delicate warm brass gold metal trims and dark muted midnight indigo purple slate. Refined,
restrained, high-contrast. Sharp corners, little gold glints on the metal. Make each shape symmetrical left
and right. All interiors completely empty. No text, lettering, no scenes, no characters, no icons.
TRANSPARENT background between separate objects.
Across the TOP, one very wide and low, empty landscape rectangular button with aspect ratio 4 to 1. Subtle
dark plum-indigo enamel interior and elegant thin gold double outline with small ornamental stepped pixel
corners, plain edges so I can nine-slice.
MIDDLE section: two SQUARE empty character portrait frames next to each other, identical size, both have
fully transparent holes in the middle. One with ornate double gold pixel trim and small corner accents, one
with tarnished silver pixel trim. 
BOTTOM quarter: a single, very long and very thin elegant gold separator line the full width of the image
with a tiny ornate diamond shaped star like a beautiful compass and small intricate gold leaves either side
at its center, plain horizontal solid lines that get thin at the
tips.
Lots of transparent space between all objects. Keep all assets within the canvas. Clean hard pixel steps and
dark pixel outlines. Absolutely no extra assets and no text.
```

### Hare and fire

```text
A pixel art sprite sheet on transparent background. A single row of three separated full sprites evenly
centered in 3 square cells of equal width, very wide panorama aspect ratio 3:1. Just like this reference.
Same beautiful 16-bit pixel art game. Hard edges, visible pixel grid, chunky square pixels, dark plum
outlines, stepped cel shading and bright edge highlights.
On the LEFT only, a new full body sprite for the same traveler as the left of the reference, magically
transformed into a SMALL CINNAMON BROWN RABBIT. A sitting rabbit animal in side profile, looking RIGHT,
expressive sweet eye, two long upright bunny ears sticking up. Wearing the same vivid red hood and billowing
scarlet traveling cloak with gold trim and golden clasp. A tiny brass lantern in the front paw. Bunny legs
with no shoes.
In the MIDDLE, an isolated dancing magical yellow-orange pixel art bonfire FLAME, no wood or container,
climbing upwards, bright white middle, fire sparks curling off the top. Rounded flat wide
base.
On the RIGHT, an isolated dancing magical bright CYAN TEAL FLAME, no container, climbing upwards, shape like
swirling northern lights with a few bright gold sparks, luminous white core, rounded flat wide
base.
Each asset individually isolated and drawn completely in its own third, transparent padding between. No fox,
no owl, no humans. No background, no cast shadows or outer glow, no
words.
```

### The lantern

```text
Create a SQUARE pixel art sprite on genuine transparent background. A single large completely isolated
sprite for the emotional ending of the same original game. Reference image #1 shows our red hooded courier
on the left. What remains of that traveler after a spell is only their little shining brass lantern, hanging
mid-air by its handle, with two wisps of red cloak fluttering away dissolving into golden pixel flecks. The
brass lantern is the central subject, a large ornate golden lit rectangular hand lantern with a loop handle
and bright magical four pointed white star glowing inside. A loose bright red ribbon tied around its handle
streaming out to left as if carried on the wind, with a tiny decorative gold border dissolving into golden
glitter at the tail. A flood of firefly sparks and four pointed starlight rising upwards around this lantern
like a constellation. No floor, no shadow. Soft glow only inside lantern. Crisp highly readable mustard gold
outline and dark plum pixel edges. Premium retro 16 bit sprite art. Hard square pixels, limited colors and
stepped color clusters. No fox, no owl, no humans, no visible hands or people, no writing. Completely
contained within the square transparent frame, room at edges.
```

## Landscape prompts

Every landscape after the opening pass used the original pass as a reference. Insert its scene description at the marker below. Each one used an opaque background.

```text
New separate background for the next scene in this exact same pixel art adventure. Use the reference image
as style reference, matching the extra wide 3:1 ratio, perspective, scale of pixels, depth, and floor
height. Original, beautiful 16-bit pixel art game BACKGROUND ONLY. [SCENE] Make the central 70% of the
foreground safe to place character sprites: a continuous, perfectly horizontal walkable surface spans edge
to edge, side-on at 82% image height exactly like the ref. Gorgeous atmospheric depth. Crisp stepped edges,
blocky square pixel clusters, precise dithering and clean color ramps. Edge to edge. No people, creatures or
characters, no giant objects blocking the foreground, no framing, no labels, no UI, no lettering or
text.
```

### Bridge

```text
Twilight a little past sunset. Cross a high rope bridge over a waterfall gorge. The foreground trail in this
image should be the WOOD PLANK FLOOR OF THE ROPE BRIDGE itself. It is an old flat wooden bridge seen
directly from the side in a platformer, with large timber posts at the far left and right edges, hanging
warm glowing paper lanterns tied to the posts. Just a few low sagging thin rope railings BEHIND the walkway,
nothing in front. At the center in the mid distance, a breathtaking bright turquoise waterfall with several
cascades coming over mossy tall cliffs into mist. Layered dark teal pines and a few bright golden orange
trees on the rocky cliff faces. Deep periwinkle sky with peach pink clouds and first stars above center. No
sun. Tiny glowing fireflies, magical twilight blues, saturated
colors.
```

### Crystal lake

```text
Beneath the mountain, looking into a vast spectacular crystal cavern from a rocky trail. No sky visible. A
dark underground lake with mirror-like teal-pink reflections. Eye catching clusters of luminous icy blue and
turquoise gemstones rise from the water in the middle. Far behind them, tiny mine lanterns like stars and
massive ancient arches fading into deep violet mist. Magenta and indigo shades in recesses. Sparse pink
glowing mushrooms. Dark arching cave ceiling and stalactites overhead, framing the cavern at the far
corners. Foreground horizontal rocky path goes across the bottom, at same height as reference, kept clear,
lit by blue light and little golden lights in outcroppings. Beautiful evocative visual mystery. Cool bluish
turquoise glints and cyan glows.
```

### Camp

```text
Night on a high mountain plateau with a tiny, very bright orange campfire at exact horizontal center, very
low at 72% pane height, on the far edge of the path. Just a few logs blazing with a little curl of smoke
drifting towards top right. A little old keeper's campsite. Dark pine trees behind at the left & right. An
orange triangular pitched tent and travel gear stand to one side near the far left edge of the image. Darker
empty level grass path in front of this, warmly firelit. Above, an exquisite deep blue and purple night sky
with a luminous crescent moon at the right and a scattering of little stars. Magnificent soft pale green
rippling northern lights in the sky. Peaks across the valley pale violet and receding into distance,
hundreds of distant firefly lights twinkling far below. A calm, intimate, restful
moment.
```

### Storm gate

```text
A rough windswept high mountain ridge immediately below the stone beacon tower in the original illustration,
that tower now seen very close, looming ominously at center above the rocky side-scrolling trail. Night.
Ancient closed stone bell tower with a pointed conical spire and empty dark windows, perched atop a jagged
crag silhouetted by a dazzling fork of lightning in the clouds behind it. A winding staircase lit by faint
blue pinpoints climbs the last distance to a great arched door. The windows are unlit. Above, huge dramatic
rolling thunderhead clouds with hues of indigo, electric violet and fuchsia, a storm at sea. Below on each
side, layer upon layer of mountains, a sea of pale thick fog clouds. Foreground trail same position in the
frame but cobbled in wet slate, rocky edges. A few wet tufts of grass blowing in the wind. No falling rain
drawn, I add it later. Suspenseful and mysterious.
```

### Beacon

```text
Interior of the panoramic open-air TOP LEVEL of an ancient stone lighthouse tower, traditional fantasy
scene. Looking out from the lofty beacon chamber onto a vast starry night sky with a dramatic band of faint
stars and wisps of indigo clouds above a sea of fog and distant silhouettes of mountain peaks. Atmosphere of
anticipation. Beautiful dark blue arches arc overhead between large ornate stone columns, potted vines, and
tattered red banners tipped in gold at the outer edges, frame the image. One simple broad, elegant,
perfectly centered golden bronze BRAZIER like an empty shallow bowl for the beacon fire on a short thick
stone pedestal carved with ornate golden star designs. The brazier should be at x=50%, the bowl's rim at 60%
image height, around 13% image width, no higher than that. It is empty and UNLIT. A hint of magical orange
light glows from the carvings. Clear open sky behind this bowl where I can add the magic fire later. Large
slate paving stones in the floor across the bottom of frame, no holes. Great depth. NO fire, no sun, no
moon.
```

### Fog

```text
Somber ending scene at the river harbor at night. Thick translucent layers of moonlit pale blue mist have
rolled into a dark mountain valley. Many pine trees and a bleak and empty stone shore, dark purple and
periwinkle indigo. In the center is a luminous, brilliant cool white pearl moon, and on the water a
beautiful bright reflected path of silver light. A very distant, almost lost in the fog, solitary little
sailing ferry in silhouette with a single ragged brown sail high above, still visible near the middle
distance of the cold lake, drifting towards a cliff at the left. A broken mooring rope hanging off a post, a
few lonely rocks. The horizontal path at bottom is a completely empty, wide weathered wooden jetty, with
pilings at both far ends of the screen and two lonely warm hanging lanterns. Low contrast distant lights.
Melancholy.
```

### Harbor

```text
Triumphant joyful ending. A river harbor in a tall mountain valley at glowing rosy-pink sunrise. Morning
mists, sunbeams and mountains. In the exact center of this vista a charming wooden sailing ferry with two
splendid red-ochre sails set and gold detailing enters the harbor heading home, up close and prominent, bow
wave, tiny bunting, reflections dancing in golden green water. Impressive cliffs, and delightful clusters of
houses with stone walls, chimneys, red roofs and fantasy Tudor wooden balconies with cheerful flowers,
hanging laundry and trees, on the hillsides of the riverbanks to left and right. Seagulls. Across the
bottom, completely horizontal wooden jetty, with pilings at both far ends of the screen and two pretty
hanging lanterns. Celebratory. No priest, no crowd, leave room for player
characters.
```
