# Bellwatch development notes

These are the author's notes. Their commands ran in the author's workspace, where `game/` was this folder and `poof/` was Poof, and the `tools/` scripts are not part of Poof or of this game. To play, use the command in [README.md](README.md).

## The encounter

Lark reaches Bellwatch Keep at sunset. The warden counted ninety-nine riders home. The missing rider is standing guard.

You can prove this with the memorial and the badge, win him over with Voice, or defeat him in a duel. Ask Merrin about the bell to learn the second toll. You can still go back to ask after you earn passage. Her reply changes with the outcome. The first toll lights the road through the valley. The second brings back the riders. Watch the last rider and Merrin’s lantern.

The courtyard is playable on the first frame. There’s no clock pressure. Reading the journal and dialogue and considering your choices takes about a minute or two. Repeat players can skip straight to the warden. Losing resets with one key or tap.

## How it fits the Standard

* `main.ts` runs the 60 Hz engine-core stepper and the engine-host handshake. Pause freezes the simulation. A manual host save holds the courtyard position, facing, choices, inventory, current HP and elapsed time. Load recomputes stats from the current theme and falls back to the entrance if a position is no longer walkable.
* `stage.ts` submits layers, sorted sprites, atlas frames, camera movement, flashes and shakes through engine-render to engine-pixi. Host graphics tiers adjust effects. Reduced motion keeps the ending visible with a still group of riders. `textures.ts` prepares effect masks and applies the scarf colour to the art before upload.
* The original landscape, cast, portraits, objects, frames, icons, bell, alternate poses and riders were generated with the built-in image tool. The exported WebP files in `art/` total 1,496,586 bytes. Text, stats, effects and controls remain editable.
* `adventure.ts`, `dialogue.ts` and `courtyard.ts` contain the rules without DOM or renderer dependencies. The render loop never decides a hit or a dialogue check.

### Engine gaps filled here

The scene API has no typeset, focusable dialogue choices or responsive text panels. `display.ts` uses HTML buttons and CSS over the scene. The input action vocabulary has no numbered replies or point coordinates. `controls.ts` pairs those details with engine-input records for keyboard, mouse and touch. The courtyard uses a small pathfinder for click destinations and elliptical footprints. The renderer accepts texture pages, so the game supplies the procedural masks and selective costume tint through its asset source. Short optional sounds are synthesised with Web Audio. No changes to the engine or player are needed.

## Reproducing the checks

Run the following from the showcase workspace. To test a copied game from its own directory, run `node --test tests/routes.test.ts` with a Node version that runs TypeScript directly. The route assertions assume the shipped theme.

```powershell
node tools/check.mjs game --genre crpg
node --test game/tests/routes.test.ts
node poof/standard/packages/engine-play/src/cli.ts game --port 4608
```

Open `http://127.0.0.1:4608/` for regular play. The outer player polls the optional Poof AI bridge on port 47321 every five seconds. With no bridge running, Chromium logs connection refusals on the outer page. The screenshot commands use the player’s `bridge` query option to direct that status poll to [an offline, unpaired response](tests/offline.json) in this folder. Bellwatch uses no AI or external requests. The same game frame runs in both cases.

Use a second PowerShell window for the following commands. The shot tool clicks the centre of the frame for keyboard focus before the listed inputs. The last capture in each run checks restart.

### Persuasion and the second toll

Read the journal. Ask Merrin both questions, read the memorial, appeal with Voice 5, then ring twice. No supplies or sword needed.

```powershell
$url = 'http://127.0.0.1:4608/?bridge=/game/tests/offline.json%3F'
$talk = 'undefined'
node tools/shot.mjs --url $url --at 1,6,13,31,47,63,69,78,82.6,84,95.4,102 --out game/.qa/return --click "211,360@9.5" --keys $talk
```

### Win the duel

Challenge the warden with the starting sword. Strike and parry, then parry twice to stop the cleave. Lunge during the rest, lunge again, then finish the duel with a strike. Sheathe the sword and use Tab to target the bell. One toll.

```powershell
$blade = 'KeyJ@2:0.12,KeyJ@8:0.12,Digit2@17:0.12,Digit1@23:0.12,Digit2@27:0.12,Digit2@32:0.12,Digit2@35:0.12,Digit3@40:0.12,Digit3@45:0.12,Digit1@50:0.12,Digit1@54:0.12,Tab@56:0.12,KeyE@58:0.12,Digit1@65:0.12,KeyR@72:0.12'
node tools/shot.mjs --url $url --at 1,4,10,14,20,27.3,28,36,45.1,50.2,52,57,61,66,69,74 --out game/.qa/blade --click "952,374@9.3" --keys $blade
```

### Lose and retry

Challenge the warden and lunge twice without blocking. The cut and overhead cleave take all 12 HP. Press R to return to the entrance.

```powershell
$loss = 'Digit2@4:0.1,Digit3@6:0.12,Digit3@8:0.1,KeyR@11:0.1'
node tools/shot.mjs --url $url --at 2,5,8.94,10,12 --out game/.qa/loss --click "952,375@0.5" --keys $loss
```

### Theme check

Capture the starting courtyard. Change only `palette.scarf` from `#e32a39` to `#24c9b9`, `names.hero` from Lark to Nia, and `tuning.maxHp` from 12 to 18. Capture again after reload. Restore all three defaults.

```powershell
node tools/shot.mjs --url $url --at 2 --out game/.qa/before
# Save the three theme edits here.
node tools/shot.mjs --url $url --at 2 --out game/.qa/after
```

### Keyboard proof route

After a restart, M mutes sound. Press E to walk to the memorial. Use 1 twice to uncover and remember the name. Use Tab, E, 1 to take the badge. Tab, E brings you to the warden. Press 1 three times to appeal, show proof and leave. Voice is only 4. Tab twice and E takes you to Merrin. Press 1 twice for the second toll and goodbye. Tab four times, E, 2 at the bell summons the riders. This was the final route in a continuous 186-second shot run after the duel win and defeat.

### Final smoke test

The last keyboard run reached ready in 1.2 s, won with proof and 12 HP by 20 s, and showed the fresh courtyard at 23 s. The shot tool reported 60 fps, a 16.8 ms 95th percentile and zero browser errors. Local captures are in `game/.qa/final/` outside the distributed starter.

```powershell
node tools/shot.mjs --url $url --at 1,4,8,11.5,15,17,20,23 --out game/.qa/final --keys "KeyE@1.4:0.12,Digit1@2.9:0.12,Digit1@3.6:0.12,Tab@4.3:0.12,KeyE@4.65:0.12,Digit1@6.5:0.12,Tab@7.5:0.12,KeyE@7.9:0.12,Digit1@10:0.12,Digit1@11:0.12,Digit1@12.7:0.12,Tab@13.2:0.12,KeyE@13.55:0.12,Digit1@16.5:0.12,KeyR@22:0.12"
```

## Results in the light player

| Check | Observed |
| --- | --- |
| Persuasion | Ready in 1.1 s. Won by 84 s at Voice 5 and 12 HP. The final rider saluted around 95 s. R reset progress. |
| Duel | Ready in 1.1 s. Won by 69 s with 6 HP. R restored 12 HP. |
| Defeat | Ready in 1.1 s. Lost at 0 HP with the warden at 10 HP. R returned to the courtyard. |
| Reloaded theme | The initial frame changed from Lark with a red scarf and 12 HP to Nia with a turquoise scarf and 18 HP. Nia won a duel and rang the bell at 10 HP. Restored the original JSON. |
| Mouse and saves | Read the memorial, choose the badge, save, reload, load, then show proof. Won at Voice 4, below the check of 5. The host restored position, equipment and inscription. |
| Touch | Played a duel, rang once and restarted with taps. Also tested rotating the viewport between turns. |
| Variants | Winter vigil gave 10 HP, a tonic and a 29 HP warden. Storyteller gave 18 HP and 4 Voice. Disabling the twist removed the secret choices at the campfire and the rope. |
| Navigation | Sampled 60,000 ground taps across the closed gate and both open layouts. No missed walkable destinations or collisions on the final run. Checked that every legal integer foot position connects to the entrance. |
| Motion | Reached the second ending with reduced motion and muted sound at the host’s floor graphics tier. |
| Layout | Checked nine scenes at 18 viewport sizes from 320 × 568 to 1920 × 1080. The phone journal can scroll when needed. |
| Focus | The game and sound suspended on blur. Letting go of a key outside the game caused no drift. Muting a bell let it decay silently. |

The supplied shot tool measured 60 fps at the end of the three routes on the shared machine. Its final three-second measurement is a sample. Performance on other devices will vary.

A separate 137-second Chromium run played nine consecutive loops without reloading. Seven victories and two defeats all reset to the same 101 DOM elements and one canvas. The 99th percentile was 16.8 ms in each scene category. Two of 8,215 frame intervals were at least 50 ms, one during dialogue and one during combat. These are browser frame intervals, including time between display refreshes.

## What I would do next

Test the small-screen layout on physical phones, including text scaling and screen readers. For a longer story, let the choice of keepsake change who comes up the road after the bell. The current game deliberately ends in this courtyard.
