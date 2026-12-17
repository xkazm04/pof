/**
 * High-fidelity, reachable looks for the showcase concepts (round 3).
 * Round 1 asked for painting media and returned book illustrations; round 2 asked for "simple, honest" assets and returned
 * prototype graphics. These looks were set with GPT 6.3 Astra as art director (2026-12-17): each has a real-time budget and
 * an asset route through the tools Poof drives. `render`, `light` and `materials` go into the image prompt; `name`, `route`
 * and `budget` are shown to the owner. Budgets are engineering targets, not measurements: browser = Radeon 780M-class laptop,
 * native = RTX 4060-class desktop, both 1080p60.
 * `ceiling` keeps the picture reachable: without it the image model returns film stills and denser scenes than the budget.
 */
const BROWSER = 'the quality of the best current browser and cross-platform games: clean mid-detail models, the same few building, tree, prop and enemy models clearly reused with small variations, tidy baked lighting, medium-resolution textures, readable uncluttered ground, modest particle counts';
const DESKTOP = 'the quality of a well-made mid-budget 2025 game from a small studio: good but not limitless model detail, some reused kit pieces and props, clean readable surfaces instead of micro-detail everywhere, effects used sparingly; clearly a game engine frame, never a film still or an offline render';

export const LOOKS = {
  harvest: {
    name: 'Living landscape strategy',
    route: 'Browser (three.js WebGPU). Modular building kits and shared trim sheets from Blender, AI image-to-3D for landmark props, instanced trees and workers, baked light.',
    budget: '0.6-1.1M triangles, 110-190 draws, 300-450 MB textures',
    render: 'a high-oblique strategy view of a densely worked landscape: individually modelled buildings with overlapping roof courses, timber framing, chimneys and busy yards; layered terrain that blends grass, soil, mud and paving; ditches, hedges and worn tracks; trees with real branching trunks and clustered leaf canopies; tiny workers, carts and animals with grounded shadows; crisp filtered detail to the edge of the frame',
    light: 'directional sun with cool sky fill, soft bounced light, ambient shading at foundations, gentle cloud shadows drifting over the terrain, light distance haze',
    materials: 'weathered oak, lime plaster, terracotta and slate, compacted earth, crops, water with depth colour and foam at the edges',
    ceiling: BROWSER,
  },
  vesper: {
    name: 'Dark material realism, top-down',
    route: 'Browser (three.js WebGPU). Modular kit with baked lighting per area, AI image-to-3D enemies on shared skeletons, clustered lights, GPU particles.',
    budget: '450-850k triangles, 130-220 draws, 350-500 MB textures, 12-20 animated fighters',
    render: 'an elevated three-quarter action-game camera over a dense, realistically proportioned environment: rounded and chipped edges, inset joints, puddles, scattered debris, deep recesses and layered architecture; characters with layered armour, cloth and leather and natural fighting poses; crisp silhouettes at gameplay size; restrained bloom',
    light: 'cool ambient fill against warm local light pools that visibly illuminate floor, walls and characters, contact shadows under every figure, shallow fog at height changes, spell light cast on nearby surfaces',
    materials: 'damp stone, oxidised iron, worn leather, heavy fabric, wet surfaces with roughness-dependent reflections',
    ceiling: BROWSER,
  },
  vault: {
    name: 'First-person dungeon realism',
    route: 'Godot 4.7 desktop. Blender modular walls and mechanisms with sculpted trim strips, baked room light, AI-generated creatures retopologised and rigged.',
    budget: '1.5-3M triangles, 450-850 draws, 1.5-2.5 GB textures',
    render: 'an eye-height first-person view inside a deep, fully built interior: heavy door jambs, ribs, stairs, inset mechanisms and overlapping structure; sharp foreground surface relief; creatures and people with sculpted anatomy, articulated hands and worn equipment in natural walking poses; subtle atmospheric dust',
    light: 'warm light sources grazing surface relief with real falloff, coloured bounce light in the shadows, legible cool darkness between light pools, soft shafts in places',
    materials: 'pitted stone, damp mortar, hand-forged iron, tarnished bronze, waxed leather, polished wood, each with its own roughness',
    ceiling: DESKTOP,
  },
  banners: {
    name: 'Battlefield naturalism, tactical',
    route: 'Godot 4.7 desktop. Interchangeable armour and weapons on one humanoid rig, procedural terrain dressing from the hex data, baked distant animation.',
    budget: '1.2-2.8M triangles, 250-550 draws, 80-160 visible soldiers',
    render: 'an elevated tactical camera over richly dressed terrain with trampled ground, stones, wheel tracks, undergrowth and height changes; squads of anatomically proportioned figures with distinct helmets, layered clothing, shields and weapons, cloth moving in the wind; thin translucent hex outlines that follow the ground, with clean movement overlays',
    light: 'low directional sun with long soft-edged shadows, sky-coloured fill, contact shadows beneath every unit, playable ground slightly brighter than the distance',
    materials: 'hammered steel, dyed linen, scratched shield paint, hide straps, exposed soil, grass blades, weathered rock',
    ceiling: DESKTOP,
  },
  mecha: {
    name: 'Industrial mecha realism',
    route: 'Unreal 5.8 desktop. Hard-surface machines rebuilt in Blender from mirrored parts and joint modules, shared trim sheets and decals, Niagara effects.',
    budget: '2.5-5M triangles, 650-1,200 draws, player mech 120-200k triangles',
    render: 'a third-person combat camera behind a heavily engineered machine: interlocking armour shells over visible pistons, conduits, recoil assemblies and articulated joints; stencilled markings and chipped leading edges; a large, believable environment with structures that establish scale; hot exhaust distorting only the air near the thrusters; compact impact flashes and translucent smoke trails',
    light: 'one hard key light with crisp shadows, broad sky reflection on curved metal, local light from thrusters and muzzle flashes',
    materials: 'satin vehicle paint, machined aluminium, heat-stained titanium, black rubber, emissive sensors, greasy hydraulic fittings',
    ceiling: DESKTOP,
  },
  prism: {
    name: 'Sculpted anime 3D',
    route: 'Godot 4.7 desktop. Reusable Blender body meshes with hand-finished faces and hair, custom toon shaders with face shadow masks, generated costume textures and skies.',
    budget: '1.5-3M triangles, 400-850 draws, heroes 55-100k triangles each',
    render: 'a modern high-budget anime-styled 3D game: slender, anatomically coherent characters with sculpted hair locks, expressive eyes, fitted layered costumes and intricate fittings; softly graduated cel shading that follows designed facial planes; thin selective contour lines; lush detailed environments with real foliage, tiles, carving and layered clouds; luminous effect ribbons; clean antialiasing',
    light: 'warm directional key with two-band shading on characters, cool skylight, subtle rim light, grounded cast shadows, soft environment shading',
    materials: 'silk and satin highlights, embroidered trim, brushed metal reflecting the sky, softly textured foliage, polished wood and stone',
    ceiling: `${DESKTOP}. Everything is a solid 3D MODEL seen by a game camera: rounded volumes, 3D hair meshes, real perspective and cast shadows on the floor, figures standing separately in battle positions; it must not look like a drawn 2D anime illustration or a visual-novel picture`,
  },
  relic: {
    name: 'Layered isometric realism',
    route: 'Godot 4.7 desktop. Blender-rendered environment layers with depth and normals, live 3D characters, real-time local lights on top. Fixed camera.',
    budget: '350k-1M live triangles, 180-400 draws, 0.8-1.6 GB textures',
    render: 'a fixed isometric party-RPG camera over a densely furnished, hand-dressed location where every corner shows use and history; overlapping props, debris, cables, cloth and vegetation; fully modelled characters at true gameplay size standing inside the scenery with contact shadows that follow the floor; fine selection rings',
    light: 'high-quality baked bounce light and soft static shadows, a few moving local lights that reveal surface relief, controlled contrast that separates characters from scenery',
    materials: 'cracked concrete and tile, rusted sheet metal, faded paint, aged wood, dusty cloth, oxidised brass',
    ceiling: DESKTOP,
  },
  diesel: {
    name: 'Automotive realism',
    route: 'Unreal 5.8 desktop. Modular vehicle assemblies rebuilt in Blender with aligned wheels and suspension, spline roads, streamed terrain, baked reflections.',
    budget: '2.5-5M triangles, 550-1,100 draws, player vehicle 150-250k triangles',
    render: 'a low third-person chase camera behind a modified vehicle seen from the REAR: exposed suspension, welded bars, dented panels, cooling ducts and strapped cargo; tyres pressed into the surface; dirt gathered around wheel arches; a detailed road or ground surface with repairs, marks and shoulders; layered terrain into the distance; localised wakes of dust, spray or snow; slight motion blur on the nearest ground only',
    light: 'strong natural key light, broad sky fill, coloured bounce from the ground, controlled metallic glints, distinct tyre shadows',
    materials: 'clear-coat paint faded by weather, dirty glass, oxidised steel, dusty rubber, road aggregate, stratified rock',
    ceiling: DESKTOP,
  },
  feature: {
    name: 'Animated-feature 3D',
    route: 'Unreal 5.8 or Godot desktop; small boards and arenas also fit the browser with baked light. Sculpted stylised characters, AI image-to-3D props cleaned in Blender, subsurface and fabric shaders.',
    budget: '1-3M triangles, 300-700 draws, 1-2 GB textures (browser scenes: a third of that)',
    render: 'a premium stylised 3D game with the finish of a modern animated feature but running in real time: appealing designed shapes with sculpted secondary forms, real material texture at close range (fibres, crumbs, grain, stitching, pores), expressive characters with detailed eyes, hair and clothing, dense purposeful set dressing, tidy antialiased edges',
    light: 'soft warm key with coloured bounce, translucent light passing through thin or edible materials, rich contact shadows, small practical lights',
    materials: 'distinct, tactile surfaces with varied roughness: cloth weave, glazed ceramic, baked crust, varnished wood, skin with subsurface scattering',
    ceiling: DESKTOP,
  },
  orbit: {
    name: 'Hard-surface space realism',
    route: 'Browser (three.js WebGPU). Displaced rock meshes with baked normals, instanced station modules, HDR starfield, GPU particles. Space is cheap: few objects, high detail each.',
    budget: '400-800k triangles, 80-160 draws, 300-450 MB textures',
    render: 'a clean, realistic spacefaring strategy or action view: heavily cratered rock with fine surface relief, dust and boulders; engineered modules with trusses, tanks, radiators, hatches and lit windows; precise thin navigation lines drawn in the world; exhaust plumes that expand and fade in vacuum; a deep star background with a large planet',
    light: 'single hard white sun with razor-edged shadows, faint planet-coloured fill, warm window light, engine light on nearby surfaces',
    materials: 'regolith, scorched metal, gold foil insulation, painted panels with stencils, glass solar cells',
    ceiling: BROWSER,
  },
  onyx: {
    name: 'Precious-material tabletop',
    route: 'Godot 4.7 or Unreal 5.8 desktop, fixed board camera; the board alone fits the browser. Six sculpted classes per side, instanced, baked surroundings.',
    budget: '1.2-2.5M triangles, 100-280 draws, 25-60k triangles per piece',
    render: 'a fixed, slightly elevated camera that shows the entire board clearly: finely sculpted pieces with recognisable class silhouettes, polished bevels, pierced and layered detail; a richly built setting around the board; every square and piece in focus; fine inlaid move markers on the surface of the board',
    light: 'broad soft key light, cool opposing fill, warm reflected light from the surroundings, soft contact shadows anchoring every piece, controlled highlights tracing edges',
    materials: 'carved stone, brushed metal, engraved bronze, dark varnished wood, with clear light and dark separation between the two sides',
    ceiling: DESKTOP,
  },
  stage: {
    name: 'Cinematic story realism',
    route: 'Unreal 5.8 desktop. Few characters and rooms, so detail goes into faces, clothing and light: stylised-realistic heads, retargeted facial capture, baked sets.',
    budget: '2-4M triangles, 300-700 draws, 2-4 characters at 80-150k triangles each',
    render: 'a modern choice-driven story game: stylised-realistic adult characters with believable skin, individually groomed hair, tailored clothing with folds and seams and readable facial expressions mid-conversation; a fully furnished, lived-in set with props that tell the story; a steady conversational game camera at eye height with background still legible',
    light: 'motivated practical lights, soft key on faces, colour contrast between interior and exterior, gentle reflections on glass and polished surfaces',
    materials: 'skin with subsurface scattering, wool, satin, worn leather, varnished wood, brushed metal, glass',
    ceiling: `${DESKTOP}. Characters are STYLISED 3D game models, not photographed actors: slightly simplified facial planes, larger readable eyes, sculpted hair in clumps, clean smooth skin shading, clothing with broad designed folds`,
  },
};
