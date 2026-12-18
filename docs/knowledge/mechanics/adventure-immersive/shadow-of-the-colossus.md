# Shadow of the Colossus (2005, Team Ico / SCE Japan Studio)

Research note: web search was unavailable and the fan wikis (Fandom, StrategyWiki) blocked fetches, so per-colossus HP tables and stamina numbers are not verified. Five distinct pages were read; GamesRadar returned only its headline.

## Core loop and session shape
- Largely one seamless open landscape; each colossus is found, defeated, then Wander returns to a central point ([Wikipedia](https://en.wikipedia.org/wiki/Shadow_of_the_Colossus)).
- Finding: Wander raises his sword in sunlight and the reflected beams converge toward the next colossus (Wikipedia). The compass is a verb, not a HUD.
- 16 colossi in the final game; Ueda planned 48, cut to 24, then 16 out of quality concerns (Wikipedia). Session length about 6 to 8 hours per reviewers; some critics found replay value low (Wikipedia, Reception).
- Time Attack trials replay colossus fights under time limits and unlock bonus weapons and features (Wikipedia).
- The project began as "NICO" (Next Ico) (Wikipedia). Ico and SotC each took about four years ([Wikipedia, Fumito Ueda](https://en.wikipedia.org/wiki/Fumito_Ueda)).

## Abilities and player possibilities
- Verbs: sword, bow, grip, ride Agro, run/jump/roll, sword light. Only a sword and a bow for most of the game (Wikipedia).
- Grip stamina drains while hanging on fur or ledges as the colossus thrashes; eating a certain lizard's tail raises the stamina gauge; fruit raises max health (Wikipedia).
- Mounted combat is essential against some colossi; Agro cannot enter deep water or pass large obstacles, and if left behind cannot join the next battle (Wikipedia).
- Build space is almost nil: no loadouts or skill trees; growth is two bars via collectibles. Mastery is spatial reading and climbing-route planning.
- Agro sometimes ignores commands and avoids visible danger; the team balanced realism against playability (Wikipedia).

## Progression and balancing
- Progression is a fixed order of 16 fights; the first two are on flat open ground, most of the remaining fourteen require using the environment (Wikipedia).
- Colossi are placed in remote spots (cliffs, ruins) so travel time is the breather between peaks (Wikipedia).
- Colossus health is shown through its weak spot rather than a bar; Game Developer's author suggests colossi might kill Wander in one blow to raise stakes, and that the avatar health bar is the one HUD element to rethink ([Game Developer](https://gamedeveloper.com/design/shadow-of-the-colossus-6-6-conclusion)).
- Replay incentive: Time Attack unlocks (Wikipedia). Exact stamina and health values per fruit/lizard were not retrievable (recall: many small increments).

## Story and quest design
- Spine: Wander asks the entity Dormin to revive Mono; Dormin's condition is to destroy sixteen colossi; each kill releases a fragment of Dormin into Wander and his body changes (Wikipedia).
- No human NPCs; companionship role filled by Agro (Wikipedia).
- Gameplay and story are tied together, unlike games where gameplay is filler between cutscenes (Game Developer).
- Critique: Agro's epilogue reappearance weakens his "death" scene; Wander speaking in the intro makes the player a spectator (Game Developer).
- Ueda said he builds mechanics first and lets story support them ([Wikipedia, Ueda](https://en.wikipedia.org/wiki/Fumito_Ueda)).

## Enemy and opponent intelligence
- Each colossus has at least one glowing sigil weak point, revealed by sword light (Wikipedia).
- AI is scripted-reactive: colossi respond to player actions inside designated sensor zones (an armed colossus raises its weapon when approached from the front); tuned per scene rather than hard-coded (Wikipedia).
- Some colossi are peaceful until provoked, others attack on sight; forms range from humanoids to predators, including underwater and flying types (Wikipedia).
- The fight is a "realistic confrontation between a simple human and a gigantic creature" needing a near-perfect performance; the player wins through cleverness rather than outdamaging (Game Developer).
- Technology that makes it work: organic collision deformation (over six months of programmer time) so the player can stand on moving bodies; physics for being shaken off and fall reactions; keyframed animation plus IK so Wander swings like a pendulum (Wikipedia).

## Feel
- Stamina is communicated through vibration and an alarm sound, the weapon is shown on the avatar: information carried in-world (Game Developer).
- Controls were simplified for non-gamers (Wikipedia), yet Edge called them "clumsy, crude, and unpredictable"; GameSpy said the camera was "as much of an opponent as the Colossi" (Wikipedia reception).
- Frame rate slows in colossus fights on PS2 (Wikipedia). A lock-on button softens the camera trouble in large arenas (Game Developer).
- Simulation-style play stood out at a time when franchises moved arcade-style (Game Developer).

## Primitives to steal
1. **Weak-point-as-health-bar.** Sigils lit by a sword beam show state and target at once, no bar needed (Game Developer, Wikipedia). Not for mass-enemy fights.
2. **Climb-stamina clock.** Grip drains while hanging; players plan routes between rest ledges; feedback via vibration plus alarm (Wikipedia, Game Developer). Add a recovery rule so the clock reads as fair; not in games that want idle traversal.
3. **Boss as level.** Treat each boss as an unconventional level where the creature's body is the terrain; reject optional colossi and filler fights as not adding play value (Wikipedia). Cost: 6+ months of collision tech.
4. **Travel-as-breather.** One empty landscape between peaks, guided by a light-compass verb (Wikipedia). Not when players lack a cheap travel mode.
5. **Reactive sensor-zone AI.** Boss reactions tied to player position zones, hand-tuned per scene (Wikipedia). Why: reads as intelligent with little AI. Not for systemic crowds.
6. **Unreliable companion.** Agro occasionally refuses input; keep it rare so it adds character without frustration (Wikipedia).

## What the designers said
- Ueda wanted the game built around "cruelty as a means of expression" and presentation with "the density of a painting"; designed colossi as "inverted Zelda dungeons" ([Wikipedia](https://en.wikipedia.org/wiki/Shadow_of_the_Colossus)).
- Ueda holds that unforgiving or clunky elements developers did not plan for are often what players remember (headline of [GamesRadar](https://www.gamesradar.com/games/action/shadow-of-the-colossus-and-ico-director-says-unforgiving-or-clunky-elements-that-developers-didnt-plan-for-are-what-actually-end-up-being-memorable/); body not read).
- "Design by subtraction" is his own label for removing everything not core ([Wikipedia, Ueda](https://en.wikipedia.org/wiki/Fumito_Ueda)).

## Sources
- [Wikipedia, Shadow of the Colossus](https://en.wikipedia.org/wiki/Shadow_of_the_Colossus) (read in three offsets)
- [Game Developer, SotC conclusion](https://gamedeveloper.com/design/shadow-of-the-colossus-6-6-conclusion)
- [Wikipedia, Fumito Ueda](https://en.wikipedia.org/wiki/Fumito_Ueda)
- [GamesRadar, Ueda interview](https://www.gamesradar.com/games/action/shadow-of-the-colossus-and-ico-director-says-unforgiving-or-clunky-elements-that-developers-didnt-plan-for-are-what-actually-end-up-being-memorable/) (truncated)
