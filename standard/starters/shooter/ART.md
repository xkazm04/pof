# Jackshot art

All pictures were generated for this starter with the built-in ImageGen tool and encoded as WebP with Sharp. Sprite sheets were sliced on transparent gutters, trimmed and scaled. The large source atlases are unnecessary at runtime.

The gun points right in its source image. Its pivot and the projectile origin move together. The arena uses upper-left sunlight. Keep a strong dark outline around new fighters and preserve the clear ground inside the outer ring. Keep lettering out of the art so the theme can rename everything.

## Generation record

The original prompts follow. Reference names indicate which earlier generations supplied the visual context.

### Canyon (`yard`)

`art/yard.webp`

<details><summary>Prompt</summary>

```text
Use case: stylized-concept. A finished professional hand-painted 2D game environment background asset, full bleed ultra wide landscape 16:9. The EMPTY wild west scrapyard canyon battle arena of an original vibrant, whimsical twin stick shooter. Orthographic high almost top-down view looking down at the ground, no horizon, slight view of fronts like a classic topdown adventure game. This is JUST the terrain. Exact composition: a HUGE EMPTY rectangular clearing of luminous warm honey apricot dusty sand, covers entire middle 82% width and 72% height. Soft subtle big patches of sunlit sand, scattered tiny pebbles, a few sparse tufts, faint curved tire skids, softly angular dry cracks and scuffs, low contrast variations. Nice clear even surface for action. Frame ALL FOUR EDGES with a narrow border of clusters of beautifully designed chunky graphic canyon scenery: at very top edge a rusty railway with wooden sleepers and an abandoned teal blue minecart full of amber ore, a few battered old wooden fence posts and a little orange pennant. At far left and right, terraced coral orange sandstone boulders with deep purple shadow facets, a couple plump blue-green saguaro cacti with pink flowers, a half buried huge old iron cog and chunky nuts and bolts, sparse desert shrubs. At bottom edge very close cropped foreground rocks, a bleached longhorn cow skull on one side, desert succulents and scrap. Perimeter decoration stays on extreme outer edge, no obstacles in clearing. Asymmetric, carefully composed and specific. Golden hour sun from upper left casts crisp dusky mauve shadows toward lower right. Rich gorgeous warm and cool color contrasts, clear bright yellow highlights, chunky stylized shapes, bold varied dark plum ink lineart, cel shadows, beautiful slightly rough gouache paint textures, French comic book illustration meets modern handcrafted indie cartoon action game. Carefully finished and graphic with broad readable shapes. No text, numbers, UI, characters, enemies, weapons, logos, borders, map markings, symbols, buildings in center, paths through center, water, sky, or perspective horizon. No pixel art, no 3D.
```
</details>

### Portrait canyon (`vertical`)

`art/gulch.webp`

Reference sheets used in order — yard.

<details><summary>Prompt</summary>

```text
Use case: stylized-concept. The reference is our wide background for a top-down arcade game, adapt this exact same canyon battle ground illustration to a VERTICAL TALL 9:16 portrait full bleed mobile screen. Redraw it as tall portrait with the exact same camera and setting and style, lighting and colors. Keep the tracks on the extreme top edge with minecart and fences. Keep cacti, pink flowers, machine parts and red rocks on the far left and right edges, a large closeup bleached skull, boulders and agaves at very bottom. Very important: keep the vast center area 82 percent width and 75 percent height clear for gameplay with just empty luminous apricot golden sandy ground with a few soft curved skids and sparse pebbles and cracks like in reference. Keep all props on the extreme perimeter. Orthographic, no perspective horizon. No characters, weapons, text, letters, labels, borders or UI. Crisp bold linework cel shaded hand painted gouache like the reference.
```
</details>

### Jack, revolver and robots (`cast`)

`art/jack.webp`, `art/portrait.webp`, `art/gun.webp`, `art/claw.webp`, `art/sting.webp`, `art/ram.webp`

<details><summary>Prompt</summary>

```text
Use case: stylized-concept. A TRANSPARENT 3 columns by 2 rows game sprite atlas, wide 3:2 landscape. SIX separate evenly spaced square cells in a regular grid, each contains exactly ONE complete, isolated sprite, no borders, leave clear padding on all sides in each cell. High quality actual usable sprites for an original arcade shoot-em-up. Charming handmade chunky 2D game illustration, bold near-black plum ink outlines and simple sharp cel shadows, lively silhouettes, saturated colors, dazzling little edge highlights, slight gouache texture like gorgeous French comic book art. Golden sun from upper left. Characters viewed from slightly above in topdown adventure game style front 3/4 view. Distinct simple color blocking readable at tiny size.
ROW ONE:
Left: Hero full body cute but fierce gunslinger white jackrabbit with two long swept back white ears with pink inside, determined large black eyes and dark brows, big round turquoise pilot goggles pushed up on FOREHEAD, flowing orange red neckerchief fluttering to left, small dark leather vest with a brass round buckle, chunky brown gloves and boots. Compact pose with tiny legs spread in action, looking RIGHT, both empty paws forward ready to hold a weapon but no weapon.
Middle: Isolated oversized stubby steampunk revolver hand cannon side view pointing horizontally RIGHT. Very chunky gun with dark gunmetal muzzle, shiny brass cylinder, teal enamel details, tiny brown handle sticking down, no hand.
Right: Large standalone head-and-shoulders portrait icon of the EXACT SAME hero white rabbit, aviator goggles on forehead, orange scarf, determined fierce eyes, facing right, head tilted, cocky grin. No frame.
ROW TWO: three enemy robots all facing LEFT towards viewer, dark blue-black inner machinery with gleaming vermilion red enamel armor and glowing bright yellow angry eyes.
Left: A squat red mechanical crab beetle enemy, four little steel legs, pinching claws, a big riveted crimson armored dome with one yellow angry visor stripe.
Middle: A flying yellow and black striped mechanical hornet enemy with two pale blue wings, red hot eyes and a pointy stinger cannon.
Right: Bulky heavy red armored robotic charging boar with two ivory horns, dark steel hooves, a low forward-pointing snout/ram and glowing angry yellow eye.
No shadows on ground, no effects, no scenery, no text, no numbers, no symbols, no cell lines. Transparent background, clean cutouts with negative space between sprites.
```
</details>

### Running, diving and results (`poses`)

`art/stride.webp`, `art/crouch.webp`, `art/dive.webp`, `art/cheer.webp`, `art/sad.webp`

Reference sheets used in order — cast.

<details><summary>Prompt</summary>

```text
Use case: stylized-concept. The white rabbit in the TOP LEFT of the reference is the game character. Draw a new transparent animation sprite sheet of ONLY this exact same character, with consistent proportions, white fur, swept back ears with pink inner fur, black eyes, big round turquoise pilot goggles pushed up on forehead, orange red neckerchief fluttering to left, small dark leather vest with a brass round buckle, chunky brown gloves and boots. No weapons. Same graphic near black plum ink outlines and simple sharp cel shadows, 2D hand drawn, golden rim light.
Six fully separated complete full body drawings on transparent background in a regular 3 column by 2 row grid. All facing RIGHT, same 3/4 view as reference. Wide 3:2 sheet. Leave clear padding in each cell.
TOP ROW is a run cycle for a game. Paws always forward in front of stomach, eyes fierce. 1. sprinting toward right in full stride, left foot forward right back. 2. Crouched low running passing pose with legs close together passing each other. 3. sprinting toward right in full stride, right foot forward and left back. Make sure boots are running in opposite pose to first.
BOTTOM ROW. Left: recklessly diving horizontally to the right, one fist out in front, scarf flying back. Middle: celebrating victory jumping in air, one fist high in the air with a huge happy open mouth grin and eyes closed, no props. Right: sitting on haunches somewhat dazed, slightly sooty and sad, bent ears droop, no props.
Do not include any enemies, shadows, text, letters, logo, frames or backgrounds. Empty hands. No ground or motion lines. All six poses equally sized, same character. Transparent alpha background.
```
</details>

### King Clank (`king`)

`art/king.webp`, `art/core.webp`

Reference sheets used in order — cast.

<details><summary>Prompt</summary>

```text
Use case: stylized-concept. The reference shows this game's cast. Match the BOTTOM LEFT little red crab robot's art style and materials. New transparent PNG asset containing TWO closely related big videogame boss sprites, wide 2:1, side by side, ONE centered in each half with clear separation between. No cropping. Front facing towards viewer, slight top down angle. The scorpion king is a massive, formidable, chunky mechanical bandit with six armored legs, two huge red hydraulic pincers out to sides, a low central dark angry face with brightly glowing yellow narrowed eyes, a little gold crown on his head, and a fat armored segmented scorpion tail which curves up behind the head to one side with a fat cannon stinger pointing toward the viewer. Bright red enamel, black steel with gold rivets. Big strong distinct silhouette, mischievous villain.
Left sprite: fully armored pristine red boss, a large central bolted armored breastplate under face.
Right sprite: same exact boss in same exact pose after taking a lot of damage, armor cracked and chipped, a broken crown, missing red armor panels reveal dark metal and a large bright glowing round yellow-orange furnace reactor core in center of chest, angry blazing eyes.
Simple and bold black-purple graphic ink outlines, warm cel shading, subtle gouache texture, saturated highlights on upper left like the reference. Both sprites well separated from each other and isolated on transparent background with negative space. No other objects, no effects, no shadows on ground, no UI, no lettering or labels, no rabbit.
```
</details>

### Brass interface and carrot (`hud`)

`art/plate.webp`, `art/heart.webp`, `art/button.webp`, `art/badge.webp`, `art/bolt.webp`, `art/carrot.webp`, `art/bullet.webp`

<details><summary>Prompt</summary>

```text
Use case: stylized-concept. A square PNG game UI sprite kit on fully transparent background. 2D hand drawn, whimsical western scrap metal arcade action game graphic design. Bold thick near black dark plum ink outlines. Gorgeous bright cel highlights on upper left, rich saturated shades. Simple chunky clear silhouettes that read at very small sizes. Warm brass hardware with rivets and deep dark midnight plum painted metal inner panels, subtle chipped enamel. Game assets that can be sliced apart. EXACTLY THREE HORIZONTAL ROWS, large even transparent margins between all objects. Everything seen flat, from directly in front, no perspective.
TOP ROW: a single very wide elongated horizontal BLANK dark nameplate banner with decorative small golden brass wings flaring out from each end, western shaped brass frame with a few bright rivets, totally empty flat near-black eggplant interior, very large plain inner area for future text. Centered, about five times as wide as tall.
MIDDLE ROW: three separate individual UI inventory icons evenly spaced. Left: a single big puffy shiny scarlet red heart with glint highlight and dark outline. Center: a thick golden six pointed sheriff star badge with balls on tips and orange enamel middle. Right: a single round blank dark button with a raised chunky gold brass rim and near-black center, no markings or holes.
BOTTOM ROW: three more standalone evenly spaced icons. Left: a bright teal lightning bolt with a thin cream trim and black outline. Center: a pristine slightly tilted bright orange carrot with three lush bright green leaves. Right: A bright shiny brass pistol bullet with a red stripe, tipped to right.
No other objects, no lettering or text or numbers or logos anywhere, no shadows on background, no overlapping pieces, all fully isolated. Transparent alpha background.
```
</details>

### Pepper (`fox`)

`art/fox.webp`, `art/fox-stride.webp`, `art/fox-portrait.webp`, `art/fox-dive.webp`, `art/fox-cheer.webp`, `art/fox-sad.webp`

Reference sheets used in order — poses, cast.

<details><summary>Prompt</summary>

```text
Use case: stylized-concept. A TRANSPARENT 3 columns by 2 rows game animation atlas, wide 3:2 landscape. SIX separate evenly spaced square cells in a regular grid, each contains exactly ONE complete, isolated sprite. Image 1 reference is our current character animation atlas. Image 2 reference shows the neutral pose and head portrait and our art style. Draw JUST a NEW HERO, matching this style and framing. EXACT SAME new character in every cell: a charming fierce little fennec fox wild west ranger with golden tan fur, enormous pointy ears with warm pale inside and dark tips, bright white fluffy cheeks and tip of tail, expressive golden dark-rimmed eyes, a worn brown cowboy hat worn between ears with a brass sheriff star, flowing bright scarlet red neckerchief fluttering to left, small turquoise leather vest, brass buckle, brown gloves and boots. Compact like the reference, big head, tiny legs, large tail. All facing right, ready to hold a weapon but no weapon, both paws in front, three quarter front view. Gold highlights on top left. Crisp simple cel shadows, lively silhouettes, saturated colors, dazzling little edge highlights, near-black plum bold outlines and slight gouache texture like gorgeous French comic book art.
Position carefully in a perfect 3x2 grid with transparent empty margins.
TOP ROW: left, standing in the wide leg stance neutral pose like the rabbit in top left of image 2 with paws held forward. Middle, full stride running with looking forward to the right, one foot forward and one back like top left of image 1. Right, portrait icon of same fox head and shoulders with cocky fierce grin, turned towards right, no frame, same as top right of image 2.
BOTTOM ROW: left, horizontally diving to the right with one fist in front of nose like bottom left of image 1. Middle, cheering with joyful smile eyes closed jumping with fist up. Right, sitting with sad eyes and droopy ears after defeat, hat askew.
Empty hands, no guns, no rabbit. All six completely separate drawings in a uniform grid. No shadows on ground, motion lines, frames, words or scenery. Transparent alpha background.
```
</details>
