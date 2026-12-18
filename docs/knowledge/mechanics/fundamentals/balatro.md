# Balatro (2024, LocalThunk / Playstack)

## Core loop and session shape
- Roguelike deck-builder on poker. A run has 8 antes; each has Small, Big and Boss blinds; ante 8 has a Showdown blind and beating it wins ([Wikipedia](https://en.wikipedia.org/wiki/Balatro)).
- Per blind: play up to 5-card hands against a chip target with limited hands and discards (discard up to 5). Beat it, get cash, visit a shop (jokers, packs, vouchers). Small/Big blinds can be skipped for a tag instead of cash and shop (Wikipedia).
- Run ends when hands or cards run out before the target. Endless mode continues past ante 8 (Wikipedia).
- Origin: started as an online Big Two; poker theming was added "mainly as an onboarding tool", inspired by watching Luck Be a Landlord ([Rogueliker](https://rogueliker.com/balatro-interview/), [Game Informer](https://www.gameinformer.com/interview/2024/03/21/balatro-was-almost-called-joker-poker-and-other-details-from-its-creator)). About 2.5 years, solo, in Lua/Love2D; 7-month demo/beta; the soundtrack was the only paid outside item (Wikipedia, Game Informer).

## Abilities and player possibilities
- Verbs: select/play cards, discard, buy/sell jokers, use consumables, skip blinds, reroll, choose pack contents.
- Joker slots: most runs start with 5 empty; Negative edition adds +1; decks change it (Black 6, Painted 4, Jokerless 0) ([Jokers wiki](https://balatrowiki.org/w/Jokers)).
- 150 jokers at launch: 61 common, 64 uncommon, 20 rare, 5 legendary; random generation is 70/25/5 common/uncommon/rare, legendary only via The Soul (same page).
- Editions: Foil +50 chips, Holographic +10 mult, Polychrome x1.5 mult, Negative +1 slot (same page).
- Hand levels: Planet cards raise a hand type's chips and mult for the run, e.g. Pair 10x2 (+15 chips, +1 mult/level), Flush 35x4 (+15, +2), Straight Flush 100x8 (+40, +4), High Card 5x1 (+10, +1). Secret hands: Five of a Kind 120x12, Flush House 140x14, Flush Five 160x16 ([Poker Hands wiki](https://balatrowiki.org/w/Poker_Hands)).
- Only scoring cards count, so card choice and hand type interplay; Splash and stone cards are exceptions (same page).
- Build axes: pick a hand type and level it, thin or enhance the deck (tarot, spectral), stack +mult versus xmult jokers, position jokers (Blueprint copies the right neighbour, Brainstorm the leftmost) ([Jokers wiki](https://balatrowiki.org/w/Jokers)).
- Mastery ceiling: scoring is not previewed; players compute by hand or with tools ([GMTK](https://gmtk.substack.com/p/balatros-cursed-design-problem)).

## Progression and balancing
- Ante base chip target (standard / Green+ / Purple+): A1 300/300/300; A2 800/900/1,000; A3 2,000/2,600/3,200; A4 5,000/8,000/9,000; A5 11,000/20,000/25,000; A6 20,000/36,000/60,000; A7 35,000/60,000/110,000; A8 50,000/100,000/200,000 ([Blinds wiki](https://balatrowiki.org/w/Blinds_and_Antes)).
- Blind multipliers: Small 1x ($3), Big 1.5x ($4), Boss 2x ($5), Showdown 2x ($8); The Wall 4x, The Needle 1x (one hand), Violet Vessel 6x (same page).
- Shop odds: card slot weights joker 20, tarot 4, planet 4 (about 71/14/14 percent). Reroll starts $5 and rises $1 per reroll. Prices: common jokers $1-6, uncommon $4-8, rare $7-10, packs $4/$6/$8, vouchers $10. Sell value is half of buy cost ([Shop wiki](https://balatrowiki.org/w/Shop)).
- Interest: $1 per $5 held at round end, capped at $5 (so money above $25 earns nothing) ([Interest wiki](https://balatrowiki.org/w/Interest)). Creates save-versus-spend tension with an explicit ceiling.
- Stakes stack modifiers: Red no small-blind reward; Green faster scaling; Black Eternal jokers; Blue -1 discard; Purple faster scaling again; Orange Perishable (debuffed after 5 rounds); Gold Rental ($3 per round) ([Stakes wiki](https://balatrowiki.org/w/Stakes)).
- Tuning approach: "not hard to balance, just an ongoing process", mostly changing one number such as cost, rarity, chips or mult ([Rogueliker](https://rogueliker.com/balatro-interview/)). He treats an overpowered strategy as a problem when it excludes other fun ([Game Informer](https://www.gameinformer.com/interview/2024/03/21/balatro-was-almost-called-joker-poker-and-other-details-from-its-creator)).
- Decks change one rule each: Red +1 discard, Blue +1 hand, Yellow +$10, Black +1 joker slot -1 hand, Painted +2 hand size -1 slot, Plasma balances chips and mult with doubled blinds ([Decks wiki](https://balatrowiki.org/w/Decks)).

## Story and quest design
- No narrative. Structure is the ante ladder with skippable blinds and tag decisions; meta-progress is unlocks per deck and stake ([Wikipedia](https://en.wikipedia.org/wiki/Balatro)).
- Boss blinds act as rule-based "quests": each ante's boss changes how you must play (see enemy section).
- Information as design: the game does not show a hand's score ahead of time on purpose; a deck viewer was added because testers tracked the deck anyway ([GMTK](https://gmtk.substack.com/p/balatros-cursed-design-problem)).

## Enemy and opponent intelligence
- The opponent is a number plus a rule. Boss blinds debuff the rules rather than act: The Hook discards 2 random cards after each hand; The Club/Goad/Window/Head debuff a suit; The Plant debuffs face cards; The Water starts with 0 discards; The Needle allows one hand; The Flint halves base chips and mult; The Eye forbids repeat hand types; The Mouth allows one hand type; The Ox zeroes money if you play your most-played hand ([Blinds wiki](https://balatrowiki.org/w/Blinds_and_Antes)).
- Showdown bosses (ante 8+): Amber Acorn shuffles jokers; Verdant Leaf debuffs all cards until a joker is sold; Crimson Heart disables a random joker per hand (same page).
- Each boss counters a specific strategy (suit builds, repeated-hand builds, hoarders), so you must carry flexibility.
- Minimum ante differs per boss, so the pool escalates (The Ox from ante 6, The Plant from ante 4).

## Feel
- Colour language: chips and mult are visibly separate; score builds as each card and joker triggers in sequence, so you watch the multiplication unfold; the unseen total keeps suspense ([GMTK](https://gmtk.substack.com/p/balatros-cursed-design-problem)).
- Tactile card handling (hold, sort, choose) was a stated reason for playing-card imagery ([Rogueliker](https://rogueliker.com/balatro-interview/)).
- Joker text limit: 4 lines and 20 words, and a joker must be simple to understand ([Game Informer](https://www.gameinformer.com/interview/2024/03/21/balatro-was-almost-called-joker-poker-and-other-details-from-its-creator)).
- Missing tooltips became obvious only after launch (Game Informer).

## Primitives to steal
- **Chips x Mult Split.** Two visibly different layers combine multiplicatively; mult effects are the late-game lever (+mult versus xmult). Why: simple parts produce explosive but legible growth. Not for games needing predictable power ceilings.
- **Published Ante Ladder With Skip Option.** Fixed target curve (300 to 50,000) with 1x/1.5x/2x blinds and a skip-for-tag choice. Why: the player sees the wall and can plan; skip is a risk bet. Not without ways to outscale it.
- **Capped Interest.** $1 per $5 held, capped at $5. Why: saving versus spending without runaway hoarding. Not when the economy is hidden.
- **Boss Rule Debuffs.** Boss changes a rule instead of adding HP (suit debuff, 1 hand, halved base). Why: forces build adaptation with little content cost. Not if debuffs cannot be played around.
- **150-Item Pool, 70/25/5 Rarity.** Many small, one-line effects with rarity tiers and slot cap 5. Why: combinatorial depth from simple text. Not if each item needs bespoke art or code.
- **Stake Ladder.** Each difficulty step adds one stackable rule. Why: cheap infinite replay. Not when rules interact unpredictably.

## What the designers said
- Balancing is an ongoing process, nearly always one number tweak ([Rogueliker](https://rogueliker.com/balatro-interview/)).
- A joker has to be simple to understand to be in the game; he avoided playing other deckbuilders to keep the design space open ([Game Informer](https://www.gameinformer.com/interview/2024/03/21/balatro-was-almost-called-joker-poker-and-other-details-from-its-creator)).
- He admits "a lot of randomness, possibly too much" and that players focus on reducing risk ([Rogueliker](https://rogueliker.com/balatro-interview/)).

## Sources
Fetched and read: [Wikipedia](https://en.wikipedia.org/wiki/Balatro), [Game Informer](https://www.gameinformer.com/interview/2024/03/21/balatro-was-almost-called-joker-poker-and-other-details-from-its-creator), [Rogueliker](https://rogueliker.com/balatro-interview/), [GMTK](https://gmtk.substack.com/p/balatros-cursed-design-problem), [Blinds](https://balatrowiki.org/w/Blinds_and_Antes), [Poker Hands](https://balatrowiki.org/w/Poker_Hands), [Shop](https://balatrowiki.org/w/Shop), [Jokers](https://balatrowiki.org/w/Jokers), [Interest](https://balatrowiki.org/w/Interest), [Stakes](https://balatrowiki.org/w/Stakes), [Decks](https://balatrowiki.org/w/Decks). Failed: PC Gamer, TouchArcade (403). Starting hands/discards/money not found, omitted.
