# Implementation and checks

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

Dawnchord is one deterministic encounter. There is no start screen or save requirement. Aria and Lyra turn MP into damage, Fen can recover a lost member, and their combined specials can stop a telegraphed attack. The second sky arrives between rounds so the forecast never changes mid-turn.

## What lives where

- `battle.ts` owns the JSON-serializable battle and the pure `resolve` function. It takes one legal move and an optional timing grade. `battle.test.ts` covers the default tactics, presets, damage, revive, last action and replay. No random combat rolls.
- `director.ts` times each pose, hit, turn and ending. `main.ts` uses the 60 Hz engine-core stepper and the engine-host handshake. It takes the game ID from the local manifest so it survives a Poof copy.
- `controls.ts` binds engine-input actions and touch regions. `engine-core` grades stamped input against the same window that the HUD displays. The gold zone expands with assist, the bright center stays fixed.
- `stage.ts` builds the engine-render layers and draws with engine-pixi. WebP textures are preloaded. A second attack pose for each character, ground shadows, a light ring, hit shake, flash and the sky transition are all scene data. `effects.ts` uses seeded particles independent of the combat rules.
- `hud.ts`, `index.html` and `style.css` lay out desktop and portrait controls. `sound.ts` makes short Web Audio cues after the first gesture. All important feedback also works silently. [ART.md](ART.md) records the source prompts.

## Engine gaps

The core battle runner chooses the enemy action at its own turn. Here the party needs to see a fixed pattern **before** choosing three actions. The rules also need MP recovery, persistent team seals, revival, stun and a round deadline. These rules live in the small local resolver. The render adapter exposes textured sprites and lights. Text, HUD clipping and controls use HTML and CSS. Canvas 2D handles variable vector trails and floating numbers. Short synthesized sounds use the browser directly. The Standard and the player are unchanged.

## Reproduce from the supplied workspace

Run `node game/battle.test.ts` with Node 24, then `node tools/check.mjs game --genre jrpg`. Start `node poof/standard/packages/engine-play/src/cli.ts game --port 4609` in another terminal. The game makes no external requests. With no Poof Bridge running, the **parent dev player** can report connection refusals for its own optional `127.0.0.1:47321/pof-bridge/status` poll. I verified the source in the browser request log. The captures use the player's `bridge` query parameter to supply an offline, unpaired status with an empty provider list. This needs no server or account and leaves the game's code path unchanged.

In PowerShell, from the workspace, run the following to replay a seven-round victory and a defeat by repeated attacks. The numbers use seconds since ready, with each key held for 80 ms. The final key restarts each battle.

```powershell
$player = 'http://127.0.0.1:4609/?bridge=data%3Aapplication%2Fjson%2C%7B%22pof%22%3A%22pof.bridge%2F1%22%2C%22version%22%3A%220.1.0%22%2C%22providers%22%3A%5B%5D%2C%22paired%22%3Afalse%7D%23'
$win = 'Digit2@1.48:0.08,Digit1@5.24:0.08,Digit1@7.62:0.08,Digit1@12.29:0.08,Digit2@14.67:0.08,Digit2@18.43:0.08,Digit1@24.71:0.08,Digit3@27.09:0.08,Digit1@29.29:0.08,Digit2@33.95:0.08,Digit2@37.71:0.08,Digit1@41.48:0.08,Digit1@47.71:0.08,Digit1@50.09:0.08,Digit2@52.47:0.08,Digit1@58.75:0.08,Digit1@61.13:0.08,Digit3@63.51:0.08,Digit2@67.99:0.08,Digit2@71.75:0.08,Digit2@75.51:0.08,Enter@83:0.1'
$loss = 'Digit1@3.33:0.08,Digit1@7.56:0.08,Digit1@11.79:0.08,Digit1@18.30:0.08,Digit1@22.53:0.08,Digit1@26.76:0.08,Digit1@33.28:0.08,Digit1@37.51:0.08,Digit1@41.74:0.08,Digit1@48.25:0.08,Digit1@52.48:0.08,Digit1@58.99:0.08,Space@65:0.1'
node tools/shot.mjs --url $player --out game/review/win --keys $win --at 1,21.5,46.97,82,84
node tools/shot.mjs --url $player --out game/review/loss --keys $loss --at 1,46.58,64,66
```

The winning commands by round are **211 / 122 / 131 / 221 / 112 / 113 / 222**. No timed bonus is required. Watch the second round for Dawn Chorus. Guarding Lyra in round three keeps her alive. The last Bloom completes the third chorus. In the losing run, the attack command alone leaves Veyr with 692 HP.

## Theme proof

I changed only `palette.accent` from `#ffd578` to `#92f4ff`, `names.hero` from Aria to Selene, and `tuning.bossHP` from 960 to 720. I took matched shots at 2 s after fresh loads, checked the updated name, health and accent in both the images and `window.__game.state()`, then restored the original theme.

## Final play checks

The standard keyboard runs loaded in 1.1 seconds and sampled 60 fps without browser errors using the offline player status above. The victory was visible at 82 seconds, defeat at 64 seconds. Each returned to the opening turn after one input. Choosing Guard for all 27 commands reached the round limit with everyone alive at 83 seconds. A click at (642, 670) at 85 seconds restarted that run at 1280 × 720.

For a last-turn comeback, skip timing and play **111 / 111 / 221 / 12 / 211 / 123 / 2 / 331 / 222**. Fallen heroes are skipped. Fen revives Lyra in round four and both allies in round seven. The last Bloom triggers the winning Dawn Chorus. I checked this route on desktop and at 390 × 844.

I also tested touch rotation, keyboard focus, pause, mute, timing assist, reduced motion, both difficulty presets and a custom preset. A fresh copy of the tracked files with a new manifest ID and title loaded in 1.2 seconds. A click on Flare Edge followed by keyboard commands and timed bonuses won in round seven by the 76-second capture. Enter restarted it. The capture reported 60 fps and no errors.

The local handoff keeps compressed captures in the ignored `game/review/` folder. Compare `before.webp` and `after.webp` for the theme edits. The other images show the team attack, eclipse, phone revival and three endings. They are excluded from the starter commit.

## Next

I would playtest with first-time keyboard and touch players and compare how quickly they recognize the three gems, when they first guard, and how often the last party member gets a turn. A useful engine addition would be a retained, anchored text layer for damage numbers.
