# Jackshot

A 70–90 second shootout in a scrapyard canyon. Play as Jack, a rabbit with a brass repeater. Survive three waves, crack King Clank’s armor and destroy the glowing core before the boss clock runs out.

Move or click in the arena to start. Jack fires at the nearest robot automatically. Pick up carrots to heal a heart or collect 500 points at full health. Quick kills build a score multiplier up to 5×.

| Action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Move | WASD or arrow keys, or drag from Jack | Drag anywhere on the sand |
| Focus fire | Hold the left mouse button to aim and shoot faster. Release to return to auto-fire | Auto-fire targets the nearest robot |
| Dash | Space, Shift or right-click | Tap Dash with a second finger |
| Pick a perk | 1 or 2, or click a card | Tap a card |
| Pause and resume | P, Esc or the pause button | Tap pause, then Resume |
| Toggle sound | M or the speaker button | Tap the speaker |
| Retry | Enter or Play again | Tap Play again |

When you hold both keys for a direction, releasing either one keeps Jack moving until you release the other.

## Three things to try

- **Dash through danger.** Dash through a robot to hit it. Catch red shots during a dash to send them back and earn a 250-point parry bonus.
- **Watch the lightning bolt.** Hits charge the meter. Your next full-meter dash fires a circle of bouncing shots.
- **Read the ground.** Move out of red circles and striped lanes. The exposed core takes double damage while the boss winds up.

Each of the first two waves ends with a choice. The first card is selected after five seconds if you skip the choice. Perks last for the current run. The Poof host remembers the best score when storage is available.

## Run or reshape

Open this folder with the Poof light player. With Poof in `~/poof`, run this in the game's own folder.

```sh
node ~/poof/standard/packages/engine-play/src/cli.ts . --port 4610
```

Open [the player](http://127.0.0.1:4610/). The game needs no account, Bridge connection or external assets. See [SHAPE.md](SHAPE.md) to change the game through [theme.json](theme.json).

Run `node verify.ts` inside the game folder with Node 24 to check your theme and simulate landscape and portrait runs.
