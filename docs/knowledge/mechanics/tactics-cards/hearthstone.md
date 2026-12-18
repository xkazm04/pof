# Hearthstone (2014, Blizzard Entertainment, Team 5)
> Deep pass 2026-12-18. WebSearch budget was exhausted; pages fetched by known URL. The PC Gamer Brode balance interview and the GDC Vault talks were not readable (truncated / login wall). (recall) = unverified memory.

## Core loop and session shape
- 1v1 turn-based digital CCG: build a 30-card deck for one of eleven classes, each with a hero power; reduce the opposing hero to zero health ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- Each player gains one mana crystal per turn up to ten; five card types (minions, spells, weapons, hero cards, locations) ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- Opening: first player draws 3, second draws 4 and gets The Coin; mulligan window is 65 s (75 s with intro) and mulliganed cards are drawn from the deck top, never the cards just set aside ([wiki.gg Mulligan](https://hearthstone.wiki.gg/wiki/Mulligan)).
- Hand limit is 10; a card drawn into a full hand is destroyed and revealed to both players ([wiki.gg Hand](https://hearthstone.wiki.gg/wiki/Hand)). Fatigue: first empty-deck draw deals 1, each later one 1 more; a game ends in a draw at the start of turn 90 ([wiki.gg Fatigue](https://hearthstone.wiki.gg/wiki/Fatigue)).
- Design goal: the opponent cannot react during your turn, which speeds play; turns are timed ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)). Typical match length is about 10 minutes (recall).
- Modes: Standard (Core plus last two years), Wild, Twist, Ranked ladder (monthly seasons), Casual, Arena, Tavern Brawl (June 2015), Battlegrounds (Nov 2019, 8-player auto-battler), Mercenaries (Oct 2021), solo adventures ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).

## Abilities and player possibilities
- Verbs: play a minion, cast a spell, equip a weapon, use the hero power once per turn, attack with minions or hero. Charge lets a minion attack immediately; Deathrattle triggers on death ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- Build space is the deck: 30 cards from a collection, with rarity tiers Free, Common, Rare, Epic, Legendary ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)). Expansions of 100-200 cards bring new mechanics; roughly three per year; mini-sets of a few dozen cards (first had 35) fill gaps ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- Brode's design target is a high ratio of depth to complexity: Whirlwind, Acolyte of Pain and Frothing Berserker are simple cards that formed one of the most demanding decks. Depth comes from how simple cards combine and baked-in decisions such as hero power versus a card ([HearthPwn](https://www.hearthpwn.com/news/2195-ben-brode-on-defining-complexity-depth-and-design)).
- Design space is a finite resource: vanilla minions are a finite list, keyword minions a second finite layer; existing cards close off space (Dreadsteed became a Warlock card because of Warsong Commander; Master of Disguise was changed because it blocked neutral designs) ([HearthPwn](https://www.hearthpwn.com/news/2195-ben-brode-on-defining-complexity-depth-and-design)).
- Brode likes parasitic cards (Jade, C'Thun) but not as the only approach ([HearthPwn](https://www.hearthpwn.com/news/2195-ben-brode-on-defining-complexity-depth-and-design)).
- Risk/reward: the Coin compensates the second player; mulligan is a variance-versus-curve gamble (on turn 2 a first-player mulligan lifts the chance of a preferred 2-drop from 31.0% to 45.8%) ([wiki.gg Mulligan](https://hearthstone.wiki.gg/wiki/Mulligan)).
- Duels (Oct 2020 - Apr 2024) built a 15-card deck from a hero with three hero powers and six signature cards, offering buckets of three cards, passives, or treasures ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).

## Progression and balancing
- Economy: free-to-play; gold from wins and quests buys packs; arcane dust from disenchanting crafts cards ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)). No trading, to protect the economy and limit bots and third-party sales ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- Pack: 5 cards, at least one Rare or better. Observed over 27,868 packs (2014-2020 studies): Common 71.65% of cards, Rare 22.84%, Epic 4.42%, Legendary 1.10%; chance of at least one Legendary per pack 5.37% ([wiki.gg Card pack](https://hearthstone.wiki.gg/wiki/Card_pack)).
- Pity timers: normal packs guarantee a Legendary within 40 packs and an Epic within 10; first Legendary within 10 packs. Duplicate protection: no duplicate Legendary until the set is complete; no third copy of a common/rare/epic until two of every card of that rarity are owned ([wiki.gg Card pack](https://hearthstone.wiki.gg/wiki/Card_pack)).
- Dust average was 98.25 per pack in 2015 HearthSim data (outdated) ([wiki.gg Card pack](https://hearthstone.wiki.gg/wiki/Card_pack)). After a nerf, affected cards can be disenchanted for full cost for a short time ([wiki.gg Nerf](https://hearthstone.wiki.gg/wiki/Nerf)).
- Cost of competition: some expansions reportedly needed $50-100 to build a competitive Standard deck; Polygon estimated about $400 a year for a full collection (2017); a May 2022 class action alleges the game pushes minors to buy packs ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- Rotation: Standard allows only the current and previous year's expansions (since 2018); the Hall of Fame (2017) removes classic cards that became auto-includes ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- Balance approach: beta used to tune dominating heroes; Standard and Wild balanced separately; nerfed cards can be restored via the Hall of Fame without touching Standard; Tavern Brawl is a testbed for mechanics ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)). Nerfs are mostly +1 mana cost or -1 health; since about 2020 developers nerf more often and let expansions ship stronger cards to correct fast; three nerf batches in one cycle "isn't rare" ([wiki.gg Nerf](https://hearthstone.wiki.gg/wiki/Nerf)).
- Brode's headline principle: "there are no one percent changes" (headline of [PC Gamer](https://www.pcgamer.com/there-are-no-one-percent-changes-ben-brode-on-how-hearthstone-balance-differs-from-overwatch), body unreadable): changes are dramatic because the unit of change is a whole card.

## Story and quest design
- Solo content is Adventures (about 30 cards each, story tiers with boss fights; first was Curse of Naxxramas) which Blizzard dropped by 2017 because their cards were used in regular play ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- Quests are daily/weekly goals that pay gold; Quest cards in play are the only cards that interact with the mulligan, guaranteed to appear in it ([wiki.gg Mulligan](https://hearthstone.wiki.gg/wiki/Mulligan)).
- Narrative lives in flavor: Warcraft setting reused from the World of Warcraft TCG (Cryptozoic license ended 2013), a friendly pub-hearth tone, and a friendly emote set to keep interaction positive ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- 2019 art changes toned down graphic violence and sexualised imagery on several cards ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).

## Enemy and opponent intelligence
- Core modes are PvP; the opponent is a human, so "AI" means matchmaking and format design. Arena uses skill-based matchmaking; The Underground matches by win/loss record ([wiki.gg Arena](https://hearthstone.wiki.gg/wiki/Arena)).
- Solo adventure bosses use hero powers and unique deck rules (recall; not confirmed in fetched text).
- Mercenaries added a color-based rock-paper-scissors system and roguelike progression; no content updates after 7 April 2023 ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- Battlegrounds: 8 players, top four place and earn rating ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- Opponent-as-system: no reaction windows during your turn removes interrupt guessing games ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).

## Feel
- Presented as a physical card game on a tavern table: Blizzard Team 5 (12-15 members at start, 47 by Nov 2015) built it to feel like a physical card game with the server owning rules and the Unity client displaying results ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- Turn timer plus no opponent reaction keeps pace; a friendly emote set limits toxicity ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- Readability: deliberately simple rules, keywords instead of long text; Brode expects simple cards to stay interesting ([HearthPwn](https://www.hearthpwn.com/news/2195-ben-brode-on-defining-complexity-depth-and-design)).
- Reception: Metacritic iOS 93, PC 88; praised for simplicity and pacing, criticised for no tournament mode, pay-to-win and power creep ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).
- Scale: 10 million accounts by March 2014, 100 million by November 2018 ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).

## Primitives to steal
1. **Rising-mana curve** - one crystal per turn up to ten. Why: turn number is the power budget, so tempo is legible. Not for games with a variable resource per turn already.
2. **Pity plus duplicate protection** - guaranteed Legendary by pack 40, Epic by 10, no duplicate legendary until the set is complete ([wiki.gg](https://hearthstone.wiki.gg/wiki/Card_pack)). Why: caps bad luck and stops dupes. Not in single-player where drops can simply be authored.
3. **No-reaction turn** - no interrupts during the opponent's turn. Why: speed and simplicity. Not for tactics games where overwatch is the point.
4. **Rotation plus hall of fame** - keep a rolling legal window and archive auto-includes. Why: the meta moves without power creep forever. Needs a content cadence.
5. **Depth-to-complexity ratio** - prefer simple cards that combine (Brode's rule). Why: onboarding and mastery. When not: if the audience wants novelty over clarity.
6. **Fast-nerf cadence** - ship slightly strong content and correct quickly with small numeric nerfs (+1 cost, -1 health). Why: less fear of shipping. Needs telemetry and a refund (disenchant for full cost).
7. **Arena run** - fixed-length draft with escalating rewards (the Underground: 12 wins or 3 losses; pays 4 Tavern Tickets for a flawless run) ([wiki.gg Arena](https://hearthstone.wiki.gg/wiki/Arena)). Why: a level playing field without collection. Entry fee needed.

## What the designers said
- Brode: the best designs have a high ratio of depth to complexity, and simple-and-deep "is the most challenging, and where I think we should be shooting" ([HearthPwn](https://www.hearthpwn.com/news/2195-ben-brode-on-defining-complexity-depth-and-design)).
- Brode: not all design space is fun; forced discards and instant losses are technically possible but not worth exploring ([HearthPwn](https://www.hearthpwn.com/news/2195-ben-brode-on-defining-complexity-depth-and-design)).
- Former executive producer Hamilton Chu said Blizzard intended to support the game 10 to 20 years ([Wikipedia](https://en.wikipedia.org/wiki/Hearthstone)).

## Sources
- [Wikipedia Hearthstone](https://en.wikipedia.org/wiki/Hearthstone)
- [HearthPwn Brode on complexity and depth](https://www.hearthpwn.com/news/2195-ben-brode-on-defining-complexity-depth-and-design)
- [wiki.gg Card pack](https://hearthstone.wiki.gg/wiki/Card_pack), [Mulligan](https://hearthstone.wiki.gg/wiki/Mulligan), [Fatigue](https://hearthstone.wiki.gg/wiki/Fatigue), [Hand](https://hearthstone.wiki.gg/wiki/Hand), [Arena](https://hearthstone.wiki.gg/wiki/Arena), [Nerf](https://hearthstone.wiki.gg/wiki/Nerf)
- [PC Gamer, headline only](https://www.pcgamer.com/there-are-no-one-percent-changes-ben-brode-on-how-hearthstone-balance-differs-from-overwatch)
