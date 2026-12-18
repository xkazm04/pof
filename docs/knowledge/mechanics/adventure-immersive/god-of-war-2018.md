# God of War (2018, Santa Monica Studio)

Research note: web search was unavailable and the GDC and wiki pages that would hold damage formulas, stun thresholds and level curves could not be reached; numeric progression data below is mostly absent rather than guessed. The GamesRadar combat article returned only its headline.

## Core loop and session shape
- Over-the-shoulder, one continuous shot: no camera cuts, loading screens or fades between gameplay and cutscenes; about forty percent of the team initially disagreed with the one-shot approach because of the extra work ([Wikipedia](https://en.wikipedia.org/wiki/God_of_War_(2018_video_game))).
- Barlog: "it's open, but it is not an open world" (Wikipedia). Shape is hub-and-detour: guided story beats with optional exploration, praised by Faulkner; map hard to track and fast travel unlocked late (Wikipedia, reception).
- Loop: explore, fight, loot resources, craft/upgrade armor and enchantments, spend XP on skills, advance the father-son journey (Wikipedia).
- New Game Plus unlocks after completion; enemies are higher level with new maneuvers (Wikipedia).
- Sales: over 5 million in the first month, 23 million by November 2022 (Wikipedia).

## Abilities and player possibilities
- Kit: Leviathan Axe (light/heavy, throw, recall), Blades of Chaos, shield, fists, Atreus commands, Spartan Rage (Wikipedia; [PlayStation Blog](https://blog.playstation.com/?p=370399)).
- Runic attacks on both weapons use a cooldown timer instead of the series' blue orbs (Wikipedia). Spartan Rage is a meter that fills in combat; when activated, powerful bare-handed attacks; Horns of Blood Mead raise max Rage (Wikipedia).
- Stun: tough enemies show a health meter and a stun meter; filling stun lets Kratos grab for a finisher such as ripping the enemy in half or throwing them into others (Wikipedia).
- Build space: armor crafted from resources with perks; enchantments improve gear; XP buys combat skills (Wikipedia). Reviewers split: Plessas says players could specialise for a playstyle; Ryckert found customisation "half-baked" (Wikipedia, reception).
- Axe doubles as a puzzle tool (Plessas via Wikipedia). Combat described as "more calculated", rapid weapon and skill alternation (Juba via Wikipedia).

## Progression and balancing
- Gated by resource and level numbers; exact XP costs, armor stat curves and difficulty multipliers were not retrieved.
- NG+ raises enemy level and adds maneuvers (Wikipedia).
- Pacing critique: fewer boss fights than earlier games; the Baldur finale underwhelmed Brown (Wikipedia reception).
- The axe recall has a built-in balancing lever: a late-game pommel widens auto-seeking of the return path to 180 degrees ([Game Developer, axe](https://gamedeveloper.com/design/recalling-the-leviathan-axe)).

## Story and quest design
- Barlog: "This game is about Kratos teaching his son how to be a god, and his son teaching Kratos how to be human again" (Wikipedia). Story in play: Atreus is a partner, never a passive burden (David McMullen, Guerrilla, [PlayStation Blog](https://blog.playstation.com/?p=370399)).
- Camera restraint serves story: Barlog said "Having too much around distracts from that central theme of a stranger in a strange land" (Wikipedia).
- Reviewers compared the Kratos-Atreus relationship to The Last of Us (Faulkner, Wikipedia).
- Barlog wanted the camera close; the combat team wanted it further; he convinced them to go close (Wikipedia).

## Enemy and opponent intelligence
- Enemies read via the health plus stun meters; stun is the "break the guard" axis (Wikipedia).
- Atreus is autonomous: crowd control, distraction, air juggles (McMullen, PlayStation Blog). Co-op moves blend with the series' QTEs seamlessly (Nishi).
- Capcom's Tokuda: attacks grow more effective when you respond well to enemy moves, same controls but varied reactions keep combat from repeating (PlayStation Blog).
- Off-screen attack indicators and enemy-level specifics were not verified (recall: arrows around the screen edge).
- Critic Faulkner found it hard to keep enemies in frame with the close camera (Wikipedia).

## Feel
- Hit stop (freezing Kratos and the target on hit), big swing arcs and heavy axe sounds sell weight (Wohlwend, Naughty Dog, [PlayStation Blog](https://blog.playstation.com/?p=370399)). Reduced camera shake trades impact for clarity (Wohlwend).
- Axe recall tuning ([Game Developer](https://gamedeveloper.com/design/recalling-the-leviathan-axe)): return path curves instead of a straight line; hard time-out so a return longer than 1.5 s speeds up; a programmatic wiggle for the first 0.1 s before the axe pulls free (longer felt like input lag); the recall and catch use specific frames with zero tween time; three rumbles (trigger, flight, catch); small camera shake on catch; the sound emitter rides the axe and ties to rotation speed.
- Animation: first recall version forced standing still; later an additive animation lets the player move, block, or evade (Game Developer).

## Primitives to steal
1. **Throw-and-recall.** Throw disarms to fists; recall returns on a curved path, bends through enemies to ensure hits, capped at 1.5 s; also pulls from stuck states; wiggle 0.1 s ([Game Developer](https://gamedeveloper.com/design/recalling-the-leviathan-axe)). Why: hitting with a "solid / large object" feels better than a projectile or particle (Vince Napoli quote). Not when the return path cannot be seen.
2. **Stun meter beside health.** Second bar that converts attrition into a grab finisher (Wikipedia). Not for trash enemies that die in one hit.
3. **Close single-take camera.** Intimacy over crowd-view; accept a framing cost (Barlog; Faulkner's complaint) and supply off-screen cues. Not in swarm-heavy games.
4. **Cooldown runic specials.** Time-based instead of pickup-based abilities removes drop-chasing (Wikipedia). Not if you want scarcity tension.
5. **Autonomous companion with commanded verbs.** AI partner contributes crowd control and juggles and answers a command button (McMullen). Not if the AI will block the player's sightlines.
6. **Rage button.** A fill-by-fighting emergency state that changes the verb set to fists (Wikipedia). Not in competitive balance.

## What the designers said
- Barlog: the team "reimagined everything" and "You gotta know the rules to break the rules" (paraphrased, [Wikipedia](https://en.wikipedia.org/wiki/God_of_War_(2018_video_game))).
- Vince Napoli: attempting to rotate the axe in flight "made it look too messy/out of control", and the recall took "several years of tweaking" ([Game Developer](https://gamedeveloper.com/design/recalling-the-leviathan-axe)).
- Wohlwend (Naughty Dog): hit stop and heavy axe sounds sell the weight of each blow ([PlayStation Blog](https://blog.playstation.com/?p=370399)).

## Sources
- [Wikipedia, God of War (2018)](https://en.wikipedia.org/wiki/God_of_War_(2018_video_game)) (two offsets)
- [Game Developer, Recalling the Leviathan Axe](https://gamedeveloper.com/design/recalling-the-leviathan-axe)
- [PlayStation Blog, developer comments](https://blog.playstation.com/?p=370399)
- [GamesRadar combat piece](https://www.gamesradar.com/uk/how-god-of-wars-combat-team-made-kratos-new-axe-feel-so-good) (headline only)
