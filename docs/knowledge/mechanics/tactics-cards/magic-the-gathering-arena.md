# Magic: The Gathering Arena (2018 open beta, 2019 full release, Wizards of the Coast / Wizards Digital Games Studio)
> Depth note: web search budget ran out mid-lane; sources are fetched pages only. Pages read: 5. (recall) = unverified memory. Original tabletop game: Richard Garfield, 1993.

## Core loop and session shape
- Two players, each starts at 20 life, shuffle and draw seven; win by reducing the opponent to 0, or the opponent loses by drawing from an empty library ([Wikipedia: Magic](https://en.wikipedia.org/wiki/Magic:_The_Gathering)).
- Turn: draw, tap lands for mana, cast spells, one combat round, spend remaining mana. One land per turn; actions go on a last-in-first-out stack and either player can respond ([Wikipedia: Magic](https://en.wikipedia.org/wiki/Magic:_The_Gathering)).
- Metagame loop on Arena: build or draft a deck, play ranked or event matches, earn packs, wildcards and gems, rebuild. Draft (8 players) ends at 7 wins or 3 losses in best-of-one ([Wikipedia: Arena](https://en.wikipedia.org/wiki/Magic:_The_Gathering_Arena)).
- Session shape: a match is one game (Bo1) or best-of-three (Bo3); Constructed is usually 60 cards min, Limited 40 min, Commander 100 ([Wikipedia: Magic](https://en.wikipedia.org/wiki/Magic:_The_Gathering)). Arena's rules engine only opens response windows when a response is possible, which makes digital turns faster than Magic Online or Duels of the Planeswalkers ([Wikipedia: Arena](https://en.wikipedia.org/wiki/Magic:_The_Gathering_Arena)).
- Release cadence: goal was same-day digital release of new sets; Dominaria landed on Arena April 27, 2018, and since 2020 sets arrive about a day before paper prerelease ([Wikipedia: Arena](https://en.wikipedia.org/wiki/Magic:_The_Gathering_Arena)).

## Abilities and player possibilities
- Verbs: play a land, cast creature/sorcery/instant/enchantment/artifact/planeswalker, attack, block, respond on the stack ([Wikipedia: Magic](https://en.wikipedia.org/wiki/Magic:_The_Gathering)).
- Golden Rule: card text overrides base rules when they conflict. This is the engine of the whole game: the rules are a base layer that cards bend ([Wikipedia: Magic](https://en.wikipedia.org/wiki/Magic:_The_Gathering)). Garfield cited Cosmic Encounter as the influence for rule-breaking cards.
- Build space: copies capped at four per non-basic card in Constructed; five colors, each bound to a basic land type (Plains, Island, Swamp, Mountain, Forest); colorless added around 2016 ([Wikipedia: Magic](https://en.wikipedia.org/wiki/Magic:_The_Gathering)). About 23,318 unique cards existed by September 2016 (same source), so Arena's formats (Standard, Historic, Limited, Jumpstart 20-card packs) are filters over a huge set ([Wikipedia: Arena](https://en.wikipedia.org/wiki/Magic:_The_Gathering_Arena)).
- Resource: mana from lands, one land drop per turn, so tempo is capped by the draw; a deck must balance land count against spells (see odds table below).
- Color pie: a guideline defining each color's themes: white order/peace/light, blue intellect/logic/manipulation, black power/death/sacrifice, red freedom/chaos/warfare, green life/nature/evolution; adjacent colors are allies and opposite colors enemies ([Wikipedia: Magic](https://en.wikipedia.org/wiki/Magic:_The_Gathering)). (recall) Each color is given mechanical strengths and deliberate weaknesses so no single color can do everything; the pie page that spells this out was blocked (403/402), so the specifics are unverified.
- Risk/reward: mulligan decisions, land-light greedy builds, holding instants to respond. Mastery ceiling is the combinatorial card pool plus hidden information.

## Progression and balancing
- Account economy (no character levels): free-to-play, optional gems; boosters hold 8 cards (1 mythic/rare, 2 uncommon, 5 common) vs 15-16 in paper; wildcards convert to any card of the same rarity; a fifth copy of a common/uncommon feeds a Vault meter that pays Wildcards when full; a fifth rare/mythic converts to gems; no player-to-player trading ([Wikipedia: Arena](https://en.wikipedia.org/wiki/Magic:_The_Gathering_Arena)).
- Rarity ladder: Common, Uncommon, Rare, Mythic; paper boosters had 1 rare, 3 uncommon, 10 common, 1 basic land, with a mythic replacing roughly one rare in eight ([Wikipedia: Magic](https://en.wikipedia.org/wiki/Magic:_The_Gathering)).
- Variance control in Bo1: Wizards says smoothing began October 2018. It draws an opening hand from each of two separately randomized copies of the deck and leans toward the hand whose spell/land mix is closer to the deck average; colour is ignored; mulligans (Vancouver rules) come from a single randomized draw per Wizards' original description; it "will never choose a zero- or seven-lander over a three- or four-lander" ([MTGAZone](https://mtgazone.com/mtg-arenas-opening-hand-algorithm-and-smoothing/)).
- Wizards' published numbers (100,000+ hands, 17 lands in 40 cards), Arena vs paper probability of N lands: 0: ~0 vs 0.013; 1: 0.022 vs 0.092; 2: 0.256 vs 0.245; 3: 0.475 vs 0.323; 4: 0.227 vs 0.226; 5: 0.019 vs 0.084; 6: ~0 vs 0.015 ([MTGAZone](https://mtgazone.com/mtg-arenas-opening-hand-algorithm-and-smoothing/)).
- Independent check (104 hands per format, 24-land deck): unkeepable hands 26 of 104 in paper-like draws vs 1 in Play/Ranked Bo1; average lands per hand unchanged (2.78 paper vs 2.75-2.76 Bo1), so the smoother narrows the distribution without changing the mean. The author observed similar smoothing in mulligans (contradicting Wizards' wording), small sample ([MTGAZone](https://mtgazone.com/mtg-arenas-opening-hand-algorithm-and-smoothing/); mean-preservation also in [Draftsim](https://draftsim.com/mtg-arena-bo1-hand-smoothing/)).
- Bo3 uses a different, unpublished smoothing approach per Draftsim; exact algorithm not public ([Draftsim shuffler](https://draftsim.com/mtg-arena-shuffler/)). Shuffling itself: Fisher-Yates driven by a Mersenne Twister seeded with 256 cryptographically secure bits, per that article.
- Esports as balance pressure: a $10 million 2019 prize pool split between tabletop and Arena ([Wikipedia: Arena](https://en.wikipedia.org/wiki/Magic:_The_Gathering_Arena)).

## Story and quest design
- No story told through play; lore lives in set flavor. Story function is carried by the card art, names and flavor text, and the color philosophies above (recall for any specific lore).
- Quests on Arena are daily/weekly reward tasks (recall: gold and XP quests, a "Mastery Pass" battle pass was confirmed in [Wikipedia: Arena](https://en.wikipedia.org/wiki/Magic:_The_Gathering_Arena)); exact quest numbers were not found.
- Digital-only content: Historic Horizons, a 31-card digital set planned for August 2021 (same source), shows story-less novelty delivered as card mechanics.

## Enemy and opponent intelligence
- Opponents are human; no AI director. Bot play exists for onboarding (recall; not sourced).
- "Intelligence" is in the rules engine: the Game Rules Engine supports per-card rules and enforces stack and priority ([Wikipedia: Arena](https://en.wikipedia.org/wiki/Magic:_The_Gathering_Arena)).
- Fairness perception is the real design front: a Wizards bug report on the shuffler has been open since March 2019 with 761 votes and 39 pages of comments, and Draftsim argues the randomness is sound and most complaints are misunderstood variance ([Draftsim shuffler](https://draftsim.com/mtg-arena-shuffler/)).
- Matchmaking: players report "loser queue" suspicion on Wizards' feedback site (recall; listed in search results, not read).

## Feel
- Reactions only when needed (see above) speeds play; digital same-day releases and automatic rules enforcement remove paper bookkeeping ([Wikipedia: Arena](https://en.wikipedia.org/wiki/Magic:_The_Gathering_Arena)).
- Readability: the stack is the hardest concept in the paper game, and the client surfaces it as an ordered list (recall).
- Input forgiveness: auto-tap lands and auto-pass priority when no response is possible (recall for exact settings).
- Transparency lesson: Steam users complained the client does not tell you the hand smoother exists ([search result summary of Steam threads](https://steamcommunity.com/app/2141910/discussions/0/599643321875325644)); not fetched, indirect.

## Primitives to steal
1. **Distribution-narrowing hand smoother.** Draw 2 candidate opening hands, keep the one closest to the deck's land/spell ratio; never allow 0 or 7 lands over 3-4. Mean unchanged, extremes removed (0-land 0.013 down to ~0; 3-land 0.323 up to 0.475). Why: kills "non-games" without changing deck-building optima. Do not use in ranked play without disclosing it (players trusted it less when hidden), nor where the extremes are the fun (roguelikes).
2. **Duplicate-protection / pity meter.** A 5th copy of a common converts into a Vault meter that pays Wildcards; 5th rares become gems. Why: dupes never feel wasted. Do not use where collection scarcity is the product.
3. **Wildcard targeted crafting.** Any-card-of-rarity tokens let players finish decks, replacing trading (which Arena bans to keep rewards calibrated). Use when pack luck would otherwise block builds; skip in single-player games with a fixed loot table.
4. **Color-role identity (pie).** Each faction gets a thematic lane of effects and explicit weaknesses; adjacent allies, opposite enemies. Why: bounded design space keeps new content from collapsing into one dominant strategy. Needs enforcement; breaks if pies "bleed" casually (recall).
5. **Response-window pruning.** Open interrupt prompts only when the opponent has a legal reply. Why: keeps depth (the stack) with fast turns. Not for games where bluffing about a response is the fun.
6. **Rules-layer base + card-text override.** Golden Rule as an architecture: content overrides base rules, engine resolves via layered priority. Great for ability systems; requires a strong rules engine and tests.

## What the designers said
- Wizards described smoothing as aiming to reduce mulligans and non-games in Bo1 without significantly changing optimal deck construction, and said the deterministic charts circulating in the community were not accurate ([quoted in MTGAZone](https://mtgazone.com/mtg-arenas-opening-hand-algorithm-and-smoothing/)).
- Garfield took Cosmic Encounter's idea that normal rules can be overridden by cards and turned his "Five Magics" concept into collectible color-themed cards so each player builds a personal deck ([Wikipedia: Magic](https://en.wikipedia.org/wiki/Magic:_The_Gathering)).
- Chris Clay (Arena game director at the time) explained shuffling in a Reddit reply, cited but not quoted by Draftsim ([Draftsim](https://draftsim.com/mtg-arena-shuffler/)). No direct interview was fetched.

## Sources
- https://en.wikipedia.org/wiki/Magic:_The_Gathering_Arena
- https://en.wikipedia.org/wiki/Magic:_The_Gathering
- https://mtgazone.com/mtg-arenas-opening-hand-algorithm-and-smoothing/
- https://draftsim.com/mtg-arena-bo1-hand-smoothing/
- https://draftsim.com/mtg-arena-shuffler/
- Blocked or unavailable: mtg.fandom.com color pie (402), mtg.wiki (403), web.archive.org (blocked by tool), Wizards pages (404).
