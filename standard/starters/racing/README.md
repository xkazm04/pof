# Coast Rush

Race Jett and Luna around Sapphire Bay. Cross the line first after three laps. A race takes about 75–95 seconds. The driver marked **ACE** is yours.

### Drive

| Action | Keyboard | Mouse or touch |
| --- | --- | --- |
| Start | ↑, W or Enter | Select **Start race** |
| Steer | Hold ← / → or A / D | Hold the left or right side of the view or its arrow button |
| Brake | ↓ or S | Hold the down arrow |
| Fire a full nitro tank | Space | Tap the bolt or the middle of the road |
| Pause or resume | P or Esc | Use the pause button, then **Resume** |
| Toggle sound | M | Use the speaker button |
| Race again | Enter, Space or ↑ | Select **Race again** on the result |

The car accelerates automatically. Use short steering taps to stay between the white lines. The signs point into each bend. Brake briefly if you're about to run wide.

- **Ride the cyan arrows.** Each strip gives an immediate burst and fills half your tank. On the final lap the arrows turn gold and one strip fills the tank.
- **Follow a rival closely** to recharge in their slipstream. Pull alongside before spending your nitro so you have room to pass.
- **Save a burst for the bridge.** The finish follows the red towers. The race closes 18 seconds after both rivals finish if you're still out on the circuit.

The map shows all three cars. The red marker with a white ring is yours. Watch the rear-view mirror when a rival closes in. In the Poof player, your best time returns after a reload when the host store is available. If you switch tabs, resume when you're ready.

### Run locally

With Poof in `~/poof`, run this in the game's own folder.

```sh
node ~/poof/standard/packages/engine-play/src/cli.ts . --port 4614
```

Open [the Poof player](http://127.0.0.1:4614/). Click inside the game to give the frame keyboard focus. The race uses local assets and works without an AI bridge.

To personalize the game, edit [theme.json](theme.json) and reload. [SHAPE.md](SHAPE.md) maps common requests to keys. [NOTES.md](NOTES.md) covers the implementation and test drives.
