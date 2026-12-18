# Story, choice and narrative games - mechanics field guide

> 20 games; deep cards in narrative-choice/; each claim carries its source link or (recall).

Deep-file shorthand used below: [TWD](narrative-choice/the-walking-dead-season-one.md), [Wolf](narrative-choice/the-wolf-among-us.md), [LiS](narrative-choice/life-is-strange.md), [Detroit](narrative-choice/detroit-become-human.md), [Until Dawn](narrative-choice/until-dawn.md), [Heavy Rain](narrative-choice/heavy-rain.md), [KRZ](narrative-choice/kentucky-route-zero.md), [Firewatch](narrative-choice/firewatch.md), [Oxenfree](narrative-choice/oxenfree.md), [80 Days](narrative-choice/80-days.md), [Papers, Please](narrative-choice/papers-please.md), [Reigns](narrative-choice/reigns.md), [Obra Dinn](narrative-choice/return-of-the-obra-dinn.md), [Phoenix Wright](narrative-choice/phoenix-wright-ace-attorney.md), [Steins;Gate](narrative-choice/steins-gate.md), [NITW](narrative-choice/night-in-the-woods.md), [Citizen Sleeper](narrative-choice/citizen-sleeper.md), [Pentiment](narrative-choice/pentiment.md), [Her Story](narrative-choice/her-story.md), [Sorcery!](narrative-choice/sorcery.md). Each deep file holds the underlying source links; the claims below are condensed from them. Almost no game here has a player build or an AI opponent, so "abilities" means what the player's input can express, and "enemy intelligence" means the system that opposes or paces the player.

## Primitives of this bucket

### 1. Abilities and player possibilities

- **Timed answer with a silent default** - dialogue options carry a timer; on expiry the character says nothing and others react to the silence. Silence becomes a real extra option and the timer makes the choice feel like panic, not menu reading. TWD (timer, silence, panic meters), Oxenfree (wait / interrupt / silence at any moment, 2-3 bubbles), Firewatch (stay silent on every discovery), Wolf (same Telltale system). Not for: strategy-minded players who need to read; ship an accessibility off-switch (TWD "Minimal" mode).
- **Walk-and-talk interrupt layer** - conversation runs while the player keeps moving; any line can be waited out, interrupted, or ignored, and each line has authored interrupt and reaction variants. Removes the cutscene/gameplay seam. Oxenfree (no cutscenes by design), Firewatch (barks that grow into restartable conversations, GDC "Do You Copy?"). Cost: extra lines per scene, Oxenfree's ~1,500-page script needed bridging dialogue after playtests lost plot points. Not for: teams that cannot afford the extra lines.
- **Failure-forward input (QTE as branch)** - a missed prompt never ends the run; it selects a different continuation (wounded, escaped, dead). Cage called game overs "a state of failure for the game designer". Heavy Rain, Detroit, Until Dawn, TWD (restart-before-event variant), Wolf. Not for: mastery-driven games; and not for prompts with no dramatic meaning (critics' "press X to shout Jason").
- **Optional-prompt violence** - combat prompts may be skipped, and the skip is logged for later scenes, so brutality is characterization not a skill test. Wolf (QTEs not mandatory), Heavy Rain (deliberately failing a chase gives slapstick instead of a loss). Not for: fights that must gate progress.
- **Input as performance** - input shape mirrors the effort of the action: stick force to get out of bed (Heavy Rain), "Don't Move" hold-still to hide (Until Dawn), tilts and swipes (Detroit). Mundane verbs share the grammar with danger. Not for: precision-poor controllers; Heavy Rain was criticized as cumbersome. Offer a toggle.
- **Characterization-only choice** - line choices change who the protagonist is and how others speak to them, not the plot; one line of text per option. KRZ, Firewatch (fixed ending, variable relationship), Pentiment (background tags), TWD (relational consequences). Not for: games that promise world-changing consequence.
- **Single-device verb set** - one in-world device carries every interaction: radio dial (Oxenfree), phone trigger (Steins;Gate), search box (Her Story), swipe (Reigns), die placement (Citizen Sleeper), Book (Obra Dinn). Small verb set, wide content, nothing to teach. Not for: games needing varied pacing from different inputs.
- **Capped query** - only the first 5 chronological results of any search are viewable, so common words are useless and rare names are keys; the game starts with "murder" pre-typed. Her Story ([BFI, VICE](narrative-choice/her-story.md)). Not for: players with no clue what to search; seed the first term.
- **Pre-rolled pool, player assigns** - roll N d6 up front, show all, player places each die on an action; five skills modify rolls; "push" spends body for a better die. Randomness is visible and the decision is allocation. Citizen Sleeper (Rascal interview). Not for: real-time pacing.
- **Spell-by-word memory test** - spells are three-letter words chosen from a list with decoys, each attempt costing Stamina, so skill is expressed in a text game. Sorcery! ([Wikipedia](narrative-choice/sorcery.md)). Not for: players who cannot reference the words.
- **Un-previewable irreversible choice** - take away the preview/undo for the choices that matter: strict autosave (Until Dawn), a finale that rewind cannot test (LiS), 3-fate batch confirmation (Obra Dinn). Not for: accessibility-first releases without a relaxed mode.

### 2. Progression and balancing

- **Content far over play budget** - hand-author many times more nodes than one run shows (80 Days: ~150 cities, ~450 journeys, one circuit shows ~2 % per Wikipedia; sources disagree on word counts, 500k-750k). Players should quit from overwhelm, not exhaustion of content. Her Story (300-page script cut to 80). Not for: tightly interdependent events (Papers, Please "teeters on a network of dependencies").
- **Two-sided fail meters** - 3-5 meters with a loss at both extremes so no dominant strategy exists; every option helps one pillar and hurts another. Reigns (4 meters), Papers, Please (money vs family needs). Not for: more than ~5 meters.
- **Husbandable resource set** - time + money + luggage + one relationship stat, each plot-justified; Ingold: resources to "husband, cultivate and nurture". 80 Days; Papers, Please (rent, food, heat, medicine); TWD (food as relationship tracker). Not for: a number with no story reason.
- **Rule-stack difficulty** - add one rule per day, never remove; keep a new-rule day free of other interruptions (bulletins were ignored when an NPC spoke first). Papers, Please; Phoenix Wright (one new tool per case: luminol, powder); Sorcery! carryover across four parts. Not for: sandbox.
- **Penalty tokens with a recovery rule** - 5 marks, one lost per wrong present, 0 = loss; Justice for All softened this to a patience bar with +50 % per cleared lock. Phoenix Wright; Papers, Please (citation ladder: warnings, then fines). Not for: games where the player cannot see what they did wrong.
- **Batch-validated deduction** - confirm answers only when a set of N is right together (3, then the last six in pairs; 58 of 60 to finish), so guess-and-check costs more than solving. Obra Dinn (Pope, Aug 2017 devlog). Not for: puzzles whose wrong sets give no hint what to fix.
- **Scarce lead budget** - a fixed number of lead-actions or evenings, so no golden route: Pentiment (days per act), NITW (one hangout per evening; the picked storyline advances, others stall). Needs a recap of what was missed. Not for: players who cannot see what they skipped.
- **Clocks for everything with a future** - segmented bars for progress and for NPC plans; a filled clock "hits harder than a progress bar" (Martin). Citizen Sleeper (clocks also track others' actions). Reigns' war adds ~10 large cards that dominate then expire is the same idea inside a deck. Not for: instant outcomes.
- **Push-for-stress with a hard cap** - spend body or stress to improve a roll; overflow punishes (CS2: glitch die 80 % bad / 20 % best). Citizen Sleeper. Not for: games where stress recovery is cheap.
- **Graded ending by completion** - the final text scales with fates solved or reigns survived, instead of branching the plot. Obra Dinn (insurance payout), Her Story (ending offered after a coverage heuristic, not 100 %), 80 Days (a missed deadline still ends well). Not for: stakes needing a hard fail.
- **Specific-mistake feedback** - failure names the exact error, delayed by seconds. Papers, Please (immediate citations; alpha without them "broken and unfun"); Phoenix Wright. Not for: pure guess games.

### 3. Story and quest design

- **Authored spine, relational branches** - the plot is fixed; choices change how characters see you and which lines play. The cheapest honest consequence, because no unseen scripted events. TWD (Game Developer), Wolf, Firewatch, LiS, Oxenfree. Not for: games advertising world-changing choice (critics found TWD's world unchanged; Oxenfree II choices judged to matter little).
- **No-good-choice dilemma** - two costly options, same outcome shell, different reactions to your stated intent; players judge themselves. TWD (Carley/Doug aimed at 50/50 but skewed; 75 % saved Larry), Until Dawn, Detroit, LiS finale (sacrifice Chloe or Arcadia Bay), Papers, Please (pimp case). Not for: when you cannot deliver differing reactions. Cut branches that read the same (TWD's Mark).
- **Parameterized finale** - finale scene depends on who survives to reach it: Heavy Rain (Ethan/Madison/Norman at the warehouse; Lauren decides whether Scott escapes), Detroit (any of three leads can die), Until Dawn (8 characters, 22 critical choices). Not for: casts whose every subset you cannot write.
- **Episode-end bigger choice and aggregate screen** - episodes of ~2-3 h end on a larger decision plus a stats comparison of five decisions to all players. TWD (five critical decisions, REST API built for it), LiS (five episodes), Wolf (five), KRZ (five acts). Not for: single-sitting games.
- **Visible branch graph** - show the flowchart, grey unseen nodes, allow rewind to a node. Detroit; LiS and TWD rewind. Not for: first-run mystery or when irreversibility is the point.
- **Culprit-first, prove-it case** - reveal the killer early so the puzzle is proof (Phoenix Wright case 1, ordered by importance: first, second, finale). Kentucky-style "no solution" also counts: NITW has puzzles with none. Not for: whodunnit promises.
- **Procedural spine, scripted attributes** - fix story-critical attributes of an encounter, randomize the rest (names, faces, errors); threads of 1-3 encounters, a few longer, one spanning the whole game. Papers, Please (20 endings); 80 Days (randomly authored). Not for: ordered cinematic beats.
- **Loop with memory** - time or reign resets return you to earlier scenes with new knowledge as the resource. Oxenfree (loops, NG+ message to past self), Steins;Gate (failed worldlines feed the True End), LiS (rewind persists items), Reigns (death as a chapter, heir continues). Not for: loops without new content each pass.
- **Generational or episodic payoff** - skip years or episodes so earlier choices come due: Pentiment (1518/1525/1543), KRZ (acts between 2013 and 2020, interludes in the gaps), Reigns (centuries meta-game). Show a recap. Not for: players who cannot recall choices.
- **Unfixable cast** - every NPC has goals the player cannot hands-on solve; "Mae was not a vessel for the player". NITW; KRZ; Firewatch (fixed ending). Cuts reactive branching scope. Not for: power-fantasy heroes.
- **Soft evidence, hard verdict** - commit to an accusation on circumstantial proof and never be told if right. Pentiment; Her Story (player cut). Not for: genres promising a clean solution.
- **Twist budget** - never reveal a twist that cancels the player's characterization (Emily Short on Heavy Rain's Scott Shelby). Also: a hard dilemma is easier to retell than a clever puzzle (Whitta, TWD).

### 4. Enemy and opponent intelligence

- **Weighted-bag director** - each beat remove ineligible cards by state, weight the rest by size, draw one; events add big cards that dominate and expire; "tiny-bag" locks make scripted scenes (duel, dungeon). Reigns (Alliot: a "grammar", state called qualities); 80 Days. Not for: strictly ordered story.
- **The opponent is a lie** - testimony is the HP bar: one pressable statement hides a contradiction with a held exhibit; Psyche-Locks gate hidden topics. Phoenix Wright. Not for: open simulation.
- **The opponent is a rule system** - generator injects 0..n errors per entrant (some none, to keep players alert); errors are always a mismatch between exactly two visible facts. Papers, Please (blanket approval lets a bomber in; blanket denial gets you fired). Not for: hidden-information inference.
- **The opponent is information density** - Obra Dinn (60 people, 10 chapters, 49 flashbacks) tamed by a blank-page Book and chapters; Her Story (search result cap). Not for: games that need pursuit.
- **The opponent is the clock** - investigation windows (Detroit's Connor: more clues in the time, better odds), day budgets (Pentiment), dialogue timers (TWD), deadlines (80 Days). Not for: players who dislike clocks.
- **Opponent is the other survivors / player reputation** - TWD antagonists are survivors; Wolf's interrogation is the combat (each line gets truth or burns the lead, recall). Not for: single-NPC games.
- **Readable tells** - duels have an observable tell and weakness; Swindlestones uses bluff and tells (Sorcery!, recall for detail); Phoenix Wright's Perceive and Mood Matrix extend this. Not for: low variety.
- **Genre rules as threat model** - the slasher or noir genre pre-teaches who is in danger and fixes tone: Until Dawn (slasher), Wolf (noir rescued a too-comedic draft). Not for: audiences without genre literacy.
- **Human-in-the-loop fear director** - galvanic skin response tests tuned scare pacing (Until Dawn); clip intensity drives music and flicker (Her Story). Use observation notes if no equipment.
- **Environmental opposition** - fire, weather and an unseen watcher (Firewatch); hunters as a clock plus a place to avoid (Citizen Sleeper); chase pressure replaced by prompt timers (Heavy Rain). Not for: games needing active enemies.

### 5. Feel

- **Voice-only partner** - one NPC the player only hears; no animation cost, high intimacy; actors recorded separately and not meeting in production (Cissy Jones, Rich Sommer). Firewatch. Not for: NPCs who must show action.
- **Choice toast** - a small notification that a decision was remembered (TWD, LiS, Oxenfree's thought-bubble icon), with a hide option. Log every toast so each has a payoff. Not for: games with no payoff for it.
- **Diegetic UI** - choices live in the world: phone (Steins;Gate), 1990s database (Her Story), annotated physical map and walkie-talkie (Firewatch), cards (Reigns, known gesture, no tutorial), card map of cities (80 Days). Not for: games needing enumerable on-screen options.
- **Style as cost control** - manuscript art and per-speaker fonts (Pentiment, 13 people), 1-bit art (Obra Dinn, but it fights recognition: Pope raised resolution to 960x540), voice-only (Firewatch), painted 2D with 3D actors (Oxenfree). Not for: brands needing voiced performance. Check the style against gameplay readability.
- **Touchables and failable minigames** - things to touch for fun (a yarn ball) and minigames Mae can fail ("Mae doesn't know what she's doing either"). NITW. Not for: minigames that gate progress.
- **Desk and hand feel** - drag-and-drop desk shuffling "makes me feel like I'm working" while stamping stays on button press (Papers, Please); physical dice and clocks (Citizen Sleeper). Not for: games where speed of resolution is key.
- **Theatrical staging** - each scene as a stage (light, framing, entrances); map layer as travel verb (KRZ); also Until Dawn's static early-RE camera for composed frames. Not for: games needing a free camera.
- **Performance capture as content** - Detroit (324 days of capture, 513 roles) and Her Story (one actor, tics carry the mystery). Not for: low-budget teams without actors.
- **Music for thinking** - quiet or non-intrusive music in deduction scenes (Phoenix Wright), no music during Papers, Please daytime play; cassette and radio diegetic score (Oxenfree). Not for: horror pacing.
- **Fast idea lane** - allow same-day tiny moments outside the plan (a scene built in about seven hours in NITW). Needs a tone pass at the end.

## How to start a new game in this genre

Build order, with starting numbers (sources: deep files; start values that are not sourced are marked as defaults to tune):

1. **Decide the consequence contract first**: authored spine plus relational branches ([TWD](narrative-choice/the-walking-dead-season-one.md)); never advertise more than you deliver.
2. **One single-device verb set**: swipe, phone, search, die, dial, or choice line; pick one.
3. **Dialogue prompt**: 2-3 options, silence counts as an option, a default on timeout (Oxenfree, TWD). Start from the shortest timer you can accessibility-toggle; the sources give no value.
4. **Perception ledger**: one flag per NPC for how they see the protagonist, read in barks (TWD, Wolf).
5. **Fail-forward**: no game over; every failure picks a different continuation ([Heavy Rain](narrative-choice/heavy-rain.md)).
6. **Scarcity layer**: one scarce number (time, days, money; 3-5 meters if Reigns-like, two-sided) with 1 rule added per day ([Papers, Please](narrative-choice/papers-please.md), [Reigns](narrative-choice/reigns.md)).
7. **Episode shape**: 5 episodes of ~2-2.5 h, each ending on a bigger choice with an aggregate-choice screen of 5 decisions (TWD, LiS).
8. **Write more than is shown**: aim for a script several times what one run reveals (80 Days ~2 % per circuit; Her Story 300 pages cut to 80); cap branches to fit your team.
9. **Choice toast with a hide option**, and a log so each toast has a payoff ([Oxenfree](narrative-choice/oxenfree.md)).
10. **Deduction/proof cores** (if a mystery): two-fact mismatches, 5 penalty tokens, batch confirmation of 3 ([Phoenix Wright](narrative-choice/phoenix-wright-ace-attorney.md), [Obra Dinn](narrative-choice/return-of-the-obra-dinn.md)).
11. **Writer-owned dialogue tool** (ink, Yarn or Twine-like) so writers ship without engineers ([80 Days](narrative-choice/80-days.md), [NITW](narrative-choice/night-in-the-woods.md)).
12. **Playtest for missed plot points and ignored rules**, then add bridging lines or dedicated tutorial days (Oxenfree, Papers, Please).

## Game index

- [The Walking Dead: Season One](narrative-choice/the-walking-dead-season-one.md) - authored spine; choices change relationships, and a no-good-choice dilemma plus timed silence does the emotional work.
- [The Wolf Among Us](narrative-choice/the-wolf-among-us.md) - optional QTEs and a perception ledger; a noir genre frame rescued a too-comedic draft.
- [Life is Strange](narrative-choice/life-is-strange.md) - rewind with persistence turns retries into puzzles, saving the un-previewable sacrifice for the finale.
- [Detroit: Become Human](narrative-choice/detroit-become-human.md) - visible flowchart and braided protagonists who can die, at AAA cost.
- [Until Dawn](narrative-choice/until-dawn.md) - strict autosave plus hold-still input makes the slasher's rules a mechanic.
- [Heavy Rain](narrative-choice/heavy-rain.md) - failure-forward scenes and a finale parameterized by who survives.
- [Kentucky Route Zero](narrative-choice/kentucky-route-zero.md) - characterization-only choice and theatrical staging, shipped as acts with interludes.
- [Firewatch](narrative-choice/firewatch.md) - a voice-only partner and interruptible dialogue with a fixed plot and variable relationship.
- [Oxenfree](narrative-choice/oxenfree.md) - walk-and-talk conversation with wait, interrupt or silence at any moment.
- [80 Days](narrative-choice/80-days.md) - randomly authored: write far more than any run shows.
- [Papers, Please](narrative-choice/papers-please.md) - a two-fact mismatch loop where the only economy is conscience versus rent.
- [Reigns](narrative-choice/reigns.md) - a weighted bag of cards and two-sided meters; death is a chapter.
- [Return of the Obra Dinn](narrative-choice/return-of-the-obra-dinn.md) - batch-validated deduction confirms fates in sets of three.
- [Phoenix Wright: Ace Attorney](narrative-choice/phoenix-wright-ace-attorney.md) - testimony as boss: press statements and present the contradicting exhibit.
- [Steins;Gate](narrative-choice/steins-gate.md) - the phone trigger makes ignoring a call a branch; loops make failure the resource.
- [Night in the Woods](narrative-choice/night-in-the-woods.md) - an unfixable cast and a hangout ledger where scarce evenings are the choice.
- [Citizen Sleeper](narrative-choice/citizen-sleeper.md) - pre-rolled dice and clocks make allocation the whole game.
- [Pentiment](narrative-choice/pentiment.md) - backgrounds as build, a day budget per act, and consequences across 25 years.
- [Her Story](narrative-choice/her-story.md) - a capped search query makes the player's own index the progression.
- [Sorcery! (inkle)](narrative-choice/sorcery.md) - spells as word memory tests and a build that persists across four parts.

## Anti-patterns

1. **A twist that cancels the player's characterization.** Heavy Rain's reveal that Scott is the killer "negated" the choices that defined him ([Heavy Rain](narrative-choice/heavy-rain.md), Emily Short).
2. **QTEs in non-dramatic moments.** Prompts that pull attention off the animation and produce no visible effect ("press X to shout Jason") are the lasting "Press X to not die" critique ([Heavy Rain](narrative-choice/heavy-rain.md), [Detroit](narrative-choice/detroit-become-human.md)).
3. **Promising a changing world and shipping a relational one.** TWD's critics found the world unchanged, and forced deaths thinned the cast; Oxenfree II's choices were judged to have little effect on the core story ([TWD](narrative-choice/the-walking-dead-season-one.md), [Oxenfree](narrative-choice/oxenfree.md)).
4. **Exposition as payoff.** TWD's finale was criticized as mostly exposition and Detroit's Markus arc and heavy-handed allegory as weak ([TWD](narrative-choice/the-walking-dead-season-one.md), [Detroit](narrative-choice/detroit-become-human.md)).
5. **Letting players miss plot in a nonlinear script.** Oxenfree's playtests lost plot points until the team wrote bridging dialogue and rewrote scenes ([Oxenfree](narrative-choice/oxenfree.md)).
6. **Concept jumps and ignored rules.** Papers, Please day 3 "missing papers" jump was too big, and new rules were ignored on days when an NPC spoke first ([Papers, Please](narrative-choice/papers-please.md)).
7. **Exploitable immediate feedback and unread hints.** Pope confirmed fates only in sets of three because per-answer confirmation can be brute-forced; at PAX nobody read the hints ([Obra Dinn](narrative-choice/return-of-the-obra-dinn.md)).
8. **A style that fights readability.** 1-bit art made faces "samey", forcing portraits, clothing, tattoos and a higher resolution ([Obra Dinn](narrative-choice/return-of-the-obra-dinn.md)); 12 tiny fonts made Papers, Please hard to localize.
9. **Wrong-answer punishment without guidance.** Eurogamer found Phoenix Wright's court "maddening" when only one exhibit was accepted and the meter did not refill ([Phoenix Wright](narrative-choice/phoenix-wright-ace-attorney.md)).
10. **Reworking content late.** Telltale reworked 60-90 % of content after executive review (studio-wide); Wolf's draft was judged too comedic and unshippable after over a year, and episode 4 was the weakest ([Wolf](narrative-choice/the-wolf-among-us.md)). TWD's rewind-save system was the worst bug of the project ([TWD](narrative-choice/the-walking-dead-season-one.md)).
11. **Repeated or mistimed lines and cut exploration.** Firewatch's repeated lines broke immersion, and gear-gated optional exploration was cut because dialogue would change out of order ([Firewatch](narrative-choice/firewatch.md)).
12. **Binary or repetitive cards, and crunch.** Reigns' reviewers found binary choices limited and repetitive ([Reigns](narrative-choice/reigns.md)); NITW's team spoke against crunch ("people are going to die") ([NITW](narrative-choice/night-in-the-woods.md)). Reduce scope instead.

## Evidence quality

Every file records that its web-search budget ran out mid-lane, so several rest largely on Wikipedia.

- **Well sourced (primary designer material)**: [Papers, Please](narrative-choice/papers-please.md) (Pope's TIGSource devlog), [Return of the Obra Dinn](narrative-choice/return-of-the-obra-dinn.md) (devlog), [Reigns](narrative-choice/reigns.md) (Alliot's Game Developer deep dive, though meter numbers are unpublished), [The Walking Dead: Season One](narrative-choice/the-walking-dead-season-one.md) (postmortem and designer interviews), [80 Days](narrative-choice/80-days.md) (Ingold, Pocket Gamer; word counts conflict).
- **Mixed / interview plus Wikipedia**: [Her Story](narrative-choice/her-story.md) (VICE, BFI), [Citizen Sleeper](narrative-choice/citizen-sleeper.md) (Rascal; pool tiers are recall), [Oxenfree](narrative-choice/oxenfree.md) (MCV; the GDC page was an abstract), [Night in the Woods](narrative-choice/night-in-the-woods.md) (Game Developer; GDC talk unreadable), [Firewatch](narrative-choice/firewatch.md) (GDC abstract only), [Phoenix Wright](narrative-choice/phoenix-wright-ace-attorney.md) (Takumi via Wikipedia), [Heavy Rain](narrative-choice/heavy-rain.md) (BFI, Short).
- **Weakest (mostly Wikipedia and (recall))**: [Steins;Gate](narrative-choice/steins-gate.md) (self-labeled first pass, high share of recall), [Kentucky Route Zero](narrative-choice/kentucky-route-zero.md) (3 pages read, thinnest), [Life is Strange](narrative-choice/life-is-strange.md) (THIN, no developer interview), [The Wolf Among Us](narrative-choice/the-wolf-among-us.md) (THIN, mostly Wikipedia), [Until Dawn](narrative-choice/until-dawn.md) (THIN), [Sorcery!](narrative-choice/sorcery.md) (no inkle talk reached), [Pentiment](narrative-choice/pentiment.md) (interviews returned 403; skills and reputation are recall), [Detroit: Become Human](narrative-choice/detroit-become-human.md) (MODERATE-THIN).
- **Gaps across the bucket**: dialogue timer lengths, rewind window, per-choice meter deltas (Reigns), pool tiers (Citizen Sleeper), days per act (Pentiment), and ending counts for several games are not recorded in any source read. Treat the starter numbers above as design defaults, not measured constants.
