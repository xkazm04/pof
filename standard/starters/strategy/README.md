# Bramblekeep

You’re Queen Rowan. Rain is coming, half the barley still stands and your harvest keeper has six paws to cut it. Hire help, draft the village or sell the crop to a merchant.

**Keep Gold, Grain and Trust above zero for eight weeks.** A visit to court takes about a minute or two. Take as long as you like over each ruling.

## Playing a season

- Each button shows what you’ll spend and gain. Each meter holds 10. **Full** means there’s no room for a gain. A red **!** warns that a decree will end your reign.
- Your first four rulings each change a later offer. Open the book to see what happened to the people you helped or turned away.
- In week six, frost starts costing one Grain per week. The numbers on the buttons already include it.
- Reaching winter wins the season. For an extra challenge, light all three lanterns by finishing with at least 5 in each resource.
- Try a different final crossing for another ending, or start a **Lean year** from the gear menu for a smaller stockpile.

## Controls

| Action | Mouse or touch | Keyboard |
| --- | --- | --- |
| Rule on a petition | Click or tap a choice | **1**, **2** or **3** |
| Preview changes on the meters | Hover over a choice | **↑** or **↓**, then **Enter** to choose |
| Read your chronicle | Book | **C** |
| Change motion or start over | Gear | **Esc** |
| Close a panel | Close button or backdrop | **Esc** |
| Play again after an ending | Play again | **R** |

Tab and Enter work on all buttons. The meters expose current values and limits to screen readers. Choices spell out gains and losses for assistive technology. Motion follows your device preference until you change it. Reloading starts a fresh game. The chronicle keeps your best lantern count between visits.

## Running and reshaping

Open this folder in Poof’s light player. With Poof in `~/poof`, run `node ~/poof/standard/packages/engine-play/src/cli.ts . --port 4603` in the game's own folder and open [the local player](http://127.0.0.1:4603/). No account, external assets or model provider are needed.

[SHAPE.md](SHAPE.md) maps common requests to [theme.json](theme.json) and the story files. [NOTES.md](NOTES.md) covers testing and engine integration.
