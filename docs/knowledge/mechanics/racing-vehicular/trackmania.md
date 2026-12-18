# Trackmania (2003-2020, Nadeo)
> Researched 2026-12-18. (recall) = unverified memory. Web search budget ran out mid-lane; no GDC or physics-design talk reached. Covers the series with weight on Nations (2006) and Trackmania (2020).

## Core loop and session shape
- Time-attack on short authored tracks: race to checkpoint arches and the finish, restart instantly, beat medal times and your ghost. Nations: bronze/silver/gold medals per track plus a "Nadeo record" ([Wikipedia Nations](https://en.wikipedia.org/wiki/TrackMania_Nations)).
- Multiplayer is concurrent time trials: cars can be shown or hidden but do not collide ([Wikipedia](https://en.wikipedia.org/wiki/Trackmania)).
- Seasonal 2020 loop: a campaign of 25 tracks rotating every 3 months, a permanent 25-track Training campaign, a daily Track of the Day, and the Cup of the Day: 15-minute time-attack seeding, then knockout rounds in divisions of 64; eliminations 4 per round from 64 to 17 players, 2 from 16 to 9, then 1 ([Wikipedia 2020](https://en.wikipedia.org/wiki/Trackmania_(2020_video_game))).
- Nadeo's own pillars: universal racing with four arrow keys, a track creator, competitions from casual to pro ([Ubisoft News](https://news.ubisoft.com/en-us/article/2TT6868Gzx9cZpbqOVXCJn/trackmania-nations-remake-revealed)).

## Abilities and player possibilities
- Verbs: steer, accelerate, brake, restart, respawn at checkpoint; in mid-air brake or accelerate to adjust trajectory ([Wikipedia Nations](https://en.wikipedia.org/wiki/TrackMania_Nations)). Nations has four drive buttons, two restart buttons and a horn.
- One car in Nations (F1-style single seater, low suspension, rolls over); the 2020 base has Stadium with Snow, Rally, Desert returning each with a new car ([Wikipedia Nations](https://en.wikipedia.org/wiki/TrackMania_Nations), [Wikipedia 2020](https://en.wikipedia.org/wiki/Trackmania_(2020_video_game))).
- Build space is the track: surface blocks change car behaviour (new surfaces and special blocks in 2020), gates that cut engine or speed the car, and a "fragile" block that makes the car sensitive to collisions ([Ubisoft News](https://news.ubisoft.com/en-us/article/2TT6868Gzx9cZpbqOVXCJn/trackmania-nations-remake-revealed), [Gamereactor](https://www.gamereactor.eu/trackmania-it-was-the-right-time-to-press-the-restart-button/), [WCCFTech](https://wccftech.com/trackmania-preview/)).
- Mastery ceiling is the line: players find shortcuts and "cuts"; Castelnerac floated a puzzle campaign "where you need to find the best cut" ([Gamereactor](https://www.gamereactor.eu/trackmania-it-was-the-right-time-to-press-the-restart-button/)). Sources do not document the physics model (recall: determinism and slide/bounce tricks make this the real depth).

## Progression and balancing
- No economy in play; progression is medals, rankings and trophies. Nations: ~100 pre-built tracks in three tiers (beginner, advanced, expert); the editor has all blocks unlocked from the start ([Wikipedia Nations](https://en.wikipedia.org/wiki/TrackMania_Nations)).
- Trophies carry point values by level: Cup of the Day div 1 win = trophy 7 worth 1,000,000 points; first in the official campaign = trophy 9 worth 100,000,000 ([Wikipedia 2020](https://en.wikipedia.org/wiki/Trackmania_(2020_video_game))). Exponential-looking point ladder.
- Business as balance: free base, paid access. Standard 8.59 GBP/year (Track of the Day, 365 yearly tracks), Club 25.99/yr (preview prices) ([WCCFTech](https://wccftech.com/trackmania-preview/)); 2024 Club price cut 29.99 to 19.99 USD, starter access cut from 25 maps to 10 ([Wikipedia 2020](https://en.wikipedia.org/wiki/Trackmania_(2020_video_game))).
- Reach: Nations free, 400k registered by Feb 2006 (a month after Jan 27 release), 30 million installs and 4 million accounts by April 2008 ([Wikipedia Nations](https://en.wikipedia.org/wiki/TrackMania_Nations)).

## Story and quest design
- No narrative. The "quest" is the campaign list and seasonal rotation; structure is the story (new season = new content, past campaigns remain with locked leaderboards) ([Wikipedia 2020](https://en.wikipedia.org/wiki/Trackmania_(2020_video_game))).
- Content is authored by players: tracks, blocks, objects, scripts (ManiaScript in Canyon); 150,000+ tracks and hundreds of cars by 2013 era; players ran banks, casinos and tournaments ([PC Gamer](https://www.pcgamer.com/uk/mad-mad-world/), [Wikipedia](https://en.wikipedia.org/wiki/Trackmania)).
- Planned: a "puzzle campaign" ([Gamereactor](https://www.gamereactor.eu/trackmania-it-was-the-right-time-to-press-the-restart-button/)).

## Enemy and opponent intelligence
- No AI opponents; the opponent is the clock and recorded humans. Checkpoint ghosts: at every respawn you race your best ghost, and keep velocity when respawning at checkpoints ([Ubisoft News](https://news.ubisoft.com/en-us/article/2TT6868Gzx9cZpbqOVXCJn/trackmania-nations-remake-revealed)).
- Cars pass through each other in Nations, so no interference and no griefing ([Wikipedia Nations](https://en.wikipedia.org/wiki/TrackMania_Nations)).
- Medal times set by the track author act as difficulty authoring (recall: author medal is validated by the creator).

## Feel
- Instant restart is the core feel lever (two dedicated restart buttons in Nations) ([Wikipedia Nations](https://en.wikipedia.org/wiki/TrackMania_Nations)). Keeping velocity on checkpoint respawn removes punishment for practicing a section ([Ubisoft News](https://news.ubisoft.com/en-us/article/2TT6868Gzx9cZpbqOVXCJn/trackmania-nations-remake-revealed)).
- Control is minimal (four arrows) so skill expression is route and timing, not button count.
- Replays and tracks share the .gbx file format, so a replay reproduces exactly (recall: relies on deterministic simulation) ([Wikipedia](https://en.wikipedia.org/wiki/Trackmania)).
- Netcode and servers were unstable at 2020 launch, later patched ([Wikipedia 2020](https://en.wikipedia.org/wiki/Trackmania_(2020_video_game))).

## Primitives to steal
1. **Instant restart + checkpoint ghost**: restart is one key; a respawn retains velocity; you race your own best ghost. Turns practice into a loop with no friction. Needs deterministic or ghost-recordable sim; not for games where run state is large.
2. **Medal ladder on one metric**: bronze/silver/gold/author thresholds per track. Gives three goals per track without new content. Needs credible target times (author-validated).
3. **Seeding then knockout cup**: 15-minute time-attack seeding feeding knockout rounds in divisions of 64, eliminations 4/2/1 as the field narrows. A shape for any async-to-live event. Not for tiny populations.
4. **Authoring as content engine**: all blocks unlocked from the start, shared file format, daily Track of the Day curated from peer-reviewed submissions. Replaces studio content cost with tools ([Ubisoft News](https://news.ubisoft.com/en-us/article/2TT6868Gzx9cZpbqOVXCJn/trackmania-nations-remake-revealed)). Not for projects that cannot moderate.
5. **Ghost-only multiplayer**: opponents never collide, only compete on time. Removes griefing and lets 250 players share a track (record: 250 players in an online race, Nations Forever) ([Wikipedia Nations](https://en.wikipedia.org/wiki/TrackMania_Nations)).

## What the designers said
- Castelnerac: Nadeo "innovated with naivety"; the game's identity came from their own tools and blocks, not a genre template ([CNC](https://www.cnc.fr/jeu-video/actualites/florent-castelnerac---avec-nadeo-on-innovait-avec-naivete_984395)).
- Castelnerac sees creators as the source of the series' real fun and wants "tools for the masses" (writer's paraphrase) ([AV Club](https://www.avclub.com/inside-trackmania-talking-with-nadeos-florent-cast)).
- On the 2020 game: "the right time for the studio to press the restart button" ([Gamereactor](https://www.gamereactor.eu/trackmania-it-was-the-right-time-to-press-the-restart-button/)).

## Sources
Read: [Wikipedia Nations](https://en.wikipedia.org/wiki/TrackMania_Nations), [Wikipedia Trackmania](https://en.wikipedia.org/wiki/Trackmania), [Wikipedia 2020](https://en.wikipedia.org/wiki/Trackmania_(2020_video_game)), [Wikipedia Nadeo](https://en.wikipedia.org/wiki/Nadeo), [Ubisoft News](https://news.ubisoft.com/en-us/article/2TT6868Gzx9cZpbqOVXCJn/trackmania-nations-remake-revealed), [Gamereactor](https://www.gamereactor.eu/trackmania-it-was-the-right-time-to-press-the-restart-button/), [WCCFTech](https://wccftech.com/trackmania-preview/), [CNC](https://www.cnc.fr/jeu-video/actualites/florent-castelnerac---avec-nadeo-on-innovait-avec-naivete_984395), [AV Club](https://www.avclub.com/inside-trackmania-talking-with-nadeos-florent-cast), [PC Gamer](https://www.pcgamer.com/uk/mad-mad-world/) (excerpt only).
