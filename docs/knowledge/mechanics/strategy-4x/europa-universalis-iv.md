# Europa Universalis IV (2013, Paradox Development Studio)
> Deep pass 2026-12-18. Paradox wikis block fetches, so exact rules come from the Chinese-language wiki mirror NULL12138-debug/eu4_wiki on GitHub (each page flagged low confidence, version about 1.35-1.37). Verify before hard-coding. (recall) marks unverified memory.

## Core loop and session shape
- Real-time-with-pause grand strategy sandbox with 500+ nations, scenarios from 11 Nov 1444 to 1792, game ends 3 Jan 1821 or on annexation; no strict win condition ([Wikipedia](https://en.wikipedia.org/wiki/Europa_Universalis_IV)).
- Loop: spend monthly monarch points (administrative, diplomatic, military) on tech, ideas, development, coring; fight wars for claims; manage prestige, stability, ducats, manpower ([Wikipedia](https://en.wikipedia.org/wiki/Europa_Universalis_IV)).
- Session shape: 10-200 hour campaigns; speed 1-5 plus pause. Ironman mode disables save-scumming and is the only achievement path ([Wikipedia](https://en.wikipedia.org/wiki/Europa_Universalis_IV)).

## Abilities and player possibilities
- Verbs: declare war, fabricate claims, diplomacy (alliances, royal marriages, vassals, guarantees), colonise, trade (merchants steer/collect), pick ideas, form missions, spy, change government reform.
- Diplomatic slots: base 4 relations; each extra relation costs 1 diplomatic point per month; relations range -200 to +200; max 3 rivals; royal marriage +25 relations; insult -50 ([diplomacy wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-外交.md)).
- Ruler stats: ADM/DIP/MIL each 0-6, generated as the sum of two random(0-3) rolls (mean 3.0, sd 1.58); AI gets a 50% chance of +1; regency -1 ([ruler wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-统治者.md)). Stats set monthly point income, so a ruler is a slow-varying build parameter.
- Trade: nodes form a one-way network; collecting in a non-capital node has a -50% power penalty; merchants add +2 trade power and steering bonus +5.0/+2.5/+1.6/+1.2/+1.0% for merchants 1-5; income = collected value x (1 + efficiency + 10% with merchant) ([trade wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-贸易.md)).
- Synergies come from DLC systems (institutions, estates, mission trees); the total package is 22 expansions and packs as of May 2024 ([Wikipedia](https://en.wikipedia.org/wiki/Europa_Universalis_IV)).

## Progression and balancing
- Land combat: width 15 base (tech 0) to 40 (tech 26); alternating Fire and Shock phases of 3 days; each phase rolls 0-9; pips = 15 + 5 x (roll + roll bonus + leader diff + pips atk - pips def - terrain) ([land war wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-陆战.md)). Retreat unlocks after 12 days; winner regains 50% max morale; front-line morale attrition 1% per day, reserves 2%.
- Terrain: mountains give defender +25% and attacker -2; hills +10% and -1; river crossing -1, strait -2, amphibious landing -2 ([land war wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-陆战.md)).
- War score: -100% to +100%; battles contribute at most 40% per side; war-goal progress accrues up to 25% at 0.4% per month; peace deals price each province at a base 5 + development (capped at 30) and other factors; truce length 5 years + 0.1 x war score ([war wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-战争.md)).
- AI peace acceptance: each war score point gives +1 support, each point the deal costs gives -1 opposition; excess demands add up to -100, above 100% -1000. War enthusiasm starts +45 and decays 0.75 per month ([war wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-战争.md)).
- Casus belli: no CB costs +30 aggressive expansion (AE) and -2 stability; CB table scales AE (Conquest 100%, Border Friction 75%, Reconquer Core 25%, Colonialism 25%) and war score cost (75-100%) ([CB wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-宣战理由.md)). Claims expire after 25 years unless permanent; fabricating costs 20 spy network power plus 5 per claimed province.
- Overextension: each non-core province adds its development as a percent; at +100% stability cost +50%, mercenary cost +50%, diplomatic reputation -2, national unrest +5, corruption +0.5; above 100% rebel progress 3x+ (capped at 75% chance) and AIs more likely to coalition ([overextension wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-过度扩张.md)). Administrative efficiency (cap 90%) reduces coring cost.
- Economy: loan limit = 0.5 x total development x (1 + trade efficiency); default loan interest 4% per year, +10 while bankrupt, +0.10 inflation per loan; inflation of 10% normal, 20% a crisis; spending 75 admin points removes 2 inflation ([economy wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-经济.md)). Gold-mine inflation grows at 0.50 x gold share of income.

## Story and quest design
- Story emerges from rulers (traits up to 3, heirs, regency at under age 15, succession), events, and mission trees; monarch death costs -1 stability ([ruler wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-统治者.md)).
- Mission trees are the authored quest layer. Recent examples: Byzantium has 55 missions in six parts with rewards such as +300 Governing Capacity and -25% stability cost; forming the Roman Empire needs 475 highlighted provinces; Persia 51 missions; Mamluks' tree intentionally simple "for both players and the AI" ([Steam news 2023](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=236850&count=8&maxlength=0&enddate=1696000000)).
- Choice and consequence is modelled as event options plus systemic cost (AE, stability, prestige), not branching plot.

## Enemy and opponent intelligence
- AI nations have ruler personalities (balanced, capitalist, diplomat, colonialist, militarist) based mainly on stats ([ruler wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-统治者.md)).
- AI diplomacy is a weighted sum you can read: royal marriage acceptance adds +40 friendship/protection, +20 same culture group, +5 per proposer's diplomatic reputation point, -50 per excess relation; military access gets +150 vs a shared rival at war ([diplomacy wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-外交.md)).
- Trust is a hidden second meter 0-100: below 30 the AI breaks an alliance; above 80 it removes its vital-interest claims on you; ignoring a war call costs -20 ([diplomacy feedback wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-外交反馈.md)).
- Coalitions: AI nations become more hostile to overextended countries and form coalitions; coalition members leave when AE falls low (1.37.3 note) ([Steam 1.37.3](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=236850&count=6&maxlength=0&enddate=1726100000); exact AE thresholds not verified, (recall) 50 triggers coalition).
- Difficulty is mostly numeric bonuses (loan interest -2.00 for AI on hard, -1.00 lucky nations) ([economy wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-经济.md)).

## Feel
- Dense UI of ledgers and map modes; feedback via map colours, tooltips that list every modifier (recall). Pause-and-plan removes input-speed pressure.
- Combat readability is low (hidden dice; players see average morale only) ([land war wiki](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-陆战.md)); critics faulted tutorials, combat and bugs ([Wikipedia](https://en.wikipedia.org/wiki/Europa_Universalis_IV)).

## Primitives to steal
- **Expansion Heat (AE + Coalition)**: conquest adds AE scaled by CB (25-100%), the AI coalitions once it passes a threshold, AE decays. Why: a diegetic speed limit on snowballing; players see it, plan around it. Not for sandbox power fantasies.
- **Overextension as Percent of Development**: non-core provinces add their development as %, penalties beyond 100% escalate (rebels, costs). Why: size is a cost not a score; coring is the sink. Not when territory count is the win condition.
- **Dual Opinion Meters (Relations + Trust)**: visible opinion plus hidden trust that triggers thresholds (break at 30, trust 80 clears claims). Why: AI relationships have memory beyond a single number. Not for simple party-based games.
- **Weighted-Sum AI Acceptance**: each AI decision is a visible sum of named terms. Why: designers and players can reason about it, tests are easy. Avoid for emergent AI.
- **Ruler as Slow Random Build**: 2d4-style rolls (0-3 x 2) give 0-6 stats that set point income for a decades-long reign. Why: variance that is bounded and legible. Not for competitive symmetric games.
- **Phase-Alternating Dice Combat**: 3-day Fire/Shock, d10 + modifiers, morale-based routing. Why: simple to simulate for auto-resolve. Avoid if players need tactical agency.

## What the designers said
- Studio CEO Fredrik Wester said Paradox's reputation for needing several patches before a game was worth buying was a slap in the face; this drove the stability focus for EU4 ([Wikipedia](https://en.wikipedia.org/wiki/Europa_Universalis_IV)).
- Paradox aimed to keep depth while improving accessibility compared with EU3 ([Wikipedia](https://en.wikipedia.org/wiki/Europa_Universalis_IV)).
- On mission trees, the Mamluks diary says they should be simple but fair so AI and players both use them ([Steam 2023](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=236850&count=8&maxlength=0&enddate=1696000000)).

## Sources
- [Wikipedia EU4](https://en.wikipedia.org/wiki/Europa_Universalis_IV), [Wikipedia Europa Universalis](https://en.wikipedia.org/wiki/Europa_Universalis), [Wikipedia Grand strategy](https://en.wikipedia.org/wiki/Grand_strategy_video_game), [Wikipedia PDS](https://en.wikipedia.org/wiki/Paradox_Development_Studio)
- eu4_wiki mirror: [diplomacy](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-外交.md), [feedback/trust](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-外交反馈.md), [economy](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-经济.md), [war](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-战争.md), [land war](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-陆战.md), [overextension](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-过度扩张.md), [trade](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-贸易.md), [ruler](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-统治者.md), [CB](https://raw.githubusercontent.com/NULL12138-debug/eu4_wiki/main/wiki/机制/机制-宣战理由.md)
- Steam news feeds: [2024 patches](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=236850&count=6&maxlength=0&enddate=1726100000), [2023 diaries](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=236850&count=8&maxlength=0&enddate=1696000000), [2013 launch](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=236850&count=40&maxlength=4000&enddate=1385000000)
