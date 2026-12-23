# Development notes

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

## Course and controls

Coast Rush is a one-track arcade race. The circuit is 1,560 m long. The player starts on the last grid slot, with a full nitro tank, nine metres before the timing line. Seven optional pads per lap reward choosing a line. Each gives a brief surge even when the tank is full. A tow from a rival works within 3.5–32 m on approximately the same line. The final lap doubles pad charge.

Jett attacks straights and Luna carries speed through corners. Both follow the same surveyed track as the player. A gap correction adds or subtracts at most 0.04 of base pace. A collision separates the cars and gives 1.05 seconds of contact grace. Rival finishes and the player's splits are interpolated within the simulation tick.

- [main.ts](main.ts) boots the game in the sandbox, uses the engine's 60 Hz stepper and reads named keyboard, mouse and touch actions. A hidden or unfocused race pauses. Presses just before nitro becomes available have 120 ms of grace.
- [track.ts](track.ts) samples a closed spline by arc length. [race.ts](race.ts) is deterministic, independent of rendering and runnable under Node.
- [world.ts](world.ts) projects the road and scenery with a rear chase camera. [renderer.ts](renderer.ts) applies scene commands, keeps sprite slots between frames and submits to the Poof Pixi adapter. The four layers are sky, road surface, depth-sorted actors and effects.
- [rear.ts](rear.ts) draws a clipped rear-view instrument with a shorter sight line. It uses the real track positions and rival liveries. The mirror omits the backs of signs and fades when the nearest pursuer is over 95 m behind.
- [juice.ts](juice.ts) pools tyre dust, launch smoke, sparks and confetti. [audio.ts](audio.ts) synthesizes all sounds after a gesture.
- [record.ts](record.ts) uses the Poof host's per-game `auto-1` slot. It reads the game's actual manifest ID, including after a copy. The slot holds the best time for one set of rules. A new best under different rules replaces it. With no host store, the best lasts for the session.

## Engine gaps

The light player resolves `/game/` URLs when the browser requests them. Its HTML pre-transform tries the same URL against a different root. The module tag in [index.html](index.html) uses `vite-ignore` to skip this premature lookup. The player still transforms and serves the requested TypeScript. If you later switch to a standalone Vite production build, remove that attribute and provide the Poof package aliases.

The retained renderer has sprites, atlas frames, lights and timed effects. It has no ribbon or road primitive, perspective mesh, live text or tachometer. [asphalt.ts](asphalt.ts) paints static texture pages in local canvas code. The scene uses horizontal strips of those pages with per-line perspective. [art.ts](art.ts) prepares plate text and paint at load time. [hud.ts](hud.ts) uses DOM for labels and controls and small canvases for the map and speed dial. Measured hit areas feed `engine-input`. It doesn't expose continuous steering, so the game integrates held actions and short taps. The web-action packages used here don't supply a vehicle synthesizer, so the game uses Web Audio directly. No changes were made to Poof.

## Reproduce the checks

Run the following from the workspace with Node 24.

```sh
node tools/check.mjs game --genre racing
node game/race.test.mjs
node poof/standard/packages/engine-play/src/cli.ts game --port 4614
```

The standard player independently polls the optional AI bridge on localhost. On this machine the bridge was absent. The unmodified screenshot tool reported generic connection refusals from that poll. For offline captures I used the player's `bridge` URL option with an inline, unpaired status and no providers. The game has no AI capability or external requests. The following PowerShell recipes keep the raw captures in the local repository's private review directory, outside the starter's tracked files.

```powershell
$url = 'http://127.0.0.1:4614/?bridge=data%3Aapplication%2Fjson%2C%7B%22pof%22%3A%22pof.bridge%2F1%22%2C%22version%22%3A%220.1.0%22%2C%22providers%22%3A%5B%5D%2C%22paired%22%3Afalse%7D%23'
$turns = 'ArrowRight@4.2:0.4,ArrowRight@5.4:0.4,ArrowRight@6.6:0.4,ArrowRight@7.4:0.4,ArrowRight@8.6:0.4,ArrowLeft@9.0:0.8,ArrowLeft@10.6:0.4,ArrowRight@11.4:0.4,ArrowRight@12.2:0.4,ArrowRight@13.8:0.4,ArrowLeft@15.4:0.8,ArrowRight@16.6:0.4,ArrowRight@17.4:0.4,ArrowRight@18.6:0.8,ArrowRight@20.2:0.4,ArrowLeft@21.8:0.4,ArrowRight@23.8:0.4,ArrowRight@25.4:0.4,ArrowLeft@26.6:0.4,ArrowRight@28.6:0.4,ArrowRight@30.2:0.8,ArrowRight@32.2:0.4,ArrowRight@33.4:0.4,ArrowLeft@34.2:0.4,ArrowLeft@35.0:0.4,ArrowRight@37.0:0.4,ArrowRight@38.2:0.4,ArrowLeft@40.6:0.4,ArrowRight@42.2:0.4,ArrowRight@43.0:0.4,ArrowRight@44.2:0.4,ArrowRight@45.4:0.4,ArrowLeft@47.0:0.4,ArrowRight@48.6:0.4,ArrowRight@50.2:0.4,ArrowRight@55.4:0.4,ArrowRight@56.2:0.4,ArrowRight@57.4:0.8,ArrowLeft@59.4:0.4,ArrowLeft@60.2:0.4,ArrowRight@61.8:0.4,ArrowRight@63.0:0.4,ArrowLeft@65.8:0.4,ArrowRight@67.0:0.4,ArrowRight@68.2:0.8,ArrowRight@69.8:0.4,ArrowLeft@71.0:0.4,ArrowRight@73.0:0.4,ArrowRight@74.6:0.4,ArrowLeft@76.2:0.4'
$nitro = 'Space@3.4:0.1,Space@5.4:0.1,Space@7.4:0.1,Space@9.4:0.1,Space@11.4:0.1,Space@13.4:0.1,Space@15.4:0.1,Space@17.4:0.1,Space@19.4:0.1,Space@21.4:0.1,Space@23.4:0.1,Space@25.4:0.1,Space@27.4:0.1,Space@29.4:0.1,Space@31.4:0.1,Space@33.4:0.1,Space@35.4:0.1,Space@37.4:0.1,Space@39.4:0.1,Space@41.4:0.1,Space@43.4:0.1,Space@45.4:0.1,Space@47.4:0.1,Space@49.4:0.1,Space@51.4:0.1,Space@53.4:0.1,Space@55.4:0.1,Space@57.4:0.1,Space@59.4:0.1,Space@61.4:0.1,Space@63.4:0.1,Space@65.4:0.1,Space@67.4:0.1,Space@69.4:0.1,Space@71.4:0.1,Space@73.4:0.1'
node tools/shot.mjs --url $url --at 0.5,2,3.8,6,10,14,24,29,33,45,54,63,69,75,85,90,94,97 --out game/.git/review/coast --keys "ArrowUp@1:0.2"
node tools/shot.mjs --url $url --at 0.5,4,14,25,32,40,52,54,60,74,78,81,83,86 --out game/.git/review/win --keys "ArrowUp@1:0.2,$turns,$nitro,Enter@82:0.1"
```

The first command launches the car and leaves the steering alone. The second steers, asks for nitro every two seconds and presses Enter at 82 seconds. Wall-clock inputs can land a few frames apart under load, so pad hits and winning margins vary.

| Keyboard run | Result | Ready | Frame rate | 95th percentile | Browser errors |
| --- | --- | --- | --- | --- | --- |
| Start only | 3rd, 90.60 s, 8.30 s behind Jett | 1.2 s | 60 fps | 16.8 ms | 0 |
| Steer and boost | 1st, 75.73 s, 67 m ahead of Jett | 1.2 s | 60 fps | 16.8 ms | 0 |

The winning run hit six pads and used five nitro bursts. The 83-second capture shows a new race. See `coast/t094.png` and `win/t081.png` in the local review folder for both results. Screenshots are excluded from the starter so that the copy stays small.

A fresh player launch using the same steering command in `final/` reached ready in 1.4 s, won in 75.97 s and restarted at 82 seconds. It reported 60 fps, p95 16.8 ms and zero browser errors with the offline bridge setting. The local `game/.git/review/final/` folder also collects the prior loss, touch layout and before/after theme comparisons.

### Three-value reload proof

1. Capture the original game with the command below.
2. Set `palette.hero` from `#ff182e` to `#21eda7`, `names.hero` from `Ace` to `Miko`, and `tuning.rivalPace` from 1.05 to 0.90. Reload and run the same command with `after` as the output folder.
3. Compare `t001.png` for the colour and plate and `t014.png` for the pack. Restore the original values.

```powershell
node tools/shot.mjs --url $url --at 1,6,14,24 --out game/.git/review/before --keys "ArrowUp@2:0.2,ArrowRight@5.6:0.45,ArrowRight@7.3:0.5,ArrowLeft@10.6:0.5,ArrowRight@12.1:0.4"
```

| Observed | Original | Edited |
| --- | --- | --- |
| Ready | 1.2 s | 1.2 s |
| Plate and body | ACE, red | MIKO, mint green |
| Rank at the 14 s capture | Third | First |
| Rival gaps at that capture | 57 m and 42 m ahead | 24 m and 36 m behind |

The originals are restored. Both runs reported 60 fps and zero browser errors. The frame reports `window.__game.ready` and `window.__game.state()` for automation, including lap splits, speed, rank, rival gaps in metres, boost charge, records, the active paint and driver, and the remaining time when the grace period applies.

### Additional browser checks

- At 390×844, `--click "191,548@2"` started the race. In touch-enabled Chromium, holding right and tapping the bolt with a second contact fired nitro while steering.
- A touch-only drive finished first in 73.64 s. A mouse-only drive with reduced motion finished first in 76.24 s. Both paused during lap two, resized the viewport, resumed, restarted from the result button and reloaded the best time through the host.
- Holding the brake until the countdown expired gave a loss at 102.98 s and preserved the previous best. Losing focus during a burst suspended the race and audio for a full minute, including two mute toggles. The final grid layout check covered 40 emulated viewports from 320×480 through 3440×1440.
- A copy made from tracked files ran under a changed manifest ID and title. Changing just its JSON enabled a mirrored, single-lap top-two goal. The sunset run won in first place. The dusk run finished second, 0.21 s behind, and also met that goal.

## Art and next steps

See [ART.md](ART.md) for all built-in ImageGen prompts and the corresponding WebP files. The source figures, track furniture, scenery and trophy use original text-free paintings.

For a future time-trial version I would record a best-lap ghost as sampled distance and lane offsets. That could reuse the current projection and host store without adding a separate course.
