# Into the Breach (2018, Subset Games)
> Deep pass 2026-12-18. WebSearch budget was exhausted, so sources were fetched by known URL only. (recall) = unverified memory. The GDC 2019 design postmortem by Matthew Davis is members-only; only its abstract was readable.

## Core loop and session shape
- A run is a roguelike campaign of islands; each island is a set of sector scenarios built from preset maps. The islands stay the same each game, the scenarios are procedurally assembled ([Wikipedia](https://en.wikipedia.org/wiki/Into_the_Breach)).
- A battle is 8x8 tiles, three mechs, a fixed objective and a limited number of turns; battles are short by design, the turn limit plus telegraphed moves keep pace quick ([Wikipedia](https://en.wikipedia.org/wiki/Into_the_Breach)).
- Failure is redefined: losing mechs is not the worst outcome, running the Power Grid to 0 is. Full grid is 7 points, each destroyed city costs 1 ([Game Developer](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-)).
- On a lost scenario you send one pilot back in time to restart, keeping that pilot's XP and abilities ([Wikipedia](https://en.wikipedia.org/wiki/Into_the_Breach)).
- After the first island the player picks which island to protect next; islands carry combat conditions and the riskier ones pay more ([Wikipedia](https://en.wikipedia.org/wiki/Into_the_Breach)).

## Abilities and player possibilities
- Verbs are almost all displacement: moving, pushing, pulling, shielding, plus damage. A Vek pushed into a building can damage the city you defend, so your own shot can be the loss ([Game Developer](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-)).
- Pilots are separate from mechs. Pilots earn XP from kills for extra HP, movement and abilities such as damage reduction. If a mech dies the pilot dies with its bonuses; the mech comes back next battle with an AI pilot that cannot earn XP ([Game Developer](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-)).
- Mechs take only limited damage before becoming inoperable; idling a turn repairs some, all damage is repaired between maps. The designers rejected a repair cost because it "makes you want to protect your mechs more", which discouraged using them as shields for cities ([Game Developer](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-)).
- Build space: weapons, armor and gear on mechs; new squads and pilots unlock by milestones; the Advanced Edition (free, 19 Jul 2022) added squads, pilots and enemies ([Wikipedia](https://en.wikipedia.org/wiki/Into_the_Breach)).
- Three competing currencies make each choice a trade: Reputation (buys weapons and gear), Reactor Cores (power up mechs, unlock abilities), Power Grid points (top priority). Example trade: destroy a dam for Reputation or save a city ([Game Developer](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-)).
- Mastery ceiling: perfect information plus tight space means the skill is finding the one-turn line that saves everything; a Switch-era "Unfair" difficulty was added in the Advanced Edition ([Wikipedia](https://en.wikipedia.org/wiki/Into_the_Breach)).

## Progression and balancing
- The grid never grows. Subset tried several bar lengths including player-upgradable ones; late in the game a longer bar made players stop caring about damage to it, and a doubled bar was worth more than killing the monster, so the collateral choice vanished. They considered scaling buildings, enemy damage and recovery together and rejected it, keeping numbers low ([Game Developer](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-)).
- Balance is hypersensitive: "a single additional enemy turns a battle from 'a fun challenge' to 'completely impossible'" ([Road to the IGF](https://gamedeveloper.com/game-platforms/road-to-the-igf-subset-games-i-into-the-breach-i-)). So the enemy count stays low and difficulty options are the lever.
- Bonus objectives can award Power Grid, Reputation and Reactor Cores, widening what "winning a map" means ([Game Developer](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-)).
- Development took almost four years; the core mechanics took about a year to settle; the founders worked alone for a year or two ([Road to the IGF](https://gamedeveloper.com/game-platforms/road-to-the-igf-subset-games-i-into-the-breach-i-)).
- Davis's GDC 2019 abstract lists difficulty tuning, how much RNG to use, feature cuts and borrowing ideas as the talk's themes ([GDC Vault](https://www.gdcvault.com/play/1025772/Design-Postmortem-Into-the)). Content not readable.

## Story and quest design
- Story is thin by design and carried by mechanics: time-travelling pilots, the grid as the literal "stakes" of the plot. Chris Avellone wrote it, Ben Prunty the music ([Wikipedia](https://en.wikipedia.org/wiki/Into_the_Breach)).
- Gameplay-linked stakes beat atmosphere: the Power Grid ties story directly to the mechanic. Earlier tries (prettier buildings, body counts, a single evolving city the player builds and repairs) failed; Ma said the single-city approach "didn't feel very good" ([Game Developer](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-)).
- Around two years in, cities became the target, because making mechs the only target made threatened damage trivial ([same](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-)).
- Quest types are map objectives: defend special buildings, kill X, protect a train, etc. (recall for the specific list); the sourced point is that objectives widen priorities on each map.

## Enemy and opponent intelligence
- Telegraphing is the core mechanic: each turn the player sees exactly where every Vek will attack, and its remaining health, and can disrupt before it acts ([Game Developer](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-), [Wikipedia](https://en.wikipedia.org/wiki/Into_the_Breach)).
- Consequence: each battle is a puzzle; "we wanted to make something where every death felt like your own fault" ([Road to the IGF](https://gamedeveloper.com/game-platforms/road-to-the-igf-subset-games-i-into-the-breach-i-)). No random chance in attack options.
- Harder boards via more enemies and danger zones was rejected as too complex to read ([Game Developer](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-)).
- The AI is a simple targeting loop that is made fair by map authoring, not cleverness (recall: enemies pick targets by nearest/most valuable and new Vek emerge from tiles that you can block by standing on them).
- Map rules: avoid diagonal pairs of buildings and L-shaped nooks where a Vek gets trapped; always keep enemies movable, since an enemy that cannot be moved is "an unstoppable force that is no fun". About 100 hand-made maps, judged cheaper and higher quality than a procedural generator ([Game Developer](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-)).

## Feel
- Clarity beats novelty: "we would sacrifice cool ideas for the sake of clarity every time"; unique weapons and firing patterns that testers could not read were cut ([Game Developer UI interview](https://gamedeveloper.com/design/-i-into-the-breach-i-dev-on-ui-design-sacrifice-cool-ideas-for-the-sake-of-clarity-every-time-)).
- Early playtests showed damage indicators across the whole map confused new players; the team needed to make it "very clear who was doing what" ([same](https://gamedeveloper.com/design/-i-into-the-breach-i-dev-on-ui-design-sacrifice-cool-ideas-for-the-sake-of-clarity-every-time-)).
- Animated tooltips that show how a weapon works are named the most important UI decision; a tester read three sentences about a weapon and still did not understand it ([same](https://gamedeveloper.com/design/-i-into-the-breach-i-dev-on-ui-design-sacrifice-cool-ideas-for-the-sake-of-clarity-every-time-)).
- Undo for the move step is allowed (recall: a per-turn reset once per battle); readability and quick turns drive input design.

## Primitives to steal
1. **Constant-stakes grid** - one small global HP pool (7), never scaled up, every non-grid resource trades against it. Why: players always know what is genuinely bad. Not for games where attrition over a long arc is the point.
2. **Full telegraph of enemy intent** - show every enemy's next target and damage before the player moves. Why: turns loss into player fault and combat into a puzzle. Not for horror or ambush tension.
3. **Free battle HP, costly objective HP** - heal units fully between fights, put the real stake on civilian structures. Why: units become tools, collateral choices stay alive. Not if you want roster attrition.
4. **Always-movable enemies** - authoring rule: no enemy may be an immovable threat; reject map layouts with trap nooks. Why: removes unwinnable states. Not for boss fights with designed immovability.
5. **Animated tooltip over text** - show the weapon's effect as a 1-2 s animation on the real board. Why: text failed in test. Always applicable; cost is animation per ability.
6. **Pilot as the thing that survives** - separate the XP carrier from the chassis and let one pilot time-travel past a loss. Why: failure preserves a little progress. Not for pure arcade.

## What the designers said
- Ma: they would "sacrifice cool ideas for the sake of clarity every time" ([Game Developer](https://gamedeveloper.com/design/-i-into-the-breach-i-dev-on-ui-design-sacrifice-cool-ideas-for-the-sake-of-clarity-every-time-)).
- Subset wanted a game "where you had to care about the collateral damage" and wanted less randomness than FTL ([Road to the IGF](https://gamedeveloper.com/game-platforms/road-to-the-igf-subset-games-i-into-the-breach-i-)).
- Davis argued enemy that cannot be moved is no fun, and hand-making about 100 maps beat building a generator ([Game Developer](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-)).

## Sources
- [Reimagining failure in strategy game design](https://www.gamedeveloper.com/design/reimagining-failure-in-strategy-game-design-in-i-into-the-breach-i-)
- [Sacrifice cool ideas for clarity](https://gamedeveloper.com/design/-i-into-the-breach-i-dev-on-ui-design-sacrifice-cool-ideas-for-the-sake-of-clarity-every-time-)
- [Road to the IGF](https://gamedeveloper.com/game-platforms/road-to-the-igf-subset-games-i-into-the-breach-i-)
- [Wikipedia](https://en.wikipedia.org/wiki/Into_the_Breach)
- [GDC Vault abstract](https://www.gdcvault.com/play/1025772/Design-Postmortem-Into-the)
