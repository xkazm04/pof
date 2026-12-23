# Acorn Guard

Move four woodland heroes through Oakbridge and put any one of them on the enemy flag within seven turns. You can win with enemies still on the field. If every hero falls or you end the last turn without the flag, the Redcloaks win.

## First move

Pip, the mouse knight, starts selected. Click or tap the glowing acorn on a highlighted tile. It gives Pip another move. Try moving next to Rook, then strike him with Pip and finish the job with Briar’s bow.

## How a turn works

- Pick a hero on the board or in the portrait row. The gold arrow marks your selection. Lit tiles are legal moves. You can cross a teammate’s tile but can’t stop on it.
- A hero can move once and attack once, in that order. You can attack without moving. **Attacking finishes that hero’s turn.** Select a marked foe to hit it. A check mark means that hero has acted.
- Each step goes up, down, left or right. Count attack range the same way. Ranged attacks go over obstacles. Every attack hits. The four symbols by a hero’s name show health, movement, damage and range.
- **Land on a golden acorn** for another move and up to two health. Crossing it doesn’t count.
- Red numbers predict incoming damage if you end your turn. An exclamation mark means the blow would be lethal. Point at a move or strike to preview the risk. An enemy outside your reach shows its planned route and attack area when you point at it or tap it.
- You can undo any number of orders until you choose **End Turn**.
- When the Redcloaks finish, every surviving hero can act again. On the final turn, take the flag before choosing **End Turn**.

## Controls

If the player has keyboard focus outside the battlefield, press Tab to focus the board or click inside it. Open help to pause during an enemy attack.

| Action | Mouse or touch | Keyboard |
| --- | --- | --- |
| Select | Pick a hero or portrait | 1–4, or Space for the next ready hero |
| Aim | Point at a tile | Arrow keys or WASD |
| Move or attack | Choose a highlighted tile or marked foe | Enter |
| Undo one order | Curved arrow beside End Turn | Z or Backspace |
| End turn or skip enemy playback | End Turn or Skip | E |
| Help | ? | H or Escape |
| Choose a menu option | Click or tap the button | Left or Right, then Enter |
| Start over | Circular arrow, then Restart | R, then Enter |
| Play again after an ending | Play again | Enter or Space |

On a touchscreen, hold a tile to preview the route or attack. Lift your finger on the same tile to commit, or slide off and lift to cancel. On narrow phones your heroes start at the bottom, with the flag at the top. The controls follow the screen when it rotates.

For a second challenge, open **?** and choose **Night watch**. Win by defeating all four Redcloaks in six turns. They hit harder, and acorns heal up to four health instead of granting extra movement.

Your quickest win on each field stays on the result screen between visits.

## Run locally

With Poof in `~/poof`, run this in the game's own folder and open the local address the player prints.

```sh
node ~/poof/standard/packages/engine-play/src/cli.ts . --port 4611
```

The game runs in the Poof light player. It needs no game-specific install, accounts, remote assets, audio or AI service. See [SHAPE.md](SHAPE.md) to change the game and [NOTES.md](NOTES.md) for tests and engine details.
