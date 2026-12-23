# Briarbell

A one-player tabletop RPG about a fox, a raccoon and an owl with one evening to save their village. A troll wants a toll, the briars are closing in, and someone needs to ring that bell.

There are five encounters per trip, a hidden route and four endings. Allow a minute or two. The adventure waits for you at each decision.

## Play

1. **Pick a hero.** The line below the cards previews the reward. A hero who leads twice in a row takes a penalty on the second roll. Switch for a turn to let them rest.
2. **Roll the dice.** The percentage on the card is your chance of success. Add the hero’s displayed skill to the d20. Meet or beat the difficulty (DC) to succeed. A natural 20 always succeeds and a natural 1 always misses.
3. **Live with the roll or spend luck.** On a miss, spend a clover to reroll the same check, or lose one party heart and move on. At the bell, losing a heart buys another attempt. Zero hearts ends the quest.
4. **Watch for helpers.** Allies and items add to specific checks automatically. The journal keeps their names, effects and the rolls that earned them.

| Action | Mouse or touch | Keyboard |
| --- | --- | --- |
| Choose who leads | Select a hero card | 1, 2, 3 or arrow keys |
| Roll, continue or play again | Gold action button | Space |
| Spend a clover after a miss | Reroll | R |
| Read past rolls | Book | J |
| Rules and difficulty | Question mark or heart meter | H or ? |
| Close the book | × or Back to game | Esc |

Before the first roll, try **Spring** for an extra heart and lower targets, **Autumn** for the standard adventure, or **Frost** for higher targets and no starting luck. The game is silent and respects the device’s reduced motion setting.

Play again to find another ending. Open the journal and select a picture to reread it. Your collection lasts until you reload the page.

## Run locally

Open this folder with the Poof light player. With Poof in `~/poof`, run this in the game's own folder and open the local address it prints.

```powershell
node ~/poof/standard/packages/engine-play/src/cli.ts . --port 4601
```

The game uses local art and authored choices. It needs no model, account or outside service. See [SHAPE.md](SHAPE.md) to make it yours and [NOTES.md](NOTES.md) for implementation and playtest details.
