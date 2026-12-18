# Super Smash Bros. Melee (2001, HAL Laboratory / Nintendo)

Depth note: numbers come from SmashWiki pages (community datamined, high quality). Designer-intent sources are thin (interview pages not reached); web search quota ran out mid-lane.

## Core loop and session shape
- Damage is a percent counter, not a health bar; higher percent means launched farther; you win by knocking the opponent past the blast zones, scored in stocks (usually 3) or time ([Wikipedia: Fighting game](https://en.wikipedia.org/wiki/Fighting_game)).
- Modes: Classic (several opponents then a boss), Adventure (12 stages, first time in the series), All-Star (every character, one stock, three healing items between fights), Event matches ([Wikipedia: Melee](https://en.wikipedia.org/wiki/Super_Smash_Bros._Melee), [SmashWiki: Adventure](https://www.ssbwiki.com/Adventure_Mode_(SSBM))).
- Roster 25 (26 counting Sheik): 12 veterans, 13 newcomers; 14 unlocked from the start, 11 unlockable by tasks; 29 VS stages (18 at start); bonus unlocks went from 57 to 249 ([SmashWiki: Melee](https://www.ssbwiki.com/Super_Smash_Bros._Melee)).
- Session shape: a 4-8 minute stock match; the unlock tree is the single-player retention layer.

## Abilities and player possibilities
- Verbs: attack (jab, tilt, smash with charge), aerials, special (neutral/side/up/down), shield, sidestep, air dodge, grab and throws (up/down throws added), tech on floor/wall/ceiling/ledge ([SmashWiki: Melee](https://www.ssbwiki.com/Super_Smash_Bros._Melee)).
- Shield: max 60 HP, effective ~85.7 after a 0.7x damage multiplier; depletion 0.28 HP/frame (about 3.58 s of full-density shield); regen 0.07 HP/frame; drop lag 15 frames; shieldstun = (damage x 0.45 + 2) x 200/201 rounded down; broken shield resets to 50% after a long stun ([SmashWiki: Shield](https://www.ssbwiki.com/Shield)). Grab = attack pressed during shield ([same](https://www.ssbwiki.com/Shield)).
- Emergent tech: L-cancel (press L/R/Z up to 7 frames before landing; halves landing lag, 0.5x) ([SmashWiki: L-canceling](https://www.ssbwiki.com/L-canceling)); wavedash (jump then diagonal air dodge into ground; slide length set by angle, height and traction; 10 frames before attacking) which Sakurai reportedly noticed in development and left in, judging it minor ([SmashWiki: Wavedash](https://www.ssbwiki.com/Wavedash)).
- Directional influence: stick read on the last hitlag frame; max trajectory change about 18 degrees, strongest with the stick perpendicular to knockback; survival DI vs combo DI trade-off ([SmashWiki: DI](https://www.ssbwiki.com/Directional_influence)).
- Mastery ceiling: very high; Melee was the pro circuit game (MLG 2004-2007) and still at Evo through 2018 ([Wikipedia: Melee](https://en.wikipedia.org/wiki/Super_Smash_Bros._Melee)).

## Progression and balancing
- Knockback: `(((((p/10 + p*d/20) * 200/(w+100) * 1.4) + 18) * s) + b) * r`, p = percent after the hit, d = damage, w = weight, s = knockback growth/100, b = base knockback, r = ratio (crouch penalty 0.6667, smash-charge interrupt 1.2, frozen 0.25) ([SmashWiki: Knockback](https://www.ssbwiki.com/Knockback)). Launch speed = KB x 0.03, decaying 0.051 per frame (same page).
- Hitstun = floor(KB x 0.4) frames (100 KB = 40 frames); Melee reduced it from 0.533x in Smash 64 ([SmashWiki: Hitstun](https://www.ssbwiki.com/Hitstun), [Melee page](https://www.ssbwiki.com/Super_Smash_Bros._Melee)).
- Hitlag = floor(floor(floor(d/3 + 3) x electric 1.5) x crouch-cancel 0.667) ([SmashWiki: Hitlag](https://www.ssbwiki.com/Hitlag)).
- Stale-move negation: queue of last 9 landed moves; factors 0.09, 0.08 ... 0.01 by position (total 0.45); multiplier = 1 minus sum of the move's appearances; no freshness bonus in Melee ([SmashWiki: Stale-move](https://www.ssbwiki.com/Stale-move_negation)).
- Weights (NTSC): Pichu 55, Jigglypuff 60, Fox 75, Falco 80, Marth 87, Mario 100, Falcon/Link 104, DK 114, Bowser 117; Melee compressed the weight spread vs Smash 64 ([SmashWiki: Weight](https://www.ssbwiki.com/Weight), [Melee page](https://www.ssbwiki.com/Super_Smash_Bros._Melee)). Lightweights escape combos earlier (Fox waveshine: targets at 85 or below are in tumble) but die sooner.
- Balance outcome: tournament tiers are top-heavy (Fox, Falco, Marth, Sheik dominate) (recall; tier page 404).

## Story and quest design
- Adventure Mode is a themed gauntlet, each stage a different game: Mushroom Kingdom (reach flagpole in 7 minutes), Brinstar (escape shaft in 40 s; failing costs a stock but advances), Green Greens (15 Kirbys in 4 minutes), Icicle Mountain (survive 51 s of scrolling), Giga Bowser if Bowser beaten within 18 accumulated minutes ([SmashWiki: Adventure](https://www.ssbwiki.com/Adventure_Mode_(SSBM))).
- Branching by performance: finish stage 1 with a timer digit to swap Mario/Peach for Luigi/Peach; Fox/Falco swap; bonus fights (Giant Kirby) unlocked by speed ([same](https://www.ssbwiki.com/Adventure_Mode_(SSBM))).
- Story is carried by the franchise cast and trophies; the "plot" is fan-service ordering (recall).

## Enemy and opponent intelligence
- CPU levels 1-9 (default Versus level 1): low levels rarely shield or dodge, mash slowly and favour jabs/tilts; level 9 mashes frame-perfectly and lands attacks at the right range; level-0 event CPUs move but never attack ([SmashWiki: Computer player](https://www.ssbwiki.com/Computer_player)).
- Adventure difficulty is five tiers changing opponent level and knockback multipliers ([SmashWiki: Adventure](https://www.ssbwiki.com/Adventure_Mode_(SSBM))).
- Non-fighter obstacles (Goombas, ReDeads, race cars) vary the pace ([same](https://www.ssbwiki.com/Adventure_Mode_(SSBM))).
- The real opponent is human; edge-guarding (denying recovery) is the central mind game (recall).

## Feel
- Hitlag freeze on contact scales with damage; 3 damage gives 4 frames, 12 damage gives 7 ([derived from the hitlag formula](https://www.ssbwiki.com/Hitlag)).
- Reviewers called it fast and frantic; GameSpot flagged "hyper-responsiveness" ([Wikipedia: Melee](https://en.wikipedia.org/wiki/Super_Smash_Bros._Melee)).
- Hitstun was cut to 0.4x so the game is faster and combos are escapable via DI ([SmashWiki: Melee](https://www.ssbwiki.com/Super_Smash_Bros._Melee)).
- Camera zooms to keep all fighters in frame; the blast-zone KO gives a readable, spectacular end state (recall).

## Primitives to steal
1. **Percent-Scaled Knockback** - damage is a multiplier on flight distance (KB formula above). Why: comeback always possible, matches have a built-in climax. Not when you need predictable health-pool pacing.
2. **Stale-Move Negation Queue** - last 9 hits each subtract 0.09..0.01 damage (max 0.45). Why: punishes spam, rewards variety without a rule list. Not in single-attack-focus builds.
3. **Shield as Depleting Resource with Grab Counter** - 60 HP shield, 0.28/frame drain, 0.07 regen, grab beats shield. Why: defence has cost; third RPS leg. Not if the game has no throw layer.
4. **Unintended Tech as Skill Layer** - leave harmless exploits (wavedash, L-cancel) for a ceiling; Sakurai kept wavedash. Not when the exploit breaks onboarding or netplay.
5. **Performance-Branching Gauntlet** - timers and speed gates change next encounters and unlock bonus bosses (Adventure). Not for linear narrative games.
6. **Weight Class as Single Stat** - one number shifts KO range and combo escape together. Not when you want many independent character stats.

## What the designers said
- Sakurai called Melee "the sharpest game in the series," saying it just felt really good to play, and described 13 months of development without holidays ([SmashWiki: Melee](https://www.ssbwiki.com/Super_Smash_Bros._Melee), [Masahiro Sakurai page](https://www.ssbwiki.com/Masahiro_Sakurai)).
- Sakurai pushed for adding Roy because featuring a character from a new game promotes that series ([SmashWiki: Melee](https://www.ssbwiki.com/Super_Smash_Bros._Melee)).
- Sakurai reportedly noticed wavedashing in development and left it, thinking it minor ([SmashWiki: Wavedash](https://www.ssbwiki.com/Wavedash)).

## Sources
- [Wikipedia: Melee](https://en.wikipedia.org/wiki/Super_Smash_Bros._Melee), [Wikipedia: Fighting game](https://en.wikipedia.org/wiki/Fighting_game)
- SmashWiki: [Knockback](https://www.ssbwiki.com/Knockback), [Hitstun](https://www.ssbwiki.com/Hitstun), [Hitlag](https://www.ssbwiki.com/Hitlag), [Stale-move negation](https://www.ssbwiki.com/Stale-move_negation), [L-canceling](https://www.ssbwiki.com/L-canceling), [Wavedash](https://www.ssbwiki.com/Wavedash), [DI](https://www.ssbwiki.com/Directional_influence), [Shield](https://www.ssbwiki.com/Shield), [Adventure](https://www.ssbwiki.com/Adventure_Mode_(SSBM)), [Computer player](https://www.ssbwiki.com/Computer_player), [Weight](https://www.ssbwiki.com/Weight), [Melee](https://www.ssbwiki.com/Super_Smash_Bros._Melee), [Sakurai](https://www.ssbwiki.com/Masahiro_Sakurai), [Tech skill](https://www.ssbwiki.com/Tech_skill)
