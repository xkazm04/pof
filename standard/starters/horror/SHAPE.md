# Reshaping Last Call

Let the player make a choice first. Ask who is trapped, what would count as getting out, what colour the phone should be, how close a call they want, and what gives away the impostor. Change just the parts they care about. Save [theme.json](theme.json) as UTF-8 JSON, then reload. The first page always starts a fresh run.

## Changes that need no new pictures

Paths below start in `theme.json`. Keep `format` equal to `pof.starter-theme/1`. Use whole numbers for costs and counts. Keep the hero and companion names short enough to call out in a single breath.

| Theme | A wish | What to edit |
| --- | --- | --- |
| Hero | “Use my name.” | `names.hero` changes the whispered warning, dialogue, journal and final call. |
| Hero | “I'm looking for my friend Ivy.” | Set `names.missing` to `"Ivy"` and `names.relation` to `"friend"`. Use a singular noun that fits “your friend Ivy”. The companion uses she/her in the script. |
| Hero | “Set it in our old house.” | `names.house` names the journal, menu and house in the endings. |
| Goal | “Give me a different objective.” | `goal.text` supplies the short on-screen instruction when `goal.rescueRequired` is false. Use one sentence. See below for a new rule. |
| Goal | “It only counts if we both escape.” | Set `goal.rescueRequired` to true. The instruction now names the companion automatically and leaving alone counts as a failed rescue. Only a joint escape earns a good ending. |
| Look | “Call it Dead Line.” | `names.game` updates the in-game title and menu. For a permanent rename also match `title` in `game.poof.json` and the fallback HTML title in `index.html`. Let Poof manage the manifest id. |
| Look | “Give me a sea-green phone.” | Set `variant` to `"spectral"`. `"bruise"` is violet and `"original"` uses the base ink. |
| Look | “Use my own colours.” | Choose `"original"`. In `palette`, set `accent` for the brush, headings and illustration hue, `light` for lamps and rewards, `paper` for type and `background` for shadows. Use six-digit hex with a leading #. Keep the paper and light bright against a very dark background. |
| Look | “Add a colour to the menu.” | Append an object like `{"id":"ember","label":"Embers","palette":{"accent":"#ff8b38"}}` to `variants`. An entry overrides only the keys it names. Use its unique `id` as `variant` to make it the default. |
| Difficulty | “Give me breathing room.” | Raise `tuning.light` from 7 to 9. Try 5 for a close call. This sets both starting light and the cap. Values 4–12 kept all five endings reachable with the default fuse rules. |
| Difficulty | “Make the old fuse worth finding.” | `tuning.restore` sets light gained by fitting the spare. Try 3. `tuning.divert` sets the smaller reward for disconnecting the phone. Try 1. Both stop at the cap. |
| Difficulty | “Let me learn the knock for free.” | Set `tuning.listenCost` to 0. This covers listening, counting the pinholes and tapping on wood. Try 2 to make information expensive. |
| Difficulty | “Make it riskier to break the thread.” | `tuning.testCost` is the cost of checking a face under the light. Try 1–3. Matching an intact thread stays free. |
| Twist | “Swap the voices.” | `twist.safeDoor` takes `"left"` or `"right"`. The right person, both button labels, door ripples and optional stereo knocks all follow it. |
| Twist | “We had a secret code.” | Set `twist.knocks` to 2, 3 or 4. The clue, phone, doors and final signals change together. Learning the signal unlocks a free reply at the phone. |
| Twist | “Make the impostor skip a beat.” | Change `twist.echoAddsOne` from true to false. The imitation now misses a knock. Dialogue, journal, choices, animations and audio all follow this rule. |
| Twist | “Name the thing that follows me.” | Set `names.monster` to a proper name such as `"Mother Static"`. The Guest ending reveals it. |

The desk phone and the thread share a hue. The colour filter preserves shading, so a change from red to blue is much more obvious than changing the brightness of a red. All text is live. A colour change needs no image editor.

## Changes that need code

- **New lines or pronouns.** Edit the `scene` and `ending` calls in [story.ts](story.ts). Look in `main.ts` for interface wording and journal hints. For a new character design, the three portraits to review first are `art/drawer.webp`, `art/nell.webp` and `art/blackout.webp`. [ART.md](ART.md) lists the whole set.
- **New rules or outcomes.** In `buildStory`, give a flag a closed domain, use `pick` to set it, and read it in a later line, choice or route. Give each scene a unique number. Keep a way out for every combination of flags. The check in scene 10 and the threshold in scene 14 resolve without another tap. Update `objective`, `verdict` and `hints` in [main.ts](main.ts) as needed. Keep ending IDs stable because the journal saves them.
- **New rooms.** Reuse a key in `places` in `story.ts`. If you do have new art, add a matching WebP to `art/`, keeping the whole directory under 1.5 MB. Position glints and touch targets in `animatePrint` in [stage.ts](stage.ts) and [effects.css](effects.css). The phone and door targets use choice order, so check both when reordering those screens.
- **New controls or sound.** [index.html](index.html) and [style.css](style.css) define the layout. `main.ts` handles buttons and keyboard. `sound.ts` shares the knock timing with `stage.ts`.

After changing the rules, run [the story check](NOTES.md#checking-the-story), then play the opening, both doors and the journal on a narrow phone as well as a desktop. Try spending the last light. Keep the copies of the game independent by retaining the distinct manifest ID Poof assigns to each copy.
