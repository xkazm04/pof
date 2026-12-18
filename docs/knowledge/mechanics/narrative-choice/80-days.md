# 80 Days (2014, inkle)
> Researched 2026-12-18. Web search budget was exhausted mid-lane; the Game Developer postmortem URL returned a news index, not the article. (recall) marks unverified memory. Word counts conflict between sources and are listed as such.

## Core loop and session shape
- You play Passepartout, valet of Phileas Fogg; start in London (underwater train to Paris or mail carriage to Cambridge), choose your own route city to city ([Wikipedia: 80 Days](https://en.wikipedia.org/wiki/80_Days_(2014_video_game))).
- Per city: shop, read the city text, choose a transport, then read journey events; each city and journey has unique narrative content (Wikipedia).
- Manage money, the master's health and time; buy and sell items in markets (Wikipedia).
- Ingold compares it to a board game: study routes and pick the optimal journey; "randomly authored" roguelike ([Game Developer](https://gamedeveloper.com/design/threats-luggage-and-mild-peril-designing-i-80-days-i-)).
- Playtests: trips completed from about 62 days up to a return on day 152; a failed deadline still yields a satisfying ending ([Pocket Gamer](http://www.pocketgamer.biz/rewriting-the-text-adventure-the-making-of-80-days/)).

## Abilities and player possibilities
- Verbs: choose route, choose transport (trains, balloons, steamers, carriages, elephants, camels, paddle-boats, yachts, fishing vessels, dirigibles per [inkle blog](https://www.inklestudios.com/2014/04/01/eighty-days)), buy and sell, pack luggage, choose responses.
- Natural inventory: money and luggage. Relationship stat: Fogg-Passepartout bond. Time is the most crucial resource (Game Developer).
- Design aim: resources you can "husband, cultivate and nurture" (Ingold, Game Developer).
- Hidden secrets, easter eggs and hidden endings (Wikipedia).
- Mastery ceiling: route knowledge across a 150-city graph and market arbitrage (analysis).

## Progression and balancing
- Scale: ~150 cities, ~450 journeys, all written; later North Pole route ~30,000 words (Game Developer).
- Words: Game Developer says about half a million written in roughly eight months; Pocket Gamer says ~500,000 words and ~10,000 choices; Wikipedia says 750,000 and that one circumnavigation shows about 2 % (sources disagree; early inkle blog said 200,000 and counting).
- Content-over-play-budget strategy: "make sure we've created and included more content than any player can be bothered to play" (Ingold). Players should quit "because you can't cope, and you give up", not because they have seen everything (same).
- Complex multi-location routes (esp. Europe) tested as most engaging and drove more writing (Pocket Gamer).
- Start of production had only ~20 cities; more added during development (Pocket Gamer).
- Reception: Metacritic 88 iOS, 84 PC and Switch; 4 BAFTA nominations (2015); IGF 2015 Excellence in Narrative (Wikipedia).

## Story and quest design
- Task split: Meg Jayanth wrote the script per city and journey (world, characters, language, voices); Jon Ingold added logic to each script (Pocket Gamer).
- "Mild peril" tone, not grim (Game Developer). The premise supplied goals, scoring, travel, luggage and money mechanics (Pocket Gamer).
- Text chosen because it allows ambitious stories without game mechanics restricting the world; a map layer shows that choices branch; the map also shows where other players are (Pocket Gamer).
- Tooling: same inklewriter technology as Sorcery! (inkle blog). The language ink (MIT licence, compiles to JSON, C# runtime and inkjs, Inky editor) came out of inkle's work ([ink on GitHub](https://github.com/inkle/ink), [inkle ink page](https://www.inklestudios.com/ink/)). ink basics: knots, stitches, gathers re-join branches, conditions can test visit counts, variables hold state ([WritingWithInk](https://github.com/inkle/ink/blob/master/Documentation/WritingWithInk.md)).
- Event selection rules were not documented in the pages read.

## Enemy and opponent intelligence
- No AI opponent. Threats are authored events (pirates, police, misfortune per [inkle blog](https://www.inklestudios.com/2014/04/01/eighty-days)); the real opponent is the calendar and Fogg's health.
- Difficulty is the route graph itself: shortcuts differ per playthrough (inkle blog: mixes authored and procedurally generated content so each playthrough has different routes and shortcuts).

## Feel
- Reading on a phone with short choice units; map as the primary interface; steampunk flavor (sapient mechanical transport, a walking city on four legs) (Wikipedia).
- Price on launch: $4.99 / GBP 2.99 on iOS (Pocket Gamer).
- Telegraph: "one of the finest examples of branching narrative yet created" (Wikipedia).

## Primitives to steal
1. **Randomly authored world.** Rule: hand-write all nodes and edges (city x journey) at far greater volume than one run shows (~2 % per circuit per Wikipedia). Why: replay feels new while every beat is authored. Not when: events depend tightly on each other (Papers, Please lesson, recall).
2. **Husbandable resource set.** Rule: time + money + luggage + a relationship stat, each plot-justified. Not when: you add a number with no story reason.
3. **Soft-fail ending.** Rule: missing the deadline still ends well. Why: replay is voluntary, not punished. Not when: stakes need a hard fail.
4. **Writer/logic split.** Rule: writer drafts text per node, designer adds conditions afterward (Pocket Gamer). Why: parallel work.
5. **Map as choice proof.** Rule: show branching on a map so players see choices exist (Pocket Gamer).
6. **Tooling as asset.** Rule: build the narrative language once (inklewriter then ink) and reuse across games.

## What the designers said
- Ingold: more content than any player can be bothered to play ([Game Developer](https://gamedeveloper.com/design/threats-luggage-and-mild-peril-designing-i-80-days-i-)).
- Ingold: "It's fundamentally a really playable roguelike which is not randomly generated but is in fact randomly authored" (same).
- Humfrey: "make sure the canvas is completely covered in paint, and then you've started" ([Pocket Gamer](http://www.pocketgamer.biz/rewriting-the-text-adventure-the-making-of-80-days/)).

## Sources
- https://en.wikipedia.org/wiki/80_Days_(2014_video_game)
- https://gamedeveloper.com/design/threats-luggage-and-mild-peril-designing-i-80-days-i-
- https://www.inklestudios.com/2014/04/01/eighty-days
- http://www.pocketgamer.biz/rewriting-the-text-adventure-the-making-of-80-days/
- https://github.com/inkle/ink
- https://github.com/inkle/ink/blob/master/Documentation/WritingWithInk.md
- https://www.inklestudios.com/ink/
- https://en.wikipedia.org/wiki/Inkle_(company)
- (not an article: Game Developer postmortem URL returned a news index)
