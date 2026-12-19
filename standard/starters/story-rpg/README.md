# The Ember Trail

A Story RPG for Poof. The last ferry is lost in the fog. You’re Rowan, a lantern keeper with three sparks and a mountain to climb. A fox offers to guide you for the price of one spark. Will you take her along?

## Play

Light the beacon above the river. Each of six decisions changes your party, your supplies or the fate of the ferry. Follow the little diamonds at the top to see how far you’ve climbed.

- Flames beside Rowan show your sparks. The number under each choice tells you what you’ll spend or gain.
- A fox can find extra fuel. An owl knight can hold back the wind. If you borrow a bell or a map, it appears in that friend’s portrait. A prism sits beside yours. Select a portrait to see what the gear does.
- Lighting the beacon alone takes three sparks. With both friends at the top, it takes two. Read the keeper’s warning before you decide.

A trip takes about a minute and a half. There’s no timer. Try a different traveling party to discover all six endings. Open the Endings tab in the journal to reveal individual clues.

## Controls

| Action | Keyboard | Mouse or touch |
| --- | --- | --- |
| Make a choice | Press its number, or use the arrow keys and Enter or Space | Click or tap the choice |
| Inspect the party and pack | P | Select a portrait |
| Read your journal | J | Select the book |
| Change colors, motion or restart | Esc | Select the gear |
| Close a panel | Esc, or press P or J again in its panel | Select × or tap outside |
| Play again after an ending | R or 1 | Select Play again |

The journey starts fresh on reload. Discovered endings stay in your journal when the player’s host storage is available and the story is unchanged.

## Run locally

From the Poof repository, use Node 22.18+ or 24 with the Standard dependencies installed. Pass the path to this game folder.

```sh
node standard/packages/engine-play/src/cli.ts path/to/story-rpg --port 4602
```

Open [the local player](http://127.0.0.1:4602/). All art and writing are local. The game works with the AI bridge offline.

For changes to the hero, goal, look, difficulty or twist, start with [SHAPE.md](SHAPE.md). [Build notes](NOTES.md) include test routes and spoilers for every ending.
