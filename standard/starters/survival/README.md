# Frostline

The **Survival** starter for Poof. The storm has cut off Lark Lake. As Mara, the crew’s mountain guide, get Otis and Nell through five days until a ski plane can reach you.

## Play

Choose an action each morning and evening. Each card shows what the crew gains and spends. Keep **food, warmth and morale above zero**. A triangle beside a cost means that choice ends the run. There’s no timer, and nothing drains while you read.

For keyboard-only play, press **Tab** to enter the game frame if the player has focus.

Your first job can help again when the weather breaks. Listen for scratching at the cabin door.

| Action | Controls |
| --- | --- |
| Decide | Click or tap a card, or press **1**, **2** or **3** |
| Preview changes | Hover or use the arrow keys. Press **Enter** or **Space** to commit a focused choice |
| Read your field journal | Book button or **J** |
| View rules or start a different difficulty | Question mark or **H** |
| Close a page | **Esc** or the close button |
| Retry at an ending | **Play again** or **R** |

A run takes about a minute or two. The journal tracks six possible endings and keeps the ones you found between visits. A page reload starts a fresh expedition.

Start on **Standard**. For more supplies, open **?** and choose **Early thaw**. In **Whiteout**, watch the morning forecast closely. Spending too much on the last trek can leave you without a safe way to signal.

## Open in Poof

Use the light player. With Poof in `~/poof`, run this in the game's own folder.

```sh
node ~/poof/standard/packages/engine-play/src/cli.ts . --port 4607
```

Open the local address the player prints. The story and illustrations are local. No account, model, sound or network service is needed to play.

To change the cast, goal, look, difficulty or surprise, start with [SHAPE.md](SHAPE.md).
