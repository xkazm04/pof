# Build the Poof "{{title}}" starter

You are building ONE small, finished, playable game: the **{{title}}** starter for the Poof marketplace
(genre id `{{genre}}`, framework `{{framework}}`). Pitch: *{{pitch}}*

## Why it matters
A beginner picks "{{title}}" on the Poof marketplace and pastes one sentence into their AI coding agent. Their
agent fetches a light copy of Poof, copies THIS starter into the user's own folder, and opens it in the browser.
The user plays it first, within a minute of asking. Then their agent asks them a few questions and reshapes the
game by editing `theme.json` (and sometimes code), guided by your `SHAPE.md`. So the starter has two jobs:
1. **Hook in the first 60 seconds**: it must look and feel like a small finished indie game, not a prototype or
   a tech demo. Readable at a glance, juicy feedback (hits, pickups, choices land with sound-free visual punch:
   flashes, shakes, particles, easing), a clear goal, a win/lose/ending within 60-120 s, controls on screen.
2. **Be easy to reshape** by an agent that cannot generate images: names, colours, numbers, difficulty, hero,
   goal and a twist live in `theme.json`; `SHAPE.md` maps each likely wish to the key or file that changes it.

## Your workspace (everything you write goes in `game/`)
- `game/` - the starter, its own git repo. Commit often with plain messages.
- `poof/` - a light copy of the Poof repo (read only for you): `poof/standard/` (engine packages, the light
  player, `starters/README.md` = THE CONTRACT, read it first), `poof/docs/knowledge/` (genre know-how).
- `tools/shot.mjs` - look at your running game (frame-aware screenshots, state, fps, errors).
- `tools/check.mjs` - check `game/` against the contract: `node tools/check.mjs game --genre {{genre}}`.

Run your game: `node poof/standard/packages/engine-play/src/cli.ts game --port {{port}}` (keep it running in the
background; it hot-reloads). Then e.g. `node tools/shot.mjs --url http://127.0.0.1:{{port}}/ --at 2,10,30 --out shots/r1 --keys "ArrowRight@1:3,Space@2:0.1"`.
Open the PNGs and judge them like a strict art director. Stop servers you started when you finish.

## Engine and rules (binding)
- The contract in `poof/standard/starters/README.md` is binding: files, `theme.json` shape (`pof.starter-theme/1`),
  `SHAPE.md`, `README.md`, `art/` as `.webp` at most 1.5 MB total, `window.__game = { ready, state() }` in the
  game frame, no network, original content, keyboard + mouse/touch.
- **Import only `@pof-std/*` packages and your own files.** Study the engine before you write code:
  `poof/standard/packages/engine-pixi` (render adapter, PixiJS v8 underneath), `engine-render` (scene, layers,
  sprites, lights - the API you draw through), `engine-input`, `engine-host`, `engine-core`, and the sample game
  `poof/standard/packages/engine-play/sample/` (how a game boots in the player). Read their tests for usage.
  {{engineNote}}
  If something you need is truly missing from the engine, build it inside `game/` (plain TypeScript, canvas 2D
  or DOM are allowed in your own files) and note it in `game/NOTES.md` as an engine gap - never edit `poof/`.
- Genre know-how to read first (use it; the best ideas there make the starter feel right):
{{knowledge}}
- Art: generate the pictures with your image generation tool (characters, backdrop, props, UI frames), in one
  consistent style that fits the genre, then convert and shrink to `.webp` in `game/art/` (sharp is available:
  `createRequire('C:/Users/kazda/kiro/pof/package.json')('sharp')`). Keep code-drawn effects for motion and juice.
  Everything the agent may want to recolour or rename later must not be baked into a picture (no text in images).

## Definition of done (check each before you stop)
1. `node tools/check.mjs game --genre {{genre}}` prints `contract: ok`.
2. `tools/shot.mjs` shows: ready within 10 s, no errors, the game playable from the first frame, and you have
   played a full loop to a win AND a loss/ending (drive it with --keys/--click; describe the inputs in NOTES.md).
3. Editing three `theme.json` values (a colour, a name, a difficulty number) changes the game after reload -
   prove it with before/after shots.
4. `game/README.md` (what it is, how to play, controls), `game/SHAPE.md` (at least 8 wishes a user may have and
   exactly where each is changed; the five shaping themes: hero, goal, look, difficulty, twist), `game/NOTES.md`
   (what you built, engine gaps, what you would do next).
5. Committed in `game/`.

When the starter is done early, keep raising quality: first impression, feel, readability, one memorable moment.
