# Picture and type sources

The illustrations were generated for this game with the built-in ImageGen tool. A new copy runs entirely from the WebPs in [art/](art/). The original Bay Pixel regular and bold typefaces are local WOFF2 files built from hand-authored glyph grids. System fonts provide backup glyphs.

The table lists the crop outputs in reading order. Widths are in pixels. The two people always occupy separate halves of a portrait sheet. The transparent sprites keep their alpha channel. Sharp handled slicing, resizing and WebP encoding. The total is 1,499,182 bytes. The game has no build step.

| Sheet | Reference | Files under `art/` | Widths |
| --- | --- | --- | --- |
| Cast | Original | `music.webp`, `photo.webp` | 370, 430 |
| Joy | Cast | `music-joy.webp`, `photo-joy.webp` | 370, 430 |
| Shy | Cast | `music-shy.webp`, `photo-shy.webp` | 370, 430 |
| Roof | Original | `rooftop.webp` | 960 |
| Views | Roof | `records.webp`, `crossing.webp`, `shelter.webp`, `pier.webp` | 682 each |
| Night | Roof | `night.webp` | 820 |
| Props | Original | `headphones.webp`, `camera.webp`, `diary.webp`, `calendar.webp`, `phone.webp`, `tape.webp`, `print.webp`, `star.webp`, `frame.webp` | 112, 118, 104, 116, 112, 147, 144, 100, 732 |
| Dates | Cast, Night | `music-date.webp`, `photo-date.webp` | 850 each |
| Group | Cast, Dates | `friends.webp` | 850 |

The frame stretches in nine slices. The text, tint, heart meter, sparkle and rain layers are separate from the artwork. Use `theme.json` for names and interface colors.

## ImageGen prompts

### Cast

```text
Use case: illustration-story. A transparent sprite sheet for a boutique indie pixel art romance visual novel. Landscape image 3:2, exactly two separate fully opaque adult character busts side by side, one in each half on a completely transparent background. Crop both at waist on bottom edge, leave clear margin over hair and to both edges of image, leave a completely transparent vertical strip between them, no overlap. Equal size heads.
Style: stunning hand-pixeled Japanese 90s anime dating sim, expressive attractive mature faces with very detailed sparkling eyes and blushed cheeks. Absolutely unmistakable chunky visible square pixels like a 360 x 240 native resolution game, clusters of square pixels with clean stepped edges, dark aubergine pixel outlines, limited harmonious palette, crisp detailed cel shaded planes, warm peaches and rich violets, golden pink sunset rim lighting, no blur, no smooth gradients, no anti-aliasing. Confident attractive and approachable. Both looking DIRECTLY at the viewer as if inviting the viewer on a date.
LEFT: 25 year old woman, sun-kissed light warm skin, wide sparkling amber eyes, playful open mouth smile. Voluminous wavy chestnut brown hair with dark plum shadows, caramel and rose peach highlights, styled half-up in a messy high bun with a cute white daisy hair clip, face-framing side bangs, gold hoop earrings. Coral pink loose slouchy knit cardigan over white tank top, large vintage pink and cream music headphones around her neck. Torso turned slightly towards the right, head tilted affectionately, flirty happy expression.
RIGHT: 26 year old handsome man, warm tan skin, lean, tousled thick wavy midnight indigo black hair with blue-violet and peach rim highlights, a few loose locks over forehead, beautiful deep teal eyes, charming small warm closed-mouth smile with a slight blush, silver small hoop earring. Teal ocean green unbuttoned collared overshirt with rolled-up sleeves over a white t-shirt, black camera strap around neck, holding small silver retro analog camera in front of his chest. Torso turned slightly towards the left.
Keep both beautiful adult characters on the same baseline, no scenery, no extra art outside subjects. No writing or symbols or logo or watermarks, no borders, no separation line, no frame. No chibi. This is pixel art.
```

### Joy

```text
Use case: identity-preserve. Use the reference pixel art transparent sprite sheet as an edit target. Make a SECOND pose for both of these two adult video game romance characters. They are visibly and endearingly flustered and delighted about something the player said. Keep identities, camera scale, costumes, haircuts, colors, pixel art style and sunset rim light EXACTLY like reference. Left woman is blushing deeper and laughing with eyes closed in two joyful arcs and bringing one hand to her cheek. Her daisy, pink and cream headphones and coral cardigan stay. Right man is also blushing deeply, with a much bigger open smile, eyes closed in two happy arcs, his right hand reaching up behind his neck shyly, letting camera dangle from neck strap. Maintain side-by-side separation, no overlap, transparent gap between them, frame from top of head to waist. Each subject entirely inside its own half, nothing cut off apart from waist. No text, no marks or floating hearts or shapes. Richly shaded attractive anime in crisp chunky square pixel art like a 90s Japanese video game. Genuine transparent background. 3:2 landscape.
```

### Shy

```text
Use case: identity-preserve. Use the reference pixel art transparent sprite sheet as an edit target. Make a SECOND facial expression for both of these two adult video game romance characters. They are both pensive and a little sad, unsure. Keep identities, camera scale, costumes, haircuts, colors, pixel art style and sunset rim light EXACTLY like reference. Left woman is looking off to the side, eyes downcast with tentative raised inner brows, lips pursed, lightly touching the headphones. Her daisy, pink and cream headphones and coral cardigan stay. Right man is looking down at the camera held in his hands with a disappointed, uncertain expression and closed mouth. Maintain side-by-side separation, no overlap, transparent gap between them, frame from top of head to waist. Each subject entirely inside its own half, nothing cut off apart from waist. No text, no marks or floating hearts or shapes. Richly shaded attractive anime in crisp chunky square pixel art like a 90s Japanese video game. Genuine transparent background. 3:2 landscape.
```

### Roof

```text
Use case: illustration-story. A full bleed widescreen 16:9 horizontal PIXEL ART background plate for a beautiful 90s Japanese retro dating adventure game. Stunning romantic glowing summer sunset seen from the rooftop terrace of a small seaside cafe overlooking a coastal Japanese city on hills and a bay. View looking over railing, no ceiling. Sky fills upper 55% with radiant sherbet clouds in gradients from soft lavender periwinkle at top through hot strawberry pink and apricot down to glowing creamy soft yellow at horizon. The round pale gold setting sun and its glitter path on the deep purple ocean EXACTLY CENTER of image at 44% of image height, surrounded by small pastel clouds and a few thin seabird silhouettes. Translucent distant mauve mountain headlands curve around bay. Layers of dreamy lilac and purple city buildings with glowing windows, rooftop antennas descending from left and right towards the sea, a small train bridge far below, details of everyday life. Thin black violet wire with warm round glowing fairy light bulbs gently swoops across the top corners framing sky, dark lush leafy vines at extreme side edges. Bottom third: dark plum wrought iron railing, potted plants and flowers, small cafe tables with cold drinks. Composition has a very clear central negative space around sunset visible between two foreground characters to be added later. Warm cinematic lighting. Distinct crisp nostalgic pixel art, very visible square pixels like 400x225 native resolution, pixel stair steps, pixel clusters and careful hand dithering, cozy, incredibly atmospheric, vivid colors, polished detailed art direction. No humans or characters, no text, no legible signs, no logos, no frames or UI, no black bars. The scene fills whole canvas.
```

### Views

```text
Use case: illustration-story. New matching pixel art scenery based on the provided reference sunset seaside town. A WIDESCREEN 16:9 background sprite sheet divided into a precise 2 by 2 grid of four equal full-bleed smaller widescreen pictures. Aligned in a grid, no gaps and no borders between pictures. Four DIFFERENT gorgeous locations in this same Japanese coastal town for the next scenes in the visual novel. Keep this same detailed hand-pixeled romantic summer retro Japanese pixel art style, crisp chunky square pixel clusters, dramatic cinematic lighting, nostalgic lush colorful periwinkle-plum shadows, warm punchy colors. All four are empty landscapes, NO humans or characters. Top LEFT: cozy retro RECORD SHOP interior during golden hour with vinyls on the wall, record player and rows of colorful LP sleeves, hanging vine plants, sun shafts entering large windows overlooking this bay. Top RIGHT: the seaside railway crossing seen from a sloping street looking down toward the bright turquoise sea on a hot sunny afternoon, a mint vintage Japanese seaside commuter train, striped crossing pole, telephone wires, pink flowers, blue sky and puffy clouds, sparkling ocean and sailboats. Bottom LEFT: a quiet glass bus shelter with a long wooden bench in this coastal town at rainy blue hour with colorful moody wet pavement reflections and pink hydrangeas, power lines, lights in the distance. Bottom RIGHT: a summer night festival on the seaside pier with a row of glowing lanterns overhead, cute warmly lit food stalls, a beautiful single burst of pink and gold twin fireworks reflected in the bay, indigo sky. No legible letters, text, watermarks, no panel frame lines. Four equal widescreen scenes with no space between them filling the entire canvas.
```

### Night

```text
Use case: lighting-weather. Reference sunset rooftop cafe pixel art is the edit target. Keep the same composition, perspective, every single object and faithful richly detailed pixel art style. Change only the time of day to MAGIC SUMMER NIGHT. An indigo blue deep violet night sky fading to fuchsia at horizon, sparkling myriad stars, two bright shooting stars and one small tilted crescent moon in the center. Magical meteor shower. Warm inviting lights dotted over hills of deep violet near-black seaside town. Illuminated train windows of a single train reflected in glittering sea with teal and pink highlights. The golden fairy lights and all cafe lights are glowing invitingly. 16:9 horizontal landscape, full bleed edge to edge, no text, no humans. Keep the vivid saturated colors and retro Japanese pixel art style. No large moon.
```

### Props

```text
Use case: stylized-concept. A vintage video game pixel art inventory and UI sprite sheet for a romantic seaside date simulator game. Transparent background. Crisp, chunky SNES-era 16 bit pixel art. Strong thick outline in very dark eggplant purple, chunky square pixels, limited colors, stepped line work, shiny white highlight pixels and clean rich clusters of color. Bright candy pink, scarlet, golden yellow, ivory, aqua and lavender. Each icon should look stunning and charming even at tiny 40 pixel size. No words or text, no writing or letters or numbers anywhere.
Layout: LANDSCAPE. Three horizontal rows, no visible grid. Top row has FOUR individual evenly spaced cute pixel art inventory icons: pink over-ear music headphones, silver and teal retro camera with a purple lens, a closed lavender diary with a pink heart buckle and yellow ribbon, a small pink and cream desk calendar with one red heart instead of a date. Second row has FOUR individual evenly spaced icons: a cute pink flip phone opened with a heart on screen, a vintage red and cream cassette tape, a slightly tilted instant photo print of sunset over the sea with a wide ivory paper border, a cheerful gold five-pointed star with two small sparkles. Third bottom row: one wide horizontal blank ivory pixel game dialogue window with a thick dark plum stepped pixel outline, pale peach inset stroke, pink shadow edge at bottom, small cute pixel gold stars in both top corners, entire middle blank. No extra decorations. Keep every element fully visible and completely isolated, straight-on and separate with wide transparent gaps and transparent margins, no overlapping parts. Do not include any background, characters or drop shadow outside the sprites. Real transparent background.
```

### Dates

```text
Use case: illustration-story. Create the ending scenes for these characters in a romance video game. The first reference is the character sheet and the second is the rooftop cafe at night. The desired asset is TWO widescreen landscape pictures stacked vertically, in a roughly square canvas. A clean straight horizontal cut exactly in the middle. Both scenes in matching beautiful vivid retro Japanese pixel art with visible clusters of actual square pixels, limited colors, detailed cel shading and highlights and fine stepped pixel outlines. Like high quality 90s Japanese video game pixel art at 360x175 native resolution. Match reference. Each picture is a separate romantic first-person POV date on this rooftop with only ONE person in the picture looking lovingly into your eyes, intimate close-up crop. Very clear foreground on both, intentional bokeh of warm rooftop lights and indigo night sky with glittering shooting stars behind them.
UPPER HALF of image: ONLY the same 25 year old woman from reference one, same coral cardigan and daisy in her messy half-up brown bun. She's on a date with the viewer on this rooftop at night. Her eyes are sparkling amber, her cheeks blushing. She has a shy confident very sweet soft loving closed-mouth smile. She is gently leaning in and offering the viewer her pink headphones, holding them out in the right foreground as if ready to put over our ears. Her face a little to the left of center.
LOWER HALF of image: ONLY the same handsome 26 year old man from reference one, same indigo tousled hair and teal overshirt and white T-shirt, on a date on the rooftop at night. He leans in, smiling softly and blushing. His beautiful eyes are open and looking at viewer. His retro camera is on the cafe table on the left. He is offering us one white daisy. His face a little to the right of center.
Make sure tops of the heads, eyes, nose and smile are in the upper 70% of EACH frame. No other people, no words, no letters, no watermark, no frame or border. Each scene is wide 2:1, the 2 scenes are stacked vertically on canvas with equal height.
```

### Group

```text
Use case: illustration-story. A single widescreen 2:1 full bleed retro Japanese pixel art illustration. Third ending for a visual novel game. First reference is the two adult character designs. Second reference is their previous two individual endings and should guide illustration style, composition and lighting only. One single image this time, no divider. Romantic starry violet summer night on a coastal rooftop cafe, warm string lights, sky full of stars and shooting stars over the ocean. A group of friends posing for a selfie. Same woman in the left half, same man in the right half looking into the camera and leaning close to the camera. Foreground between them a tub of pink, vanilla and chocolate ice cream with THREE small silver spoons. No words or logos on the tub. Happy, laughing, fun, affectionate. The woman has her eyes closed in two joyful arcs as she laughs and gives the camera a peace sign. Her white daisy hair clip, half-up messy brunette bun, gold hoops, pink cardigan and pink music headphones around her neck. The man is smiling with a playful wink. His tousled indigo wavy hair, teal open shirt over white tee, silver earring, camera strap. Clear silhouettes, close-up chest height, no additional people. Bright expressive faces softly lit by warm fairy lights against a beautiful cobalt sky. Richly shaded crisp true pixel art, visible clusters of actual square pixels with stepped edges and dark plum pixel outlines and peach rim lighting, no smoothing. No text or watermarks, no borders, no panel divisions. One horizontal wide landscape image.
```
