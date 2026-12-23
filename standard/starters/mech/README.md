# Heatbreak

A one-on-one mech duel above a shipyard at sunset. You pilot **Kestrel** on the left. Destroy **Ironjaw** before the 99-second clock runs out. The clock waits for your first move, jump, shot or reload.

## Your first volley

1. Hold **Space**. Kestrel aims automatically, even in midair.
2. After seven shots the heat gauge reaches **70%** and **Reload** lights up. Tap **R** to fire a Heat Lance and refill. Five spare rounds give it 48 damage. Keep firing past the prompt and you risk a 2.8-second lockout at 100%.
3. Watch the warning above the sun. **Jump** when the red jump cue appears. For a missile, wait for the **Move** arrow, then walk out of the marked area. You can still move while cooling.
4. Fire into the open core for 40% extra damage. Dodge the whole attack and the core stays open longer. At half health Ironjaw sheds its armor and starts chaining missiles into gunfire.
5. Walk through a dropped repair kit to recover up to 16 HP.

## Controls

Click the arena or press **Tab** to focus the player if needed. The on-screen buttons work with a mouse or touch. On a phone you can hold Fire with one thumb and jump with the other.

| Action | Keyboard | Mouse or touch |
| --- | --- | --- |
| Move | A / D or left / right | Hold a direction |
| Jump | W or up | Tap Jump |
| Fire | Hold Space | Hold Fire or Ironjaw |
| Reload or fire a charged lance | R | Tap Reload or the lit special |
| Pause and resume | P or Esc | Tap the timer, then Resume |
| Toggle sound | M | Use Sound while paused or the speaker on tall screens |
| Change kit after a duel | V | Tap the kit name |
| Play again | Enter | Tap Rematch |

A cool reload takes 1.2 seconds. An empty magazine reloads automatically. The Heat Lance spends every remaining round and takes 1.72 seconds to recharge.

Try **Bulwark** for heavier armor and a self-repairing Siphon, or **Wisp** for faster movement and a second jump on the way down.

Your fastest win with each kit stays on the result screen between visits.

## Run or reshape

Open the folder in Poof's light player. With Poof in `~/poof`, run this in the game's own folder and use the local URL it prints.

```sh
node ~/poof/standard/packages/engine-play/src/cli.ts . --port 4612
```

[SHAPE.md](SHAPE.md) maps common requests to [theme.json](theme.json). [NOTES.md](NOTES.md) covers the engine and playtests.
