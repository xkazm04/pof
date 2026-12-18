# The Walking Dead: Season One (2012, Telltale Games)

## Core loop and session shape
- Five episodes of about 2.5 hours each, released 24 Apr, 27 Jun, 28 Aug, 9 Oct and 20 Nov 2012, plus the 400 Days DLC in Jul 2013 ([Wikipedia](https://en.wikipedia.org/wiki/The_Walking_Dead_(video_game))).
- Loop inside an episode: short exploration/puzzle pocket, then a conversation scene under a timer, then a QTE action burst, then a "no good choice" moment. The writers kept the story spine hand-authored and let the player steer only where it fit the world ([Game Developer: no good choice](https://www.gamedeveloper.com/design/-i-the-walking-dead-i-and-the-art-of-providing-no-good-choice)).
- Puzzles were deliberately simple and short; they pace the plot and the conversation system is the core gameplay ([Game Developer: limits player choice](https://www.gamedeveloper.com/design/how-the-walking-dead-limits-player-choice-and-why-that-s-a-good-thing-)). Story consultant Gary Whitta described the aim as "an almost interactive TV show" ([Game Developer interview](https://gamedeveloper.com/design/-i-the-walking-dead-i-zombies-shotguns-and-feelings)).
- Episode end: a stats screen compares five critical decisions to other players; episode 4 adds a screen showing which survivors join episode 5. The game tracked dozens more decisions ([postmortem](https://www.gamedeveloper.com/design/classic-postmortem-telltale-games-the-walking-dead-2012)).

## Abilities and player possibilities
- Verbs: walk and examine, use an item on a hotspot, pick a dialogue line, QTE button/stick prompts. No stats, no build. Your "build" is reputation with each NPC.
- Dialogue options carry a timer; if it expires Lee stays silent and others react to that ([Wikipedia](https://en.wikipedia.org/wiki/The_Walking_Dead_(video_game))). Silence is therefore a real fourth option.
- A "choice notification" toast tells you something was remembered; Minimal mode turns it off. Saves allow a rewind feature ([Wikipedia](https://en.wikipedia.org/wiki/The_Walking_Dead_(video_game))); the postmortem calls the rewind save system the worst bug of the project (lost saves) ([postmortem](https://www.gamedeveloper.com/design/classic-postmortem-telltale-games-the-walking-dead-2012)).
- Resource with meaning: food. Energy bars started as a way to track whom the player cared about, then took a puzzle role; feeding people is how the game remembers your relationships and unlocks story bits, and Clementine's "I'm hungry" prompts action ([Game Informer](https://gameinformer.com/b/features/archive/2012/07/04/afterwords-walking-dead)).
- Mastery ceiling: none mechanically. The skill is reading characters; replay value comes from the aggregate-choice stats.

## Progression and balancing
- No numeric progression. Balance is about choice distribution. Design target for the Carley vs Doug choice was roughly 50/50; players almost universally chose Carley, and the writer said he would frame them as clearly different people next time ([Gameranx](https://gameranx.com/updates/id/8887/article/telltale-reveals-what-they-would-have-done-differently-on-walking-dead/)). Vanaman quoted about 80% killing Doug to save Carley ([Game Informer](https://gameinformer.com/b/features/archive/2012/07/04/afterwords-walking-dead)).
- Playtests found 75% of players saved Larry in episode 2 after a scene meant to make him sympathetic ([Wikipedia](https://en.wikipedia.org/wiki/The_Walking_Dead_(video_game))).
- Cadence is the balance lever: episode 2 shipped nine weeks after episode 1, and nearly all of its dialogue was rewritten and re-recorded after a two-day offsite ([postmortem](https://www.gamedeveloper.com/design/classic-postmortem-telltale-games-the-walking-dead-2012)).
- Difficulty is emotional pacing, not skill; QTE failure restarts just before the event ([Wikipedia](https://en.wikipedia.org/wiki/The_Walking_Dead_(video_game))).

## Story and quest design
- Structure: authored spine, choices that change relationships. Consequences are mostly relational: how characters see you, with resentment that persists ([Game Developer: limits](https://www.gamedeveloper.com/design/how-the-walking-dead-limits-player-choice-and-why-that-s-a-good-thing-)).
- Unavoidable dilemma: in episode 1 you save one of two people; the same person survives in the end but the reactions differ based on your stated intent (same source).
- Avoidable deaths are written around: the character leaves the plot or gets a small role until dying an episode later (same source).
- What was cut: Mark surviving episode 2 added nothing, so alternate victims were dropped. Lilly shooting a party member (episode 3) was left as "she stays or she goes" ([no good choice](https://www.gamedeveloper.com/design/-i-the-walking-dead-i-and-the-art-of-providing-no-good-choice)).
- Early street scene: hiding in a wrecked car trunk fit the tone better but "wasn't a good game", so a window puzzle replaced it ([Game Informer](https://gameinformer.com/b/features/archive/2012/07/04/afterwords-walking-dead)).
- Critique: critics found the world unchanged by choices; episode 3's forced death thins the cast, episode 4's survivor split is the biggest, and episode 5's payoff is mostly exposition ([Game Developer: final bite](https://gamedeveloper.com/design/the-final-bite-of-the-walking-dead-season-one)).
- The team preferred small, intimate choices (insulting an NPC) over large betrayals ([postmortem](https://www.gamedeveloper.com/design/classic-postmortem-telltale-games-the-walking-dead-2012)).

## Enemy and opponent intelligence
- Walkers are scripted threats, no AI worth naming. The real antagonists are other survivors and the player's own reputation.
- Zombie killing started puzzle-driven and became QTE segments by the end; episodes 4 and 5 have very few puzzles and episode 5 has one ([final bite](https://gamedeveloper.com/design/the-final-bite-of-the-walking-dead-season-one)).
- Threat is time: dialogue timers and "little time to weigh" the options ([no good choice](https://www.gamedeveloper.com/design/-i-the-walking-dead-i-and-the-art-of-providing-no-good-choice)).

## Feel
- Timed choices produce panic; "panic meters", onscreen inventory and choice notifications were added while iterating on episode 1 ([postmortem](https://www.gamedeveloper.com/design/classic-postmortem-telltale-games-the-walking-dead-2012)).
- Casting: Dave Fennoy replaced the first Lee voice after the first batch; actors were usually recorded separately, so context was thin (same source).
- Clementine nearly cut; the team wrote her not to be annoying (title of GDC 2013 panel, [PC Gamer](https://www.pcgamer.com/au/the-walking-dead-panel-gdc-2013-clementine); body not readable, headline only).

## Primitives to steal
1. **No-good-choice dilemma**: two options, both costly, same outcome shell, different reactions. Why: players judge themselves, not the game. Not when the player expects a real world change you will not deliver.
2. **Social consequence ledger**: store "X thinks Lee is trustworthy" flags and reflect them in barks. Cheap to author, every player sees it. Not for a game with a single NPC.
3. **Timed answer with silent default**: expiry equals silence with consequence. Offer an accessibility off-switch.
4. **Hungry-NPC resource**: a mundane need (food) as the relationship tracker and puzzle. Not when the cast is large.
5. **Aggregate-choice screen**: end-of-episode comparison of five decisions to all players (needs telemetry endpoint; the team built a REST API for it).
6. **Cut-if-it-doesn't-pay-off rule**: drop a branch whose outcomes feel the same (Mark example).

## What the designers said
- Kevin Bruner (CTO): empowering the player at critical moments beat a blanket good/evil rank, and the system logs choices for writers, not for a stats AI ([Game Developer](https://www.gamedeveloper.com/design/-i-the-walking-dead-i-and-the-art-of-providing-no-good-choice)).
- Sean Vanaman: no choice has a right answer, and unexpected impact of unflagged choices is part of the appeal ([Game Informer](https://gameinformer.com/b/features/archive/2012/07/04/afterwords-walking-dead)).
- Gary Whitta: a hard dilemma is easier to retell than a clever puzzle ([Game Developer](https://gamedeveloper.com/design/-i-the-walking-dead-i-zombies-shotguns-and-feelings)).

## Sources
Read in full or extracted: [Wikipedia](https://en.wikipedia.org/wiki/The_Walking_Dead_(video_game)) (first 100k chars), [postmortem](https://www.gamedeveloper.com/design/classic-postmortem-telltale-games-the-walking-dead-2012), [limits choice](https://www.gamedeveloper.com/design/how-the-walking-dead-limits-player-choice-and-why-that-s-a-good-thing-), [no good choice](https://www.gamedeveloper.com/design/-i-the-walking-dead-i-and-the-art-of-providing-no-good-choice), [Game Informer](https://gameinformer.com/b/features/archive/2012/07/04/afterwords-walking-dead), [Whitta interview](https://gamedeveloper.com/design/-i-the-walking-dead-i-zombies-shotguns-and-feelings), [final bite](https://gamedeveloper.com/design/the-final-bite-of-the-walking-dead-season-one), [Telltale decline](https://www.gamedeveloper.com/production/charting-the-missteps-that-led-to-the-decline-of-telltale-games), [Gameranx](https://gameranx.com/updates/id/8887/article/telltale-reveals-what-they-would-have-done-differently-on-walking-dead/). PC Gamer pages returned only headlines.
