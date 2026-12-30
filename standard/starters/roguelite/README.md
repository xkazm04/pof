# Foxfire Shrine

Guide Kohaku, a fox with a katana, through three haunted courtyards. Take one blessing from each room, defeat the Ash Shogun and free the sun spirit. A run takes about a minute and a half.

## Your first run

Move to begin. The shrine waits for you. **Foxfire aims and fires at the nearest enemy** while you steer. Red lanes mark charges, circles mark slams and glowing sparks show where fireballs will go. Leave the marks before they fill.

Dash through a foe to cut it. Dash through incoming fire to send it back. The sword in the corner shows when your dash is ready again. Without a direction, you dash toward the closest foe.

Walk near a heart to heal. Clearing a courtyard sweeps up the remaining hearts and restores one more. You'll see three blessings each time. Pick extra firepower on the left, a stronger dash in the middle or support on the right. Support can give you extra hearts, a shield or a spirit companion. Your picks last until the run ends.

When the Shogun calls down a wall of fire, line up with a gap or dash straight through the incoming flames. One dash can return several shots at once.

## Controls

| Action | Keyboard | Mouse | Touch |
| --- | --- | --- | --- |
| Move | WASD or arrows | Click a destination or hold and drag | Drag anywhere on the floor |
| Dash | Space or Shift | Right-click a destination, including while dragging, or click the sword | Tap the sword with a second thumb |
| Choose a blessing | 1, 2, 3 or left/right and Enter | Click a card | Tap a card |
| Pause or resume | Esc or P | Pause button or Resume | Pause button or Resume |
| Toggle sound | M | Speaker button | Speaker button |
| Start another run | Enter, Space or R | Play again or Try again | Play again or Try again |

If the player frame doesn't have keyboard focus, click the courtyard or use Tab to focus it. Switching away during combat pauses the game. You can play with the sound off and turn your phone mid-run.

Your fastest win stays on the result screen between visits.

## Run locally

Open this folder with Poof's light player. With Poof in `~/poof`, run this in the game's own folder and open `http://127.0.0.1:4615/`.

```sh
node ~/poof/standard/packages/engine-play/src/cli.ts . --port 4615
```

All art and game logic ship with the starter. For a different hero, goal, look, difficulty or twist, start with [SHAPE.md](SHAPE.md).
