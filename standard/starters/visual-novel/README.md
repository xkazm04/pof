# Starfall Express

You’re Ren, a passenger with a ticket dated tomorrow. Mira, the conductor, says tonight’s train is the last one. You have six minutes of story time to earn her trust and decide who rides.

A short, silent visual novel for Poof. One playthrough takes about a minute or two. The clock moves only when you act. Stop to read for as long as you like.

## Play

- Click or tap a paper ticket, press **1–3**, or select a reply with **↑ ↓** and confirm with **Enter**.
- Watch the stars beside **Trust**. Pay attention to what Mira tells you. Filling the row opens a way to leave together.
- When there’s just one ticket, click it or press **Space** or **Enter** to inspect it or turn it over.
- Tap the dialogue to reveal the rest of a line. **Space** also finishes the text while you’re choosing.
- **Back**, **Backspace**, or **←** rewinds one screen, including its effect on trust.
- Open the **book** or press **L** to read the conversation. Select an earlier reply to revisit that decision. Collect all three illustrations and open them here.
- The **gear** or **Esc** opens settings. Choose a lighting scheme, instant text, reduced motion, or a fresh start. **Esc** also closes an open panel.
- At an ending, select **Play again** or press **Enter**. Discovered illustrations stay in the journal. If the host can save, they also survive reloads. A reload starts the conversation from the beginning.

## Run locally

Open this folder with the Poof light player. With Poof in `~/poof`, run this in the game's own folder.

```sh
node ~/poof/standard/packages/engine-play/src/cli.ts . --port 4600
```

Open `http://127.0.0.1:4600/`. All game assets and dialogue are local. The player supplies the Standard packages. No subscription or AI bridge is needed.

## Make your own version

Begin with [SHAPE.md](SHAPE.md) and [theme.json](theme.json). The editable story lives in [story.ts](story.ts). [NOTES.md](NOTES.md) includes spoiler-filled test routes and implementation notes.
