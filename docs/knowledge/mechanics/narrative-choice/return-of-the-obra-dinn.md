# Return of the Obra Dinn (2018, Lucas Pope)
> Researched 2026-12-18. Primary sources are Pope's TIGSource devlog (dukope.com) plus Wikipedia. (recall) marks unverified memory.

## Core loop and session shape
- First-person 1-bit mystery on an East Indiaman. You are an insurance adjuster for the East India Company; the ship left London in 1802 and drifted back on 14 Oct 1808 with no living crew ([devlog May 2014](https://dukope.com/devlogs/obra-dinn/tig-00/), [Wikipedia](https://en.wikipedia.org/wiki/Return_of_the_Obra_Dinn)).
- Loop: walk the ship, find a corpse, use the Memento Mortem watch to hear the death in audio then enter a frozen 3D scene of that moment, scan scenes for clues, then fill in the Book (name, cause of death, killer) ([Wikipedia](https://en.wikipedia.org/wiki/Return_of_the_Obra_Dinn), [devlog May 2018](https://dukope.com/devlogs/obra-dinn/tig-33/)).
- 60 people (52 crew, 8 passengers). 49 flashbacks grouped into 10 disasters, experienced generally in reverse ([Wikipedia](https://en.wikipedia.org/wiki/Return_of_the_Obra_Dinn), [devlog May 2018](https://dukope.com/devlogs/obra-dinn/tig-33/)). Aug 2017 post said ""60 characters, 10 disasters, and 48 flashback scenes is just too much""; 2018 says 49.

## Abilities and player possibilities
- Few verbs: walk, trigger flashback, look, open the Book. No inventory, no combat; the player cannot jump or fall ([devlog Mar 2017](https://dukope.com/devlogs/obra-dinn/tig-28/)).
- Viewing a flashback is "completely passive and you're always reset afterwards" (Pope, Jun 2015); only 3 locked-door gates in the game ([devlog Jun 2015](https://dukope.com/devlogs/obra-dinn/tig-12/)).
- Clues used to identify people: accents (gameplay-critical, so Pope cast native speakers), outfits, relationships, crew-sketch layout, stations ([devlog May 2018](https://dukope.com/devlogs/obra-dinn/tig-33/); the specific list of clue types beyond accents is not in sources read, rest is (recall)).
- Causes of death are picked from a catalogue; fate sentences are built as "[Person A] [was shot by] [Person B]", and some deaths accept multiple correct answers ([Wikipedia](https://en.wikipedia.org/wiki/Return_of_the_Obra_Dinn), [devlog Oct 2017](https://dukope.com/devlogs/obra-dinn/tig-31/)).
- Mastery ceiling: you can finish with 58 of 60 correct; the player-written Book is the build. A "corpse hunt" mode lets players progress hintlessly ([devlog Aug 2017](https://dukope.com/devlogs/obra-dinn/tig-30/)).

## Progression and balancing
- Rule of three: the game confirms fates only in sets of three correct; the last six in sets of two; you need 58 of 60 ([Wikipedia](https://en.wikipedia.org/wiki/Return_of_the_Obra_Dinn)).
- Pope's reasoning (Aug 2017): immediate feedback can be exploited, so confirm only when "any set of 3 fates are correct"; "cheating one fate is easy but cheating three fates" costs enough effort that solving properly is the better option ([devlog Aug 2017](https://dukope.com/devlogs/obra-dinn/tig-30/)). A commenter warned the three-fate reward can still be exploited.
- Hints: in the PAX Aus build "Nobody read the hints and so most people got stuck" (same post). He dislikes being stuck, calling it "a tall nail."
- Scope cuts: flashbacks reduced from about 60 to about 20 (Jun 2015), with 60 people instead of the planned 80; he judged 60 flashbacks "too open of a playing field to sort through for the player" ([devlog Jun 2015](https://dukope.com/devlogs/obra-dinn/tig-12/)). The 2018 devlog gives 49 flashbacks in the final game, so the 2015 plan changed later (reason not found in sources read).
- PAX West Oct 2017: nearly everyone finished without getting stuck; "Some players embraced the book and some players ignored it" ([devlog Oct 2017](https://dukope.com/devlogs/obra-dinn/tig-31/)).
- Ending is graded: the insurance report fines or compensates estates; the final letter and the monkey's paw scale with fates found ([Wikipedia](https://en.wikipedia.org/wiki/Return_of_the_Obra_Dinn)).

## Story and quest design
- Ten catalyst events divide the story into chapters; chapters were added after a PAX Australia demo confused players with out-of-order deaths, and they led to the Book as the game timeline ([Wikipedia](https://en.wikipedia.org/wiki/Return_of_the_Obra_Dinn)).
- The original "replay your own death" idea was dropped for freeze-frame flashbacks (Wikipedia). The 2016 GDC demo had 6 fates; PAX Australia added 13 characters.
- Aug 2017 redesign: the Book "takes over all the duties of the manifest" and lists every death initially as blank pages; the manifest alone "only adds to the confusion" ([devlog Aug 2017](https://dukope.com/devlogs/obra-dinn/tig-30/)).
- Pope: "the game's design is one of those 'not clear until it's done' sorta things" ([devlog Oct 2018](https://dukope.com/devlogs/obra-dinn/tig-36/)).
- Every flashback scene ends with a death, almost always violent, so Pope avoided clichéd pirate speech ([devlog May 2018](https://dukope.com/devlogs/obra-dinn/tig-33/)).

## Enemy and opponent intelligence
- No agents; the opponent is information density. Pope kept the information load tractable via the Book "to collect and organize the deluge of information" ([devlog Jun 2019](https://dukope.com/devlogs/obra-dinn/tig-37/)).
- Difficulty AI is replaced by confirmation batching and a hintless corpse hunt.
- Identity ambiguity is deliberate: sailors "all look sorta samey" in 1-bit, so Pope added clothing, tattoos, scars and later hand-drawn portraits (4-6 characters per day) ([Jun 2015](https://dukope.com/devlogs/obra-dinn/tig-12/), [Dec 2016](https://dukope.com/devlogs/obra-dinn/tig-26/)).

## Feel
- 1-bit look via two-pass render: random per-face colors, post-process line shader between color regions; naive dithering rejected as hard to read ([devlog May 2014](https://dukope.com/devlogs/obra-dinn/tig-00/)).
- Style conflicts with gameplay: Pope said "I've made a game where recognizing details is important and the visuals work directly against that"; he raised resolution to 960x540 in Jan 2016 and kept 640x360 as a menu option later ([Jan 2016](https://dukope.com/devlogs/obra-dinn/tig-18/), [Oct 2017](https://dukope.com/devlogs/obra-dinn/tig-31/)).
- Motion-blur-like effect added after motion-sickness reports (Wikipedia). Player is a circle collider for smooth sliding ([Apr 2017](https://dukope.com/devlogs/obra-dinn/tig-29/)).
- Realistic voice and sound, no "beeps and boops" ([May 2014](https://dukope.com/devlogs/obra-dinn/tig-00/)).

## Primitives to steal
- **Batch-validated deduction** - confirm only when N answers are right together (N=3, last 6 in pairs). Why: kills guess-and-check without per-answer hand-holding. Not for: puzzles with no partial-evidence signal when a wrong set gives no clue what to fix.
- **Player-authored ledger** - blank-page Book of every required answer, filled by the player; the notebook is the progress UI. Not for: games where a quick-glance HUD matters more.
- **Chaptering a nonlinear timeline** - tag events into ~10 chapters so players can order fragments. Why: fixed a real playtest confusion.
- **Hintless fallback mode** - an alternate way (corpse hunt) to progress without reading hints. Not for: fiction that cannot spare the loop.
- **Graded ending by completion** - final text scales with fates solved instead of branching the plot.
- **Passive flashback reset** - observing never changes world state, so no continuity bugs. Not for: games that need agency in memory scenes.

## What the designers said
- Pope: the Book exists "to collect and organize the deluge of information thrown at the player" ([Jun 2019](https://dukope.com/devlogs/obra-dinn/tig-37/)).
- Pope: the thing that took most time "was the modeling and scene creation, along with all the custom tools" ([Oct 2018](https://dukope.com/devlogs/obra-dinn/tig-36/)).
- Pope wanted less gameplay creativity and more rendering/story experiments, avoiding "collect items and look for clues" ([May 2014](https://dukope.com/devlogs/obra-dinn/tig-00/)).

## Sources
- https://en.wikipedia.org/wiki/Return_of_the_Obra_Dinn
- https://dukope.com/devlogs/obra-dinn/ (index) , tig-00 , tig-12 , tig-18 , tig-26 , tig-28 , tig-29 , tig-30 , tig-31 , tig-33 , tig-35 , tig-36 , tig-37
