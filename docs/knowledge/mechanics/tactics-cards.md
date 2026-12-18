# Tactics, card and board-like games - mechanics field guide

> 20 games; deep cards in tactics-cards/; each claim carries its source link or (recall).
> Claims point to the deep file that holds the original citations (reference-style links at the bottom). Numbers marked (recall) were not confirmed from a readable page. The deep files were written 2026-12-18.

## Primitives of this bucket

### 1. Abilities and player possibilities

- **Small fixed action budget.** Each unit gets 2 actions and attacking ends the turn ([XCOM EU][xeu]); or three slots move / weapon / technique ([Mario+Rabbids][mrk]); or the player spends a few command points to activate any unit, each unit then limited by its own AP gauge ([Valkyria][vc]); or two cards per round, top half of one and bottom half of the other ([Gloomhaven][gh]). Why: a hard, readable budget turns every turn into position versus damage and makes the choice of what NOT to do the skill. Not for: games that want many micro-actions per turn, or every unit acting every turn (CP pools starve units by design).
- **Reaction on the enemy turn.** Overwatch in XCOM ([XCOM EU][xeu], [XCOM 2][x2]); unspent AP carries over so a soldier who spots an enemy can interrupt it ([JA2][ja2]); Hero Sight shoots outside Mario's turn, 80% damage, cooldown 2-3 turns ([Mario+Rabbids][mrk]); a default reaction set per soldier in the plan ([Frozen Synapse][fs]). Why: makes waiting a real action and gives the defender agency during the opponent's phase. Not for: card games where the point is no interrupt ([Hearthstone][hs]), or very short sessions.
- **Class layers with cheap respec.** 20 jobs, innate skill + secondary skill set + Reaction/Support/Movement slots bought with JP ([FFT][fft]); free class switch with the right Seal, skills level by use and carry across ([Tactics Ogre][to]); class change from level 5 without reset ([FE3H][fe3h]); transmigration to level 1 keeping most skills ([Disgaea][dis]); four classes, perk pick of two per rank ([XCOM EU][xeu]). Why: a small data set yields hundreds of builds and experimentation is free. Not for: games where every unit needs a unique identity; the big layered form needs heavy UI explanation (FFT).
- **Cover as a few readable states.** Low -20% / high -40% hit chance, flanks cancel it, no cover gives +50% crit ([XCOM EU][xeu]); binary partial 50% / full 100% block plus a high-ground bonus ([Mario+Rabbids][mrk]); hard cover blocks, soft cover (foliage) reduces spotting and confounds aim ([Valkyria][vc]); walls and cover in a top-down plan view ([Frozen Synapse][fs]). Why: one icon per tile teaches positioning without a manual, and flank rules force movement. Not for: real-time play where tile adjacency is invisible.
- **Facing, height and weight stack.** Side hits land more than front, rear almost always hits, high ground boosts accuracy, equipment weight sets Move and Wait ([Tactics Ogre][to]); height and zodiac modify hit (recall) in [FFT][fft]; higher ground gives a damage bonus ([Mario+Rabbids][mrk]). Why: three cheap positional rules, each with a visible cause, produce depth. Not for: boards without height or rotation; needs on-screen previews.
- **Movement is the attack.** Almost all verbs are displacement: push, pull, shield, and a pushed Vek can hit your own city ([Into the Breach][itb]); Dash into an enemy for 20 damage, Team Jump onto an ally to extend reach ([Mario+Rabbids][mrk]); throw units, throw enemies into the base panel to recruit them ([Disgaea][dis]). Why: positioning and offense merge, and the board becomes a toy with emergent setups. Not for: games where movement must stay cheap and predictable; needs path previews.
- **Rock-paper-scissors matrix with opt-in counters.** A base damage table attacker x defender with "-" for impossible matchups, terrain stars subtracted, across 18+ unit types ([Advance Wars 2][aw2]); foot beats anti-tank beats tanks beats infantry frontally ([Valkyria][vc]); Breaker skills make the weapon triangle work only when the matching weapon is equipped ([FE3H][fe3h]); area magic is vulnerable to snipers ([Tactics Ogre][to]). Why: composition matters and specialists beat generalists. Not for: small rosters (tune numbers instead), and soften any hard lock.
- **Deck is the build and the clock.** Draft 3 cards after each win or skip, pool of about 75 per character ([Slay the Spire][sts]); 30-card decks, mana +1 per turn to 10, hand cap 10 ([Hearthstone][hs]); 40/60-card decks, one land per turn, four-copy cap ([MTG Arena][mtga]); card hand with rests that burn one card, exhaustion at no cards ([Gloomhaven][gh]). Why: choosing what to add or leave out is the progression, and a finite deck turns session length into a visible resource. Not for: onboarding-first or one-session games (Gloomhaven).
- **Rules layer plus content override.** Golden Rule: card text beats the base rules, resolved by stack and priority ([MTG Arena][mtga]); simple keyword cards that combine, "depth to complexity" ([Hearthstone][hs]); Geo Panels bend every tile of a colour at once ([Disgaea][dis]). Why: new content bends a stable core instead of adding rules. Not for: teams without a rules engine and test coverage.
- **Capture-to-reserve and promotion.** A captured shogi piece goes to hand and drops on any legal square; pieces promote in the last three ranks; tree complexity 10^226 versus 10^123 for chess ([Shogi and Xiangqi][chess]); persuade or throw to recruit enemies ([Tactics Ogre][to], [Disgaea][dis]). Why: material never leaves the game, so fights keep paying out. Not for: short readable boards or tight AI budgets.

### 2. Progression and balancing

- **Bent displayed odds.** The shown hit percent differs from the true one: an "85%" is often near 95%, easier tiers tilt silently ([XCOM EU][xeu], [XCOM 2][x2]); 2RN averages two rolls so 80 becomes 92.2, 20 becomes 8.2, 50 stays 50.5 ([FE3H][fe3h]); no hit chance shown at all by design in JA3 ([JA2][ja2], secondhand). Why: players perceive probability emotionally, and shaving the lows also shaves the highs (Solomon). Not for: PvP or anything promising fairness; disclose it if used.
- **Variance-narrowing draws.** Pick the better of two candidate opening hands, never a 0 or 7 lander over 3-4: 3-land hands rise from 0.323 to 0.475, mean lands unchanged ([MTG Arena][mtga]); a visible modifier deck instead of dice, upgraded with perks ([Gloomhaven][gh]); room-type odds that reset for the type just hit ([Slay the Spire][sts]). Why: kills non-games without changing the optimum. Not for: roguelikes where extremes are the fun; hidden use cost trust in MTG Arena.
- **Cumulative difficulty ladder.** 20 stacked ascensions: small taxes (-10% HP at A6, -1 potion slot A11, +10% shop prices A16), then behaviour changes, capstone double boss at A20 ([Slay the Spire][sts]); Maddening added after critics found Hard too easy: stronger stats, more enemies, reinforcements that act the spawn turn, no battle saves ([FE3H][fe3h]); stat tiers with engagement caps ([XCOM 2][x2]); +20% enemy HP, +3% crit on Stygian ([Darkest Dungeon][dd]). Why: veterans self-tune with no new content. Not for: taxes that are only tedious, or casual-first products.
- **Failure insurance.** Divine Pulse: 3 starting charges, up to 13 (10 on hardest), auto-used to avert game over ([FE3H][fe3h]); Chariot Tarot rewinds up to 50 turns with partly re-rolled enemy behaviour ([Tactics Ogre][to]); Death's Door, two hits with a base 67% death-blow resist capped at 87% ([Darkest Dungeon][dd]); a one-in-N rescue when a soldier would die ([Valkyria][vc]); one pilot time-travels past a lost battle ([Into the Breach][itb]). Why: cuts permadeath frustration but keeps its weight. Not for: roguelikes, and rewind with a seeded re-roll is exploitable.
- **Level cap and catch-up.** Shared Team Level caps every unit while skills still level by use ([Tactics Ogre][to]); class-based levelling so players spread experience over the roster ([Valkyria][vc]); new units start low and trail veterans, patched by Mana-based creation and transmigration ([Disgaea][dis]); curve complaints where random encounters scale with party level ([FFT][fft]). Why: keeps authored difficulty valid while grinding stays rewarding. Not for: games whose main reward is raw level.
- **Global doomsday meter.** 16 countries, panic 1-5, game over at 8 departures, +2 per unstopped abduction ([XCOM EU][xeu]); 12-block Avatar bar with 1-3 block sabotage missions and a final countdown only at full ([XCOM 2][x2]); a 7-point Power Grid never scaled up ([Into the Breach][itb]); supplies and morale for a caravan ([Banner Saga][bs]). Why: a visible, partly reversible clock forces triage and mission choice. Not for: games with no strategic time axis.
- **Territory pays rent.** Properties give income, spend it on units ([Advance Wars 2][aw2]); mines give daily money only while you hold the town and its miners, militia hold sectors ([JA2][ja2]); country funding falls as nations leave ([XCOM EU][xeu]). Why: converts map control to tempo and creates a defensive obligation. Not for: puzzle fights with no persistent map.
- **Pity and duplicate protection.** Legendary within 40 packs, Epic within 10, no duplicate Legendary until the set is complete ([Hearthstone][hs]); fifth copy feeds a Vault meter that pays Wildcards, any-card-of-rarity crafting ([MTG Arena][mtga]). Why: caps bad luck and no pull feels wasted. Not for: single-player loot that can be authored, or where scarcity is the product.
- **Metrics-pruned content and fast correction.** Win and pick rates over millions of runs, rarely-picked and winning-deck outliers cut ([Slay the Spire][sts]); small numeric nerfs (+1 cost, -1 health) with full dust refund, restore via Hall of Fame, rotation window ([Hearthstone][hs]); balance values moved into XML so modders retune ([JA2][ja2]). Why: finds dead and dominant content cheaply. Not for: pre-launch with no data. Needs telemetry plus a refund path.
- **Grade without gating.** Rank per map on speed / power / technique ([Advance Wars 2][aw2]); turns and survivors grading ([Mario+Rabbids][mrk]); handicapped War Room and Hard Campaign ([Advance Wars 2][aw2]); turn-count rank (recall) in [Valkyria][vc]. Why: experts get a line to chase while novices are never blocked. Not for: story-first games.

### 3. Story and quest design

- **The stake is a mechanic.** Power Grid is the plot ([Into the Breach][itb]); you steer each soldier yourself so a death is your act ([Valkyria][vc]); afflictions and barks carry the horror ([Darkest Dungeon][dd]); caravan upkeep is the saga ([Banner Saga][bs]). Why: theme lands through verbs, with no text budget. Not for: games that need authored scenes to sell a premise.
- **One commitment, one fork, replay the fork.** Pick a house for the route, plus a mid-game fork, four endings ([FE3H][fe3h]); branches in the first three chapters, up to eight endings, alignment decides which uniques join, Warren Report to revisit forks ([Tactics Ogre][to]); choices carry into game 2 ([Banner Saga][bs]). Why: big consequences with a bounded content cost. Not for: tiny content budgets, since each route needs its own scenes.
- **Irreversible choices.** No reloads, no looting, losses stay ([Banner Saga][bs]); Ironman overwrites on every action ([XCOM 2][x2]); Classic permadeath ([FE3H][fe3h]). Why: weight. Not for: when players lack the information to choose, pair with failure insurance.
- **Relationship ladder that pays in combat.** Support ranks C 101 up to S 1001 points scale linked attacks (+0 to +5 attack, +15 hit/avoid) and ease recruitment ([FE3H][fe3h]); Bond pairs unlock abilities, the survivor may berserk or panic ([XCOM 2][x2]); mercs who like each other perform better, who dislike may quit ([JA2][ja2]). Why: social play has numeric stakes, so loss hurts. Not for: rosters with heavy rotation or solo play.
- **Triage ledger as narrative.** Which country to save, which island to defend for higher reward, which sabotage to run ([XCOM EU][xeu], [XCOM 2][x2], [Into the Breach][itb]). Why: irreversible spreadsheet choices read as a story. Not for: games where players may never skip content.
- **Systemic character history.** Quirks (5+5 cap, 25% lock chance per mission) and afflictions repeat for each hero ([Darkest Dungeon][dd]); named, voiced, dressed soldiers and permadeath ([XCOM EU][xeu], [XCOM 2][x2]); mercs speak through hire-time bios and combat barks ([JA2][ja2]). Why: players write the story and attach to losses. Not for: cases where the roster is disposable.
- **Hub with a spend sink.** Monastery calendar with limited activity points then a battle on the last weekend ([FE3H][fe3h]); Dark Assembly with bribes and force ([Disgaea][dis]); hamlet upgrades via heirlooms ([Darkest Dungeon][dd]); strategic map with a laptop shop ([JA2][ja2]). Why: turns downtime into prioritisation. Not for: short sessions.
- **Time-limited objectives.** Turn limits push offence; play-testers found the forgiving version too simple ([XCOM 2][x2]); time limits inspired by Pikmin ([FE3H][fe3h]); reach-goal within a turn limit ([Mario+Rabbids][mrk]); survive N days or destroy a cannon ([Advance Wars 2][aw2]). Why: kills overwatch-creeping. Not for: learning-phase levels.
- **Tone licenses the system.** A demon senate you can bribe and 9999 stats read as lore ([Disgaea][dis]); Mario versus Rabbids humour seeded the mechanics ([Mario+Rabbids][mrk]); a two-protagonist social-class spine ([FFT][fft]). Why: excess or friction reads as intended. Not for: tonally serious games that cannot afford jokes.

### 4. Enemy and opponent intelligence

- **Telegraph the intent.** Every Vek's target and damage is shown ([Into the Breach][itb]); exact numbers rejected icon ranges in playtests ([Slay the Spire][sts]); enemy cards revealed in initiative order ([Gloomhaven][gh]); scripted start/end-of-round skills ([Darkest Dungeon][dd]); deterministic plan preview ([Frozen Synapse][fs]). Why: loss becomes the player's fault and combat a puzzle. Not for: ambush or horror tension.
- **Utility-scored tile AI with per-species bias.** Score each reachable tile (flank, proximity, cover, visibility), then abilities, weighted random toward top; melee ignores cover, Sectopod ignores cover for damage, Ethereals stay back ([XCOM EU][xeu], [XCOM 2][x2] by recall inheritance); lowest-HP targeting in the original ([Disgaea][dis]). Why: distinct personalities from one system. Not for: puzzle games needing deterministic telegraphs.
- **Weighted moves with anti-repeat guards.** Jaw Worm: first move fixed, then 59/41 and per-state tables; Gremlin Nob never Bull Rush three times ([Slay the Spire][sts]); each monster draws from its own ability deck ([Gloomhaven][gh], recall on structure). Why: unpredictability without unfairness. Pair with intent display.
- **Pod activation and detection radius.** Groups sleep until seen, then get a free move ([XCOM EU][xeu]); patrol ranges define safe tiles and a concealed opening ([XCOM 2][x2]); real-time exploration, turns start when a side spots ([JA2][ja2]). Why: bounded, legible encounters and a planned first strike. Not for: games where symmetry between player and AI matters.
- **Engagement cap.** Max enemies engaged: 4 / 6 / 6 / unlimited by tier ([XCOM 2][x2]); 5 on Easy/Normal ([XCOM EU][xeu]); a single added enemy can make a fight impossible ([Into the Breach][itb]). Why: difficulty by quantity is cheaper than smarter AI and stays readable. Not for: horde designs.
- **Same rules for both sides.** Enemies use the player's Wait/height/facing rules ([Tactics Ogre][to]); strength, armour, willpower ([Banner Saga][bs]); same CO powers and fog ([Advance Wars 2][aw2]). Why: players trust losses. Not for: puzzle or boss encounters that need designed asymmetry.
- **Difficulty by AI behaviour, not only stats.** Maddening bosses move, reinforcements act the spawn turn, more combat arts ([FE3H][fe3h]); Ascension changes movesets, not just damage ([Slay the Spire][sts]); most others scale stats and handicaps ([Disgaea][dis], [Advance Wars 2][aw2], [XCOM 2][x2]). Why: new plans, not just bigger numbers. Not for: AI budgets that cannot test new behaviours.
- **Persistent or objective-bearing adversary.** Chosen return after defeat and attack the base ([XCOM 2][x2]); Fanatic's 70 HP Pyre and Collector summons as separate targets ([Darkest Dungeon][dd]); skill-punisher elite whose Enrage keys off Skills ([Slay the Spire][sts]). Why: bosses ask a question about the build. Not for: too many gates in a row.
- **Authored maps beat generators.** About 100 hand-made maps, no immovable enemies, no trap nooks ([Into the Breach][itb]); about 80 hand-built maps with random alien placement ([XCOM EU][xeu]); hand-built plots with sized parcels ([XCOM 2][x2]). Why: fairness is a layout property. Not for: endless-content products.
- **Prediction duel.** Simultaneous plans resolve together over about 5 s; the skill is reading a human ([Frozen Synapse][fs]); no reaction windows during the opponent's turn ([Hearthstone][hs]); response windows only when a reply is legal ([MTG Arena][mtga]). Why: removes waiting and pure interrupt guessing. Not for: tactics games where overwatch is the point.

### 5. Feel

- **Show the number before commit.** Cover icons and hit chance ([XCOM EU][xeu]); animated weapon tooltips judged the most important UI decision ([Into the Breach][itb]); exact intent damage ([Slay the Spire][sts]); HP 1-10, terrain stars, range overlays ([Advance Wars 2][aw2]). Why: a tester read three sentences and still did not understand a weapon. Not for: games hiding information on purpose.
- **Clarity over cool.** Sight-lines from every unit were removed as unreadable ([XCOM EU][xeu]); cut unreadable weapons ([Into the Breach][itb]); colour-coded top-down view was the turning point ([Frozen Synapse][fs]); two-ability cap ([Banner Saga][bs]). Why: legibility is the product. Not for: games whose novelty is rule density.
- **Plain mode and skippable spectacle.** 2D mode drops 35 capture animations ([Battle Chess][bc]); battle cutscenes removed for speed ([Disgaea][dis]); Item World "can get tedious" with no skip (negative) ([Disgaea][dis]); zoom action mode slows turns ([Valkyria][vc]). Why: repeat and serious players opt out. Not skippable.
- **Spectacle skin over proven rules.** 6x6 pairs minus king versus king yields 35 clips ([Battle Chess][bc]); CO cut-ins ([Advance Wars 2][aw2]); chain gauge and giant numbers ([Disgaea][dis]); heavy attacks worth schedule ([Tactics Ogre][to]). Why: approachable and shareable. Not for: games whose rules are the novelty, since novelty fades.
- **Target session length.** Average battle about 20 minutes, never over 50 ([XCOM EU][xeu]); 8x8 board, three units, short turn limit ([Into the Breach][itb]); about 10 minutes (recall) in [Hearthstone][hs]; slow long battles criticised ([Tactics Ogre][to]). Why: a measured target protects pacing. Not for: long campaigns that earn their length.
- **Style over fidelity.** Hand-painted CANVAS engine ([Valkyria][vc]); Eyvind Earle-inspired 2D ([Banner Saga][bs]); sprite diorama at 60 fps ([FFT][fft]); card-table tavern feel ([Hearthstone][hs]). Why: cheaper, ages better, distinct. Not for: photoreal brand needs.
- **Dread meters and near-death drama.** Stress 0-200, test at 100, 25% Virtue else Affliction, banner and pause ([Darkest Dungeon][dd]); Death's Door ([Darkest Dungeon][dd]); Brave rescue ([Valkyria][vc]); bark before each involuntary act ([Darkest Dungeon][dd]). Why: tension spikes feel fair. Not for: competitive modes.
- **Layered onboarding.** Easy outer layer, tactical onion underneath ([Mario+Rabbids][mrk]); optional 90-minute tutorial peeling systems ([XCOM EU][xeu]); beginner voiced intro and 24-puzzle rating ([Battle Chess][bc]). Why: reach novices without capping depth. Not for: expert-only niches.
- **Speed with fewer prompts.** Real-time exploration into turns ([JA2][ja2]); timers and no-react turns ([Hearthstone][hs]); response windows opened only if useful ([MTG Arena][mtga]); fast restart after death ([Slay the Spire][sts], recall). Why: no dead time. Not for: bluff-heavy games.

## How to start a new game in this genre

Build order (each step reuses the previous; numbers are starting points, not laws):

1. **Pick the board and session target.** 8x8 to 16x16 grid, three to six units, a battle of about 20 minutes with a hard ceiling of 50 ([XCOM EU][xeu], [Into the Breach][itb]). Build 8 authored maps first, no generator.
2. **Fix the action budget.** 2 actions per unit, attack ends turn (or move / weapon / technique with 2-3 turn cooldowns) ([XCOM EU][xeu], [Mario+Rabbids][mrk]).
3. **Add cover with 2 states.** Low -20%, high -40% (or 50% / 100% binary), flank cancels, uncovered +50% crit ([XCOM EU][xeu], [Mario+Rabbids][mrk]).
4. **Add the stake.** One small global meter that never scales: 7 points ([Into the Breach][itb]), or a 12-block bar with 1-3 block missions ([XCOM 2][x2]).
5. **Telegraph enemy intent** with exact numbers and deterministic moves, weighted choices only with "no 3 in a row" guards ([Into the Breach][itb], [Slay the Spire][sts]).
6. **Add one reaction verb** (overwatch or cooldown reaction shot) ([XCOM EU][xeu], [Mario+Rabbids][mrk]).
7. **Four classes, perk pick of two per rank**, then a shared Team Level cap, and free respec ([XCOM EU][xeu], [Tactics Ogre][to]).
8. **Hit odds: show true numbers**, or use 2RN so 80 becomes about 92 and 20 about 8; if odds are bent, disclose it ([FE3H][fe3h], [XCOM EU][xeu]).
9. **Failure insurance:** 3 rewind charges that grow (10 max on hard) or a free in-battle undo ([FE3H][fe3h], [Into the Breach][itb]).
10. **A hub with a spend sink and two relationship ladders** (support points and permadeath history) ([FE3H][fe3h], [XCOM 2][x2]).
11. **Difficulty ladder:** four tiers with engagement caps 4 / 6 / 6 / none, then a 10-20 step cumulative ladder from small taxes to a capstone ([XCOM 2][x2], [Slay the Spire][sts]).
12. **Instrument it:** log win/pick rates per ability, externalise balance data into files, ship a plain-mode toggle ([Slay the Spire][sts], [JA2][ja2], [Battle Chess][bc]).

For a deck variant replace 2-3 with: 3 energy, draw 5 (recall), hand cap 10, draft 3 or skip, pool of about 75 per class, map of 17 floors with fixed beats ([Slay the Spire][sts]).

## Game index

- [XCOM: Enemy Unknown][xeu] - two-tier cover and a panic ledger turn each mission into position versus triage, with honest-looking but bent odds.
- [XCOM 2][x2] - a concealed ambush opener plus turn limits and a block-bar doomsday clock force offence.
- [Final Fantasy Tactics][fft] - Charge Time queue and layered jobs with passive slots give hundreds of builds from small data; formulas unverified.
- [Fire Emblem: Three Houses][fe3h] - social play pays in combat (support ladder, gambits) and rewind charges cushion permadeath.
- [Advance Wars 2][aw2] - properties-as-income and a specialist damage matrix on readable 1-10 HP units, with a two-tier CO power meter.
- [Into the Breach][itb] - total telegraph plus a constant 7-point grid makes every battle a fair puzzle.
- [Jagged Alliance 2][ja2] - AP carry-over interrupts and mine income make waiting and holding territory real decisions.
- [Battle Chess][bc] - spectacle skin (35 capture fights) over untouched rules, saved from boredom by a plain 2D mode.
- [Hearthstone][hs] - depth-to-complexity: rising mana, no-react turns, pity timers and a fast-nerf cadence.
- [Slay the Spire][sts] - draft-3-or-skip, weighted-with-guards enemies and a cumulative 20-step ascension ladder.
- [Magic: The Gathering Arena][mtga] - a rules layer overridden by cards, plus variance-narrowing hand smoothing and wildcard crafting.
- [Gloomhaven (digital)][gh] - the hand is the clock: two-card turns, initiative on the card, a modifier deck instead of dice.
- [Disgaea][dis] - systems are the toy: throw, chain, Geo Panels, Item World and unbounded numbers.
- [Tactics Ogre: Reborn][to] - Team Level cap, rewind with re-rolled enemies and a revisitable moral fork.
- [Valkyria Chronicles][vc] - command points plus zoom-in action mode make strategy personal; class-based levelling spreads investment.
- [The Banner Saga][bs] - HP-is-damage, armour-before-strength and no reloads keep losses permanent and legible.
- [Mario + Rabbids Kingdom Battle][mrk] - move/weapon/technique plus dash-as-attack in an onion of accessibility over depth.
- [Darkest Dungeon][dd] - a stress meter that removes agency makes heroes human and the horror systemic.
- [Frozen Synapse][fs] - plan-then-simulate with simultaneous resolution makes reading a human the whole skill.
- [Shogi and Xiangqi][chess] - capture-to-reserve drops and screened captures show how few rule changes reshape a classic.

## Anti-patterns

1. **Letting the build space outrun the authored fights.** FFT's reviewers found some early battles very hard and later ones "ludicrously easy" because encounters scale with the party while jobs can be stacked ([FFT][fft]). Cap the build or scale with a cap (Team Level, [Tactics Ogre][to]).
2. **Shipping the same game twice.** Advance Wars 2 was faulted as a rehash and Days of Ruin had to retune powers, meters and prices ([Advance Wars 2][aw2]); Battle Chess's humour "feels a little forced" by the third sequel ([Battle Chess][bc]).
3. **Hidden fairness machinery.** An undisclosed hand smoother and a 761-vote bug report on the shuffler cost trust ([MTG Arena][mtga]); XCOM's displayed-versus-true odds are only defensible on easier tiers ([XCOM EU][xeu]).
4. **Asymmetric AI that breaks the shared rules.** Free pod move and cover rules made AI and player "play two different games" ([XCOM EU][xeu]); a lowest-HP targeting rule is exploitable ([Disgaea][dis]). Keep intent legible.
5. **Scaling the stake.** A longer or upgradable grid bar made players stop caring about damage and a doubled bar beat killing the monster ([Into the Breach][itb]).
6. **Unreadable layers.** Geo Panels confused first-time players ([Disgaea][dis]); text could not explain a weapon ([Into the Breach][itb]); Banner Saga mechanics were criticised as unclear ([Banner Saga][bs]); dense inventory UI (recall) in [JA2][ja2].
7. **Grind and padding.** Item World "quite tedious" ([Disgaea][dis]); slow, long battles with sporadic spikes ([Tactics Ogre][to]); late trial-and-error levels ([Mario+Rabbids][mrk]); limited enemy variety ([Banner Saga][bs]).
8. **Permadeath with no safety valve.** Players made soldiers attack each other for XP; later versions added a three-turn revival, rewind and training battles ([Tactics Ogre][to]); optional heart attacks after backlash ([Darkest Dungeon][dd]).
9. **Stacked random events.** Overlapping Dark Events caused "very scary" spikes that were hard to tune ([XCOM 2][x2]). Cap stacking.
10. **A ladder that punishes strong players.** Frozen Synapse rankings discouraged the best players, who feared losing status ([Frozen Synapse][fs]); card-game economies drew pay-to-win and power-creep criticism ([Hearthstone][hs]).
11. **Locking risky systems late.** XCOM's strategy layer stagnated until reworked and design kept changing into post-production ([XCOM EU][xeu]); Frozen Synapse's early single-player design hit dead ends ([Frozen Synapse][fs]).

## Evidence quality

- **Well sourced (numbers from readable pages or designer talks):** [Into the Breach][itb] (Game Developer articles), [Slay the Spire][sts] (wiki.gg tables, Wikipedia; GDC talk only as a summary), [XCOM: Enemy Unknown][xeu] (postmortem, designer interview, ufopaedia, GDC AI talk), [Fire Emblem: Three Houses][fe3h] (fireemblemwiki formulas; no direct designer interview), [Hearthstone][hs] (wiki.gg and HearthPwn interview; Brode balance interview unreadable), [Magic: The Gathering Arena][mtga] (MTGAZone numbers, Draftsim), [Darkest Dungeon][dd] (wiki.gg numbers, Game Developer deep dive).
- **Mixed:** [XCOM 2][x2] (ufopaedia tables, but no AI source), [Mario + Rabbids][mrk] (Super Mario Wiki and a Nintendo interview; enemy AI and tuning not retrieved), [Tactics Ogre][to] (HG101, RPGFan; exact formulas missing), [Disgaea][dis] (Wikipedia and HG101; no formulas), [Gloomhaven][gh] (rest rules from a Steam thread; modifier deck and monster decks are recall), [Frozen Synapse][fs] (postmortem; AI internals missing), [Shogi and Xiangqi][chess] (Wikipedia only, no designer voice).
- **Weakest (heavy recall or thin pages):** [Valkyria Chronicles][vc] (thinnest file; CP costs, enemy phase and ranks are recall), [Jagged Alliance 2][ja2] (no AI or hit-chance source), [Final Fantasy Tactics][fft] (formula wikis blocked; Brave/Faith and damage are recall), [Advance Wars 2][aw2] (damage formula, costs and AI are recall), [The Banner Saga][bs] (five pages; no numbers), [Battle Chess][bc] (no designer interview, engine strength unknown).

[xeu]: tactics-cards/xcom-enemy-unknown.md
[x2]: tactics-cards/xcom-2.md
[fft]: tactics-cards/final-fantasy-tactics.md
[fe3h]: tactics-cards/fire-emblem-three-houses.md
[aw2]: tactics-cards/advance-wars-2.md
[itb]: tactics-cards/into-the-breach.md
[ja2]: tactics-cards/jagged-alliance-2.md
[bc]: tactics-cards/battle-chess.md
[hs]: tactics-cards/hearthstone.md
[sts]: tactics-cards/slay-the-spire.md
[mtga]: tactics-cards/magic-the-gathering-arena.md
[gh]: tactics-cards/gloomhaven-digital.md
[dis]: tactics-cards/disgaea.md
[to]: tactics-cards/tactics-ogre-reborn.md
[vc]: tactics-cards/valkyria-chronicles.md
[bs]: tactics-cards/the-banner-saga.md
[mrk]: tactics-cards/mario-rabbids-kingdom-battle.md
[dd]: tactics-cards/darkest-dungeon.md
[fs]: tactics-cards/frozen-synapse.md
[chess]: tactics-cards/chess-variants-shogi-and-xiangqi.md
