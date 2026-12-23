# Lantern Leap

Run, jump and dash across Maple Valley as Yuzu, a little fox with a bright red scarf. Reach the Moon Gate before the last second ticks away. One uninterrupted crossing takes about a minute. You have 115 seconds and four hearts.

## Play

Open the starter in the Poof light player. With Poof in `~/poof`, run this in the game's own folder and open the local address it prints.

```sh
node ~/poof/standard/packages/engine-play/src/cli.ts . --port 4613
```

Click inside the game to give it keyboard focus. The clock starts on your first move, jump or dash. Leaving the game pauses the run.

| Action | Keyboard | Mouse or touch |
| --- | --- | --- |
| Run | Hold ← or →, or A or D | Hold a direction with one thumb. With a mouse, click a direction to run and click it again to stop. |
| Jump | Space, ↑, W or Z. Hold for height. | Tap Jump for a full leap. |
| Dash | Shift or X | Tap Dash. |
| Pause or resume | P or Esc | Use the pause button and Resume. |
| Sound | M | Use the speaker button. |
| Restart | R during play. Enter or Space after a run. | Choose Restart run in pause or Play again at the end. |

## Crossing tips

- Follow the golden flames. On a wide gap, jump from the edge and dash near the top of the arc. A bright feather on the dash button means it's ready. The glowing button shows which move to try next.
- Dash into a row of blue feathers to ride the wind all the way across. You can let go during the flight.
- Jump over thorns and masks for the high flames, or dash through them to clear the path. A broken mask gives one flame. Try for all 108 floating flames on a second run.
- Each lit stone lantern marks a checkpoint. Falling or touching a hazard costs one heart. You keep your flames. Every twelfth flame restores a missing heart.
- Pause to try **Gentle breeze** for more time and extra dash refills, or **Midnight run** for a two-heart crossing. Click a preset or use ← and → to preview it. Press Enter to start the selected run. Esc resumes your current one.

Your fastest crossing of each preset stays on the result screen between visits.

To change the cast, colours, route or rules, start with [SHAPE.md](SHAPE.md). [NOTES.md](NOTES.md) includes the playback checks.
