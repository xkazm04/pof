# Realtime visuals in the browser: a field guide from ten overnight games

Audience: the next builder (human or agent) who wants roughly this level of graphics in a three.js browser game.
Source: the ten `KNOWHOW.md` notebooks, `ASSETS.md` files and `src/`, `art/`, `tools/` trees under `C:/Users/kazda/kiro/poof-showcase/games/<id>/`, plus the playtest JSON in `poof-showcase/report-day1/data/<id>.json` (before) and `poof-showcase/report/data/<id>.json` (after).

How to read citations. `hex-tbs/KNOWHOW.md: Section` means the section of that game's KNOWHOW whose title follows. Bare paths such as `src/light.js` or `tools/heavy.mjs` are relative to `games/<id>/` of the game named in the same card. Numbers are copied from those notebooks; where a KNOWHOW says a number is noisy (shared GPU), the card says so. Nothing here was re-measured.

Three things to know before reading anything else:

1. **None of the ten uses WebGPU.** All ten run `WebGLRenderer` on WebGL2 with three 0.187.0 (r187), patching stock shaders through `onBeforeCompile`. A WebGPU/TSL path is untested territory (see section 5).
2. **Rocketbox was used in only two games**: `crpg-fallout` (five full bodies) and `battle-chess` (head meshes and head textures only; bodies, costumes and hair are procedural). The other eight have no Rocketbox; characters are Blender-python procedural meshes, mechs, vehicles, or flat painted illustrations.
3. **No game claims a locked 60 fps.** Every KNOWHOW that measured frame time did so on a shared GPU and says so; the numbers in section 1 come from a separate idle-4090 playtest.

---

## 1. Summary

### 1.1 The ten games

| id | Title | Genre and camera | Look target (one line) | Characters |
|---|---|---|---|---|
| mm-dnd-rpg | The Last Seat Home | first-person grid-step party RPG, snowbound 1930s Japanese railway platform | anime-styled 3D, 2-band cel shading, wet planks, paper lanterns, frost | procedural Blender, 190k to 213k tri hero meshes (mm-dnd-rpg/KNOWHOW.md: Portable rig and surfaces) |
| decision-hero-story | Be Me Till Midnight | timed-choice dialogue story, fixed painted-art camera | stylised AAA cutscene, dusk candlelight, blast light on glass | **no 3D characters**: static painted RGBA stills on 2-triangle planes (decision-hero-story/KNOWHOW.md: Flat dialogue illustrations) |
| browser-strategy | Driftmarket | high-oblique strategy, FOV 18 deg, 35 to 40 px/m | cheerful floating trading republic, teal water, terracotta | procedural Blender crew, 9 villagers 24,006 unique tris (browser-strategy/KNOWHOW.md: Personalising batched workers) |
| browser-arpg | Bells of Cinder Abbey | 3/4 top-down ARPG, 38 deg vFOV, burning gothic nave | cracked mosaic, stained-glass light on floor, embers, restrained bloom | procedural Blender, hero 73,594 tris, skeleton 21,540 |
| hex-tbs | Towers of the Tusklands | hex tactics, elevated camera ~34 deg vFOV | golden-hour steppe, long soft shadows, snowy range | procedural Blender, 49 troop skins + 17 mammoth skins |
| mech-shooter | Switchback Aces | third-person chase, sandstone canyon | hard single key, red-rock bounce, satin enamel on aluminium | rigid-assembly mechs (137,720 tris pilot) |
| jrpg | Knucklefall League | oblique turn-based 3v3 robot boxing, scrapyard at night | sodium floodlights, rain puddles, chipped enamel on steel | procedural rigid robots, 226,634 tris Rivet rig |
| crpg-fallout | The Town We Tow | isometric turn-based skirmish, 18 deg elevation | sun-bleached interstate, true-scale characters, baked bounce | 5 Rocketbox humans + procedural gear |
| wasteland-racing | Split the Floe | chase-cam racing on frozen sea | low arctic sun, blue pressure ridges, black open water | procedural tracked crawlers (147,022 tris) |
| battle-chess | A Murder in Four Takes | fixed master of an 8x8 board, silent-film staging | 1920s studio, arc lamps, black/silver/cream costumes | Rocketbox heads + procedural bodies |

Stack common to all: three 0.187.0, Vite 7.3.8, vanilla JS, `WebGLRenderer` (WebGL2), custom half-float HDR post chain, Blender 4.2 headless for geometry and vertex AO, image_gen for textures, procedural (synthesized) audio with no recorded clips, Playwright-driven `tools/shot.mjs` capture, `node --test` for geometry and rules. Third-party assets are rare: Rocketbox in crpg-fallout and battle-chess, three CC0 Poly Haven asphalt maps in jrpg (jrpg/ASSETS.md). Sources: each game's `KNOWHOW.md` opening section and `ASSETS.md`.

### 1.2 Measured results (idle RTX 4090, Chromium, 1920x1080, uncapped rAF; before -> after the night)

Source: `poof-showcase/report-day1/data/<id>.json` (before) and `poof-showcase/report/data/<id>.json` (after), field `frames` (fps, p50/p95/p99/max in ms), `loadSeconds`, `distMb`. "fps" is the uncapped frame count over the sample, not a vsync-capped rate. "Build" is `distMb` (MiB of `dist/`). Before = day-1 build; after = frozen build, so many "after" builds carry extra visual content and are not pure optimisations.

| game | fps | p50 ms | p95 ms | p99 ms | max ms | load s | build MiB |
|---|---|---|---|---|---|---|---|
| mm-dnd-rpg | 455 -> 580 | 1.6 -> 1.3 | 3.2 -> 2.4 | 19.4 -> 10.4 | 197.9 -> 123.5 | 3.8 -> 6.1 | 47.7 -> 49.6 |
| decision-hero-story | 822 -> 1408 | 1.2 -> 0.7 | 1.6 -> 1.3 | 1.7 -> 1.7 | 53.8 -> 18.7 | 3.9 -> 2.6 | 68.2 -> 177.2 |
| browser-strategy | 265 -> 378 | 3.8 -> 2.6 | 4.3 -> 3.1 | 4.6 -> 3.4 | 104.2 -> 50.5 | 1.9 -> 2.6 | 63.4 -> 93.2 |
| browser-arpg | 137 -> 298 | 7.0 -> 3.4 | 9.2 -> 4.0 | 11.0 -> 4.7 | 732.8 -> 12.2 | 13.7 -> 2.6 | 92.2 -> 76.7 |
| hex-tbs | 201 -> 273 | 4.9 -> 3.2 | 6.1 -> 6.4 | 6.7 -> 10.1 | 74.3 -> 214.1 | 3.8 -> 4.3 | 50.3 -> 81.6 |
| mech-shooter | 353 -> 357 | 2.1 -> 2.0 | 5.0 -> 6.3 | 19.8 -> 19.2 | 227.9 -> 40.7 | 3.1 -> 2.2 | 16.9 -> 24.3 |
| jrpg | 330 -> 430 | 2.5 -> 2.1 | 6.3 -> 4.3 | 8.4 -> 5.6 | 42.7 -> 21.9 | 2.4 -> 2.9 | 16.0 -> 17.3 |
| crpg-fallout | 316 -> 303 | 3.2 -> 2.4 | 3.7 -> 8.0 | 4.0 -> 9.8 | 20.6 -> 17.6 | 6.2 -> 3.1 | 51.4 -> 64.0 |
| wasteland-racing | 330 -> 369 | 3.0 -> 2.6 | 3.8 -> 3.5 | 4.4 -> 4.8 | 38.5 -> 20.0 | 5.4 -> 2.7 | 56.7 -> 58.0 |
| battle-chess | 212 -> 353 | 1.4 -> 1.2 | 35.7 -> 15.8 | 53.4 -> 36.0 | 453.8 -> 267.2 | 8.4 -> 3.5 | 50.5 -> 59.6 |

Reading the table honestly:

- **Biggest wins are in the tail, not the median.** browser-arpg max 732.8 -> 12.2 ms and load 13.7 -> 2.6 s (light-loop patch plus compile warm-up, card J2/J3); battle-chess p95 35.7 -> 15.8 ms (pass scheduling, auxiliary-view LOD, cold-start compile, cards J2/J7/J8); mech-shooter max 227.9 -> 40.7 ms.
- **Regressions are content.** crpg-fallout p95 3.7 -> 8.0 ms and hex-tbs max 74.3 -> 214.1 ms rose while the visual passes grew; the data does not say which pass. Do not read them as proof the techniques are slow; do read them as "still a hitch left" (section 5).
- **Median under 4 ms in nine of ten**, which is why every KNOWHOW instead tracks frame tails, not average fps. Submitted geometry is still heavy: 2.5M to 8M triangles per frame and 180 to 790 draw calls across all passes (mm-dnd-rpg/KNOWHOW.md: Light, mirrors and the draw budget; browser-strategy/KNOWHOW.md: Progress; hex-tbs/KNOWHOW.md: Find the expensive pass before cutting geometry; wasteland-racing/KNOWHOW.md: Budget after the full visual pass).
- **decision-hero-story is the cheapest renderer and the fattest build** (177.2 MiB, of which 69 PNG illustrations are 168,898,309 B on disk; decision-hero-story/KNOWHOW.md: Reuse by task). Its image-based approach is what buys sub-millisecond p95 at 1080p.
- KNOWHOW-side shared-GPU numbers are far worse for the same builds (for example jrpg p95 12 to 53.7 ms, crpg-fallout p95 38 to 40 ms, wasteland-racing whole-race p95 13.9 ms, mech-shooter High p95 21.1 ms). The two measurement sets disagree because the machine was contended; this is why the guide below repeats "compare same-scene, same-tick captures only".

---

## 2. Technique cards

Format: **Problem / Technique / Numbers / Where / Pitfall.** Games abbreviated by folder name.

### 2A. Lighting and baking

**A1. Two shadow maps: a cached static one and a small dynamic one**
- Problem: a long static set plus a few moving actors cannot share one shadow map at acceptable texel density.
- Technique: render static casters once into a fixed ortho depth map; give actors their own small map redrawn only when actors are present; or cache the static depth in a second render target and only redraw dynamic casters (blit then draw).
- Numbers: mm-dnd-rpg static 24 m ortho at 3072^2 (7.81 mm/texel) plus actor map 1536^2 over 6.4 m (4.17 mm/texel); against redrawing the whole 24 m it saved 287,171 tris and 5 calls (mm-dnd-rpg/KNOWHOW.md: Independent directional shadow projections). browser-strategy `sunCache.js`: extra 4096^2 target (~128 MiB; 2048^2 ~32 MiB), shadow pass 1.26M tris / 195 draws -> 422k / 101; zero unequal texels in the audit (browser-strategy/KNOWHOW.md: One shadow texture for moving and permanent geometry).
- Where: mm-dnd-rpg `src/shadows.js`; browser-strategy `src/sunCache.js`, `tools/auditShadow.js`.
- Pitfall: invalidate the cache if the sun, a fixed caster, or a depth-deforming shader changes (put wind/cutout casters in the dynamic group). Cutout/dissolve shaders are ignored by the override depth material, so give them an opaque depth twin (mm-dnd-rpg/KNOWHOW.md: Cutout shadows and a coherent dissolve).

**A2. Far fixed-sun shadow strip**
- Problem: moving PCF cascades lose far rock shadows.
- Technique: at load, project static far geometry along the light into a 16-bit depth strip; substitute it for the constant 1 at the far end of three's shadow fade (mech-shooter), or add a second wide ortho depth camera blended in by cube distance (browser-strategy).
- Numbers: mech-shooter strip 352x1,664 m in 1,728x8,192 (~20 cm/texel), ~40.5 MiB high / 10.1 MiB medium; first cascade texel 4 cm -> 2 cm (mech-shooter/KNOWHOW.md: Far shadows with a fixed sun). browser-strategy far sun 3072^2 (1536^2 medium) ~72 MiB, extent +-87 (browser-strategy/KNOWHOW.md: Extend a fixed sun without stretching the detailed shadow).
- Where: mech-shooter `src/farSun.js`, `test/farSun.test.js`; browser-strategy `src/farSun.js`.
- Pitfall: both depend on r187's shader chunk shape; mech-shooter keeps a 226 m live-range fallback and tests for it.

**A3. Baked vertex AO from Blender Cycles (the universal baseline)**
- Problem: cheap contact darkening on every GLB with no texture.
- Technique: bake Cycles AO into vertex colour (or vertex alpha) in the Blender export script; shader multiplies it into diffuse.
- Numbers: 10 to 12 samples typical (browser-arpg 10, hex-tbs 12, jrpg 12, mech-shooter 6 samples/8 rays at 0.68 m radius); mm-dnd-rpg 60 to 92 samples with 0.115 m distance, remapped into alpha 0.51 to 1 (mm-dnd-rpg/KNOWHOW.md: Lighting and baking, Baking pitfalls).
- Where: `art/forge.py` (browser-arpg, browser-strategy, wasteland-racing), `art/kit.py` (mech-shooter), `art/atelier.py` (hex-tbs, battle-chess), `tools/foundry.py` (jrpg, crpg-fallout), `tools/workshop.py` (decision-hero-story).
- Pitfalls (four, all hit in more than one game): (1) clamp colour to [0,1] before export; Blender 4.2.1 wrapped 1.0285 to .0285 in a normalized Uint16 attribute (mm-dnd-rpg, browser-strategy, battle-chess). (2) With 4x MSAA, thin triangles extrapolate interpolated vertex colour; declare `vColor` and other bake varyings `centroid` in both stages or you get black dots or one-frame blue flashes through bloom (decision-hero-story/KNOWHOW.md: Constrain vertex AO at a polygon boundary; jrpg/KNOWHOW.md: Stop blue flashes on subpixel triangles; hex-tbs: clamp before sqrt). (3) Mutually exclusive parts (helmets, a heart core) must be baked one at a time and staged apart, otherwise every variant shades every other (hex-tbs/KNOWHOW.md: Bake mutually exclusive headgear without ghost shadows; mech-shooter `art/kit.py isolated=`, Kestrel core AO .006 -> .542). (4) Bake pivot-hinged parts in their posed rest, or jaws bake to AO 0.000 and look self-lit (hex-tbs/KNOWHOW.md: Hinge and bake in the same frame).

**A4. Baked light fields (ground map plus probe volumes)**
- Problem: flat ambient, no bounce, floating props in a static scene.
- Technique: bake the static scene offline, sample it in a patched standard-material shader.
- Variants and numbers:
  - crpg-fallout: Cycles ground field 3072^2 over 44 m (`roadlight.webp` ~3.4 MB) plus two probe hemispheres 256^2 x 56 layers at 15.625 cm packed into one 2048x3584 `skylight.webp` (~1.2 to 1.4 MB). Bakes took 390 s (ground sky), 184 s (diffuse), 611 s and 810 s (volume up/down) on 5 threads. Local re-bake patches for the alternate layout, 441 s and 472 s (crpg-fallout/KNOWHOW.md: Freeze static geometry for lighting; Local light bakes for an alternate layout). Files `tools/light-scene.mjs`, `tools/sunlight.py`, `tools/pack-light.py`, `src/sunlight.js`, `src/lightGrid.js`, `src/lightPatch.js`.
  - mech-shooter: voxel raster, 256 Fibonacci rays per probe, L1 SH, lattice 64x20x424 at 4 m, two RGBA8 textures 4,341,760 B in memory (3,111,482 B file), 15 to 16 s bake. Applied to incident diffuse before the BRDF, never tinting emitters (mech-shooter/KNOWHOW.md: Two light transport volumes). Files `tools/bakeSun.mjs`, `tools/voxelTransport.mjs`, `src/irradiance.js`.
  - wasteland-racing: R16F height raster + 8-direction sky visibility + 12-step key march into one 1024x8192 RGBA8 for 272x2176 m (~27 cm/texel), 42.7 MiB default / 10.7 MiB medium (wasteland-racing/KNOWHOW.md: A static light field for frozen ground). `src/groundLight.js`.
  - jrpg: per-instance baked visibility and rain access for a shared instanced mesh, 36 rays over BVH of 456,320 tris, 5+3 bits per vertex in one 1024x540 R8 texture, with a SHA-256 header that fails the test on a stale bake; 0 extra draws (jrpg/KNOWHOW.md: Pack light and rain access per instance). `tools/pileShade.mjs`.
  - browser-strategy: contact AO baked per cargo arrangement into one RGBA channel per building of `art/deckAO.png` (332,182 B, ~22 mm/texel), pier sheet 1536x3072 (~1.15 MB) at 30 samples/m (browser-strategy/KNOWHOW.md: Swappable cargo shadows in one texture fetch; Bake diffuse contact on a long boardwalk). `art/proximity.py`, `art/pierShade.py`.
- Pitfalls: keep the live sun shadow in addition to the bake; rebake after moving any static scatter (crpg-fallout: a few cm gave a dark speck and second silhouette); GLB vertex AO double-counts cavities with probes (crpg-fallout crate median 65 -> 39, fix: keep cool fill and use sqrt visibility). Bakes are tied to geometry: add a freshness hash and a test.

**A5. Analytic lights and reflections that cost zero draws**
- Problem: repeated lamps, windows, bounce patches, sky reflection on armour; real lights or passes are too expensive.
- Technique: evaluate the light in the existing material shader from a handful of uniforms.
- Examples: mm-dnd-rpg lamp rows reflected analytically (`src/lampRows.js`, `src/gateLights.js`, 8 Gaussians), truss shadows by ray vs tie-beam plane (`src/canopyLight.js`, 0 draws), a whole 6.6 m lamp row in one material 3,940 tris / 3 calls (`src/lamps.js`); browser-arpg five world-space bounce ellipsoids (`src/bounce.js`) and view-space rim lobes (`src/figureLight.js`); hex-tbs analytic sky reflection on armour with no texture and no draw, three-lobe fur glint (`src/armorLight.js`, `src/fleece.js`); browser-strategy bounce from water traced against the existing sun depth texture (`src/waterBounce.js`, mill median luma 103 -> 108, ref 119); decision-hero-story blind slats projected from world space onto light 0 only (`src/windowLight.js`, 20.7% of key passes under 135 mm slats).
- Pitfall: three's `geometryPosition` in the fragment chunk is view space; recover world as `cameraPosition + (vec4(geometryPosition,0)*viewMatrix).xyz` (browser-arpg/KNOWHOW.md: Five diffuse return patches in world space). Guard double-wrapping of cloned materials (browser-strategy).

**A6. Moving lights without shader recompiles**
- Problem: adding or removing a three point light changes the light count and recompiles every standard material.
- Technique: keep a fixed light count (even at 0 intensity), or pass transient lights as `vec4` uniforms read by the patched shader.
- Numbers: mm-dnd-rpg 4 pooled `vec4` positions plus 4 colours shared by floor, station and snow; flash 29 ms rise / 178 ms cut (`src/spellLight.js`, `src/crewLight.js`). wasteland-racing spark light as one `vec4`, 13 ms rise, no recompile (`src/contactLight.js`). crpg-fallout 3 fixed point lights created at load, reused for muzzle flashes and then canopy pools (`src/localLights.js`). browser-arpg keeps a slash light allocated at 0 intensity.
- Pitfall: a fill light placed behind erased contact shadows in wasteland-racing; sun-direction-aware lights must use the same key vector as the bakes.

**A7. Contact shadows under moving feet and bodies (no shadow-casting planes)**
- Problem: grounding for characters in a lit set; hundreds of alpha shadow planes multiply the floor to black.
- Technique: analytic soft ellipses or capsules in the floor shader fed by foot positions.
- Numbers: battle-chess `src/grounding.js` packs 8 floats per ellipse, one-sided plane at y=0.006, 304 -> 264 calls (battle-chess/KNOWHOW.md: Project tight moving contact shapes). jrpg `src/soleContact.js` 2 `vec4`/foot, rounded-rect SDF + two exponentials, 0 draws, plus `src/groundShadow.js` two-distance penumbra (jrpg/KNOWHOW.md: Ground the boots). mech-shooter `src/receiver.js` capsule 1.031 m heel-to-toe, plus `src/contact.js` horizon AO 5 slices x 5 samples at 0.8 res (mech-shooter/KNOWHOW.md: Contact scale matters as much as strength). browser-arpg bakes a 1024^2 contact/lime/char footprint atlas over 24 m (`public/drifts.png`, 22,273 stamps; `tools/drifts.mjs`).
- Pitfall: a circular ankle spot failed (jrpg); a flat bottom-of-HUD gradient created a dark band (mm-dnd-rpg).

**A8. Environment probes from emissive panels**
- Problem: polished metal and glass look dead with no bright thing on screen.
- Technique: author a small HDR sky or studio dome with rectangular bright panels, PMREM it, and place the panels where the reference shows reflections.
- Numbers: jrpg 1024x512 float dome with nine panels (peak linear ~2.9), intensity .86 (jrpg/KNOWHOW.md: Put the reflection in the right place); battle-chess 768x384 HDR env with softboxes (battle-chess/KNOWHOW.md: Board and lighting); mech-shooter `PMREMGenerator.fromScene` once at (-4,3.4,-117), 256 px faces, gain 1.316 (mech-shooter/KNOWHOW.md: A once-per-load HDR probe in the actual set).
- Pitfall: set texture wrapping before PMREM (first upload locks sampling mode, wasteland-racing/KNOWHOW.md: Anchor the panorama to two directions); probe at the wrong place reflects mostly shade (mech-shooter at -26 m); select dynamic objects before streaming the first window or reflections turn blue.

**A9. Art-direct light with measurements, not by eye**
- Problem: "looks warmer" is not a fix; mean luminance can match while a region is wrong.
- Technique: compare regional statistics (RGB mean, luma p5/p50/p95, warm-pixel fraction) of the game capture vs the target in fixed crops, and ray-probe the cause of a surprising bright or dark patch.
- Numbers and files: browser-arpg `tools/light-audit.mjs` (playfield median luma 72 vs 57 at start; later 69 vs 72, combat 87 vs 89); mm-dnd-rpg `tools/lighting-samples.mjs` (equal mean hid 0.1% vs 28% warm pixels); mech-shooter `tools/probe.mjs`, `tools/palette.mjs`, `tools/lightStudy.mjs` (a hidden procedural mesa blocked a "mysteriously unlit" quarry, mech-shooter/KNOWHOW.md: Ray probes to art direct the sun); crpg-fallout `tools/exposure.mjs`; hex-tbs `tools/tonality.mjs` ("not a similarity metric"); decision-hero-story `tools/tones.ps1` 17 named areas; jrpg `tools/floorProbe.ps1` (bright 8.91% -> 1.61% of floor vs ref 2.09%).
- Pitfall: these metrics cannot see sliding feet, doubled edges or flare hiding the blade (browser-arpg/KNOWHOW.md: Production handoff measurements). A single global exposure fix is rejected in four games.

### 2B. Materials and texture authoring (image_gen to PBR)

**B1. Prompting image_gen for tileable PBR source**
- Problem: image_gen gives colour images, not material sets.
- Technique: prompt for a flat, orthographic, shadow-free albedo with an explicit grid layout, store the prompt next to the master.
- Recipe (verbatim pattern): `Use case: photorealistic-natural ... seamless tileable ... camera directly above, true orthographic ... neutral flat overcast lighting, only very short AO, no strong directed shadows ... no tracks/horizon/text`; for cutout sheets `TRANSPARENT background, two-column two-row grid, clear gutters, no cast shadows`; for atlases `EXACTLY FOUR EQUAL QUADRANTS` (mech-shooter `art/PROMPTS.md`; browser-arpg `ASSETS.md: Built-in image_gen prompts`; wasteland-racing `ASSETS.md: Built-in generation prompts`).
- Numbers: the output size is almost always **1254x1254** (tiles and atlases), 1774x887 (masks), 2172x724 (panoramas), 1024x1536 (portrait/illustration), 1672x941 (reference frames); see each game's `ASSETS.md`.
- Pitfall: transparent PNGs from image_gen carry orange RGB in "transparent" regions; always check the composite (decision-hero-story/KNOWHOW.md: What failed). Weapon-icon art from image_gen failed; rendering the game's own GLBs orthographically gave consistent silhouettes (crpg-fallout `tools/icons.py`).

**B2. Derive normal, roughness and wear masks from the albedo in a build script**
- Technique: central differences of a luminance proxy at one or several radii give a tangent normal; roughness comes from detail or chip signal; ship as WebP with packed channels.
- Numbers and files: mm-dnd-rpg `tools/pack.mjs` (normal XY in RG, inverse brightness to roughness in B, data maps loaded without sRGB decode); browser-strategy `tools/materials.mjs` (luminance differences at 1, 2, 4 px with weights 1, 0.6, 0.34); mech-shooter `art/maps.mjs` (five filtered bands 0, 1.15, 3.8, 11, 29 px -> `-nrg.webp`); hex-tbs `art/maps.mjs`; crpg-fallout `tools/maps.mjs` (albedo + normal + packed ORM; 46 maps = 83,945,784 px, ~320 MiB RGBA8, crpg-fallout/KNOWHOW.md: Decode oriented image bitmaps before touching GL); wasteland-racing derives at runtime in `src/surfaces.js` (154 lines, tile-wrapped, relief 0.85 enamel / 0.44 sea ice / 0.83 glacier).
- Pitfall: derived vector maps must not be treated as sRGB; check the tile histogram in linear space before picking shader thresholds (wasteland-racing/KNOWHOW.md: Grounding a large landmark: a 0.5 threshold erased nearly all cracks). A mirrored-repeat flip needs the normal component reversed (mech-shooter).

**B3. One tile, many surfaces: triplanar and part-local coordinates**
- Problem: UV-mapping every generated mesh; textures swimming on moving parts.
- Technique: triplanar projection in the part's own rigid frame (so scratches ride limbs) or in world metres (so seams vanish); one signal (chip) drives exposed metal, roughness and normal relief together.
- Numbers: jrpg `src/coatings.js` weights |n|^7, ONE 1254x1254 enamel image drives paint, bump, roughness and chips for all robots, wrecks, banners, hammer; fleet marks offset by the fractional part of instance translation, not `gl_InstanceID` (jrpg/KNOWHOW.md: Reuse a single paint texture across a fleet). mech-shooter `src/finish.js` three projected enamel maps with 6th-power weights, normals rotated by `normalMatrix` (mech-shooter/KNOWHOW.md: Keep surface relief in the frame of the part). wasteland-racing `src/glacier.js` triplanar in world metres, weights ~|n|^4 (wasteland-racing/KNOWHOW.md: Indexed pressure ice). hex-tbs soldier atlas: eight 512^2 tiles in 2048x1024, one material, per-vertex material index (hex-tbs/KNOWHOW.md: A skin assembled from reusable parts).
- Pitfall: in a tiled atlas pass derivatives of the continuous coordinate to `textureGrad`, otherwise mips go blurry at every repeat (hex-tbs).

**B4. Procedural per-asset PBR bakes for hero surfaces**
- Technique: write a tiny generator with physical dimensions and a deterministic UV function that outputs colour, height and roughness; apply through a shared coating shader.
- Numbers: browser-strategy `tools/relief.mjs`, `limewash.mjs` (two maps 1536x768, ~3.8 to 4.0 MB), `enamel.mjs`, `spume.mjs` (512^2, 669,842 B), `substrate.mjs` (1024^2 over 14 m, 21,553 stones, 1,636,195 B), `vapour.mjs` (96^3 R8, 884,736 B), applied via `src/coating.js`. wasteland-racing `src/snowGrains.js` 512^2 tile from 35,715 sheared caps, 24 ms in Node.
- Why: a sheet alone left the mill "too clean because every mark repeats at grain scale" (browser-strategy/KNOWHOW.md: Continuous plaster at the scale of a building).

**B5. Wear and damage as data, reset-able and deterministic**
- hex-tbs `art/patina.mjs` packs fade/damage/dust into a 512x512 lossless WebP (300,806 B), 2 bytes per vertex, regenerated byte-identically (hex-tbs/KNOWHOW.md: Weather many materials with one packed tile). mech-shooter `src/abrasion.js` stores cut depth in the alpha of a 512^2 noise, 139 scratch clusters covering 4.26%. jrpg `src/armourScars.js` ten procedural 224^2 strike templates in 1024x768 atlases (24 MiB mipped), max-composite so hits never heal, reset from pristine on rematch (jrpg/KNOWHOW.md: Deforming painted metal).
- Pitfall: cold per-impact noise generation cost 25 ms cold / 7 to 13 ms warm; precomputed templates took hit CPU median 9.02-9.87 ms -> 1.17-1.32 ms (jrpg/KNOWHOW.md: Reducing the hit cost).

**B6. Wet surfaces**
- mm-dnd-rpg `src/meltwater.js`: dampness smoothstep from one noise field, pooled below it, ripples with no simulation (0.652 m cells, 0.203 m/s); divide mirror by `1+0.837*max(peak-0.364,0)` to kill white diamonds. jrpg `src/asphalt.js` + `src/runoff.js` + `src/rainFilm.js`: render floor PBR, mirror and lamp streaks as three separate linear terms so glare can be tuned apart (median 117.8 -> 96.9 vs ref 95; jrpg/KNOWHOW.md: Measuring floor glare). browser-arpg `src/paving.js`: wet fraction subtracts indirect specular and blends a clipped planar reflection (reflect at 1280x720 or 640x360, no MSAA). mech-shooter `src/wetSand.js` and `src/waterReflection.js`: cheap SSR gated by reserved negative alpha, 18 steps (mech-shooter/KNOWHOW.md: Water reflection).
- Pitfall: a pure specular smoothing on oil produced a white slab at dusk; broad gradient alone gave a silky ribbon (crpg-fallout/KNOWHOW.md: Thin spills with a dense core).

**B7. Rule: paint far, model near**
- Keep foreground rocks, foliage, wrecks, cloth in 3D for parallax; use a painted plate only for the far horizon or distant flat set pieces (crpg-fallout/KNOWHOW.md: Original scene construction; battle-chess/KNOWHOW.md: Material scale). mm-dnd-rpg retired its painted carriage atlas (`art/carriage.png`) because it looked right head-on and failed in turns.

### 2C. Terrain and environment dressing

**C1. Streamed curved height field (a runner on a long course)**
- Technique: one layout per density; 32 m patches built 7 rows per frame; matched normals on shared rows; reuse GPU buffers; prefetch placement runs.
- Numbers: mech-shooter crossing CPU p95 26.48 -> 7.82 ms (medium 4.8); instance placement cache crossing p95 15.93 -> 2.38 -> 1.25 ms; bufferData bytes 50,313,408 -> 21,895,632 (mech-shooter/KNOWHOW.md: Streaming a curved height field; Cache placement runs).
- Where: `src/washGrid.js`, `src/terrainStream.js`, `src/instances.js`, `test/stream.test.js`, `tools/route.mjs`.
- Pitfall: keep distances in course space (station, lateral offset) until placement; applying the offset twice misplaces everything at bends.

**C2. Terrain grading and one-material distant buildings**
- mm-dnd-rpg `src/villageTerrain.js`: oriented plot per building, aprons blended by coverage/(.148+d^2); winner-takes-all gave 6.86 m/m seams, blended 2.91 max slope (mm-dnd-rpg/KNOWHOW.md: Grade a hillside before placing distant buildings). Distant village in ONE material with baked vertex colours, 43,560 tris, saved 12 calls (same file, Merge tiny distant architecture).
- hex-tbs keeps the gameplay height field (`src/topography.js`) separate from the visual soil surface; feet use solid earth (hex-tbs/KNOWHOW.md: Separate the soil surface from the gameplay height field).
- browser-strategy hillside: grid 256x440, near cells 25 cm, one survey function for vertex heights and the shading attribute (browser-strategy/KNOWHOW.md: Curving hillside in the actual game camera).

**C3. Grass and scatter that are validated against the ground**
- hex-tbs `src/meadow.js`, `src/thatch.js`: original 252,000 blades had 1,311 roots more than 3 mm above soil and 532 in pools; fix samples the real bed per blade, final high 235,368 blades (medium 119,542) (hex-tbs/KNOWHOW.md: Count plants by part of the battlefield). Overdraw: software depth raster at 1080p showed 4.67 samples/px avg, 44 peak; depth-sort blades by root, opaque writes, pixel-height LOD dropping midrib below 12.9 px; passing samples 1,680,308 -> 972,719 with 99.0% area kept (hex-tbs/KNOWHOW.md: Estimate foliage overdraw before trimming coverage). Validators `tools/meadow.mjs`, `tools/grassProfile.mjs`.
- browser-strategy `src/woodlot.js`, `grove.js`: trees placed on the actual grid triangle (analytic height was off by 59 cm; `tools/terrain.mjs` worst error 6.4e-14 over 225,280) (browser-strategy/KNOWHOW.md: Orchard on a coarse grid).

**C4. Distant fill that survives camera motion**
- hex-tbs `src/ridge.js` real ridge mesh 157 mm below the blend plus a finite sky plate eased inside the frame near pan limits (hex-tbs/KNOWHOW.md: Bridge the far camera with real geometry; Keep a finite sky plate inside the frame). mm-dnd-rpg `src/horizon.js`: 82 m cylinder with a single circumference and the same function reused for window reflection lookup (mm-dnd-rpg/KNOWHOW.md: Bind the same horizon to the sky and glass). mech-shooter `src/horizon.js` two displaced ridges 66,744 / 20,272 tris plus analytic canyon haze `src/aerial.js`. wasteland-racing `src/horizon.js` one sky function shared by object fade, PMREM and surfaces (fade 327 to 411 m).
- Pitfalls: constant fog colour creates pale cutouts against a textured horizon (wasteland-racing); a missing sampler binding silently reads black (mm-dnd-rpg); 36 scaled buttes read as grey discs (mech-shooter).

**C5. Indexed prototypes, offline LOD and bounded-cost rubble**
- wasteland-racing: 665,378-tri soup (76.15 MiB) replaced by 31 indexed prototypes with 11,131 placements = 1.79 MiB (wasteland-racing/KNOWHOW.md: Indexed pressure ice). browser-arpg `src/stoneCut.js`: 32 shapes of 24 to 76 tris instead of 2,946 warped icosahedra (119,460 tris); `src/geometry.js` keeps indices on merged geometry (wax 230,652 tris/21,624 KiB -> 85,656/3,068 KiB; stage geometry 44.21 -> 26.02 MiB). mech-shooter cobbles 24 to 36 tris per stone (was 100 to 130), 5,256 stones = 126,144 tris.
- Pitfall: `mergeGeometries` fails on non-indexed shapes (OctahedronGeometry is non-indexed, hex-tbs/KNOWHOW.md: Looping a distant file) and a non-indexed extrusion needs indices before merging with boxes (mm-dnd-rpg coach wall).

**C6. Prove that things rest on the surface**
- browser-arpg `src/support.js` convex-plane support with 600 probes vs real raycasts at 0.1 mm tolerance; 120 fallen timbers, min clearance 54 mm (browser-arpg/KNOWHOW.md: Rest a pile of boards on arbitrary stone). hex-tbs `tools/debris.test.mjs` caught 4 pikes floating 94 to 165 mm. decision-hero-story `tools/clearance.mjs` found 3.92 mm penetration; napkin 0.68 mm, menu 0.37 mm, candle 0.64 mm after (decision-hero-story/KNOWHOW.md: A rolled napkin with a contact check). Run on the exported GLB, not the script (wasteland-racing/KNOWHOW.md: Measure the real tool pivot).

**C7. One placement function for renderer and tools**
- jrpg `src/wreckLayout.js` feeds both the renderer and `tools/yardSurvey.mjs`; overlaps of 125 to 416 mm were found and fixed by survey, not by eye (jrpg/KNOWHOW.md: Measure the available depth). browser-arpg tests read the same layout the renderer uses (`test/candleLayout.test.js`).

**C8. Snow**
- mm-dnd-rpg sweeps profiles instead of spheres: `src/snow.js` 80 sections x 12 verts, `src/snowBank.js` 109,980 tris pre-cull, 19 mm cells in `src/snowCover.js`; strings of spheres gave repeating scallops. wasteland-racing `src/snow.js` 152,880 tris in ONE draw (42 m wide at 154 mm spacing; 55,104 on medium) and `src/snowRelief.js` reads the drift texture on the CPU without GPU readback.

### 2D. Characters

**D1. Rocketbox conversion (the two games that used it)**
- crpg-fallout: five rigs (Military_Male_05/06, Female_Adult_08/13, Male_Adult_11). Pipeline `tools/rocket.mjs` (FBX -> GLB with file filter) -> `tools/cast.py` (Blender) -> `tools/cast-maps.mjs` (TGA -> WebP body/head/opacity) -> `public/models/{scout,warden,rider,watch,viper}.glb`. Textures 1024^2 torso, 768^2 heads/cutouts. 9 bodies (4 party + 5 raiders) share all pose and shot code. Gear is procedural: `tools/kit.py`, `roadwear.py`, `groom.py` -> `equipment.glb` 27 pieces, 1.88 MB, 40,922 tris; hair kit 23,450 tris; arms 4 models 2,172 to 3,660 tris (crpg-fallout/KNOWHOW.md: Fit gear in the bind pose; ASSETS.md for blob IDs).
- Gotcha: scale per role by depth, not true scale: Cal ~100 px/m, Pike 66, lookout 54; cast scale +4 to 16% (crpg-fallout/KNOWHOW.md: Separate people from terrain). Face shading on reused heads by a painted orbit centred from the eye bone, one program for all heads (crpg-fallout/KNOWHOW.md: Face shading on reused skinned heads). Share the shader and carry costume as uniforms: programs 88 -> 62.
- battle-chess: Rocketbox Female_Adult_01 and Male_Adult_01 **head subsets and 768^2 TGAs only** (`art/heads.mjs` fetches, MIT notice). The FBX has **no shape keys**; `art/expressions.py` rotates weighted points about measured pivots (eye centres (+-0.0306, 1.612076, 0.095371) m), baking 6 morph controls into the face primitive only: 1,717 verts (Queen) / 1,663 (men), +74,812 B ladies.glb, +225,136 B gentlemen.glb, no extra draws. Morph order differs per face: drive by name and reset every sample (battle-chess/KNOWHOW.md: Expressions from an exported rig). Lashes `art/lashes.py` 29/eye, +444 tris.

**D2. Procedural Blender characters and a shared "forge" library**
- Eight games author characters, props and vehicles in headless Blender python with one shared helper each: `art/forge.py` (browser-arpg, browser-strategy, wasteland-racing), `art/kit.py` (mech-shooter), `art/atelier.py` (hex-tbs, battle-chess), `tools/foundry.py` (jrpg, crpg-fallout).
- Budgets actually shipped: browser-arpg hero 73,594 / skeleton 21,540 / abbot 45,592 tris; hex-tbs equipped archers 41,032 to 48,454, mammoth 228,638, fortress 195,302; jrpg Rivet 101,857 -> 226,634 (172,126 deformable); mech-shooter pilot 137,720 (21 assemblies), Kestrel 24,672 (10), payload 8,760; wasteland-racing crawler 147,022 (65 groups), 5 rivals share 38,240 source tris; battle-chess Queen 111,416, King 76,399, Bishop 59,749, Pawn 22,884; mm-dnd-rpg guards 191,992 and 213,400, passenger 200,560, hand 85,444 (these are not game budgets: 4.3M to 5.2M submitted tris/frame, mm-dnd-rpg/KNOWHOW.md: Light, mirrors and the draw budget).
- Pitfalls: author in metres, Y-up; Blender stores (x,-z,y) and glTF export flips V (use `1-uv.y`, decision-hero-story/KNOWHOW.md: Check the exported direction of a UV gradient); register joints before creating the armature (battle-chess); save/restore the Python RNG so adding geometry does not move later trims (browser-strategy, crpg-fallout `tools/span.py`); give the layout and the mesh independent RNG streams (wasteland-racing).

**D3. Rigid assemblies vs skinned rigs**
- jrpg builds each robot as one indexed buffer per moving assembly with fitting transforms baked, via `Press` in `src/fabrication.js`: 2,352 calls @1600x900 -> ~556 (jrpg/KNOWHOW.md: Press). mech-shooter and wasteland-racing likewise use rigid assemblies with solved transforms, not skinning (`src/kinematics.js`, `src/rig.js`). hex-tbs builds one skinned mesh from joint-local parts (part origin = joint) with optional parts by pivot suffix (`head__03`), geometry cached per model+palette, each instance owning its skeleton (hex-tbs/KNOWHOW.md: Mix parts independently within one skinned draw).
- Use rigid when the character is a machine; use skinning where cloth and bodies bend.

**D4. Faces and silhouettes that read at 18 to 60 px**
- mm-dnd-rpg: faces are 60 to 80 px high; broad sloped gradients, skinned lids/irises/teeth, no fine nostril marks; eye spacing 32.14 px, opening 7.41 px for the front actor (mm-dnd-rpg/KNOWHOW.md: Keep faces readable at distance). hex-tbs: faces 18 to 30 px at 1080p; convincing at 4K but teeth and eyes vanished (AO 0.08 to 0.10), so open mouths farther and raise tiny-surface brightness (hex-tbs/KNOWHOW.md: Read faces at 30 pixels). browser-arpg: carve a skull readable in under 32 px (browser-arpg/KNOWHOW.md: Carve a readable face in under 32 pixels). hex-tbs: change profile first (kettle brim, nape, locks); eye colour did nothing. jrpg: round white emitter eyes read as headlights, cyan diodes survive bloom.

**D5. Hair, cloth and hands**
- Hair: swept ridged ribbon locks, wind scaled by distance^2 from root (mm-dnd-rpg `tools/locks.py`, `src/hair.js`); BVH-fit locks via Blender `BVHTree` rays inward from 0.22 m (battle-chess); `centroid varying` for hair attributes under MSAA. Fur: hex-tbs `art/coat.py` `Combs.strand` guide-field strands.
- Cloth without a solver: fixed-length link chain `src/drape.js` 18 links + `src/mantle.js` 2,176 tris (browser-arpg); refresh-rate independence fix gain = dt/(dt+.056/rows) after a 60 vs 1000 Hz height difference of .951 vs .645 (browser-arpg/KNOWHOW.md: Fix refresh dependence in a cloth chain); length-constrained hanging standards `src/wovenGrid.js` 4 iterations to .123 um warp error (browser-strategy); three shape keys for a sail `src/sailcloth.js` with no per-frame vertex upload; pattern-cut coat panels, not 154 random strips (mm-dnd-rpg `tools/coattails.py`).
- Hands: rounded-rect palm, 20 verts per finger, topology-checked (V-E+F=2), grip solved offline against the exported handle (mm-dnd-rpg `tools/handform.py`, `tools/grip-distance.mjs`: finger gaps 8.3/8.1/9.7 mm -> 0.22/0.65/1.34 mm); battle-chess `art/hands.py`, `src/hands.js`.

**D6. The illustration approach (decision-hero-story): painted stills inside a real 3D set**
- Problem: 3D rigged or relief heads "acted against the painter's features"; a head can only turn so far before the projection reads as rubber (decision-hero-story/KNOWHOW.md: What failed). The owner's overnight revision removed all body and face animation.
- Technique: every pose is one image_gen 1024x1536 RGBA painting on a 2-triangle plane (1 draw), no warp, morph or rig. Acting is choosing a different painting per line, camera reframing and cuts. Gallery at the release commit: 44 dinner + 11 breakfast character illustrations plus listeners, inserts, guests, pilots and 2 skies; wide frame 1,006,240 tris / 302 calls; the relief variant was 204,446 tris heavier.
- Placing a print: `framePlane(rect, z)` multiplies size and offset from the art-board centre by (1 - z/3000) to cancel perspective at the home camera; art board 1672x940; camera 3000 units from the plane; off-axis projection keeps verticals straight; camera moves 17% translation + 83% projection offset (`src/illustration.js`, `src/composition.js`). Camera-only acting: duration max(2.25, 0.6+0.061*UTF-16 length); one shared zoom made two jokes read as repeated footage, so each line gets its own key (`src/dialogueShots.js`).
- Touching the real world: a depth matte writes `gl_FragDepth` along the underside of an arm so a real napkin sits in front of the fingers and cloth behind (`src/tableMatte.js`); contact shadow behind a flat print reuses the print's own alpha at high LOD, ~30 and ~125 design px diffusion (`src/printShadow.js`); a live phone screen is bound to a painted hand via measured edge vectors (`src/appointment.js`); painted pilots on a 3D hull map pixel to metre via an anchor and span (`src/rescuers.js`).
- Prompt discipline (`ART.md`): composition reference first, then isolated portrait for identity, separate directions for elbow/knee/shin; "identity-preserve. Alternative posture for the supplied portrait; keep exactly face, age, build, hair, stubble, rim light, jacket"; anatomy faults fixed by a localized second image_gen pass (impossible third knee, wrong-wrist bracelet, three-fingered hand).
- Variation accounting: `node tools/repeats.mjs` enumerates every legal route and counts repeated speaking art; initial 284 of 3,648 routes free of repeats, final all 3,648; keep that as a test invariant. Filename tests miss silhouette duplicates; review a 38-frame contact sheet (decision-hero-story/KNOWHOW.md: Protect the acting edit with a route test).
- Cost: 69 PNGs, 168,898,309 B, 108,525,172 px, RGBA8 mips 578,783,852 B (294,495,340 on medium); build 177.2 MiB. Medium tier decodes at 768x1152.
- Pitfall: alpha-test only gives jagged hair with a warm fringe; use smoothstep(0.096,0.949) coverage with discard below 0.038. Crossfading two mouths or eyes was rejected (both on screen). Per-line crop keys, not global zoom.

**D7. Instanced and batched crowds**
- browser-strategy `src/poseBatch.js`: RGBA32F `DataTexture`, 13 joints x 4 texels = 832 B per actor, fetch via `getIndirectIndex(gl_DrawID)`, custom depth material with identical skinning; shadow submission 102 -> 55 draws, 1 ms -> 0.2 ms; peak error vs `SkinnedMesh` 1.35e-6 m (browser-strategy/KNOWHOW.md: Instance independently animated people in WebGL2). jrpg `src/instancePose.js` 2 RGBA32F texels per bone, 26x116 texture 48,256 B, 116 poses 0.094 ms median CPU. hex-tbs `src/columns.js` distant marching columns: 35 near figures of 1,154 to 1,226 tris + 79 far of 312 to 336 = 68,446 tris in 6 draws, gait as per-instance vertex offsets with no skeletons.
- Stratify variant assignment: `(3i+4row+bit) mod 8` instead of uniform random, which gave identical neighbours (jrpg).

### 2E. Animation and feel

**E1. Monotone Hermite keyframes, zero velocity at extrema**
- The same 35-line idea appears in four games: harmonic-mean tangents, zero slope at reversals and plateaus, no ringing (mm-dnd-rpg `src/timing.js` 35 lines, framerate independent; browser-arpg `src/motionTrack.js` uneven-time rows; battle-chess `src/keyframes.js` with unwrapped Euler; browser-strategy `src/choreography.js`). All animation in these ten games is authored numerically; there are no imported clips.

**E2. Two-bone IK with an explicit pole**
- mm-dnd-rpg `src/twoBone.js` (knee projection (a^2-b^2+d^2)/(2d), tested on 100 positions); battle-chess `src/limbs.js` + `src/grip.js`; hex-tbs `src/rigMath.js` (lead palm limited to a sphere around the shoulder, stretch 5.7% -> <0.2%); browser-strategy `src/humanoid.js`; browser-arpg `src/reach.js` (wrist clamped 0.008 short of full extension).
- Pitfalls: reading the upper-arm transform before IK gives a stale first frame (crpg-fallout); Euler order resets across rewind (battle-chess gaze: restore head YXZ / body XYZ each reset).

**E3. Foot planting and gait driven by displacement**
- hex-tbs `src/footwork.js`, `src/sole.js`: foot plane from heel -55 / ball +160 / sides +-60 mm, sole error p95 102.2 -> 3.9 mm, 586/586 planted in a 42-action drill. browser-arpg `src/gait.js`, `src/footfall.js`: phase advances by actual post-collision distance (clock-driven stride slid at walls). mech-shooter `src/gait.js`, `src/treads.js`: 8 contact probes, p95 slip 20 mm -> 0, penetration 228 -> 23 mm. browser-strategy `src/draught.js`: four-beat quadruped, hoof drift 74 mm -> 2.93e-14. crpg-fallout `src/footwork.js`: lateral correction cap 158 mm (unbounded gave an 18 m/s swing).
- Pitfall: a world-space correction applied once at a mid-step can teleport (hex-tbs: step-phase reset 38.6 m/s; forced step-end 8 teleports); replay at several rates (18/24/30/40/60 Hz), a 60 Hz reversal of 39.33 m/s was invisible at 36 Hz.

**E4. Hit timing contract**
- Damage resolves in the rules immediately; the presentation maps the contact peak to a fixed phase. hex-tbs p=0.57 for every melee contact, rendered HP updated at impact (hex-tbs/KNOWHOW.md: Preserve gameplay while staging a scene). mm-dnd-rpg damage lands 0.44 s after action start, echo at 0.844 s, anticipation encoded as negative action time (-0.42..0 s). browser-arpg melee keys put the hit at key 0 with a wind-up of -640..-152 ms and recovery to +340 ms; hit-stop 35 ms (browser-arpg/KNOWHOW.md: Match the blow to a damage event).
- Reaction timing is separate from knockback: browser-arpg `src/reaction.js` ribs 27 ms, head 56 ms, arms/knee ~93 ms, end 288 ms; mm-dnd-rpg `src/stagger.js` ribs peak 87 ms, head 118, hands 224, hip 226.

**E5. Fixed step, input buffer, rate independence**
- mech-shooter `src/fixedStep.js`: wall-clock input edges consumed per 60 Hz step, real frame interval capped at .2 s; an 80 ms press is 19 px at normal speed and through a 200 ms hitch (was 19 vs 115 px) (mech-shooter/KNOWHOW.md: Sample input on the wall-clock boundary). browser-arpg `src/commands.js` 148 ms rising-edge buffer; mm-dnd-rpg `src/controls.js` 166/145/135/183 ms buffers per context and exactly 6 steps at 21 to 1000 Hz. wasteland-racing 120 Hz sim with a 100 ms clock-debt cap.
- Pitfall: lock-and-timer both advancing arrival let a held key skip a battle (mm-dnd-rpg `src/game.js`); time-only animation cycles slide.

**E6. Actions as pure functions of normalized time (reversible, skippable)**
- battle-chess: every action is a function of u, forward == reverse within 1e-6 units on 1,001-sample sweeps; rewind, skip and scrub all consume the same snapshots (battle-chess/KNOWHOW.md: Direction, interaction and regression). Same for the camera cut table `src/direction.js`.

**E7. Test animation without a renderer**
- Load the production GLB in Node with `GLTFLoader`, pose, `updateMatrixWorld`, use `getVertexPosition` for sole, knee, finger distances and sweep densely: mm-dnd-rpg 43 action phases, 575 poses, 13,200 samples (`tools/rig-check.mjs`, `tools/pose-pixels.mjs`); crpg-fallout `tools/pose-fixture.mjs`; hex-tbs `tools/skinFixture.mjs`, `tools/kits.test.mjs` (positions read directly from unquantized accessors, breaks if the GLB is quantized); battle-chess strips material/texture refs from the JSON chunk so it loads in Node. Single stills hide spikes: battle-chess found a 193 rad/s wrist jump only by sweeping at 1/1000 of the action.

**E8. Recoil and impact as closed-form dampers**
- mech-shooter `src/recoil.js` three analytic dampers (stem 44 rad/s, shoulder 28, aim lift 39), same solved pose for spawning shots, interpolation and drawing, tested at 60/120/240 Hz; do not shake only the render camera or the aim sight is delayed (mech-shooter/KNOWHOW.md: Recoil).

### 2F. Effects (fire, water, ice, sparks, smoke)

**F1. Fire**
- decision-hero-story ray-marches an explosion inside ONE quad: 48^3 R8 noise (110,592 B), 46 steps (23 medium), 12 overlapping spheres with SDF gap darkening, two independently transported velocity fields; dinner frame 886,990 tris / 296 calls. Fire level is a pure function of outcome and time shared by both cameras (`src/combustion.js`, `src/inferno.js`; decision-hero-story/KNOWHOW.md: An explosion that still reads at 90 pixels). Pitfall: mixing velocities across a spatial boundary makes streaks grow with time.
- browser-arpg attached fire: ONE `InstancedMesh` per actor, instance colour channels encode phase/brightness/drift; fire points 1,816 (794 medium); haze 48^3 R8 noise, 13 steps high / 7 medium; layered smoke planes cost 4 tris and 2 calls per plane, opacity cap per layer .124 (three layers at .36 compounded above 70%) (`src/fire.js`, browser-arpg/KNOWHOW.md: Separate a fire's clear base from the rolling soot). Emissive flame quads replaced spheres+sprites (-44,712 tris).
- crpg-fallout `src/fire.js`, `src/halation.js` (7 half-res passes, 14 tris, ~10.44 MiB at 1080p) hold the flame core; no numbers for the fire module itself in the KNOWHOW.

**F2. Water**
- browser-strategy (stylised lagoon): waterline fitted from the GLB (144x432 SDF, mean error 61.0 -> 4.1 mm), foam texture sampled twice, bow crest 9,384 tris one draw, planar reflection at 62% resolution (35% medium) with mirror-ray probes at 5 rises, baked periodic caustics 96 frames x 256^2 as one 6 MiB R8 array (browser-strategy/KNOWHOW.md: Fit a waterline from a GLB; Periodic caustics from projected rays; Holding a reflection against the waterline). Files `src/lagoon.js` + `lagoon.frag`, `mirrorRay.glsl`, `foam.glsl`, `caustics.glsl`, `bowWave.js`, `hullStrip.js`, `planar.js`, `tools/caustics.mjs`.
- wasteland-racing (open leads): moving contact map 64x88 m at 16 texels/m plus two RGBA16F 512x704 wave targets (5.5 MiB) at 60 Hz (medium 256x352 at 30 Hz); foam excitation x0.42 opening / x1.37 closing because a flat slab otherwise whites out the water (wasteland-racing/KNOWHOW.md: A moving contact map for open leads; Moving-domain shallow waves). `src/waterContact.js`, `src/waterWaves.js`, `src/buoyancy.js`.
- decision-hero-story: submerged hull cut by a plane (726 tris) into a 512-byte two-channel width texture, error 9.23 -> 5.24 mm; water jets 2,760 quads (1,472 medium) (`src/waterline.js`, `src/spray.js`).
- mm-dnd-rpg: puddle ripples without simulation (`driftRing`).
- Pitfall: an ellipse waterline gave a dark moat and foam ring ahead of the bow (browser-strategy); a binary moving flag switched foam off instantly (use a filtered speed, 1-exp(-6.79 dt)).

**F3. Ice and snow**
- wasteland-racing `src/glacier.js` (world-metre triplanar ice), transmission kept at ~53% inside shadow, refract eta 0.765 into a second layer sampling depth 0.019 to 0.091, minimum roughness 0.178 -> 0.251 to kill golden glints on blue planes (wasteland-racing/KNOWHOW.md: Grounding a large landmark). Cracks widened at grazing angles via smoothstep 13 to 52 m because a 0.223 m half-width fell below one pixel at 38 m (`src/fissure.js`). Calving: 35 watertight splinters per split in one draw (`src/floe.js`).
- mm-dnd-rpg ice on characters: three axes 60 deg apart at 8.7/10.2/12.4 cells/m, 46.3% less ice on face/eyes (`src/rime.js`); freeze holds by an analytic integral so skin, hair and cloth stop on one shared local clock (`src/frost.js`).
- browser-arpg frost sigil: radial frame nearest-of-18, 36 spokes too few, ice drawn after fire with `ONE, ONE_MINUS_SRC_ALPHA`; white stripe 3,134 px -> 567 (`src/rime.js`).

**F4. Sparks, spall, debris, chips**
- wasteland-racing `src/ballistics.js` (225 lines): one GPU-integrated instanced ring: 18,000 camera-facing grains + 358 solid fragments, 52 B/launch, analytic integration in the vertex shader, bounce keeps 27.6% vertical / 58.6% tangential; saw 24,300 grains + 237 chips/s (wasteland-racing/KNOWHOW.md: Two particle scales, one trajectory). Test `test/ballistics.test.js`.
- jrpg `src/spall.js`: ONE instanced draw per pass, <=256 bent flakes x 28 tris; `src/socketLeaks.js` keeps smoke stationary from a moving source via a WeakMap of first world pos. Gotcha: r187 colour varying is `vec4`; an RGB-only replacement fails to compile (jrpg/KNOWHOW.md: Flying plate fragments).
- crpg-fallout `src/spatter.js` pooled instanced quad draw (26 grit/road strike, 21 chips hard cover, 18 flecks on fighters); mm-dnd-rpg `src/surfaceSparks.js` emits from 431 area-stratified rest-space samples with triangle ID + barycentrics (862-tri batch, +2,586 tris / 3 calls); mech-shooter `src/spray.js` 156 puffs / 718 drops / 109 stones, one draw each.
- Pitfall (three games): velocity-aligned streak quads need the cross axis `(y,-x)`; `(-y,x)` flips winding and silently culls everything with no shader error (mech-shooter/KNOWHOW.md: Spray; browser-strategy/KNOWHOW.md: Turn spray into short streaks).

**F5. Smoke, steam, exhaust, volumes**
- browser-strategy `src/smoke.js` integral birth ticks, frame-rate independent, reset on >5 m jump; `src/vapour.frag` 10 front-to-back samples through a 96^3 R8 volume with a self-shadow probe toward the key (browser-strategy/KNOWHOW.md: Emit smoke from a moving stack). mech-shooter `src/jetFlow.js` raymarches exhaust inside a 12-tri box, 22 steps close / 14 rival / 12 medium, with refraction warping only the opaque scene via the shared 48^3 RGBA8 `src/airNoise.js` (442,368 B); `src/contrails.js` arc-length ring buffer 5,100 slots at 36 B/sample. jrpg `src/weather.js` rain and volume fog share the two floodlight cones; volume at 36% resolution (692x389 @1080p), 20 steps.
- Pitfall: banding blamed on the raymarch persisted with the raymarch off; the cause was a stamped service track in the wash texture (mech-shooter bell02).

**F6. Soft particles from resolved depth**
- mech-shooter: particles drawn in a separate scene after copying RGBA16F + resolved depth to single-sample targets (~24.9 MB at 1080p), `texelFetch(gl_FragCoord.xy)`, fade as the gap drops through .28 of particle width; GPU p50/p95 5.21/7.97 first, 2.63/2.79 repeat (mech-shooter/KNOWHOW.md: Let smoke read the surface depth). `src/particleDepth.js`, `src/lens.js`.

**F7. Trails and ribbons**
- browser-arpg `src/trail.js`: 88-tri strip, 45 point pairs, centripetal Catmull-Rom, record the tip on skipped sim ticks (a 121 ms frame lost the arc; `test/trail.test.js` checks 90 vertices identical after a 6-tick frame). mm-dnd-rpg `src/weaponTrails.js` 270 ms history at 120 samples/s. browser-arpg lightning `src/boltPath.js` 32 segments bisected 5x, seeded from endpoints (no sim RNG), 96 to 144 tris per link.

**F8. Keep additive effects inside the exposure**
- browser-arpg `src/radiance.js` emits `1-exp(-energy*rgb)` with `ONE_MINUS_DST_COLOR, ONE`; near-white pixels in the central region 4,877 -> 1,295, largest patch 1,070 -> 137 (`tools/flare-audit.mjs`; browser-arpg/KNOWHOW.md: Keep simultaneous spells within the screen's exposure). Complementary colours overlapped still go white (fire + ice).

### 2G. Camera and composition against a target frame

**G1. Fix a reference frame and diff same-size crops**
- All ten keep a `TARGET.png` (usually 1672x941) and compare area-averaged crops at the same size: `tools/compare.mjs` (browser-arpg: `node tools/compare.mjs 800x450 target check/t0.52`; nearest-neighbour thumbnails flicker), `tools/review.mjs` (browser-strategy), `tools/frame-match.mjs` (battle-chess). Capture at fixed sim times, not wall time: mech-shooter replays deterministically to a tick (`tools/track.html?ticks=168,174,180`); keys in `tools/shot.mjs` are wall-clock so leave gaps.

**G2. Back-project reference landmarks into the world**
- browser-arpg unprojects a reference crop through the play camera onto y=0 and places reflected lights by `M + (P-M)*(Z-M.z)/(P.z-M.z)` (browser-arpg/KNOWHOW.md: Project readable glass across wet floor). jrpg places lamp poles by unprojecting a 2D reference feature along the camera ray (`tools/measureRig.mjs`, `tools/pileLens.mjs`). mech-shooter places station geometry by projecting corners through the live camera and shadows by physical casters, not camera-fixed projection: a rock of height h casts from (x+107h/191, z-62h/191).
- Pitfall: a good point match can hide a 46 px hat error (battle-chess: sample finials, not head centre).

**G3. Cut cameras and framing solvers**
- jrpg `src/framing.js` two-shot dolly solver: per-fighter allowed offset interval, dolly back by gap/(2*slope) if disjoint; chasing the instantaneous pair moved the camera .90 m/tick, framing an endpoint at 63% of approach gave worst .37 m/tick (jrpg/KNOWHOW.md: Frame a crossing without chasing a jet). battle-chess `src/direction.js` is a pure function of normalized action time; `src/coverage.js` scores free-play camera against ~27 capsules, stateless per move. hex-tbs `src/camera.js` charge-aware damped azimuth spring, peak rotation 32.55 -> 20.06 deg/s.

**G4. Visibility is measured in projected pixels**
- wasteland-racing `src/chase.js`: the reference camera (46 vFOV, 7.48 m back, 2.984 m up) hid the road; play camera is 5.14 m up, 10.03 m back, pitch 0.231 rad; Node test projects real three cameras with a road point 18 m ahead and tread patches above 98% image height (wasteland-racing/KNOWHOW.md: Visibility lesson). battle-chess hand-vs-blade >87 px; hex-tbs closest 2 of 22 helmets 21.69 px -> 42.63 px; mm-dnd-rpg shoulders 18 px -> 40 px.
- The size rule at 35 to 40 px/m: a 3 mm rivet disappears; use 36 mm fittings and 178 mm shades, 22/12 mm mast not 17/9 (browser-strategy/KNOWHOW.md: Start with the camera).

### 2H. Post-processing and tone mapping

**H1. The common chain**
- All ten: linear half-float (RGBA16F) HDR scene target (4x MSAA high; 0 to 2x medium), depth kept for AO, bloom, grade, tone map last, HUD at native resolution after. Tone mapping specifics that were stated: ACES in the renderer at exposure 1.14 (browser-arpg), .988 (mech-shooter), .693 (battle-chess), 1 (jrpg), 1.05 (crpg-fallout); custom film grade with no ACES/AgX (decision-hero-story `src/grade.js`; mm-dnd-rpg and wasteland-racing state no tone-map curve beyond highlight rolloff). browser-strategy `src/finish.frag`: horizon AO 3 distances x 8 directions, grade, sharpen mix .746 town / .165 water, 2-level bloom; finish pass ~.29-.30 ms at 1080p, 1.24 ms at 4K.
- browser-arpg finish group GPU median 0.10-0.11 ms (colour copy, bloom, grade, hero crop). crpg-fallout `src/develop.js` 24 depth taps over .865 m, `src/halation.js` 7 passes.

**H2. Supersample then reduce**
- hex-tbs `src/resolve.js`: shade at <=1.5x per axis with a 4,665,600-extra-pixel cap (1080p shades 2880x1620), tone-map + sRGB first, then 4 bilinear taps +-.483 px and 15% clamped unsharp; neighbour-difference residual helmet/bow/ground 13.6/10.3/11.7 -> 7.3/6.0/6.0 vs target 7.1/5.1/4.4 (hex-tbs/KNOWHOW.md: Keep fine geometry calm at 1080p).

**H3. Film resolution decoupled from presentation**
- battle-chess `src/resolution.js`: scale by min(1, sqrt(budget/pixels)), High 2560x1440, Medium 1920x1080 w/ 2x MSAA; 4x MSAA at 3840x2160 would be ~380 MiB vs 169 MiB at 2560x1440; Catmull-Rom 5-tap output pass.

**H4. Depth of field from the HDR chain**
- battle-chess `src/focus.js`: 28 taps (14 medium) rotated Fermat disc at half res, near coverage accumulated separately (rejecting far samples left a razor edge on an out-of-focus hat), ~0.3 ms at 1280x720; `src/foreground.js` composites netting after focus into a half-radiance RGBA8 target. decision-hero-story `src/lens.js`: 22 taps (9 medium), ramp 19.4% -> 100% over 3,660 to 5,850 mm. wasteland-racing `src/focus.js` 42 taps (16 medium), 38 mm aperture, clamp 15 px (garage only).

**H5. Bloom artefacts**
- A subpixel triangle under 4x MSAA can put a one-frame blue core with a mustard halo through bloom with a clean console: jrpg found 62/12/1,319 outlier pixels in 3 frames via a 60 Hz sweep and `tools/haloProbe.ps1`; fix `centroid` varyings. Clamp before `sqrt`/power on interpolated colour (hex-tbs: 1200 -> 1 near-black pixels).

**H6. Medium tier**
- Every game has one. Typical contents: shadow map halved (4096 -> 2048, 3072 -> 1536), MSAA 0 to 2x, AO off, mirror resolution to 35% or off, fewer raymarch steps (mech-shooter 22 -> 12), pixel ratio .8 to .85, halved particle counts. Use `?quality=medium` (decision-hero-story, jrpg, hex-tbs, wasteland-racing).

### 2I. HUD and typography

**I1. System fonts, code-drawn icons, no font files**
- Nine of ten ship no font files (system Georgia/Palatino/Segoe/Bahnschrift stacks). battle-chess is the exception with a custom `public/fonts/studio.woff2` drawn in `art/letterpress.py` via fontTools. Icons are built in code: mm-dnd-rpg Path2D icons built once at a 32-unit grid (`src/commandArt.js`); jrpg SVG glyph lettering `src/lettering.js` and `src/commands.js`; mech-shooter vector instrument lettering `src/type.js`; wasteland-racing title as a 548x254 SVG (`src/title.svg`) with Impact at weight 400, spacing .026 em, -8 deg skew (900 italic filled counters, wasteland-racing/KNOWHOW.md: Use the installed face at its real weight).

**I2. Projective HUD and label solvers**
- mm-dnd-rpg `src/battleAnchors.js`: HUD uses the same rendered camera and logical canvas size, tested on 36 poses at 16:9, 2400:940 and 4:3. browser-arpg label solver: distance cost + obstacle intrusion + jitter penalty, replayed headlessly by `tools/label-audit.mjs` (24,344 ticks, 2,286/2,286 upgrade labels readable, p95 solver .085-.125 ms; 37 abrupt visibility changes remain). mech-shooter lock brackets sized in camera space: HUD units/m = H/(2 x depth x tan(FOV/2)). hex-tbs `src/captions.js` DOM-free badge placement, min clearance 45 px.

**I3. Honest information design**
- crpg-fallout `src/shotQuote.js`/`src/moveQuote.js`: AP before/after and cover as a filled shield or slashed shield "Exposed", never colour only; 3,552 label layouts verified (crpg-fallout/KNOWHOW.md: Cost honesty). browser-arpg health bar: ornate end caps drawn on top hid ~7% of range (29 HP looked empty); draw metal first, clip glass to full inner width last (browser-arpg/KNOWHOW.md: Never hide a nearly empty health bar). mech-shooter alert vocabulary: "SALVO ALERT" (enemy) vs "MISSILE LOCK" (own rack) after confusion.

**I4. Warm the browser's compositor, not just WebGL**
- First HUD paint is a stall source: battle-chess first result card 99.8 ms RasterDecoderImpl / 94.6 ms Dawn worker; fix: render the real controls dimmed and inert behind the opening card (battle-chess/KNOWHOW.md: Capture the frame outside WebGL). browser-strategy `stageHUD` mounts real panels inert at .004 opacity (zero alpha lets Chromium skip rasterisation). decision-hero-story warms 3 animation callbacks with real controls mounted under the loading cover, inter-frame gap 341 -> 24.1 ms. crpg-fallout `src/hudPaint.js`: `willReadFrequently` hint cut first damage-plate stall ~102 ms -> <80 ms; browser-arpg found that same hint made things worse (71.1 fps, p95 17.4 vs manual 54.4 fps; removed). Measure per game.

**I5. Responsive pitfalls**
- A 700 px width breakpoint misclassified 667x375 as portrait (browser-strategy; use aspect ratio); DOM HUD in container units (cqw/cqh) from a 1672 mock-up width (decision-hero-story `src/style.css`); decision-hero-story `tools/typeset.html` walks 3,648 paths and 85 caption variants at 800x450 to 3840x2160 measuring DOM wrapping.

### 2J. Performance and frame pacing

**J1. Measurement discipline (repeated in all ten)**
- Compare equal scene states by triangle and call count before attributing time (browser-strategy/KNOWHOW.md: Progress). Report p95/p99/max and counts of intervals >16.67 or >25 ms, not average fps; never add CPU and GPU times (they overlap); GPU timers via `EXT_disjoint_timer_query_webgl2` one sample in 4 to 8 frames, discard on disjoint (browser-arpg `src/passProfile.js`, hex-tbs `src/renderProfile.js`, crpg-fallout `src/timing.js`). `renderer.info.autoReset = false` and reset once per frame so counts include shadow/mirror/post passes. Triangle drops did not improve ms in browser-arpg (wax -6.5%: p95 16.9 -> 19.1); only memory savings were reliable. Profile the render callback, not raf-to-raf (battle-chess: a 100.577 ms callback used 5.3 ms CPU). Opt-in flags: `?profile=1|load|gl|frames|passes|waits|cpu|parts|cost`.

**J2. Warm every shader against the real output format**
- Problem: first use of a pass or material compiles on the render thread.
- Technique: `renderer.compileAsync(scene, camera)` with the renderer bound to the actual half-float target (final sRGB canvas yields different programs) inside try/finally; also draw hidden effects once; clear `scene.fog` during the second compile if materials differ by fog type.
- Numbers: browser-arpg ready 15.3 -> 6.1 s (with card J3), first-draw shader time 13,241 -> 4,614 ms; wasteland-racing worst interval first 9 s -> 75.2 ms at 85 m, startup 5.8 -> 2.8 s (a dummy single clipped particle warm-up still stalled 544.8 ms); battle-chess cold start 13.75 -> 3.40-4.0 s, 41 programs; browser-strategy construction events 133.5 ms and 59+136.1 -> 12.9 and 4.4 ms, 37 programs from frame one; crpg-fallout first frame 15.45 s -> 7.1 s (async compile) -> 5.9-6.4 s (88 programs); decision-hero-story newspaper pass 1188/1230 ms -> 0.6/0.6 ms CPU.
- Pitfalls: a lazily-added instance attribute changes the shader variant and causes a late compile (mech-shooter: initialise instance colour buffer with the first white slot); a layer that enables only unlit sparks changed the next shadow shader's program selection (battle-chess: 102 `GetShaderiv` events); forcing `getUniforms` on all programs gave no gain in three games; compile only reachable materials (browser-arpg 113 -> 105 programs, first-draw shader calls 783 -> 165 ms).
- Where: decision-hero-story `src/preflight.js`; browser-arpg `src/startup.js`, `src/combatWarmup.js`; browser-strategy `src/prepare.js`; wasteland-racing `src/finish.js`.

**J3. Patch three's forced-unroll point-light loop (r187)**
- browser-arpg `src/lightLoop.js` replaces the unrolled point-light loop with a dynamic-index uniform loop plus squared-distance sphere rejection (range 0 = infinite): with 25 point lights, shader-call time 13,241 -> 4,614 ms and ready 15.3 -> 6.1 s; keep the stock unrolled path if point-shadow sampler arrays exist; a unit test detects an upstream chunk change (browser-arpg/KNOWHOW.md: Keep the direct-light loop short). Pin three.

**J4. First-use stalls outside shaders**
- Texture decode/upload: use `createImageBitmap` with `premultiplyAlpha:'none'` and `colorSpaceConversion:'none'`, orientation chosen at decode, then `renderer.initTexture` immediately, spread under a budget: crpg-fallout 13 ms per frame yielding rAF, uploads 2.62 s -> .86-1.07 s; browser-arpg GL upload calls 634 -> 120 ms (browser-arpg/KNOWHOW.md: Fix ImageBitmap orientation at decode); decision-hero-story HTML image decode+upload 16 to 39 ms on first use. Shrinking textures did not shorten load in decision-hero-story (setup 2,227 -> 3,166 ms) or browser-arpg.
- WebGL2 sync fence after the first complete frame: browser-strategy first play delta 330 -> 9 ms; decision-hero-story polls `clientWaitSync(0)` every 8 ms bounded to 1,600 ms. mech-shooter rejected fences for steady pacing (bursts).
- Topology changes: wasteland-racing building 11 split meshes at once cost 24.49 to 40.24 ms each; an iterator that builds one section per frame from 141 m before the seam gave mean 2.52 / max 4.18 ms (`src/floe.js`, `tools/split-budget.mjs`).

**J5. Batching and instancing numbers**
- jrpg `Press`: 2,352 -> ~556 calls. browser-arpg `src/rigBatch.js` (instanced rigid submeshes, mirror-safe): opening draws 1,113 -> 577, late fight 1,478 -> 610, p95 8.6 -> 5.6 ms; `src/quadBatch.js` contacts and glows in 3 draws (1,493 -> 1,113). browser-strategy `src/batches.js` BatchedMesh + `WEBGL_multi_draw`: calls 338 -> 291; `src/pack.js` 7,700 parts in 44 ms vs 243 ms. mm-dnd-rpg `railSections` trims draw ranges along the track: 7.30M tris/402 calls -> 3.76M/193 with instanced halos (mm-dnd-rpg/KNOWHOW.md: Light, mirrors and the draw budget). wasteland-racing `src/staticBatch.js` (53 lines) classifies shadow-caster / mirror-visible / main-only / culled and draws prefixes via `mesh.count` in `onBeforeShadow`: 3x441,349 -> 423,504 main + 255,191 mirror + 151,953 shadow.

**J6. Trim the shadow and mirror passes**
- hex-tbs `src/casters.js`: layer-2 position-only depth meshes, opening shadow 158 draws / 3,763,132 tris -> 107 / 1,419,979. mech-shooter `src/shadowBounds.js`: per-batch cached bboxes, shorten `mesh.count` in `onBeforeShadow`, -0.87 to 1.24 M tris per frame, 23 of 49,766,400 RGB bytes differ by 1. browser-strategy: skip terrain in the mirror (layer 3), reflection 1,021k/127 -> 713k/110. battle-chess auxiliary views use a merged-vertex second index list.

**J7. LOD by draw range, offline**
- hex-tbs `src/detail.js` + `art/detail.mjs` + `public/details.bin`: meshoptimizer per primitive never across pivots or materials, 1,002 primitives sharing 554 index sets (2,479,016 B), switch at 86/61 px per local metre with hysteresis; 49 skins 1,182,700 + 474,591 depth, -54.1%; opening 8,248,574 -> 6,294,141 tris (hex-tbs/KNOWHOW.md: Change a draw range, keep the rig intact). browser-arpg `tools/arcades.mjs` -> `public/arcades.bin` 247,524 B, needs permissive seams plus attribute weights (position-only stalled at 10,202 of 25,228 pier faces), permanent LOD for a fixed camera: 5,983,304 -> 3,998,162 tris, 1,014 -> 800 draws. battle-chess `src/secondary-mesh.js` 4,714,983 -> 2,772,504 tris (-41.2%) for shadows+mirror, same calls; pitch 0.034 cut more tris but median +0.076 ms (not worth it). browser-strategy `src/gridClip.js` frustum-trimmed grid index, `src/rangeClip.js` (mixed result; range change inside `intersectsFrustum` is unsafe in r187).
- Buried-face removal for a bounded camera: browser-strategy `tools/visibleFaces.mjs` keeps 874,510 of 2,263,772 reef tris, 1,293k -> 467k, but 5x5 lattice missed 126 of 15,712,953 faces (use 10x10).

**J8. Schedule auxiliary passes at lower rate**
- battle-chess `src/pass-schedule.js`: absolute deadlines, key map 60 Hz, fill 30, mirror 30; do not catch up every missed refresh; 657/657 duel intervals <=16.8 ms. A fixed 20.5 ms guard let fill and mirror sync on a missed refresh (2.8 -> 3.4M tris on 36 intervals).

**J9. Overdraw ordering**
- battle-chess explicit `renderOrder` (inlays 1-2, tiles 3, slabs 6-12 top-down, floor 14) cut median 11.30 -> 9.70 ms at 4K, and keeping the plain opaque path free of `discard` (variant materials only when dissolving) gave -2.515 ms weighted median; a naive A/B switch caused a 3,606 ms compile.

**J10. Input stays alive under a deep GPU queue**
- decision-hero-story `src/frameQueue.js`: capacity 4, expiry 250 ms, poll oldest fence at rAF start; with 4 in flight defer both time and render; uncapped reference reached 132 outstanding fences; queue=2 cut CPU max 683.8 -> 4.4 ms but the 774.4 ms gap persisted. mech-shooter tried barriers and fences and rejected both.

### 2K. Asset pipeline (Blender headless, GLB export, budgets)

**K1. How jobs are run**
- Heavy node and Blender work goes through a slot wrapper so parallel agents do not collide: `node tools/heavy.mjs -- <cmd>` (all ten; `tools/slots.mjs`). Blender invocation: `blender.exe --background --factory-startup --threads 5|6 --python-exit-code 1 --python art/<asset>.py` (hex-tbs/KNOWHOW.md and browser-strategy/KNOWHOW.md: Asset pipeline; crpg-fallout/KNOWHOW.md: Asset pipeline).

**K2. GLB conventions that held across games**
- Metres, Y-up, +Z toward the audience/forward in the author space; Blender sees (x,-z,y). Vertex colour RGB = linear albedo or palette index, vertex alpha or a second channel = AO; UV channel doubles as a surface selector (mm-dnd-rpg TEXCOORD_1.x = surface, y = wind mobility; mech-shooter UV stream = material index + bevel/edge-wear mask; crpg-fallout trim-sheet slots via UV rects). Embedded buffers, no external image refs for procedural assets (jrpg).
- Sizes: crawler.glb 7,157,884 B; gentlemen 11.6 MB / ladies 9.9 MB (battle-chess); town.glb 12,084,912 B (browser-strategy); viaduct.glb 9,401,860 B (crpg-fallout); industry.glb 4,706,008 B (mech-shooter); the five mm-dnd-rpg GLBs total 764,062 tris.

**K3. Verify the exported asset, not the script**
- Read the GLB in Node and test geometry: wasteland-racing `tools/rigGeometry.mjs` (a script bug put the control model 629 mm ahead of the real rotor pivot); mech-shooter `art/fit.py` BVH connectivity audit (found a 42.8 mm gap behind launchers; final 1,438 parts connected in 17 groups at 1.5 mm); jrpg `tools/surfaceChecks.mjs`, `contactProbe.mjs` (28 mm steps with 9 bisections, <.055 mm); hex-tbs `tools/clothFit.mjs`, `tools/clearance.mjs`; mm-dnd-rpg `tools/asset-budget.mjs` and tests that read `public/*.glb`; browser-arpg `tools/art-budget.mjs` (145.98 MiB RGBA8 pre-mip, not VRAM). Count triangles by index accessor / 3 per primitive (battle-chess).
- Mesh budgets are by silhouette, not tri count: spend vertices on silhouette (round sections directly; bevel modifier plus flat normals cost far more split verts: jrpg indexed verts 488,681 -> 228,657 with smooth faces + 53 deg sharp angle).

**K4. Capture and regression harness**
- `tools/shot.mjs` (Playwright + Chromium; `--at` times, `--keys "KeyW@1.25:7.8"`, `--size 1920x1080`, muted) plus a compare/metric tool per game; `?autoplay=1` bots that use the same command path as the player (browser-arpg, mm-dnd-rpg, hex-tbs) and state-regression hashes (decision-hero-story SHA-256 over 77,469 records after a visual rewrite; jrpg 89,684 ticks / 25 games; crpg-fallout 1,152 rule sims).
- Pitfall: state printed after PNG encode is ahead of the pixels (jrpg .7 s, decision-hero-story clock 79.36 at 84.5 s); a screenshot tool may report ready with a shader error (check console and exit code on every shader change; GLSL reserved words that bit people: `flat`, `active`, `patch`, `radiance`, `cast`, `dust` local colliding with fog var).

**K5. Deploy check**
- `npx vite preview --port <n> --strictPort --host 127.0.0.1 --base /games/<id>/` (trailing slash) to catch absolute asset paths; compare SHA-256 of `public/` to `dist/` (`tools/check-build.mjs`, `tools/checkRelease.mjs`).

---

## 3. Failed approaches and why (collected)

Rendering and lighting
- Relief-mesh or rigged heads for a story game: acted against the painter's features, read as rubber at cuts (decision-hero-story/KNOWHOW.md: What failed). Crossfading two mouths: both visible.
- One global exposure or hemisphere boost to fix a local luma gap: greys all shade (mech-shooter), muddies the lane (crpg-fallout), lifts already matched areas (mm-dnd-rpg).
- A bright env probe gave white patches on wet stone (browser-arpg); probe gain too high gave purple rims (mech-shooter); probe light on characters lifted gun and face shadows (crpg-fallout).
- Texture-only shader tests and "no extra draws" claims: a compile failure is invisible to `vite build`; GLSL `cast`, `flat`, `active`, `patch`, `radiance` identifiers failed; a removed "unused" shared constant broke a variant while geometry tests passed (decision-hero-story).
- Alpha-channel transmission DOF for lace: still sharp stripes (battle-chess). Focus pass that rejects far samples: razor edge on out-of-focus hat.
- CSS vignette dimmed arc lamps despite 12 units of emission (battle-chess); fixed by folding falloff into the film pass weighted by pre-ACES highlight.
- Emissive cylinder candle gave a rectangular yellow spot after depth filter + bloom (decision-hero-story). Uniform additive lattice fill flattened; tiled scallops repeat under bloom. 5x3 identical white lamps looked like a billboard (jrpg). Seven-point muzzle flash read as a sparkle star (crpg-fallout).
- Constant fog colour on a mesh vs textured horizon: pale cutouts (wasteland-racing). Mirrored sky wrap produced twin peaks (mm-dnd-rpg).
- Unmipped planar mirror: thin broken contour lines (browser-strategy).

Geometry and terrain
- Triangle soup: wasteland-racing ridges 665,378 tris / 76.15 MiB; mm-dnd-rpg strings of spheres for snow; one-object-per-bolt in jrpg (2,352 calls); per-primitive `Kit.finish` assembly (243 ms vs 44 ms).
- Winner-takes-all terrain blend (6.86 m/m seam, mm-dnd-rpg); smoothstep dirt/height/rut gave silver stripes (hex-tbs); 36 scaled buttes read as grey discs (mech-shooter); 140 distant people with interpolated vertex highlights became rows of red disks (hex-tbs).
- 5x5 reef visibility lattice missed 126 faces (browser-strategy); 64x64 contact grid jumped seams, 105x105 missed tiny competing edges (jrpg).
- Fixed 88 m road repeat was visible in 2,101 of 3,528 frusta (browser-strategy).
- Screen-space route strokes painted over shins (crpg-fallout) -> depth-tested ribbon.

Characters and animation
- Fixed world-space slash crossed the face; a live hand origin dragged the spell arc (mm-dnd-rpg).
- 154-column randomized coat skirt looked like strips; two independently posed lofts left a straight line at the ankle (mm-dnd-rpg).
- Palette-only variation and rotating whole kits: soldiers indistinguishable; the fix was changing silhouette (hex-tbs).
- Faces convincing at 4K lost teeth/eyes at 1080p (hex-tbs).
- Clock-driven stride slid at walls (browser-arpg); actor-space walk-cycle offset slid through turns; unbounded lateral correction 18 m/s swing (crpg-fallout).
- Proxy-only clearance passed while 2,350 of 2,583 poses intersected elsewhere (jrpg); skin-only collision check missed a 208 mm pack penetration (crpg-fallout); ankle proxy within .022 while boots cut 0.025 through floor (battle-chess).
- Nearest-lamp direction flipped at cell boundaries; fixed with a two-lamp blend (mm-dnd-rpg).

Pacing and warm-up (what did not remove stalls)
- Forcing `getUniforms` on every queued program (browser-arpg 2.8-2.9 s ready, 507 ms link query; browser-strategy 430.6 ms left; both removed).
- `image.decode()` hint (603 vs 584 ms, no gain), pre-decoding the HUD sheet, no CSS shadows, silent audio, warming the whole armour set (browser-arpg, browser-strategy, decision-hero-story, crpg-fallout).
- Async compile alone only moved 15.45 -> 7.1 s (crpg-fallout); program count alone left a 515.7 ms stall (browser-strategy).
- Texture shrinking: no load-time win (decision-hero-story, browser-arpg). Smaller WebP download did not speed loopback (browser-arpg).
- Queue limiting alone: 774.4 ms gap persisted (decision-hero-story); forced 1-px barrier moved waits to readback; async fences caused bursts (mech-shooter).
- Removing HUD gradients/filters/SVG icons and 24 redundant warm-up draws did not cure a frame 20 to 22 stall of 0.39 to 0.54 s (decision-hero-story).
- Compacting every instance buffer every frame: only 72,237 of 676,291 conservative rejections were whole batches, so more traffic (mech-shooter).
- Speeding gameplay to compensate hitches was explicitly rejected ("Do not paper over them").

Audio (procedural)
- White-noise hiss overwhelmed an engine; 410 Hz long ring on shoes = dripping water; a 3.7 kHz / 69 ms casing resonance = bell; instant white-noise blanket for water = explosion (wasteland-racing, crpg-fallout). Audio verified offline only (see section 5).

---

## 4. Reusable module map

Ranked cross-game picks first (the modules most likely to drop into a new three r187 game), then the per-game table. All paths are relative to `poof-showcase/games/<id>/`.

### 4.1 Top picks

| Rank | Module (game) | What it does |
|---|---|---|
| 1 | `src/lightLoop.js` (browser-arpg) | Replaces r187's forced-unroll point-light loop; ~3x faster first-draw compile with 25 lights |
| 2 | `src/startup.js`, `src/combatWarmup.js` (browser-arpg); `src/preflight.js` (decision-hero-story); `src/finish.js` (wasteland-racing); `src/prepare.js` (browser-strategy) | compileAsync against the real half-float target, hidden-draw warm-up, fence polling |
| 3 | `src/sunCache.js` (browser-strategy); `src/shadows.js` (mm-dnd-rpg); `src/farSun.js` (mech-shooter, browser-strategy) | Static/dynamic shadow split and far fixed-sun shadow |
| 4 | `src/light.js` + `src/resolve.js` (hex-tbs); `src/post.js` (jrpg); `src/develop.js` + `src/halation.js` (crpg-fallout); `src/lens.js` (mech-shooter) | Full HDR chains: MSAA target, depth AO, bloom, grade, tone map; supersample reduction |
| 5 | `tools/bakeSun.mjs` + `src/irradiance.js` (mech-shooter); `tools/sunlight.py` + `src/sunlight.js` + `src/lightGrid.js` (crpg-fallout); `src/groundLight.js` (wasteland-racing) | Baked irradiance volume / ground field / probe volume pipelines |
| 6 | `src/rigBatch.js`, `src/quadBatch.js` (browser-arpg); `src/fabrication.js` (jrpg); `src/batches.js` + `src/poseBatch.js` (browser-strategy); `src/instancePose.js` (jrpg); `src/staticBatch.js` (wasteland-racing) | Batching and instanced-animation recipes |
| 7 | `src/detail.js` + `art/detail.mjs` (hex-tbs); `tools/arcades.mjs` (browser-arpg); `src/secondary-mesh.js` (battle-chess) | Offline meshopt LOD with `drawRange` switching |
| 8 | `src/ballistics.js` (wasteland-racing); `src/spall.js` (jrpg); `src/spatter.js` (crpg-fallout); `src/jetFlow.js` + `src/particleDepth.js` (mech-shooter) | GPU-integrated particle ring, flake spall, volume exhaust, soft particles |
| 9 | `src/timing.js` (mm-dnd-rpg); `src/motionTrack.js` (browser-arpg); `src/keyframes.js` (battle-chess); `src/twoBone.js` (mm-dnd-rpg); `src/limbs.js` (battle-chess) | Hermite keyframes and IK with pole |
| 10 | `src/footwork.js` + `src/sole.js` (hex-tbs); `src/gait.js` (mech-shooter, browser-arpg) | Planted-foot solvers |
| 11 | `src/fixedStep.js` + `src/controls.js` (mech-shooter); `src/commands.js` (browser-arpg) | Wall-clock input into fixed steps, input buffering |
| 12 | `tools/shot.mjs` + `tools/compare.mjs` + per-game metric tool; `tools/heavy.mjs` (all) | Capture/compare harness and job-slot wrapper |
| 13 | `art/forge.py` (browser-arpg, browser-strategy, wasteland-racing); `art/kit.py` (mech-shooter); `art/atelier.py` (hex-tbs); `tools/foundry.py` (jrpg, crpg-fallout) | Blender-headless builders with vertex AO and GLB export |
| 14 | `src/illustration.js`, `src/composition.js`, `src/tableMatte.js`, `src/printShadow.js` (decision-hero-story) | Painted-still-in-3D system |
| 15 | `tools/rocket.mjs`, `tools/cast.py`, `tools/cast-maps.mjs` (crpg-fallout); `art/heads.mjs`, `art/expressions.py` (battle-chess) | Rocketbox conversion scripts |

### 4.2 Per game (most reusable first)

mm-dnd-rpg: `src/timing.js` Hermite keys; `src/twoBone.js` IK; `src/rig.js` bind-aware skinning helper; `src/shadows.js`; `src/lighting.js` planar mirror (84 lines); `src/film.js` HDR + AO + 4-scale glow; `src/spellLight.js`/`crewLight.js` pooled lights; `src/surfaceSparks.js` skinned-surface emitter; `src/horizon.js`; `src/snow*.js`; `src/battleAnchors.js` projective HUD; `tools/pack.mjs`, `tools/asset-budget.mjs`, `tools/lighting-samples.mjs`; `tools/handform.py`, `locks.py`, `coattails.py`.

decision-hero-story: `src/illustration.js`, `composition.js`, `dialogueShots.js`, `casting.js`; `src/grade.js`, `lens.js`, `printGrade.js`, `printShadow.js`, `tableMatte.js`, `reverse.js`; `src/preflight.js`, `frameQueue.js`, `textureBudget.js`; `src/bakedLight.js` (centroid vColor patch), `localFinish.js`, `windowLight.js`; `src/combustion.js`, `inferno.js`, `smokeTrail.js`, `plume.js`, `spray.js`; `src/skyline.js`; `src/crystal.js`, `stemware.js`, `liquid.js`, `macro.js`; `tools/workshop.py`, `clearance.mjs`, `repeats.mjs`, `cuts.html`, `typeset.html`, `tones.ps1`.

browser-strategy: `src/sunCache.js`, `gridClip.js`, `rangeClip.js`, `batches.js`, `poseBatch.js`, `farSun.js`, `waterBounce.js`, `finish.js` + `finish.frag`, `planar.js`, `lagoon.js` + shaders, `humanoid.js`, `smoke.js`, `spray.js`, `bowWave.js`, `cameraMotion.js` + `mapCamera.js`, `prepare.js`, `panelPlace.js`, `hawser.js`, `wovenGrid.js`, `sailcloth.js`, `coating.js`, `pack.js`; `art/forge.py`, `proximity.py`, `pierShade.py`; `tools/relief.mjs`, `limewash.mjs`, `vapour.mjs`, `caustics.mjs`, `costs.mjs`, `review.mjs`, `light.mjs`.

browser-arpg: `src/lightLoop.js`, `startup.js`, `combatWarmup.js`, `surfaceMaps.js`, `rigBatch.js`, `quadBatch.js`, `stoneBatches.js` + `stoneLevels.js` + `renderLayers.js`, `passProfile.js` + `frameProfile.js` + `drawWaits.js`, `motionTrack.js`, `reach.js` + `grasp.js`, `footfall.js` + `gait.js`, `drape.js` + `mantle.js`, `trail.js`, `radiance.js`, `attackSeal.js` + `telegraph.js`, `boltPath.js`, `fieldLabels.js` + `lootLabels.js`, `healthMeter.js`, `hiddenFigure.js` + `obstruction.js`, `support.js`, `fallenWood.js`, `stoneCut.js`, `paving.js`, `inlay.js`, `fractures.js`, `bounce.js`, `figureLight.js`, `charredBone.js`, `geometry.js`, `commands.js`, `bot.js`; `art/forge.py` + `art/*.py`; `tools/shot.mjs`, `compare.mjs`, `light-audit.mjs`, `flare-audit.mjs`, `label-audit.mjs`, `pose-audit.mjs`, `weapon-audit.mjs`, `art-budget.mjs`, `encode.mjs`, `surfaces.mjs`, `drifts.mjs`.

hex-tbs: `src/light.js`, `resolve.js`, `renderProfile.js`, `detail.js` + `art/detail.mjs`, `casters.js`, `rig.js` + `rigMath.js`, `armorLight.js`, `fleece.js`, `weathering.js` + `art/patina.mjs`, `footwork.js` + `sole.js`, `mammothGait.js` + `quadruped.js`, `frontage.js` + `motion.js`, `ballistics.js` + `archery.js`, `meadow.js` + `thatch.js`, `soil.js` + `basins.js` + `sediment.js` + `reflections.js`, `grid.js` + `pathRibbon.js`, `surfacePick.js`, `drapery.js` + `silk.js`, `columns.js`, `camera.js`, `casualties.js`; `art/atelier.py`, `art/coat.py`, `art/maps.mjs`; `tools/shot.mjs`, `compare.mjs`, `tonality.mjs`, `release.mjs`, GPU-free drills (`drill.mjs`, `clearance.mjs`, `clothFit.mjs`, `footprints.mjs`).

mech-shooter: `src/fixedStep.js` + `controls.js` + `interpolate.js`; `instances.js`; `terrainStream.js` + `washGrid.js`; `shadowBounds.js`; `farSun.js`; `irradiance.js` + `skyCoefficients.js` + `tools/bakeSun.mjs` + `tools/voxelTransport.mjs`; `sceneProbe.js`; `lens.js` + `particleDepth.js`; `contact.js`; `jetFlow.js` + `airNoise.js` + `filaments.js`; `wake.js` + `dust.js` + `spray.js`; `contrails.js`; `waterReflection.js` + `wetSand.js` + `river.js`; `muzzle.js` + `tracer.js`; `recoil.js` + `reaction.js`; `kinematics.js` + `gait.js` + `treads.js` + `suspension.js`; `surfaceHit.js` + `rackHit.js`; `targeting.js` + `hud.js` + `type.js`; `finish.js` + `abrasion.js`; `bedrock.js` + `sandstone.js` + `joints.js`; `art/kit.py`, `art/fit.py`, `art/maps.mjs`; `tools/probe.mjs`, `palette.mjs`, `track.html`, `perf.html`, `checkRelease.mjs`.

jrpg: `src/fabrication.js` (Press), `instancePose.js`, `post.js`, `asphalt.js` + `groundShadow.js` + `soleContact.js`, `coatings.js` + `rainFilm.js` + `runoff.js`, `armourScars.js` + `dentMesh.js` + `panelDamage.js` + `tornEdges.js`, `contactPatch.js` + `strikeWitness.js`, `spall.js` + `socketLeaks.js`, `lighting.js`, `chainLink.js`, `weather.js` + `towers.js`, `hardware.js` + `telescope.js` + `legReach.js`, `framing.js` + `direction.js`, `battle.js` + `rules.js`, `reclaim.js`, `sound.js` + `foley.js` + `music.js` + `bakeAudio.js`, `lettering.js`, `wreckLayout.js`; `tools/foundry.py`, `wrecks.py`, `pileShade.mjs`, `pileHeights.mjs`, `surfaceChecks.mjs`, `contactProbe.mjs`, `floorProbe.ps1`, `haloProbe.ps1`, `rigLab.mjs`, `measureRig.mjs`.

crpg-fallout: `src/lightGrid.js`, `sunlight.js`, `lightPatch.js`; `tools/light-scene.mjs`, `sunlight.py`, `pack-light.py`; `src/penumbra.js`; `src/develop.js`, `halation.js`; `src/timing.js`, `frameAudit.js`; `tools/rocket.mjs`, `cast.py`, `cast-maps.mjs`, `maps.mjs`; `src/rig.js`, `stance.js`, `weaponHold.js`, `aim.js`, `reaction.js`, `footwork.js`, `procession.js`, `vault.js`; `src/ballistics.js`, `intercept.js`, `spatter.js`, `muzzle.js`; `src/rules.js` (render-independent), `shotQuote.js`, `moveQuote.js`, `routeRibbon.js`, `hudPaint.js`; `src/badlands.js`, `terrace.js`, `sage.js`, `bank.js`; `src/road.js`, `roadDamage.js` + `tools/fissure-field.mjs` + `tools/bake-pavement.mjs`; `src/audio/*`; `tools/shot.mjs`, `playthrough.mjs`, `exposure.mjs`, `compare.mjs`, `check-build.mjs`.

wasteland-racing: `src/ballistics.js`, `finish.js`, `staticBatch.js`, `horizon.js`, `sun.js`, `groundLight.js`, `surfaces.js`, `ambientOcclusion.js`, `sideLight.js`, `framePacing.js`, `waterContact.js` + `waterWaves.js` + `buoyancy.js`, `waterline.js`, `pressureIce.js` + `glacier.js`, `brokenEdge.js` + `floe.js` + `floeMotion.js`, `chase.js`, `inspection.js` + `gridCamera.js` + `focus.js`, `collisions.js` + `vehicleBounds.js`, `rivalDriver.js`, `snowGrains.js` + `snowRelief.js` + `snow.js`, `src/audio/*` (+ `tools/listen.mjs`), `cableGuide.js`, `hud.js` + `fractureMap.js` + `chartIce.js`; `art/forge.py`, `machining.py`, `luggage.py`; `tools/shot.mjs`, `race.mjs`, `split-budget.mjs`, `ice-budget.mjs`, `rigGeometry.mjs`.

battle-chess: `src/limbs.js`, `grip.js`, `keyframes.js`, `secondary-mesh.js`, `pass-schedule.js`, `resolution.js`, `focus.js`, `foreground.js`, `lens.js`, `grounding.js`, `reflection.js`, `glints.js`, `silhouette.js`, `coverage.js`, `direction.js`, `exposure.js`, `wardrobe.js` + `materials.js` + `tailoring.js`, `gaze.js` + `expression.js`, `fall.js` + `stagger.js` + `movement.js` + `coronet.js`, `reel.js`, `sound.js` + `score.js` + `art/orchestra.py`; `art/atelier.py`, `stagecraft.py`, `occlusion.py`, `floorlight.py`, `hands.py`, `expressions.py`, `heads.mjs`; `tools/shot.mjs`, `stalls.mjs`, `trace-cost.mjs`, `compare-meter.mjs`, `skin.mjs`, `pose.mjs`, `frame-match.mjs`, `palette.ps1`.

---

## 5. Open problems none of the ten solved

1. **A verified locked 60 fps (or 144 fps) on target hardware.** Every KNOWHOW that discusses frame time says the measurement is from a shared GPU and declines the claim (browser-arpg, hex-tbs, mech-shooter, jrpg, crpg-fallout, wasteland-racing, battle-chess, decision-hero-story, browser-strategy). Submitted work is 2.5M to 8M tris and 180 to 790 draw calls per frame: heavy for non-desktop GPUs (mm-dnd-rpg/KNOWHOW.md notes this explicitly). No game was measured on integrated GPUs, laptops, or mobile; no throttled-network test (browser-arpg: "Network throttling untested"); texture VRAM unmeasured (browser-arpg reports 145.98 MiB RGBA8 only).
2. **Unattributed hitches.** decision-hero-story frame 20 to 22 stall of 0.39 to 0.54 s (cause unproven; "check in headed Chrome with a performance trace"); browser-arpg boss-spawn stall 165 to 174 ms with no program-count change; browser-strategy 478 to 600 ms cold-start hitches and a 515.7 ms stall in the opening camera move and 576.5 ms title pan stutter; mech-shooter 83 to 239 ms outliers (`bufferSubData` 184.6 ms, `drawElementsInstanced` 164.1 ms); crpg-fallout 461.7 ms outlier; wasteland-racing worst 228.8 ms at 790 m; battle-chess 366.7 ms with 5.1/5.9 ms of game CPU either side. In the idle-4090 data, hex-tbs after-night max rose to 214.1 ms and crpg-fallout p95 to 8.0 ms. Nobody proved whether these are driver, compositor, or GC.
3. **No WebGPU or TSL path anywhere.** The patching approach (`onBeforeCompile`, chunk string replacement for shadows, light loops, `vColor`) is bound to three r187's WebGL shader chunks; several games say a three upgrade must re-run tests that detect shader-chunk changes (browser-arpg `lightLoop`, wasteland-racing `sun.js`, mech-shooter `farSun`, browser-strategy `sunCache`/`farSun`).
4. **Dynamic global illumination.** All bounce and occlusion is baked or art-directed analytic: mech-shooter irradiance is static first bounce; crpg-fallout bake omits people, movable decks and canvas; browser-arpg bounce patches have no inter-patch occlusion and leak into adjacent rooms; wasteland-racing sideLight is a proxy. No game handles a moving sun with correct GI.
5. **Reflections and water at scale.** hex-tbs wet-bank reflection breaks on thin grass and has no off-screen figures; mech-shooter SSR is local-only; browser-strategy mirror depth probes are sparse and caustics are prerecorded (not wake-aware); medium tiers lack AO.
6. **Faces and hair at 18 to 60 px.** Jagged highlights on a cap rim, unmeasured hair temporal aliasing (mm-dnd-rpg), faces that vanish at 1080p though fine at 4K (hex-tbs), mitre front finial still 30 px low (battle-chess). Eye colour work was invisible at play scale.
7. **Automated visual judgement.** Luma/RGB region statistics cannot detect sliding feet, doubled edges, flare hiding a blade, or a "right values, wrong picture" error (browser-arpg, hex-tbs "not a similarity metric", decision-hero-story review of a contact sheet by eye, crpg-fallout "never a pixel score"). Every game still relied on a human or agent reading frames.
8. **Collision and clearance proofs are proxies.** Sampled vertices, capsules or landmarks, not full-mesh, per-triangle, continuous checks: jrpg (tunnelling between samples, thin wires), crpg-fallout (vertex-only footprints, no limb contacts), hex-tbs (excludes cloth, fallen soldiers, banners, flailing weapons), mech-shooter `art/fit.py` (no collision between moving groups), mm-dnd-rpg (discrete sampled clearance).
9. **Cross-game character reuse.** Rocketbox appears in only two games and each wrote its own conversion (crpg-fallout full bodies, battle-chess heads only with hand-made morphs). The eight procedural-character games share no skeleton or retargeting; there is no shared character kit across the ten.
10. **Build size.** decision-hero-story 177.2 MiB of dist for a single scene; battle-chess 59.6 MiB for a single screen; no texture compression (KTX2/Basis) and no GLB meshopt/Draco compression was reported in any KNOWHOW (hex-tbs notes its kits test breaks if the GLB is quantized or compressed).
11. **Audio verification.** All audio is procedural and verified offline (OfflineAudioContext, `tools/mix.html`, `tools/listen.mjs`); wasteland-racing and decision-hero-story state offline checks do not certify real device playback; one worklet outlier of 52.7 ms; crpg-fallout and jrpg: headroom of the final mix not assessed.
12. **Level scale and content breadth.** Each game is a single slice (one bout, one platform, one lap, one dinner, one battlefield). How these techniques hold at campaign scale (streaming across many scenes, tier selection per device, re-baking after layout edits) is untested; baked tables need re-baking after any geometry change and the freshness tests exist only where authors added them (jrpg, browser-arpg, crpg-fallout).
