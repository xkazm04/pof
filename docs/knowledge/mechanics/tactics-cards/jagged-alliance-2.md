# Jagged Alliance 2 (1999, Sir-Tech Canada)
> Deep pass 2026-12-18. WebSearch budget was exhausted and wiki/GameFAQs/Fandom hosts refused fetches (402/403), so this file is thinner than the others. Anything marked (recall) is unverified memory; read it as a lead, not a rule.

## Core loop and session shape
- Two layers: a strategic map of Arulco divided into sectors (assign tasks, control and pause time, laptop for hiring and shopping) and an isometric tactical screen for exploration and combat ([Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2)).
- Exploration is real time; combat switches to turns once a side spots an enemy ([Wikipedia Wildfire](https://en.wikipedia.org/wiki/Jagged_Alliance_2:_Wildfire)).
- Non-linear: towns can be taken in any order, most sectors have several entry points, and capturing towns is optional ([Wikipedia Wildfire](https://en.wikipedia.org/wiki/Jagged_Alliance_2:_Wildfire)).
- Series pitch is a mix of turn-based tactics, 4X-style expansion and RPG elements ([Wikipedia JA series](https://en.wikipedia.org/wiki/Jagged_Alliance)).
- Sessions are long: (recall) a campaign runs dozens of hours; the Back in Action remake estimated about 70 hours ([Wikipedia JA series](https://en.wikipedia.org/wiki/Jagged_Alliance)).

## Abilities and player possibilities
- Action points: each character has an AP pool, renewed each round and tied to physical condition; unspent AP carries over. A character with leftover AP who spots an enemy during the enemy's turn may interrupt it ([Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2)).
- Stealth costs more AP but can hide your position; silenced weapons and camouflage kits help ([Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2)).
- Five attributes (agility, dexterity, strength, leadership, wisdom), four skills (marksmanship, explosives, mechanical, medical) and up to two special skills per merc; health, energy and morale all matter ([Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2)).
- Mercs can train each other, treat the wounded and repair gear; one merc with training skill can train local militia to hold sectors ([Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2), [Wildfire](https://en.wikipedia.org/wiki/Jagged_Alliance_2:_Wildfire)).
- Build space is the roster: hire from PMC sites or recruit locals, plus one custom merc. Destructible terrain and a physics engine for thrown objects add improvised options ([Wikipedia JA series](https://en.wikipedia.org/wiki/Jagged_Alliance)).
- Squad size is 6 in the base game; Wildfire v6 raised it to 10 ([Wikipedia JA series](https://en.wikipedia.org/wiki/Jagged_Alliance)).
- (recall) Aimed shots cost extra AP per aim level with diminishing returns, and the expected hit chance is shown to the player. JA3's developers explicitly chose not to show hit chance, contrasting with XCOM ([Wikipedia JA3](https://en.wikipedia.org/wiki/Jagged_Alliance_3)), which suggests the original did not either, but this is not verified.

## Progression and balancing
- Mines are the main income: reclaim a town and win over its miners to receive daily money; you can also sell items to merchants, and the online shop's stock improves as the game progresses ([Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2)).
- Reputation: losing troops, frequent hiring and firing and mistreating the dead lower it, which raises merc prices or makes them refuse ([Wikipedia JA series](https://en.wikipedia.org/wiki/Jagged_Alliance)).
- Mercs who like each other perform better; those who dislike each other may quarrel or quit ([Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2)).
- Some mercs are randomly unavailable, so the pool differs per game ([Wikipedia JA series](https://en.wikipedia.org/wiki/Jagged_Alliance)).
- Difficulty: Gold Pack added options on Advanced difficulty for timed player turns and disabling saves in combat (the original set these automatically) ([Wikipedia Wildfire](https://en.wikipedia.org/wiki/Jagged_Alliance_2:_Wildfire)). Wildfire made enemies stronger without changing the engine.
- The v1.13 mod moved many hardcoded values into XML files ("externalisation") and added multiplayer ([Wikipedia Wildfire](https://en.wikipedia.org/wiki/Jagged_Alliance_2:_Wildfire)). Lesson: expose balance numbers as data.
- Sales: about 24,000 in North America by end of 1999 but over 100,000 in Germany by October 1999 (#1 there); a team member later put total at 300,000 by 2006 ([Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2)).

## Story and quest design
- Frame: free Arulco from Deidranna's forces; elite troops defend the capital ([Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2)). Structure is a sandbox of liberation rather than a scripted chain.
- Quest content is mostly local: win over miners, trade with locals, reclaim sectors; (recall) side quests come from NPCs in towns.
- Character-driven humor is the series trademark: mercs comment on each other and the situation ([Wikipedia JA series](https://en.wikipedia.org/wiki/Jagged_Alliance)). Characterization is delivered through hire-time bios and in-combat barks, not cutscenes.
- Optional Sci-Fi mode adds giant underground insects (Crepitus) ([Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2)).
- Design intent from the creators: players pick different teams to win in different ways ([Wikipedia JA series](https://en.wikipedia.org/wiki/Jagged_Alliance)).

## Enemy and opponent intelligence
- Computer Gaming World judged the AI "not very intelligent" ([Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2)). Challenge came from numbers, elites and the interrupt system, not smart play.
- The strategic AI answers with counter-attacks that retake sectors, which militia are meant to hold (recall; JA3 shows enemy forces reacting on a dynamic campaign map, [Wikipedia JA3](https://en.wikipedia.org/wiki/Jagged_Alliance_3)).
- Interrupts apply to both sides: the AP carry-over rule means the enemy can also catch you mid-move (recall for the enemy side; the quoted rule is written for the player).
- Wildfire made enemies stronger and changed environments rather than rewriting AI ([Wikipedia Wildfire](https://en.wikipedia.org/wiki/Jagged_Alliance_2:_Wildfire)).

## Feel
- Turn-based AP spending makes every step a decision; carrying AP over to interrupt rewards patience and overwatch-style play ([Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2)).
- Real-time exploration then turn-based combat removes dead time in empty sectors ([Wikipedia Wildfire](https://en.wikipedia.org/wiki/Jagged_Alliance_2:_Wildfire)).
- Development was delayed by engine rewrites and work on ballistics, physics and a non-linear story; the original target was October 1998 ([Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2)). A tactical multiplayer mode was dropped as it did not suit the non-linear RPG structure ([Wikipedia Wildfire](https://en.wikipedia.org/wiki/Jagged_Alliance_2:_Wildfire)).
- Readability weakness (recall): dense UI and inventory management are the usual complaints.

## Primitives to steal
1. **AP pool with carry-over interrupt** - unspent AP persist; if you hold AP and spot an enemy in their turn you may interrupt. Why: rewards ambush planning and makes "waiting" a real action. Not for short mobile sessions, or when turn length must stay under a minute.
2. **Merc personality compatibility** - pairwise like/dislike changes performance and can cause quitting. Why: cheap characterization that bites the build. Not when players cannot see the relationships before hiring.
3. **Reputation tax on churn** - dead or fired mercs raise future prices or cause refusals. Why: makes expendable rosters cost something without permadeath rules. Not for free-to-pay roster games.
4. **Income tied to held territory** - mines give daily money only if you hold the town and its miners. Why: fights have a payoff and a defensive obligation. Not when you want pure puzzle fights.
5. **Militia as delegated defense** - train locals so sectors stand while the squad moves on. Why: removes whack-a-mole recapture. Not if the counter-attack never comes.
6. **Externalised balance data** - tune values via data files instead of code, as the v1.13 mod did. Why: community and team can retune. Always, cost is schema upkeep.

## What the designers said
- JA3's team wrote that the series "should be about responding to unpredictable and chaotic combat situations" and will not show hit chance, in contrast to XCOM ([Wikipedia JA3](https://en.wikipedia.org/wiki/Jagged_Alliance_3), secondhand via Wikipedia).
- No first-hand Ian Currie interview was readable in this pass.

## Sources
- [Wikipedia JA2](https://en.wikipedia.org/wiki/Jagged_Alliance_2)
- [Wikipedia Jagged Alliance series](https://en.wikipedia.org/wiki/Jagged_Alliance)
- [Wikipedia JA2 Wildfire](https://en.wikipedia.org/wiki/Jagged_Alliance_2:_Wildfire)
- [Wikipedia JA3](https://en.wikipedia.org/wiki/Jagged_Alliance_3)
- [JA2 Stracciatella repo](https://github.com/ja2-stracciatella/ja2-stracciatella) (project info only)
