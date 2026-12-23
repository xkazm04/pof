# Build and verification notes

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

## Acorn Guard

This is one short, deterministic capture game for the Poof `tactics` starter. It starts on a live board with Pip selected. The central thicket splits the squad into two routes. Landing on a golden acorn gives another move, so a player can turn a detour into a flanking attack. Changing the objective, map and pickup rules in the same engine produces Night watch.

### Rule boundaries

1. A hero gets a move and a strike in either of two sequences, move then strike or strike alone. An acorn can renew movement. A move without a target marks that hero done automatically. The next available hero gets the gold arrow.
2. Paths use orthogonal steps and can cross friends. A shot measures the sum of horizontal and vertical steps and ignores cover. Hits always deal the listed damage. There are no dice.
3. Enemy choices are recomputed after each order. Only the landing tile consumes a pickup. Raiders can cross a pickup or the flag but cannot finish a move on either. The captain stays within the configured guard radius.
4. Red badges show what the next enemy turn would cost. Point at a move or strike, aim with the keyboard or hold a tile to forecast its consequences. Slide off to cancel a touch. Orders can be undone until End Turn. Skipping playback uses the same final state as watching.
5. The flag is won on landing. Losing the squad or ending the last allowed turn without completing the objective ends the battle. Restart requires one input when the result panel is visible.

### Engine boundaries

- `battle.ts` holds pure grid rules and produces immutable snapshots for playback. The standard battle model sequences speed-ordered skills and timed presses. It does not provide free selection, grid pathfinding or an undoable team phase. The starter handles these locally. The clock comes from `@pof-std/engine-core`.
- `stage.ts` submits retained sprite layers and shake/flash commands through `@pof-std/engine-render` and `@pof-std/engine-pixi`. `art.ts` prepares source textures on local canvases, including palette masks, board highlights, gauges and filtered sprites. The adapter has no configurable mipmaps on the asset seam. Prefiltering prevents shimmer at board size.
- `@pof-std/engine-input` filters touch echoes, repeat and contact bounce. Its action records omit the original board coordinate and it has eight named actions. `input.ts` associates the cell, button or extra key with each accepted press. `layout.ts` shares the projection between drawing and hit testing.
- The sprite API has no text layout or accessible buttons. HTML and CSS carry the HUD, help, damage numbers and endings. `@pof-std/engine-host` handles lifecycle and readiness. ID comes from the manifest so renaming a copied starter preserves the handshake. `best.ts` saves the fewest turns of a win on each field in `auto-1`, never a battle. No audio, bridge requests or remote resources are used by the game.
- [ART.md](ART.md) contains the original generation prompts. The illustrated WebPs are the only required pictures. No build pipeline, fonts, third-party imports or source images are needed at runtime.

## How to reproduce

From the workspace root use `node tools/check.mjs game --genre tactics`, `node game/rules.test.ts` and `node game/match.test.ts`. For screenshots start the player as in [README.md](README.md), at 1280 × 720 including the dev strip. The frame reports `window.__game.ready` and `window.__game.state()`. Board coordinates count columns A–I and rows 1–6 in landscape.

Port 4611 was already busy on this machine, so the player served port 4612. The outer player polls the optional Poof Bridge even for an offline game. With no bridge, Chromium reported connection refusals from that status check. For clean captures I used the player’s `?bridge=` option with an unpaired, loopback-only instance of Poof’s own `startBridgeServer` on a free port, in-memory device storage, no providers, zero pair attempts and no games allowed. No changes were made to the player or screenshot tool. In the commands below, use your player URL and, if running that check, your own local bridge port. Screenshot files stay in the local review area outside the starter’s tracked files.

### Win

The click lands Pip on the first acorn. Briar and Pip clear the north. Flint and Clover clear the south. The squad brings down Tusk, then Flint steps onto I3 on turn four. All four heroes survive. The clock reaches about 81 seconds on this input schedule. Enter plays again.

```sh
node tools/shot.mjs --url http://127.0.0.1:4612/?bridge=http://127.0.0.1:53416 --at 0.9,2.55,5.4,8.28,12,14.31,22,24.1,28,42.2,54,60,78,81.4,83.5,86 --out game/.git/review/win --click "536,321@2" --keys "ArrowUp@5:0.09,ArrowRight@5.28:0.09,Enter@5.56:0.09,Enter@8:0.09,ArrowRight@11:0.09,ArrowRight@11.28:0.09,Enter@11.56:0.09,Enter@14:0.09,ArrowRight@17:0.09,ArrowRight@17.28:0.09,Enter@17.56:0.09,ArrowRight@20:0.09,ArrowRight@20.28:0.09,ArrowUp@20.56:0.09,Enter@20.84:0.09,KeyE@23:0.09,ArrowRight@29:0.09,ArrowUp@29.28:0.09,Enter@29.56:0.09,Enter@32:0.09,ArrowRight@35:0.09,ArrowRight@35.28:0.09,Enter@35.56:0.09,Enter@38:0.09,ArrowRight@41:0.09,ArrowRight@41.28:0.09,Enter@41.56:0.09,ArrowRight@44:0.09,Enter@44.28:0.09,Enter@47:0.09,ArrowRight@50:0.09,ArrowRight@50.28:0.09,ArrowRight@50.56:0.09,Enter@50.84:0.09,Enter@53:0.09,KeyE@55:0.09,Digit3@59:0.09,ArrowUp@59.28:0.09,ArrowUp@59.56:0.09,Enter@59.84:0.09,Enter@62:0.09,ArrowRight@65:0.09,ArrowUp@65.28:0.09,Enter@65.56:0.09,Enter@68:0.09,Digit2@71:0.09,ArrowRight@71.28:0.09,Enter@71.56:0.09,Enter@74:0.09,KeyE@76:0.09,Digit3@80:0.09,ArrowRight@80.28:0.09,ArrowRight@80.56:0.09,Enter@80.84:0.09,Enter@85:0.1"
```

| Turn | Orders in sequence |
| --- | --- |
| 1 | Pip D3, E2, hit F2. Briar C2, hit F2. Flint D5. Clover C5. End turn. |
| 2 | Pip F1, hit G1. Briar E2, hit G1. Flint F5, G5, hit G4. Clover F5, hit G4. End turn. |
| 3 | Flint G3, hit H3. Clover G4, hit H3. Briar F2, hit H3. End turn. |
| 4 | Flint I3. |

### Loss

Pass all seven turns. The enemy closes in and two heroes fall. The last End Turn produces a defeat at 62 seconds. Space starts a fresh battle.

```sh
node tools/shot.mjs --url http://127.0.0.1:4612/?bridge=http://127.0.0.1:53416 --at 1,6,24,37,48,57,64,67 --out game/.git/review/loss --keys "KeyE@2:0.1,KeyE@12:0.1,KeyE@22:0.1,KeyE@32:0.1,KeyE@42:0.1,KeyE@52:0.1,KeyE@62:0.1,Space@66:0.1"
```

### More routes

These are real browser playthroughs on the same board rules. Each digit picks a portrait, then the letter and row identify the destination or target. `end` uses End Turn. Touch runs used emulated input. Durations reflect the scripted pauses between orders.

| Test | Result | Orders |
| --- | --- | --- |
| Phone, 390 × 844 | Captured in 77 s with Flint on one health and three raiders still alive | `4A4 3D5 1D3 end 2D2 4C3 4D2 3F5 3G5 3G4 1E2 end 2C2 4D3 1F1 1G1 end 2E2 3I5 4F2 end 3I3` |
| Night watch, mouse | Won on the last turn in 92 s with all four heroes | `3D6 2D2 2E1 end 2F1 1C4 1D4 end 4C5 4D4 1E4 1E5 2E2 2E5 end 2H2 3E6 end 1G4 3E4 2H2 end 4C2 2H2` |
| Tablet, reduced motion | Lost the last hero on turn six in 68 s | `4C5 1D3 3D5 2C2 2F2 end 3F5 3H5 4F5 4G4 end end 2D2 end 2E2 end 2F4 end` |
| Night watch, reduced motion | Lost the last hero on turn five in 66 s | `1D4 4C4 3D6 end 3E6 4C2 4D1 end 2D2 2E1 3E5 end 2E2 2E5 end 2E4 end` |

### Results

Both full runs reported ready within 1.2 seconds, 60 fps and a 16.7 ms p95 on the shared machine, without page errors. These are measurements from this machine, not guarantees. A separate Playwright check used real browser mouse events and emulated touch at 390 × 844. It checked the acorn, Undo, selection, attack, turn handoff, restart confirmation, both scenarios, orientation change and another pickup.

To verify shaping, I captured the opening at two seconds, changed exactly three fields, reloaded and captured again. The crest, cloth, portraits and health bars changed from blue to purple. The HUD showed Hazelnut and a ten-turn limit. The theme was restored after the comparison.

| Key | Before | After |
| --- | --- | --- |
| `palette.allies` | `#2468ef` | `#912bde` |
| `names.hero` | Pip | Hazelnut |
| `tuning.turns` | 7 | 10 |

### Other checks

- I loaded a test copy with a different manifest ID and title. Changing the lead to a fox, uniforms to green, three enemies, renamed objective, new variant and then no variants all worked after reload. A sealed flag, negative healing and a fractional enemy count each produced a readable setup message. Correcting the JSON restored play.
- I checked the opening and help at 32 viewport sizes. Long presses, releasing on another tile, canceled contacts, a second finger, attack previews and undo were exercised at five sizes between 320 × 568 and 768 × 1024, including landscape.
- A local randomized check ran 1,000 matches across both scenarios with varied turn limits, enemy counts, strength and pickup rules. It checked 17,049 orders, 4,251 undos and 5,200 turn handoffs against the pure rules. These runs test consistency. A human playtest is still needed to judge difficulty.
- Six successive battles in one browser tab took 444 seconds. I loaded both backdrop sizes, tested help during combat, transferred focus to the player and back, rotated during enemy movement and replayed every ending. After the first battle the renderer stayed at 81 textures and the browser at 80 event listeners. The player reported zero issues. The adapter creates a flat normal texture on first use of each picture, so a first rotation adds a texture.

### Final capture

The local review folder `game/.git/review/final/` holds the fresh win sequence and `shot.log`. Look at `t23.98.png` for the incoming strike, `t81.4.png` for the flag change, `t83.5.png` for the result and `t086.png` for replay. The same folder includes the earlier verified `defeat.png`, `retry.png`, `before.png`, `after.png` and `phone-win.png`. These local files stay out of the starter package.

The player sandbox warned about an attempt to focus the game automatically at startup. The final version accepts keyboard focus through Tab or a click and requests touch focus on release only after user activation. The development server can log a speculative pre-transform warning for `/game/main.ts` before it resolves the game directory. The script loaded in the frame and the final screenshot tool reported no page errors.

## Next playtest

Watch a first-time player decide between the two acorns. Record whether they understand the red damage badges and notice the second move. Tune the starting formation before adding more rules. The two shipped missions are intentionally small and a reload starts a fresh battle.
