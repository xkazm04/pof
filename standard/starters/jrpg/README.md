# Dawnchord

The sun is fading over a floating city. Aria, Lyra and Fen have nine rounds to beat Veyr, the Sun-Eater. Play starts on Aria’s turn. Take as long as you like to choose.

## Play

- Click or tap a move. For keyboard play, press **Tab** if the game needs focus. Use **1** to attack, **2** for the current hero’s special or **3** to guard. You can also move the highlight with the arrows and choose with **Enter** or **Space**.
- A round goes from left to right across the party portraits, then Veyr acts. The forecast under the dragon’s health bar shows the target and damage. Stripes on each hero’s health bar show how much HP is at risk. **KO risk** warns that a hero could fall. Highlight Guard to preview the reduction. Fallen heroes skip their turn.
- **Attack** deals damage and restores 1 MP. **Guard** restores 2 MP and blocks 75% of that hero’s incoming damage this round. The blue diamonds show each hero’s MP.
- **Specials** cost 2 MP. Aria’s Flare Edge and Lyra’s Starfall hit hard. Fen’s Bloom heals the whole party and brings back fallen allies.
- Every hero’s special lights a different gem. Light all three, even across rounds, for **Dawn Chorus**. The team deals 100 extra damage and cancels Veyr’s attack. The gems reset, ready to charge again.
- During a special or enemy attack, tap anywhere or press **Space** when the marker reaches the gold zone. The bright center gives a perfect bonus. You can win without timing a single tap.
- Use **Esc**, **P** or the pause button for timing assist, sound and restart. Choose **Battle again** after a victory or defeat. Your quickest victory stays on the result screen between visits.

Once Veyr reaches half health, the next round starts under an eclipse. Try keeping a gem in reserve so you can stop the first Solar Flare. In round nine you have until the last hero acts, including any team attack they trigger.

## Run locally

Open this folder with the Poof light player. With Poof in `~/poof`, run `node ~/poof/standard/packages/engine-play/src/cli.ts . --port 4609` in the game's own folder and open the local address it prints. The player supplies the engine packages. No keys or online assets are needed.

Read [SHAPE.md](SHAPE.md) to make it your own. The battle checks run with `node battle.test.ts` in the game's own folder using Node 24.
