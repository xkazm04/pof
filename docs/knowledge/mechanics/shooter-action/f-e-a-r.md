# F.E.A.R. (2005, Monolith Productions)

Research note: strongest of the five files, because Orkin's GDC 2006 paper and AAAI 2005 paper were read in full. Unlinked claims are marked (recall).

## Core loop and session shape
- First-person shooter: combat with 4 to 8 human, robotic or supernatural enemies at a time, the upper limit bound by the renderer ([Orkin 2005](https://www.cs.uky.edu/~sgware/reading/papers/orkin2005agent.pdf)).
- Goal: "over-the-top action movie experience" with combat as intense as multiplayer against experienced humans ([Orkin GDC06](https://pages.cs.wisc.edu/~dyer/cs540/handouts/gdc2006_orkin_jeff_fear.pdf)). Inspirations: John Woo and the Matrix lobby scene; horror intercut between fights ([Wikipedia](https://en.wikipedia.org/wiki/F.E.A.R._(video_game))).
- Designers build combat spaces; they "are not responsible for scripting the behavior of individuals" (Orkin GDC06).

## Abilities and player possibilities
- Arsenal: dual handguns, assault rifle, SMG, shotgun, sniper rifle, nail gun, repeating cannon, rocket launcher, particle beam; max 3 firearms; heavier weapons slow movement; 3 explosive types in stacks of 5 ([Wikipedia](https://en.wikipedia.org/wiki/F.E.A.R._(video_game))).
- Melee: kicks and sliding tackles instantly kill regular enemies when they land (same page).
- Reflex Time: slows the world while the player reacts at normal speed; bullets leave distortions; a meter limits it and refills when unused (same page). Bullet time is combined with squad enemies so players use it to avoid being overwhelmed ([Bullet time](https://en.wikipedia.org/wiki/Bullet_time)).
- Up to 10 medkits stored; health and reflex boosters permanently raise health or the reflex meter (Wikipedia).
- Meter size and slow-down factor: not found.

## Progression and balancing
- Linear levels; permanent boosters are the only character progression (Wikipedia). Critics: limited enemy variety and repetitive level design (same page).
- Balance lever is encounter composition, not stats: AI behaviours are assigned per character type via Goal Sets and Action Sets (Orkin GDC06).
- Shipped 70 goals and 120 actions per Wikipedia (no author number in Orkin's papers; his appendix lists the actions).
- Late additions are cheap: flying drones were made late by combining the ghost's aerial actions with the soldier's weapon actions (Orkin GDC06).

## Story and quest design
- Linear horror narrative: Fettel and Krige were merged into one villain for lack of story space; a car-chase opening was cut after two months ([Wikipedia](https://en.wikipedia.org/wiki/F.E.A.R._(video_game))).
- Craig Hubbard wanted subtle dread and clues to form theories while staying uncertain (same page). The plot was criticised as weak. No quests or choices.

## Enemy and opponent intelligence
- FSM with 3 states: Goto, Animate, UseSmartObject; A* is used to plan action sequences as well as paths ([Orkin GDC06](https://pages.cs.wisc.edu/~dyer/cs540/handouts/gdc2006_orkin_jeff_fear.pdf)). "All A.I. ever do is move around and play animations."
- GOAP: goals compete by priority; actions have preconditions and effects plus a cost; A* finds the cheapest plan. Example: Attack cost 5.0 vs more specific AttackFromCover, so NPCs prefer cover ([Orkin 2005](https://www.cs.uky.edu/~sgware/reading/papers/orkin2005agent.pdf)); pizza/pie illustration costs 2.0 vs 8.0 (GDC06).
- Differences from STRIPS: cost per action, no add/delete lists (fixed array world state of 4-byte values), procedural preconditions (e.g. a safe-path check run only when needed), procedural effects (GDC06). The planner reasons about one weapon and one target; attention subsystems pick them.
- "Seven layer dip": KillEnemy/Attack, Dodge (DodgeShuffle, DodgeRoll), AttackMelee, Cover (GotoNode, AttackFromCover, DodgeCovered), BlindFireFromCover, Ambush goal when cover is compromised, then dialogue (GDC06).
- Re-planning: if the player holds a door shut, the NPC tries to open it, kicks it, then dives through a window and ends close enough for melee (GDC06; Orkin 2005 uses working-memory facts to remember the blocked door).
- Squads: a global coordinator re-clusters AI by proximity; each squad runs zero or one behaviour. Four simple ones: Get-to-Cover, Advance-Cover, Orderly-Advance, Search (pairs). Flanking is NOT a coded behaviour; it emerges from moving to the only valid cover (GDC06).
- Performance: sensors update on a budget; one-sensor-per-update caused delayed reactions; confidence-tagged WorkingMemoryFacts with 16 attributes ([Orkin 2005](https://www.cs.uky.edu/~sgware/reading/papers/orkin2005agent.pdf)).

## Feel
- Voice is the readability layer: squad dialogue tells the player the coordination is intentional; two-party exchanges ("status?" "I'm hit") instead of one-liners; "I need reinforcements" was implemented only as dialogue, not as a mechanism (GDC06).
- Dialogue also explains inaction: "I've got nowhere to go!" (GDC06). Dialogue was a separate, hand-hooked system chosen after the squad decision ("smoke and mirrors").
- Composer used silence and sudden cutoffs; sound design used inexpensive equipment ([Wikipedia](https://en.wikipedia.org/wiki/F.E.A.R._(video_game))).
- Level markup: lead designer Mulkey worked with Orkin to tag tables for cover, breachable windows, hiding spots (same page).
- PS3 port criticised as technically poor; PC Metacritic 88 (same page).

## Primitives to steal
- **GOAP with per-type Action Sets.** Rule: share goals across NPC types, differ in available actions; planner picks the cheapest valid chain. Why: new enemy types by recombining actions (drones late in production), no state-machine bloat. Not when: you need exact scripted beats or have very few behaviours.
- **Cost-ordered specificity.** Rule: give generic actions higher cost (Attack 5.0) than specific ones (AttackFromCover). Why: NPCs choose the smart option first and fall back gracefully. Not when: costs need constant retuning across many actions.
- **Squad coordinator, simple behaviours only.** Rule: 4 simple behaviours with suppression + movement; let flanking emerge from level geometry. Why: the illusion of tactics at a fraction of the cost. Not when: open maps with no cover graph to produce emergence.
- **Say-it-or-it-didn't-happen barks.** Rule: verbalise intent, as a dialogue between two NPCs, after the decision; also verbalise why an NPC is not acting. Why: perceived intelligence. Not when: lines can lie to the player in a way that breaks fairness.
- **Designer-authored environment hooks.** Rule: designers place cover, windows, ambush nodes, smart objects; AI discovers them. Why: level design becomes AI design. Not when: levels are procedurally generated without markup.
- **Reflex slow-mo with a refilling meter.** Rule: time dilation rate-limited by a meter that refills when unused. Why: gives a power spike to survive squad pressure. Not when: it trivialises encounters with no counter-design (more enemies, suppression).

## What the designers said
- Orkin: the real value was managing the combined complexity of behaviours, "not that any particular behavior could not be implemented with existing techniques" ([GDC06](https://pages.cs.wisc.edu/~dyer/cs540/handouts/gdc2006_orkin_jeff_fear.pdf)).
- Orkin: with one AI programmer and many characters, the plan was to delegate decisions to the characters (same paper).
- Hubbard on atmosphere: subtle dread over sudden scares ([Wikipedia](https://en.wikipedia.org/wiki/F.E.A.R._(video_game))).

## Sources
- [Orkin, Three States and a Plan (GDC 2006 paper)](https://pages.cs.wisc.edu/~dyer/cs540/handouts/gdc2006_orkin_jeff_fear.pdf)
- [Orkin, Agent Architecture Considerations for Real-Time Planning (AAAI 2005)](https://www.cs.uky.edu/~sgware/reading/papers/orkin2005agent.pdf)
- [GDC Vault session page](https://gdcvault.com/play/1013394/Three-States-and-a-Plan)
- [Wikipedia: F.E.A.R.](https://en.wikipedia.org/wiki/F.E.A.R._(video_game))
- [Wikipedia: Bullet time](https://en.wikipedia.org/wiki/Bullet_time)
- Blocked: GameSpot designer diary (403), F.E.A.R. fandom (402), Game Developer GDC recap (no content).
