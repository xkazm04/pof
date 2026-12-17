/**
 * Buildable looks for the showcase concepts. Each is a rendering recipe a small team can reproduce with the tools Poof
 * already drives, so an approved screenshot is a target the engine can hit. `render` goes into the image prompt;
 * `route` is shown to the owner on the verdict page. Painting media (gouache, etching, woodcut...) are banned on purpose:
 * the first round asked for them and returned book illustrations.
 */
export const LOOKS = {
  lowpoly: {
    name: 'Flat-shaded low-poly 3D',
    route: 'Blender-scripted meshes (200-2,000 triangles), one shared palette texture, one sun light with a shadow map. Godot or three.js.',
    render: 'flat-shaded low-poly 3D: visible triangular facets, 200 to 2,000 triangles per model, solid colours from one small palette texture, no surface detail textures, one directional light with a simple shadow map, light distance fog',
  },
  toon3d: {
    name: 'Cel-shaded 3D',
    route: 'Simple mid-poly meshes, two-step toon ramp shader, inverted-hull outline. Godot, three.js or UE.',
    render: 'cel-shaded real-time 3D: simple mid-poly models, flat colour materials with a hard two-step light ramp, uniform thin dark inverted-hull outlines of constant width, plain untextured ground, simple gradient sky',
  },
  ps1: {
    name: 'PS1-era retro 3D',
    route: 'Very low-poly meshes, 64-128 px textures, nearest filtering, vertex snapping, short fog. Cheapest 3D route.',
    render: '1998 PlayStation-era polygon 3D, NOT pixel art: crude angular 3D models of 150 to 500 triangles with obvious straight polygon edges and boxy silhouettes, stretched low-resolution photo-like textures that warp across the faces, flat vertex lighting without cast shadows, jagged unsmoothed edges, light dithering, short dark distance fog, trees and foliage as flat crossed cards, mitten hands and faces that are only a texture',
  },
  pixel2d: {
    name: '2D pixel art',
    route: '16-32 px tilesets and sprite sheets at a 480x270 canvas, integer-scaled. Image-model sprites cleaned by the sprite tools.',
    render: '2D pixel art at a native 480x270 canvas scaled up 4x with crisp square pixels on one consistent pixel grid: 16-pixel and 32-pixel repeating tiles, characters 24 to 40 pixels tall, a limited palette of about 32 colours, no smooth gradients, no anti-aliasing',
  },
  hd2d: {
    name: 'Pixel sprites in a 3D diorama',
    route: 'Pixel sprite billboards over blocky 3D tiles with low-res textures, plus engine bloom and depth of field. Godot or UE.',
    render: 'HD-2D style: small low-resolution pixel-art character sprites standing as flat billboards inside a blocky 3D tile environment with low-resolution pixel textures, real-time point lights, mild bloom, tilt-shift depth of field',
  },
  isosprite: {
    name: 'Pre-rendered isometric sprites',
    route: 'Blender models rendered once to 8-direction sprites and 2D tiles, as in late-90s PC RPGs. Any 2D engine.',
    render: 'late-1990s isometric PC game made of pre-rendered 3D sprites on a 2D diamond tile grid: fixed 2:1 isometric projection, small characters about 60 pixels tall rendered from simple 3D models, repeating ground tiles with visible seams, baked soft shadows, slightly grainy low-resolution sprites',
  },
  toybox: {
    name: 'Smooth toy-like 3D',
    route: 'Rounded primitives with bevels, plain plastic materials, one soft light with ambient occlusion. Fastest clean 3D look.',
    render: 'toy-like real-time 3D: models assembled from rounded, bevelled primitives, plain matte plastic materials with no textures, one soft key light, soft contact shadows and ambient occlusion, clean single-colour background',
  },
  vector2d: {
    name: 'Flat 2D shapes with cutout rigs',
    route: 'SVG-style flat shapes, cutout-rig characters, parallax layers. Godot Skeleton2D or PixiJS.',
    render: 'flat 2D vector game graphics: solid-colour shapes with clean hard edges, at most two tones per shape, no texture, characters built as jointed cutout puppets with separate simple limb pieces, a few flat parallax background layers',
  },
  modular: {
    name: 'Modular-kit 3D with standard materials',
    route: 'One reusable environment kit (about 20 pieces), tiling PBR textures, AI-generated props cleaned in Blender. Godot or UE. The most expensive route here.',
    render: 'modest indie-budget real-time 3D like a small-studio Unity or Unreal game: a modular environment kit with clearly repeated wall, floor and prop pieces, ordinary tiling PBR textures, mid-poly models, a handful of real-time lights, standard shadow maps, plain materials with little wear detail',
  },
};
