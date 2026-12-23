# Implementation and playtests

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

## What ships

Heatbreak is a single `mech` duel using Poof's `web-action` framework. The first shot, step, jump or reload starts the clock. Fire is aimed for the player so they can watch the next threat and manage the magazine. Pressing Reload while hot turns the remaining ammunition into a stronger attack. A clean dodge extends the critical window, so there's a reason to dodge even at full health.

The initial pattern teaches gunfire and missile lock separately. At half hull, Ironjaw sheds plates and exposes its reactor. The second pattern pairs a locked missile with a follow-up volley. Repair drones put a kit across the deck from the player. A knockout gives way to the winning pilot, the outcome and a one-input rematch. The player can also cycle through three kits. A reload of the page starts fresh.

## Code map and engine gaps

- `main.ts` reads the rewritten manifest id, connects to `@pof-std/engine-host`, sets the renderer tier, binds `@pof-std/engine-input` and drives the fixed 60 Hz `@pof-std/engine-core` stepper. It pauses on blur or hide. `window.__game.ready` becomes true in the game frame after the first scene and HUD have been painted. `window.__game.state()` reports combat, kit, goal, counters and asset errors.
- `duel.ts` holds the rules. A small input buffer spans hitstop, landings and service completion. All damage, drone pickups, phase changes and results come from simulation events. `theme.ts` applies the active kit to `theme.json`.
- `scene.ts` submits retained layers, sprites, lights and effects through `@pof-std/engine-render` and `@pof-std/engine-pixi`. `arena.ts` poses the upper body and legs separately. `effects.ts` recycles particles. The operating system's reduced-motion preference limits camera movement, flashes and slide-ins.
- The renderer has no bitmap text, button layout or arbitrary paint-mask operation. Local Canvas 2D handles these in `type.ts`, `hud.ts`, `cabinet.ts`, `verdict.ts` and the one-time sprite recoloring in `textures.ts`. Input regions share the same logical coordinates as the controls. Two controls can hold one action.
- `sound.ts` uses Web Audio oscillators and a seeded noise buffer for the mechanical sounds and result chords. This supplies procedural sounds without audio files. All warnings, hits and pickups work silently. The game makes no external requests and needs no accounts or bridge. `best.ts` saves the fastest win of each kit in `auto-1`, never a duel.
- The built-in image generation tool supplied the harbor, deck, two mech bodies, damaged upper body, pilot portraits, result poses, bezel, projectiles, drone, kit and explosion sheet. The transparent sheets were trimmed, separated at joints where needed and packed with Sharp as 13 local WebP files (about 1.20 MiB). Text is drawn live. All changes are confined to the starter.

## Repeating the checks

From the workspace containing `game/`, run these commands with Node 24.

```sh
node tools/check.mjs game --genre mech
node --test game/duel.test.ts
node poof/standard/packages/engine-play/src/cli.ts game --port 4612
```

The player may choose the next free port. Use the printed URL in a second shell. The ordinary player works with no bridge. Its outer status strip polls port 47321 by default. This machine had no bridge running and Chromium sometimes omitted that URL from the connection refusal, so the screenshot tool's bridge filter missed it. For clean automated captures I used the player's `bridge` query option with a local data URL reporting zero providers and an unpaired bridge. This only changes the host status response. The capture used the original player and screenshot tool.

```powershell
$player = 'http://127.0.0.1:4616/?bridge=data%3Aapplication%2Fjson%2C%7B%22pof%22%3A%22pof.bridge%2F1%22%2C%22version%22%3A%220.0.0%22%2C%22providers%22%3A%5B%5D%2C%22paired%22%3Afalse%7D%23'
```

### Win and mouse rematch

Hold Space and tap R at roughly 3.82-second intervals. Jump over volleys and move across the deck for repairs. The last click is the rematch and the final right arrow checks that the new mech responds. These Playwright timings are in seconds of wall time, so a busy GPU can change the outcome.

```powershell
$keys = @(
  "Space@0.3:78,KeyR@2.30:0.1,KeyR@6.12:0.1,KeyR@9.94:0.1,KeyR@13.76:0.1"
  "KeyR@17.58:0.1,KeyR@21.40:0.1,KeyR@25.22:0.1,KeyR@29.04:0.1,KeyR@32.86:0.1"
  "KeyR@36.68:0.1,KeyR@40.50:0.1,KeyR@44.32:0.1,KeyR@48.14:0.1,KeyR@51.96:0.1"
  "KeyR@55.78:0.1,KeyR@59.60:0.1,KeyR@63.42:0.1,KeyR@67.24:0.1,KeyR@71.06:0.1"
  "KeyR@74.88:0.1,KeyW@4.26:0.1,KeyW@13.16:0.1,KeyW@22.00:0.1,KeyW@26.65:0.1"
  "KeyW@32.20:0.1,KeyW@37.80:0.1,KeyW@41.50:0.1,KeyW@45.50:0.1,KeyW@49.80:0.1"
  "KeyW@53.65:0.1,KeyW@57.80:0.1,KeyW@61.40:0.1,KeyW@65.30:0.1,KeyW@69.60:0.1"
  "KeyW@73.90:0.1,KeyD@8.65:0.91,KeyA@17.3:0.8,KeyD@21:1.04,KeyA@29.87:0.97"
  "KeyD@38.2:1.22,KeyA@41.2:0.94,KeyD@49:0.95,KeyA@59.4:1.1,KeyD@64.25:1.1"
  "ArrowRight@80.2:0.6"
) -join ','
node tools/shot.mjs --url $player --at 0.1,2.1,2.46,4.52,8.35,9.82,13.4,20.78,22.94,30,32.96,34,36.75,41.4,43,51,58,60.9,64,65.6,66.4,69,76,80,81 --out game/review/victory --keys $keys --click "640,573@79.3"
```

The final repeat used the same inputs and `--out game/review/final`. The player was ready in 1.2 seconds. Kestrel won by 66.4 seconds of wall time with 44 HP, 17 lances, four dodges and three pickups. At 80 seconds both mechs were back at full health. The tool exited successfully with no browser or asset errors, 60 FPS and a 16.8 ms 95th percentile frame interval. Vite logged a pre-transform miss for `/game/main.ts` on the server. The game module loaded through the player and the rematch accepted movement.

### Loss and keyboard rematch

Take one short step right and let Ironjaw attack. At the result, press V to choose Bulwark and Enter to start over. Hold Space and use R to test Siphon.

```powershell
node tools/shot.mjs --url $player --at 0.1,2.4,5,8,16,22,32,43,51,60,63.8,64.5,65,66.4,69,71,72,74 --out game/review/defeat --keys "KeyD@0.18:0.22,KeyV@68:0.1,Enter@70:0.1,Space@70.6:2.5,KeyR@72.4:0.1"
```

The player was ready in 1.1 seconds. At 64.5 seconds Kestrel was wrecked. At 74 seconds Bulwark had 155 HP and had fired its first Siphon. The tool exited successfully with no reported errors, 60 FPS and a 16.7 ms 95th percentile frame interval.

### Theme reload proof

I recorded matching runs, changing exactly three values in `theme.json` between launches and restoring them afterwards. The low rival hull is for this quick check only. Both captures reached ready in 1.1 seconds. Compare the label, paint and gauges in the first images, then the difference in remaining hull at 7.74 seconds.

| Key | Before | After |
| --- | --- | --- |
| `names.hero` | Kestrel | Raptor |
| `palette.accent` | `#36f5ec` | `#a7ff53` |
| `tuning.rivalHull` | 2400 | 320 |

```powershell
$keys = "Space@0.72:12.3,KeyR@2.51:0.1,KeyR@6.28:0.1,KeyR@10.15:0.1"
node tools/shot.mjs --url $player --at 0.2,2.15,2.55,4.52,6.45,7.74,9.3,10.7,11.8,12.7,14,16 --out game/review/before --keys $keys
# Edit the three values above, then reload by running this second capture.
node tools/shot.mjs --url $player --at 0.2,2.15,2.55,4.52,6.45,7.74,9.3,10.7,11.8,12.7,14,16 --out game/review/after --keys $keys
```

The check prints the frame state beside each PNG. At 0.2 seconds the two states showed the expected `hero`, `accent` and `enemyHP`. The `review/` folder holds local evidence and is ignored by Git.

### Other checks

- A clean export ran in a second local player with a rewritten manifest id and title at the lowest graphics tier. Automatic reload picked up the three edits, the Comet example and an empty preset list. The rival's custom color followed its helmet into the result art. The temporary server was closed.
- The fixed-step tests cover early input, service and overheating, hot and critical damage, dropped repairs, both jump types, a canceled missile, both goal modes and deterministic replays under 30, 60 and 120 Hz scheduling.
- A separate instrumented Chromium session won with all three kits in succession. Kestrel took 61.2 seconds, Bulwark 59.8 and Wisp 60.1 with scripted reactions. During those rounds the game loop's 95th percentile work per frame was at most 1.7 ms. The frame intervals were about 16.7 ms. These measurements describe this machine.
- A touch-only round with Bulwark won in 65.2 seconds with 15 Siphons and 13 dodges on a 390 by 844 emulated display at reduced fidelity with reduced motion and muted sound. Tapping the kit and rematch controls started Wisp. I also checked simultaneous move, jump and fire, release outside the play area, focus loss, pause, resize and mixed mouse and keyboard holds. These were browser tests, without a physical phone.
- The one-minute survival example in `SHAPE.md` finished with 81 HP and the “Held the line” verdict. With the same goal and damage multiplier, an idle pilot was destroyed in the simulation.

## Next

Playtest with first-time pilots on a physical phone, especially a small landscape screen. Check whether they notice the spare-round bonus before their first overheat. If they miss it, try showing the projected lance damage directly beside the heat marker.
