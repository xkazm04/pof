# Game mechanics knowledge - index

> 200 acclaimed games in 10 buckets, researched for Poof. How to use: start from the genre guide, take its recipe, check the universal primitives below.

Each bucket guide holds five lenses (abilities, progression, story, enemies, feel), a "how to start" recipe, a game index, anti-patterns and an evidence note. Deep per-game cards sit in the bucket folder next to each guide. Numbers tagged (recall) in the guides were not verified from a fetched page: copy the rule shape, re-verify the constant.

Guides: [ARPG](arpg-soulslike.md) | [cRPG](crpg-party.md) | [JRPG](jrpg.md) | [Strategy/4X](strategy-4x.md) | [Tactics/cards](tactics-cards.md) | [Shooter/action](shooter-action.md) | [Narrative](narrative-choice.md) | [Racing](racing-vehicular.md) | [Adventure](adventure-immersive.md) | [Fundamentals](fundamentals.md)

## Universal primitives

IDs (A1, P3, ...) are referenced by the checklist below. "Seen in" links go to the genre guides that show the primitive.

### Abilities and player possibilities

- **A1 Few verbs, deep interactions.** Keep the verb count small and let state and terrain multiply them. Why: depth comes from combinations, and the player can hold the whole kit in their head. Seen in: [Fundamentals](fundamentals.md) (few verbs, deep state), [Adventure](adventure-immersive.md) (rule-set chemistry), [cRPG](crpg-party.md) (surface/element combos).
- **A2 Scarce build budget with a price.** Offer more options than the player can afford (point caps, slots, attunement costs, negative-priced traits). Why: every pick forecloses another, so a build is an identity, not a checklist. Seen in: [ARPG](arpg-soulslike.md) (scarce tree, capped build budget), [cRPG](crpg-party.md) (negative-priced choices), [Adventure](adventure-immersive.md) (charm slots), [Fundamentals](fundamentals.md) (slot cap plus offer menu).
- **A3 Class identity through its own resource and verb.** Each class or character gets a distinct resource and an action the others lack, not a shared mana bar. Why: roles stay legible and cross-class comparison stays honest. Seen in: [ARPG](arpg-soulslike.md), [Shooter](shooter-action.md) (role as the build), [Fundamentals](fundamentals.md) (role triangle).
- **A4 One input, scalable commitment.** One button whose strength or risk grows with timing, hold or position. Why: low entry bar, high ceiling. Seen in: [Shooter](shooter-action.md), [ARPG](arpg-soulslike.md) (one-button forgiving input), [Racing](racing-vehicular.md) (hold-and-release drift).
- **A5 Resource earned by the aggressive verb.** Meters fill from doing the exciting thing (hitting, drifting, chaining), not from waiting. Why: pushes the player toward the intended play and self-paces spectacle. Seen in: [Shooter](shooter-action.md) (resource from violence), [JRPG](jrpg.md) (damage-fed super meter), [Racing](racing-vehicular.md) (skill-earned meter).
- **A6 Burst state with an explicit budget.** A temporary altered kit (drive, limit break, boost, rage) that is gated by a gauge and ends. Why: gives the player a climax to aim for without breaking baseline balance. Seen in: [ARPG](arpg-soulslike.md), [JRPG](jrpg.md), [Racing](racing-vehicular.md).
- **A7 Counter-role tools.** Secondary slots or enemy-specific answers (prosthetics, items, typed damage, weakness chains). Why: turns knowledge of the enemy into power and prevents one loadout solving everything. Seen in: [ARPG](arpg-soulslike.md), [JRPG](jrpg.md) (weakness chain), [Strategy](strategy-4x.md) (counter triangle), [Tactics](tactics-cards.md).
- **A8 Cheap tactical verbs inside a fixed action budget.** A small per-turn or per-tick allowance (2 actions, 1 bonus, 1 reaction) with cheap options inside it. Why: choices stay meaningful and planning stays fast. Seen in: [Tactics](tactics-cards.md), [cRPG](crpg-party.md), [JRPG](jrpg.md) (spend vs save).
- **A9 Delegation and programmable agents.** The player sets priorities, rules or personalities and the agents execute. Why: scales control to large systems and makes the setup the skill. Seen in: [Strategy](strategy-4x.md), [JRPG](jrpg.md) (programmable party AI), [ARPG](arpg-soulslike.md) (inspectable companion personality).
- **A10 Information and movement as abilities.** Inspect tools, view modes, traversal gates and mobility tech are verbs in their own right. Why: exploration and knowledge become progression. Seen in: [Adventure](adventure-immersive.md) (modal view verbs, ability gates), [Fundamentals](fundamentals.md), [Shooter](shooter-action.md) (self-damage as mobility).
- **A11 Permissive object rules and unintended-tech ceilings.** Leave harmless emergent exploits and generic object verbs in. Why: players author their own play and mastery has headroom. Seen in: [cRPG](crpg-party.md) (say yes), [Fundamentals](fundamentals.md), [Adventure](adventure-immersive.md).

### Progression and balancing

- **P1 Sources bound the reward.** Drop quality tracks the source's level with a variance window; drop tables are weighted pools with quality as a second roll. Why: one authoring surface, readable power curve. Seen in: [ARPG](arpg-soulslike.md), [Strategy](strategy-4x.md) (tiered growth tables), [Adventure](adventure-immersive.md) (need-aware drops).
- **P2 Cap and saturate every stack.** Resist caps, diminishing returns, interest caps, level caps at the ruleset's breakpoint. Why: prevents immunity or infinity and keeps the balance surface finite. Seen in: [ARPG](arpg-soulslike.md), [Fundamentals](fundamentals.md) (diminishing returns, capped interest), [cRPG](crpg-party.md), [Tactics](tactics-cards.md).
- **P3 Opt-in difficulty paid in reward.** Player-chosen danger dials with explicit deltas, paid in loot or score; difficulty by encounter composition, not stats alone. Why: one game serves several skill levels without hidden rubber-banding. Seen in: [ARPG](arpg-soulslike.md), [cRPG](crpg-party.md) (delta table), [Shooter](shooter-action.md), [Racing](racing-vehicular.md) (difficulty dials), [Fundamentals](fundamentals.md).
- **P4 Catch-up and rubber-band, declared and bounded.** Help the trailing side through earned or stated rules (catch-up XP, gap-keyed rewards, coalition rules, shared team level). Why: keeps losers in the game without erasing skill. Seen in: [JRPG](jrpg.md), [Strategy](strategy-4x.md), [Racing](racing-vehicular.md), [Tactics](tactics-cards.md).
- **P5 Failure costs time or a priced retry, not the run.** Death debt, soft-fail economy, retries priced by investment, cheap restart. Why: risk stays felt, frustration stays bounded. Seen in: [ARPG](arpg-soulslike.md) (death debt), [cRPG](crpg-party.md) (retry priced), [Racing](racing-vehicular.md), [Shooter](shooter-action.md) (cheap retry).
- **P6 Sinks without chores, and a keyed endgame loop.** Spending is the content (crafting, upgrades, bills); after the story an item or timer opens a randomised escalating run. Why: replayability without grind padding. Seen in: [ARPG](arpg-soulslike.md), [Shooter](shooter-action.md) (unmaxable budget), [Racing](racing-vehicular.md) (spread economy, upper sink), [Fundamentals](fundamentals.md).
- **P7 Cost outgrows yield.** Natural plateaus (cost grows faster than output, upkeep tax ladders, super-linear expansion gates, anti-stall pressure). Why: stops snowball runaway and sets the game's tempo. Seen in: [Strategy](strategy-4x.md), [Fundamentals](fundamentals.md), [Tactics](tactics-cards.md) (territory rent).
- **P8 Pacing by gates, banked rest and daily budgets.** Weekly or timed gates, rested XP, a daily energy budget with a clean stop. Why: shapes session length and prevents burnout. Seen in: [ARPG](arpg-soulslike.md), [Fundamentals](fundamentals.md), [Adventure](adventure-immersive.md), [JRPG](jrpg.md) (time-slot economy).
- **P9 Visible, deterministic math.** Show the odds, publish the formula bands, keep variance in small integer bands, make combat testable. Why: players trust and plan around what they can read; designers can simulate. Seen in: [JRPG](jrpg.md), [Strategy](strategy-4x.md) (visible modifier ledgers), [Tactics](tactics-cards.md), [cRPG](crpg-party.md) (show the dice).
- **P10 Metrics-driven pruning and one-number tuning.** Win and pick rates drive nerfs; one knob sets pace. Why: fast correction with few moving parts. Seen in: [Tactics](tactics-cards.md), [Fundamentals](fundamentals.md), [Strategy](strategy-4x.md).
- **P11 Milestone or use-based growth.** Growth tied to bosses, deeds or use rather than raw XP. Why: progression stays legible and tied to what the game is about. Seen in: [JRPG](jrpg.md), [Adventure](adventure-immersive.md) (progression by use), [cRPG](crpg-party.md) (pay XP for the content the game is about).

### Story and quest design

- **S1 Story never blocks the loop.** Skippable, light narrative delivered by place, music and found text. Why: the verb loop is the product. Seen in: [ARPG](arpg-soulslike.md), [Shooter](shooter-action.md) (space is the story), [Fundamentals](fundamentals.md) (frame story).
- **S2 Multiple solutions per obstacle, a guaranteed path per archetype.** Stat checks, stealth, force and persuasion each open a route. Why: build identity pays off outside combat. Seen in: [cRPG](crpg-party.md), [Adventure](adventure-immersive.md), [Narrative](narrative-choice.md).
- **S3 Failure moves the story forward.** Failed checks, missed prompts and lost fights branch instead of dead-ending. Why: failure becomes content. Seen in: [cRPG](crpg-party.md), [Narrative](narrative-choice.md) (failure-forward input), [Strategy](strategy-4x.md), [Racing](racing-vehicular.md) (failure becomes a task).
- **S4 Consequence tracked per group, shown with a delay.** Reputation per faction, chaos meters, omission consequences that surface later. Why: choices feel remembered. Seen in: [cRPG](crpg-party.md), [Adventure](adventure-immersive.md), [ARPG](arpg-soulslike.md) (faction retaliation).
- **S5 Authored spine, relational branches.** Fixed plot, choices change relationships and finale parameters, not the map of scenes. Why: affordable authoring with felt agency. Seen in: [Narrative](narrative-choice.md), [JRPG](jrpg.md) (structural pivot), [cRPG](crpg-party.md) (companion as arc).
- **S6 Condition-tagged content pools.** Lines and quests tagged by game state and drawn from a large pool, with variety rules. Why: the writers target state and the game feels responsive. Seen in: [ARPG](arpg-soulslike.md) (Hades), [Narrative](narrative-choice.md) (weighted bag director), [Strategy](strategy-4x.md) (systemic events).
- **S7 Mechanics introduced when the story needs them; teach, repeat, subvert.** One new idea per stage, then a twist. Why: tutorials disappear into play. Seen in: [Fundamentals](fundamentals.md), [Shooter](shooter-action.md) (introduce, escalate, discard), [JRPG](jrpg.md).
- **S8 A deadline, clock or mystery as the spine.** A visible clock or hidden question gives the loop stakes. Why: urgency organises choices. Seen in: [JRPG](jrpg.md), [Narrative](narrative-choice.md), [Tactics](tactics-cards.md) (doomsday meter), [Strategy](strategy-4x.md) (crisis).
- **S9 Gameplay and story share one verb.** The mechanic carries the metaphor or the plot beat. Why: story is felt, not watched. Seen in: [Adventure](adventure-immersive.md) (colossi kills), [Fundamentals](fundamentals.md) (Celeste), [Tactics](tactics-cards.md) (the stake is a mechanic).
- **S10 Structure is the story.** Medal ladders, festivals, seasons and checklists replace plot. Why: cheap, motivating frame for systems-heavy games. Seen in: [Racing](racing-vehicular.md), [Fundamentals](fundamentals.md), [Strategy](strategy-4x.md) (scenario with a defined arc).

### Enemy and opponent intelligence

- **E1 Parameterised AI table.** One behaviour script, a few integers or weights per enemy. Why: variety at near-zero authoring cost, easy to tune. Seen in: [ARPG](arpg-soulslike.md), [Shooter](shooter-action.md) (personality as data), [Fundamentals](fundamentals.md) (one rule, many target formulas), [cRPG](crpg-party.md) (AI packet as data row).
- **E2 Telegraph plus one answer.** Every threat shows intent and has a named counter. Why: deaths read as fair, mastery is learnable. Seen in: [ARPG](arpg-soulslike.md), [Tactics](tactics-cards.md) (telegraph the intent), [Adventure](adventure-immersive.md), [JRPG](jrpg.md).
- **E3 Same rules as the player.** Enemies obey the player's economy and tools, with personality weights on top. Why: wins feel earned and the system teaches itself. Seen in: [cRPG](crpg-party.md), [Tactics](tactics-cards.md), [JRPG](jrpg.md) (symmetric rules), [Strategy](strategy-4x.md).
- **E4 Rank ladder with modifier packs.** Normal, magic, elite, boss, each one affix or integer apart. Why: huge variety from a small table. Seen in: [ARPG](arpg-soulslike.md), [Shooter](shooter-action.md), [Adventure](adventure-immersive.md).
- **E5 Group response and breaking points.** Morale, retreat, rally, attack-token budgets, leader death shifts the fight. Why: groups read as organisms and fights have a rhythm. Seen in: [ARPG](arpg-soulslike.md), [Shooter](shooter-action.md) (squad slot economy), [Tactics](tactics-cards.md) (engagement cap).
- **E6 Director with pressure windows.** A system schedules intensity from player state (waves, intensity meter, storyteller). Why: pacing adapts without unfair cheating. Seen in: [Strategy](strategy-4x.md), [Fundamentals](fundamentals.md) (L4D director), [ARPG](arpg-soulslike.md) (escalation director), [Racing](racing-vehicular.md) (escalating pursuer).
- **E7 Counter-design against the favourite exploit.** Each kit includes a tool that flushes the camper or the cheese. Why: keeps the strategy space alive. Seen in: [Shooter](shooter-action.md), [cRPG](crpg-party.md), [ARPG](arpg-soulslike.md) (second bar on the enemy).
- **E8 Boss as exam, puzzle or rule-debuff.** A boss re-tests one taught verb or changes the rules rather than being an HP bag. Why: climax checks mastery. Seen in: [Shooter](shooter-action.md), [Fundamentals](fundamentals.md) (Balatro bosses), [Adventure](adventure-immersive.md), [ARPG](arpg-soulslike.md).
- **E9 Opponent as lie, clock or layout.** The antagonist is information, time or a human-built map instead of an AI. Why: some genres need no combat AI. Seen in: [Narrative](narrative-choice.md), [Racing](racing-vehicular.md) (ghosts, clock), [Strategy](strategy-4x.md) (human layouts).
- **E10 Perception without cheating; humanlike limits.** Real senses, limited memory, readable alertness states. Why: stealth and tactics need predictable rules. Seen in: [Adventure](adventure-immersive.md), [Shooter](shooter-action.md), [Strategy](strategy-4x.md) (limits on a full-game AI).
- **E11 Deterministic, learnable patterns.** The enemy repeats patterns the player can memorise. Why: mastery without randomness fatigue. Seen in: [Fundamentals](fundamentals.md) (Pac-Man), [Racing](racing-vehicular.md) (predictable-line AI), [JRPG](jrpg.md) (scripted boss hooks).

### Feel

- **F1 Commitment frames with a readable window.** Actions lock for fixed frames; dodge, parry and heal have tuned commitment. Why: risk is legible, outcomes feel earned. Seen in: [ARPG](arpg-soulslike.md), [Adventure](adventure-immersive.md) (heal commitment), [Shooter](shooter-action.md) (dodge opens offence).
- **F2 Timed refund and skill ladder inside an action.** A timing input returns resource or raises output. Why: turn-based and menu games get a skill axis. Seen in: [ARPG](arpg-soulslike.md) (timed refund), [JRPG](jrpg.md) (active inputs in a turn frame), [Racing](racing-vehicular.md) (drift-to-boost ladder).
- **F3 Show the number before commit.** Hit chance, damage preview, turn order and risk labels visible. Why: planning is the fun; hidden math reads as unfair. Seen in: [Tactics](tactics-cards.md), [JRPG](jrpg.md) (readable turn order), [Strategy](strategy-4x.md), [cRPG](crpg-party.md).
- **F4 Spend the budget where the player looks.** Hit stop, impact audio and animation go to the thing seen thousands of times. Why: the core action must feel good before anything else. Seen in: [ARPG](arpg-soulslike.md), [Adventure](adventure-immersive.md) (hit stop), [Racing](racing-vehicular.md) (destruction budget).
- **F5 Perceived speed over real speed.** Camera, FOV, particles and sound sell speed and power. Why: cheaper than physics and often stronger. Seen in: [Racing](racing-vehicular.md), [Shooter](shooter-action.md), [Fundamentals](fundamentals.md).
- **F6 Readability layers.** Silhouette, palette and status on the object so friend/foe and threat read at a glance. Why: chaotic scenes stay playable. Seen in: [Strategy](strategy-4x.md), [Shooter](shooter-action.md), [Racing](racing-vehicular.md) (colour-coded cues), [ARPG](arpg-soulslike.md).
- **F7 Short loops, instant restart, pickup flow.** Checkpoints and retries set the session rhythm; loot and health keep the player moving. Why: momentum and low-friction retry. Seen in: [Racing](racing-vehicular.md), [ARPG](arpg-soulslike.md), [Tactics](tactics-cards.md) (target session length).
- **F8 Forgiving input and recovery.** Generous collision, coyote-style grace and auto-assist for non-core skill. Why: protects the player's sense of skill. Seen in: [Fundamentals](fundamentals.md), [Racing](racing-vehicular.md), [Adventure](adventure-immersive.md), [Shooter](shooter-action.md) (assists that keep the ceiling).
- **F9 Pause-and-plan tempo.** Time can stop for planning, or spectacle can be skipped. Why: protects readers and planners from execution pressure. Seen in: [Strategy](strategy-4x.md), [cRPG](crpg-party.md) (unlimited planning, fast execution), [Tactics](tactics-cards.md) (plain mode).
- **F10 Tone licenses the system.** Presentation and voice make rules feel natural (or forgivable). Why: coherence beats realism. Seen in: [cRPG](crpg-party.md), [Tactics](tactics-cards.md), [Narrative](narrative-choice.md) (genre rules as threat model).

## Genre map

| Bucket | Guide | Games | Three defining primitives |
| --- | --- | --- | --- |
| Action RPGs, looters, soulslikes | [arpg-soulslike](arpg-soulslike.md) | 20 | Scarce build budget (A2); source-bound drops with capped stacking (P1, P2); telegraph plus counter and commitment frames (E2, F1) |
| Western RPGs, cRPGs, party crawlers | [crpg-party](crpg-party.md) | 20 | Stats as story keys with multiple solutions (S2); visible dice and delta-table difficulty (P3, P9); same-rules AI plus consequence tracking (E3, S4) |
| Japanese RPGs | [jrpg](jrpg.md) | 20 | Weakness-chain and spend-vs-save turn economy (A7, A8); milestone growth with catch-up (P11, P4); relationship and structural-pivot story (S5) |
| Strategy, 4X, RTS | [strategy-4x](strategy-4x.md) | 20 | Cost outgrows yield (P7); counter triangle and delegation (A7, A9); directors and capability-gated AI (E6, E3) |
| Tactics, cards, board-like | [tactics-cards](tactics-cards.md) | 20 | Small fixed action budget (A8); show-the-number and telegraphed intent (F3, E2); deck-as-build with cumulative difficulty ladder (A2, P3) |
| Shooters, mech, character action | [shooter-action](shooter-action.md) | 20 | Resource from violence and dodge-opens-offence (A5, F1); counter-design against exploits and squad token budgets (E7, E5); introduce-escalate-discard levels (S7) |
| Story, choice, narrative games | [narrative-choice](narrative-choice.md) | 20 | Authored spine with relational branches (S5); failure-forward input (S3); opponent as lie, clock or information (E9) |
| Racing and vehicular combat | [racing-vehicular](racing-vehicular.md) | 20 | Skill-charged boost and self-limiting governor (A5, A6); declared bounded rubber-banding (P4); perceived speed and instant restart (F5, F7) |
| Action-adventure, open world, immersive sim, metroidvania | [adventure-immersive](adventure-immersive.md) | 20 | Rule-set chemistry and ability gates (A1, A10); multiple-solution problems with consequence meters (S2, S4); telegraph plus one answer and cheap hit feedback (E2, F4) |
| Arcade, platformer, fighting, online, systems classics | [fundamentals](fundamentals.md) | 20 | Few verbs, deep interactions (A1); capped economy and diminishing returns (P2); deterministic learnable patterns and directors (E11, E6) |

Total: 10 buckets x 20 = 200 games.

## Fun checklist for a new game

Answer yes or no before building. Each "no" points to the primitive that fixes it.

1. Can you describe the core verb in one sentence, with fewer than six inputs? (A1, A4)
2. Does the core action feel good with no progression, art or story? (F4, F1)
3. Do build choices forbid something, so two players end with different characters? (A2)
4. Does each class or character have a verb or resource the others lack? (A3)
5. Does the aggressive action refill the resource the player needs next? (A5)
6. Is there a climactic burst state with a gauge and an end? (A6)
7. Does every enemy type have a named counter in the player's kit? (A7, E2)
8. Does the player ever pick between "spend now" and "save"? (A8)
9. Are all stats and stacks capped or diminishing? (P2)
10. Does each reward source bound its drop quality, with a readable table? (P1)
11. Can the player choose a harder mode that pays more, with explicit deltas? (P3)
12. If the player is losing, is there a declared, bounded way back? (P4)
13. Does failure cost time or a priced retry rather than the whole run? (P5)
14. Is there something to spend on after the story ends, without chores? (P6)
15. Does growth cost more than it yields, so the economy plateaus? (P7)
16. Can the player see odds, formulas and turn order before committing? (P9, F3)
17. Is there a simulation or test that checks the math deterministically? (P9, P10)
18. Can the game be enjoyed with the story skipped entirely? (S1)
19. Does every obstacle have more than one solution, one per build archetype? (S2)
20. Does failing a check, prompt or fight lead somewhere instead of dead-ending? (S3)
21. Are consequences tracked per group or meter, and do some arrive late? (S4)
22. Is there a clock, mystery or deadline giving the loop stakes? (S8)
23. Does each new mechanic arrive when the story or level needs it, then get tested? (S7)
24. Is enemy behaviour a table of parameters over a few shared scripts? (E1)
25. Do enemies use the player's rules, and does the AI avoid cheating senses? (E3, E10)
26. Is there a director or pressure schedule that reacts to player state? (E6)
27. Does at least one boss test a taught verb instead of being an HP bag? (E8)
28. Is every dangerous attack telegraphed with a window long enough to answer? (E2, F1)
29. Can a stranger read friend, foe and threat from silhouette and colour? (F6)
30. Is restart instant, and does a session end naturally within the target length? (F7)

## Evidence quality

Rule of thumb from every guide: the principle (rule shape) is reliable; constants tagged (recall) need re-verification. Nearly every bucket reports that search budgets ran out mid-lane.

- **Strongest sourced:**
  - [Arcade/fundamentals](fundamentals.md): Pac-Man ROM dossier, Celeste published constants, Tetris, Melee, L4D GDC slides.
  - [Shooters](shooter-action.md): Doom and Quake III source, HL2 SDK, F.E.A.R. papers, Halo GDC.
  - [Strategy](strategy-4x.md): Factorio, RimWorld, Stellaris, Anno, Clash of Clans, fan reimplementations.
  - [cRPG](crpg-party.md): Fallout executable analysis, BG2 postmortem, BG3 and Disco Elysium data.
  - [ARPG](arpg-soulslike.md): Jarulf's Diablo guide, Crate's Grim Dawn guides, Monster Hunter damage chain.
- **Medium:**
  - [Tactics/cards](tactics-cards.md): strong on Into the Breach, Slay the Spire and XCOM; weak on Valkyria, FFT and Advance Wars.
  - [Adventure](adventure-immersive.md): strong on Super Metroid, Minecraft, Terraria, Deus Ex; GTA, RDR2 and Stardew rest on recall.
  - [Racing](racing-vehicular.md): developer interviews for Burnout 3, MotorStorm, Trackmania; Carmageddon, F-Zero GX and Ridge Racer Type 4 are thin.
- **Weakest:**
  - [JRPG](jrpg.md): exact data for EarthBound, Pokemon, FFX, FFVII, but FFXII, Xenoblade and Tales of Symphonia rely on Wikipedia and recall.
  - [Narrative](narrative-choice.md): every file records an exhausted search budget; key numbers (dialogue timers, Reigns meter deltas, ending counts) are unrecorded.
- **Cross-bucket gaps:** first-person designer quotes are scarce; patch-bound numbers (LoL, Dota, WoW, Fortnite) are shapes, not constants; enemy-AI internals are the thinnest lens in most buckets.
