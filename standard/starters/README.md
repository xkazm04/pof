# Genre starters (`pof.starters/1`)

A starter is a small, finished, playable game for one genre of the Poof marketplace. A new user's agent
copies it into the user's own game folder with `poof-start` (see `START.md` at the repo root), opens it in
the light player, lets the user play it first, and then reshapes it with the user.

There is one starter per marketplace genre id (`apps/marketplace/data/genres.json`). `index.json` lists them.

## index.json

```json
{
  "format": "pof.starters/1",
  "starters": [
    {
      "genre": "racing",
      "framework": "web-action",
      "dir": "racing",
      "title": "Racing",
      "pitch": "One line a beginner understands.",
      "status": "pending"
    }
  ]
}
```

- `genre`: the marketplace genre id; `dir` is the same id (the folder beside this file).
- `framework`: `web-action` or `decision-story` (the framework packs in `standard/knowhow/frameworks/`).
- `status`: `pending` until the starter has been reviewed and imported, then `ready`. `poof-start` refuses
  a `pending` starter.

## A starter folder

| File | What it is |
| --- | --- |
| `game.poof.json` | The engine game manifest (`pof.engine-game/1`), id = the genre id. `poof-start` rewrites `id` and `title` for the user's copy. |
| `index.html`, `main.ts` (and more `.ts` files) | The game. It runs in the light player (`poof-play`) in a sandboxed frame. |
| `theme.json` | `pof.starter-theme/1`: every value a user is likely to want changed, so any agent can reshape the game by editing this one file. |
| `SHAPE.md` | For the user's agent: which file and which key changes what (hero, goal, look, difficulty, twist), and what needs code. |
| `art/` | The starter's pictures as `.webp`, at most 1.5 MB per starter in total. |
| `README.md` | What the game is, how to play it, and its controls. |

Both `game.poof.json` and `theme.json` must contain JSON objects. The starter-kit checker
reports each invalid file and exits with status 1 when it finds problems.

### theme.json

```json
{
  "format": "pof.starter-theme/1",
  "palette": { "background": "#101018", "accent": "#ffd23f" },
  "names": { "game": "Dust Run", "hero": "Vera" },
  "tuning": { "speed": 1.0, "enemies": 6 },
  "variants": [ { "id": "night", "label": "Night race", "palette": { "background": "#05060a" } } ]
}
```

`palette`, `names`, `tuning` and `variants` are required objects or arrays (they may be small); the game
reads all of them at start, so an edit shows after a reload. Other top-level keys are allowed when the
starter needs them; `SHAPE.md` documents each one.

## Rules every starter keeps

1. **Imports only `@pof-std/*` packages and its own files.** The player maps `@pof-std/*` to the Standard's
   sources for any game folder; a bare third-party import (`pixi.js`, `three`) does not resolve once the game
   is copied outside the repo. Web-action starters draw with `@pof-std/engine-pixi`; decision-story starters
   keep their story in `@pof-std/story-engine` and render it in the page.
2. **Playable within 10 seconds of loading**, with the controls on screen, and a full loop (a win, a loss or
   an ending) within 60 to 120 seconds of play.
3. **Keyboard and mouse or touch**, no gamepad required.
4. **`window.__game = { ready: boolean, state(): object }`** inside the game frame, `ready` true once it is
   playable, for the headless check.
5. **No network**: no fetch outside the game folder, no analytics, no fonts from the web.
6. **Original**: genre conventions are fine; no names, characters, art or levels of an existing game.

`standard/test/starters.test.ts` checks the parts a machine can read: the files, the manifest and theme, the
imports, the pictures, the page references, and the rule and balance checks each starter ships. The
Standard's type-check covers this folder too. Add a starter's own check to the list in that test. Beside it,
`starterStories` searches the stories that ship no check, `starterPages` plays the pages of the story starters
(saves, keyboard), `starterSound` covers sound around a pause, and `starterMarkup` reads the page roles.
