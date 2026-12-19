# Reshaping The Velvet Line

Let the player try one run first. Ask what they would like to investigate, who they want to play, and whether the puzzle should be more forgiving. Start with [theme.json](theme.json) and reload after each small edit. There is no art-generation step for any of the edits in this table.

| Theme | Player wish | Edit |
| --- | --- | --- |
| Hero | “Make me the detective.” | Set `names.hero`. It signs the casebook and identifies the person asking questions. |
| Hero | “My friends are the suspects.” | Change `names.fox`, `names.cat`, `names.badger`. Use distinct first names, since the action buttons use the first word. |
| Hero | “Make the singer a violinist.” | Edit `suspects.fox.role`, then update that suspect’s alibi, claim and confession. Adjust the recording evidence under `suspects.cat` to match. |
| Goal | “Give the mystery a new title.” | Change `names.game` for the title inside the frame. Use `game.poof.json` → `title` for the player strip. Keep the manifest ID assigned by Poof. |
| Goal | “The missing stone is the Blue Comet.” | Change `names.jewel`. Use a singular noun without “the”. The picture is a blue gemstone. |
| Goal | “Start with a telegram instead of a theft report.” | Rewrite `goal` for the one-line objective and `brief` for the casebook. Keep the core facts in the brief. |
| Look | “Turn the interface mint.” | Set `palette.accent` to `#8af1cd`. It colours the title, controls, labels, clock and glints. |
| Look | “Give it a darker, higher contrast look.” | Set `palette.background` and `palette.panel` to dark colours, and `palette.paper` to a light colour. `success` colours interview checks and `warning` colours last call. |
| Difficulty | “Let me ask everybody about their bag.” | Set `tuning.questions` to 6. Five gives two follow-ups. Four is hard mode with one follow-up, best saved for the liar. Other numeric values round and clamp to 4–6. |
| Difficulty | “Make dawn later.” | Change `tuning.dawnHour` to a whole hour from 6 to 9. The watch counts back from dawn by the question budget. Last call is five minutes before dawn. Reading is always free. |
| Twist | “Change who did it.” | Set `variants[0].culprit` to `fox`, `cat` or `badger`. The contradicting exhibit and final explanation switch automatically. |
| Twist | “Hide it somewhere else.” | Permute `variants[0].bags`. The three slots belong to fox, cat, badger in that order. The thief’s bag contains the jewel. Use `hatbox`, `violin`, `mailbag` exactly once each. |
| Twist | “Try a different version on replay.” | Reorder or append entries in `variants`. Each needs a unique `id`, a short `label` for the replay notice, `culprit` and `bags`. The first entry opens on reload. |
| Twist | “Make the hiding places funnier.” | Change `luggage.<bag>.answer` and `hidingPlace`. Start the latter with a preposition, such as “beneath the false bottom of the {hatbox}”. |
| Twist | “Make a suspect sweat when confronted.” | Edit `suspects.<id>.confront` for the detective’s question and `tell` for the guilty reaction. `aside` is the innocent reaction. |

## Keep the evidence fair

- Leave `format` at `pof.starter-theme/1`. Change names freely and keep the internal IDs stable. In story text, braces like `{hero}`, `{jewel}` or `{cat}` expand from `names`. Use `{cat.first}` for just the first word of the name. Bag names become lowercase inside a sentence.
- Each entry in `suspects` has a spoken `alibi` and a short `claim` for the casebook. Its `exhibit` is a record **about a different suspect** named in `checks`. The ticket checks the conductor, the record checks the singer, and the route log checks the illusionist. Every suspect must be checked by one other person. The casebook’s **Compare alibis** view uses these same links.
- For each exhibit, `supports` backs up the person it checks and `contradicts` rules out their alibi. Put the reason under the checked suspect’s `explanation`. Their `confession` appears on a perfect solve. Edit exhibit titles in `exhibits`.
- `twist` explains the rule to the player. Changing the actual rule, adding another bag or replacing the jewel with a different type of object also needs the corresponding story logic or art changed.

## When a wish needs code

| Wish | Start here |
| --- | --- |
| A fifth ending or a new kind of lie | `case.ts` → `buildCase`, the verdict routes and `ending`. Update `view.ts` → `ending` and check all paths again. |
| Another question | Add the screen, flag and choice in `case.ts` → `interviews`, render it in `view.ts` → `interview`, then add its shortcut in `main.ts`. Preserve the free return to the lounge. |
| A different silhouette | Replace both `art/<id>.webp` and `art/<id>-caught.webp`. Use 2:3 portraits with the eyes about one third down. Keep all of `art/` below 1.5 MB. No labels belong in the artwork. |
| A different colour treatment for the paintings | The generated pictures have fixed colours. Use a scoped CSS filter on `.face`, `.frame` or `#backdrop` in `style.css` to tint them without new assets. |
| Change the feel of the reveal | `effects.ts` → `reveal` and `motion.css` → `expose`, `search`, `drop`. Keep the reduced-motion path. |

`style.css` holds the common layout. `layout.css` adapts it to phones, tablets and short landscape windows. For short screens, aim for titles under 20 characters, suspect names under 16, and alibis around 100. The engine allows up to 60 characters in titles, 80 per choice and 240 per line.

After editing, check the opening, one follow-up after the matching exhibit, the casebook and a complete verdict. Try **New twist** to check that the next version still has exactly one impossible alibi.
