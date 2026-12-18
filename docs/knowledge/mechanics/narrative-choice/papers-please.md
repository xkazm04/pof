# Papers, Please (2013, Lucas Pope / 3909)
> Researched 2026-12-18. Primary sources are Pope's own TIGSource devlog (mirrored at dukope.com). (recall) marks unverified memory.

## Core loop and session shape
- You are an immigration inspector at the Grestin border of Arstotzka (1982, six-year war with Kolechia just ended). Each in-game day is a limited stretch of real time; you process a queue of entrants against a rulebook ([Wikipedia](https://en.wikipedia.org/wiki/Papers,_Please), [devlog Nov 2012](https://dukope.com/devlogs/papers-please/tig-00/)).
- Day shape: morning bulletin and newspaper headline (relays story), shift, night screen with family status (rent, heat, food, health). Job performance comes by letter the next morning; home life is reported each evening ([devlog Jan 2013](https://dukope.com/devlogs/papers-please/tig-02/)).
- Each day has a minimum entrant quota. If the clock runs out first you must still finish the remaining entrants, but unpaid ([devlog Feb 2013](https://dukope.com/devlogs/papers-please/tig-03/)).
- Full story run took "just over 4 hours" in Pope's own June 2013 playthrough, longer than intended ([devlog Jun 2013](https://dukope.com/devlogs/papers-please/tig-07/)).

## Abilities and player possibilities
- Core verb: find two pieces of information that do not match (weight 70 kg vs 74 kg scale reading was the original example). Errors are always correlations between two data points, never a single flag ([devlog Nov 2012](https://dukope.com/devlogs/papers-please/tig-00/), [Feb 2013](https://dukope.com/devlogs/papers-please/tig-03/)).
- Verb set: stamp approve/deny, inspect-and-highlight a discrepancy (space toggles inspect mode), interrogate, demand fingerprints, strip-search photo, detain, return documents explicitly, confiscate, and (story-dependent) take bribes ([devlog Jan 2013](https://dukope.com/devlogs/papers-please/tig-02/)).
- Pope insisted on a separate inspect mode so the player expresses intent: "The game needs this separate mode for the player to express their intent clearly." ([devlog Feb 2013](https://dukope.com/devlogs/papers-please/tig-03/))
- Armed breakthrough option was designed with three tiers: do nothing (no bonus), tranquilizer (3 rounds, loose aim, bloodless), sniper (2 rounds, precise, lethal). The gun is hard to reach (find key, unlock drawer) rather than hard to aim ([devlog Apr 2013](https://dukope.com/devlogs/papers-please/tig-05/)).
- Build space is almost zero; mastery is speed and pattern recognition. A tester interrogated every discrepancy and turned a profit by their third run ([devlog Jun 2013](https://dukope.com/devlogs/papers-please/tig-07/)). Replaying a day to optimize it acts as the implicit tutorial.

## Progression and balancing
- Economy: pay per correctly processed entrant plus bribes, minus citation penalties; money must cover rent, food, heat, medicine for the family; debt ends the game ([Wikipedia](https://en.wikipedia.org/wiki/Papers,_Please)). Pope kept the earnings formula "intentionally vague" ([devlog Apr 2013](https://dukope.com/devlogs/papers-please/tig-05/)).
- Penalty ladder: early citations are warnings; later ones carry money fines. Pope planned that more than about 5 citations in one day would be a game over; the Apr 2013 plan "end the day after 5 penalties" ([devlog Apr 2013](https://dukope.com/devlogs/papers-please/tig-05/)). Exact pay per entrant and fine sizes: $5 per correct entrant and first two citations free is (recall), not verified here.
- Immediate citations (each names the specific mistake) were added after "5 days" of tester feedback; Pope said the alpha without them "is broken and unfun" ([Feb](https://dukope.com/devlogs/papers-please/tig-03/), [Apr](https://dukope.com/devlogs/papers-please/tig-05/)).
- Rule escalation: new regulations arrive as relations worsen (nationality bans, new documents); the goal was to "force the player to think long and hard about ignoring any piece of information" ([devlog Jun 2013](https://dukope.com/devlogs/papers-please/tig-07/)).
- Difficulty: a non-gamer found it too easy in Feb 2013; Pope feared "getting that scaling right" and regretted the shallow curve of his earlier game Helsing's Fire ([Feb](https://dukope.com/devlogs/papers-please/tig-03/)).
- Learning-curve bug: day 3 "missing papers" leap, from "check the docs" to "get nothing, inspect a rulebook rule to proceed", was too big a conceptual jump; Pope added hints ([Apr](https://dukope.com/devlogs/papers-please/tig-05/)).

## Story and quest design
- Procedural spine plus scripted story: travelers are generated from rules, scripted characters fix only some attributes (dialogue stays, name, face and errors vary per playthrough) ([Game Developer](https://www.gamedeveloper.com/design/designing-the-bleak-genius-of-i-papers-please-i-)).
- Story "threads": many short (1-3 encounters), 2-3 longer, one spanning the whole game, each can bring custom documents or headlines ([Feb](https://dukope.com/devlogs/papers-please/tig-03/)).
- 20 endings, driven by the EZIC coup plot, who you admit, and whether you flee to Obristan with or without family ([Wikipedia](https://en.wikipedia.org/wiki/Papers,_Please)).
- Moral choices often have no clear good result; the pimp case: detain him or his associates kill everyone, but denying is penalized because his papers are in order ([Apr](https://dukope.com/devlogs/papers-please/tig-05/)). Pope declined to "take the moral pain that far" by making all outcomes bad.
- Family is a few dots and text, deliberately sparse; he rejected a visual-novel night sequence ([Jan](https://dukope.com/devlogs/papers-please/tig-02/)).
- Scheduling is hand-built and fragile: "The entire game teeters on this complicated network of dependencies" ([Game Developer](https://www.gamedeveloper.com/design/designing-the-bleak-genius-of-i-papers-please-i-)).

## Enemy and opponent intelligence
- The opponent is the rule system plus a forger: the generator injects 0..n errors per entrant, some with none to keep players alert ([Feb](https://dukope.com/devlogs/papers-please/tig-03/)).
- Faces: head/shoulders, eyes, nose-mouth recombined from drawn sheets; 8 sheets of 4 faces gave a quoted 32,768 combinations (devlog inference, [Nov 2012](https://dukope.com/devlogs/papers-please/tig-00/)).
- Fingerprints, aliases and identity records give forgery logic: matching prints but a different alias means the ID card is forged ([Jun](https://dukope.com/devlogs/papers-please/tig-07/)).
- Consequences are immediate: blanket approval lets a bomber or smuggler through; blanket rejection gets you fired after a few days ([Nov 2012](https://dukope.com/devlogs/papers-please/tig-00/)).
- Suicide bomber: if you admitted them yourself they get no chance to react ([Feb](https://dukope.com/devlogs/papers-please/tig-03/)).

## Feel
- Desk shuffling "makes me feel like I'm working. In a good way." Drag and drop replaced click-to-column because the latter was "too lifeless"; stamping stays on button press because it "feels better" ([Apr](https://dukope.com/devlogs/papers-please/tig-05/), [Nov](https://dukope.com/devlogs/papers-please/tig-00/), [Feb](https://dukope.com/devlogs/papers-please/tig-03/)).
- Base resolution 570x320 with integer scaling; mid-res pixel art kept after GDC feedback; 12 tiny pixel fonts later made localization hard ([Apr](https://dukope.com/devlogs/papers-please/tig-05/), [Oct](https://dukope.com/devlogs/papers-please/tig-09/)).
- Rough, broken English ("I stay three months.") for tone; no music during daytime play ([Jan](https://dukope.com/devlogs/papers-please/tig-02/)).
- Readability bug class: new rules on days where an NPC speaks first get ignored; Pope avoided that ([Game Developer](https://www.gamedeveloper.com/design/designing-the-bleak-genius-of-i-papers-please-i-)).

## Primitives to steal
- **Two-fact discrepancy** - every error is a mismatch between exactly two visible facts, found by a dedicated inspect mode. Why: learnable, mechanical, generatable. Not for: hidden-information puzzles needing inference.
- **Rule-stack day schedule** - add one rule per day, never remove; keep new-rule days free of other interruptions. Why: tests showed bulletins get ignored otherwise. Not for: freeform sandbox.
- **Cost-of-conscience economy** - money pays for family needs while correct work pays little; bribes tempt. Why: efficiency competes with mercy using one scarce number. Not for: games that must stay light.
- **Specific-mistake citation** - failure feedback names the exact error, delayed by seconds. Why: closes the learn loop. Not for: pure-guess games.
- **Scripted-over-procedural encounter** - fix story-critical attributes, randomize the rest. Why: replay variance without breaking plot. Not for: ordered cinematic beats.

## What the designers said
- Pope: choices lack clear good or bad, which "builds a personal path"; he hopes "people simply enjoy playing" ([Game Developer](https://www.gamedeveloper.com/design/designing-the-bleak-genius-of-i-papers-please-i-)).
- He did not set out to make an empathy game; the emotional ties came from the core mechanics ([Wikipedia](https://en.wikipedia.org/wiki/Papers,_Please)).
- He prefers constraints (resolution, palette, mechanic) over unlimited freedom ([devlog Nov 2012](https://dukope.com/devlogs/papers-please/tig-00/)).

## Sources
- https://www.gamedeveloper.com/design/designing-the-bleak-genius-of-i-papers-please-i-
- https://en.wikipedia.org/wiki/Papers,_Please
- https://dukope.com/devlogs/papers-please/tig-00/ , tig-02 , tig-03 , tig-05 , tig-07 , tig-09 , tig-11
