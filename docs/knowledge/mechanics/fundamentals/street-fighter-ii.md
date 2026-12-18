# Street Fighter II: The World Warrior (1991, Capcom)

Depth note: primary mechanics numbers (stun, damage tables, CPU AI) were NOT reachable (SuperCombo wiki, Capcom CFN, GGRecon, archive.org blocked/403). Those items are marked (recall) or listed as gaps. Web search quota ran out mid-lane, so sources are fetch-only.

## Core loop and session shape
- One-on-one timed bouts; a round goes to whoever drains the other health bar, or has more health at time-out; first to two rounds wins; draw at time-out gives the round to neither ([Wikipedia: SF2](https://en.wikipedia.org/wiki/Street_Fighter_II)).
- The original allowed up to 10 rounds per match; Champion Edition cut it to 4 ([Wikipedia](https://en.wikipedia.org/wiki/Street_Fighter_II)).
- Single-player is an arcade ladder: a world-map selects each opponent, a bonus stage (smash a car, barrels, oil drums) follows every third match ([Wikipedia](https://en.wikipedia.org/wiki/Street_Fighter_II)).
- A second player can join at any time to start a head-to-head match; the winner continues the ladder ([Wikipedia](https://en.wikipedia.org/wiki/Street_Fighter_II)). A Capcom location test showed most players expected single-player, and Capcom then shifted marketing to emphasise two-player ([Game Informer](https://gameinformer.com/feature/2022/12/16/returning-to-round-one-the-history-of-street-fighter)).
- Coin-op economics: the game was built to be fed quarters in head-to-head play; it was the highest-grossing arcade game of 1991 in the US and Japan ([Game Informer](https://gameinformer.com/feature/2022/12/16/returning-to-round-one-the-history-of-street-fighter)).

## Abilities and player possibilities
- Input: 8-way stick plus six buttons: three punches and three kicks, each light/medium/heavy ([Wikipedia](https://en.wikipedia.org/wiki/Street_Fighter_II)). The strength tier changes damage, speed and range of the same move (recall).
- Roster: 8 playable (Ryu, Ken, E. Honda, Blanka, Guile, Chun-Li, Zangief, Dhalsim); 4 CPU-only bosses (Balrog, Vega, Sagat, M. Bison) ([Wikipedia](https://en.wikipedia.org/wiki/Street_Fighter_II)).
- Each fighter is a different archetype (grappler, charge character, zoner with stretch limbs, shoto), because designer Nishitani picked a country and then a matching fighting style ([Wikipedia summary of Yasuda interview via search](https://en.wikipedia.org/wiki/Street_Fighter_II)).
- Specials use stick motions (quarter-circle, charge back-forward) plus a button; Nishitani deliberately made the Shoryuken easier to input than in SF1 so the game rewards skill over luck ([Game Developer](https://gamedeveloper.com/design/how-the-genius-of-i-street-fighter-ii-i-s-game-designer-made-it-a-hit)).
- Combos: input leniency (fast presses had been making specials fail, so the buffer was widened) let players cancel a normal into a special; the team kept it ([Game Developer](https://gamedeveloper.com/business/-i-street-fighter-ii-i-designer-opens-up-about-the-cancelling-bug-)). Funamizu independently found chaining in playtesting ([Game Informer](https://gameinformer.com/feature/2022/12/16/returning-to-round-one-the-history-of-street-fighter)).
- Mastery ceiling: links (hit the next normal in a tight window; Capcom lists close LK into HP as a 1-frame link, from the seminar column that 403s on fetch, so (recall)), cancels, spacing, option selects.
- Later versions added a super meter, super combos and air combos in Super SF2 Turbo (1994), plus Akuma as a hidden character ([Wikipedia: SSF2T](https://en.wikipedia.org/wiki/Super_Street_Fighter_II_Turbo)).
- Resources: only health and time in the original; no meter (the meter arrives in Turbo). Risk/reward comes from move recovery (whiff = punish).

## Progression and balancing
- No in-match progression; "progression" is the arcade ladder and the patch ladder. Capcom rebalanced instead of sequelising: Champion Edition (Mar 1992: rebalance, mirror matches, bosses playable), Hyper Fighting (Dec 1992: faster, new specials), Super (1993: 4 new chars, speed removed), Turbo (1994: selectable speed, supers) ([Wikipedia](https://en.wikipedia.org/wiki/Street_Fighter_II), [Game Informer](https://gameinformer.com/feature/2022/12/16/returning-to-round-one-the-history-of-street-fighter)).
- Capcom answered unauthorised Champion Edition speed hacks with an official faster edition ([Wikipedia](https://en.wikipedia.org/wiki/Street_Fighter_II)).
- Later HD Remix balance was done by David Sirlin with input from the competitive community ([Wikipedia: SSF2T](https://en.wikipedia.org/wiki/Super_Street_Fighter_II_Turbo)); Akuma is the standing example of an over-tuned "secret" character, banned in tournaments.
- Dizzy/stun bar (a hidden stun counter that fills on hits and dizzies the target for a short window) exists in all versions (recall); exact thresholds not verified.
- Counters are built in: projectile vs jump, throw vs block, anti-air vs jump-in (recall).

## Story and quest design
- Story is minimal: a tournament, each character has a personal motive and ending shown after beating the four bosses (recall for ending structure); Okamoto and Nishitani stressed flow without interruptions as a Final Fight lesson, and added a stage map so players see how far they have to go ([Game Developer](https://gamedeveloper.com/design/with-i-street-fighter-ii-i-we-wanted-to-make-the-greatest-game-ever-)).
- World-map stage selection sells "travelling tournament" without text ([Wikipedia](https://en.wikipedia.org/wiki/Street_Fighter_II)).
- Bonus stages (car smash) break rhythm every third fight; they teach attack damage in a safe sandbox (recall for purpose).
- Memory limits shaped content: final boss Bison/Belger-style hopping, because walking animation did not fit ([Game Developer](https://gamedeveloper.com/design/with-i-street-fighter-ii-i-we-wanted-to-make-the-greatest-game-ever-)); scrapped ideas included a 10-player brawl and a tower with ring-out deaths ([Wikipedia](https://en.wikipedia.org/wiki/Street_Fighter_II)).

## Enemy and opponent intelligence
- The real opponent is human; the CPU is a gate. In single-player, if the last round has no winner the CPU wins ([Wikipedia](https://en.wikipedia.org/wiki/Street_Fighter_II)).
- CPU behaviour (reads inputs, a few repeated patterns per character, escalating aggression on later opponents) is widely documented by players but I could not fetch a primary source: (recall).
- Four boss "Grand Masters" end the ladder, each a showcase of an archetype the player has not faced (boxer, claw ninja, Muay Thai tiger, final psychopower boss) ([Wikipedia](https://en.wikipedia.org/wiki/Street_Fighter_II)).
- Telegraphs: every move has visible startup and recovery, so reads and whiff punishes are possible; projectile animation is the main readable threat.

## Feel
- Button and stick scanning was described as the most accurate in the genre, which is what made multi-button specials reliable ([Wikipedia](https://en.wikipedia.org/wiki/Street_Fighter_II)).
- Input leniency was an explicit design choice, not a side effect ([Game Developer](https://gamedeveloper.com/business/-i-street-fighter-ii-i-designer-opens-up-about-the-cancelling-bug-)).
- Hardware: CPS-1, 384x224, 16 colours per tile, sprites built from 16x16 tiles, ROM 6 MiB with 4.6 MiB for sprites; big readable character silhouettes within that budget ([Fabien Sanglard](https://fabiensanglard.net/sf2_sheets/)).
- Hit freeze and distinct hit sounds sell impact (recall; not sourced).

## Primitives to steal
1. **Input Leniency Window** - widen the command buffer so fast but correct inputs succeed; Nishitani's leniency produced cancels. Why: execution should gate by skill, not by hardware noise. Not when you want a deliberate execution-barrier genre.
2. **Cancel Window as Combo Seed** - allow a committed move to be interrupted by a specific stronger move for a few frames. Why: gives chains without a combo editor. Not when you cannot afford an infinite-combo audit.
3. **Archetype Asymmetry by Origin** - pick a fantasy (country plus style) then derive the kit; 8 distinct fighters beat 8 stat variants. Not for narrow genres where symmetric balance is the product.
4. **Patch-Not-Sequel Cadence** - ship rebalanced editions (4 in 3 years) to keep a live community. Not when the base is unplayable.
5. **Bonus Stage Pressure Valve** - a non-lethal destruction minigame every third match. Not in short sessions.
6. **Keep the Beneficial Bug** - audit emergent exploits before patching; combos were found, not planned. Not when the exploit trivialises the loop.

## What the designers said
- Okamoto: the aim was to create a new genre of competitive fighting, not just a sequel; "the greatest game ever" ([Game Developer](https://gamedeveloper.com/design/with-i-street-fighter-ii-i-we-wanted-to-make-the-greatest-game-ever-)).
- Nishitani: the cancel was a by-product of leniency; he would not call it a bug since it entered during development and the team liked it ([Game Developer](https://gamedeveloper.com/business/-i-street-fighter-ii-i-designer-opens-up-about-the-cancelling-bug-)).
- Nishitani: working inside memory limits is "like a puzzle" and fun ([Game Developer](https://gamedeveloper.com/design/with-i-street-fighter-ii-i-we-wanted-to-make-the-greatest-game-ever-)).

## Sources
- [Wikipedia: Street Fighter II](https://en.wikipedia.org/wiki/Street_Fighter_II) (read to offset 200000)
- [Wikipedia: Super Street Fighter II Turbo](https://en.wikipedia.org/wiki/Super_Street_Fighter_II_Turbo)
- [Wikipedia: Fighting game](https://en.wikipedia.org/wiki/Fighting_game)
- [Game Developer: Nishitani genius](https://gamedeveloper.com/design/how-the-genius-of-i-street-fighter-ii-i-s-game-designer-made-it-a-hit)
- [Game Developer: cancelling bug](https://gamedeveloper.com/business/-i-street-fighter-ii-i-designer-opens-up-about-the-cancelling-bug-)
- [Game Developer: greatest game ever](https://gamedeveloper.com/design/with-i-street-fighter-ii-i-we-wanted-to-make-the-greatest-game-ever-)
- [Game Informer history](https://gameinformer.com/feature/2022/12/16/returning-to-round-one-the-history-of-street-fighter)
- [Fabien Sanglard CPS-1](https://fabiensanglard.net/sf2_sheets/)
