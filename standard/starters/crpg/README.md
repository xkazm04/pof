# Bellwatch

The fog has closed the road to Oakhollow. You play Lark, a courier with one job. Get past the last warden of a ruined outpost and ring the Dusk Bell to guide the villagers home.

One courtyard, about a minute or two to play. There’s no opening menu or timer. Take as long as you like to decide.

## Play

Click or tap the person or object you want to reach. Lark will walk over and interact. The woman by the campfire can help you make a case. Look for glints on the stones and supplies. The gold **!** marks your objective.

* **Voice** unlocks a persuasive reply. You can also use physical evidence to challenge the warden’s story.
* **Steel** sets the damage of a sword strike. If you draw your sword, check the warden’s next move before spending your two action points (AP). A parry blocks damage for this round. Block the full attack to strike back for free. When he pauses to catch his breath, try a lunge.
* Once you have passage, choose the bell above the steps. What you learn around the keep can change what happens when you pull the rope.

## Controls

| Action | Keyboard | Mouse or touch |
| --- | --- | --- |
| Walk | WASD or arrows | Choose a spot on the paving |
| Choose a destination | Tab cycles targets, Shift + Tab goes back, E walks over and interacts | Choose the person, marker, object or phone destination |
| Interact | E, Space or Enter | Tap or click the target |
| Choose a reply or combat move | 1–4, or arrows then Enter | Select its row or button |
| Journal and inventory | J and I | Book and bag icons |
| Back or close | Esc | × |
| Pause, save or load | Esc in the courtyard, P during play | Pause icon |
| Toggle sound | M | Sound option in Pause |
| Play again after an ending | R | Play again or Try again |

If the keyboard is controlling the outer page, click inside the game once. On phones you can play upright or sideways. A single manual save is available in the courtyard through the Poof host. Reloading starts a fresh game. Use **Pause → Load progress** to recover a save.

## Open in the light player

From a Poof checkout with the Standard installed, run the following command with the path to this folder.

```sh
node standard/packages/engine-play/src/cli.ts path/to/game --port 4608
```

Open the local address the player prints. Everything Bellwatch uses is bundled here or in the Standard. The game works with the optional AI bridge offline.

To change the game, start with [SHAPE.md](SHAPE.md) and [theme.json](theme.json). [NOTES.md](NOTES.md) includes test routes and implementation details.
