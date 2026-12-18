# Total War: Shogun 2 (2011, Creative Assembly)

Research note: web search was unavailable for this lane (budget exhausted) and most review sites, wikis and archives refuse automated fetches. Sources are Wikipedia, the Steam store page and the Creative Assembly article; developer talks and postmortems could not be reached. Many specifics are therefore (recall) and the share is high for the AI and feel sections.

## Core loop and session shape
- Two layers: a turn-based campaign map of Japan and real-time 3D battles; the player is both clan leader and field general ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2), [Steam](https://store.steampowered.com/app/34330/Total_War_SHOGUN_2/)).
- Campaign: manage settlements, recruitment, economy and tech; use diplomacy and agents; fight battles at chosen moments ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)). Ten warlords compete to become shogun ([Steam](https://store.steampowered.com/app/34330/Total_War_SHOGUN_2/)).
- Campaigns start with 1,000 Koku in the pre-order bonus; Realm Divide fires when the player holds Kyoto four turns or reaches maximum clan fame, after which surviving AI clans declare war and ally against the player ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)). It is a rubber band against snowballing.
- Session shape: a single battle is 10-30 minutes (recall); a full campaign is dozens of hours (recall). The Warscape engine supports up to 56,000 soldiers in one battle ([Wikipedia series](https://en.wikipedia.org/wiki/Total_War_(video_game_series))).
- Multiplayer: battles up to 8 players, 2-player campaigns co-op or competitive ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)).

## Abilities and player possibilities
- Agents: ninja (scout, sabotage, assassinate), geisha (assassinate), metsuke (oversight, bribery, counter-espionage), monks/missionaries (inspire, religion, convert enemy agents) ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)). They give a non-combat verb set to play around battles.
- RPG layer: generals and agents gain experience and unlock traits and abilities; the engine adds hero units, multi-stage sieges and a rotating 3D campaign map ([Steam](https://store.steampowered.com/app/34330/Total_War_SHOGUN_2/)). Family politics affect loyalty ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)).
- Tech: "Mastery of the Arts" splits into Bushido (military) and Way of Chi (economy, religion, agent reforms) ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)). Two trees prevent one currency dominating.
- Religion: Shinto-Buddhism enables warrior monks; Catholicism gives trade and early firearms; mismatched religion in a province causes unrest (same source).
- Units: cheap ashigaru versus costlier samurai needing specific buildings; siege (mangonels, European cannons); naval boarding fights ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)). Reviewers praised simplified troop variety (PC Gamer's Bickham, same source).
- Weather: fog cuts visibility, heavy rain hurts missile troops; winter and far-sea attrition punish careless movement (same source). Castles have tiers, so sieges are courtyard fights (same source).
- Mastery ceiling: flanking and formation matter more than in typical RTS ([Wikipedia series](https://en.wikipedia.org/wiki/Total_War_(video_game_series))); also pausing, unit micro, agent timing (recall).
- Fall of the Samurai: 1864-1876, turns per year 4 to 24, research in 4 tiers, civil vs military reforms, allegiance (Imperial, Shogunate, Republic) replaces religion, player-aimed artillery and warships ([Wikipedia FotS](https://en.wikipedia.org/wiki/Fall_of_the_Samurai)).

## Progression and balancing
- Economy: koku from provinces, trade and buildings; building chains per province (recall; fetched sources give no tables).
- Ashigaru are cheap and quick to recruit; samurai cost more and require specific buildings, so an army's quality is gated by province infrastructure ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)).
- Counters follow the usual melee/ranged/cavalry/siege wheel plus morale (recall; morale breaks armies before annihilation).
- Snowball control: Realm Divide at four turns holding Kyoto or max fame ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)); in FotS, higher research tiers raise provincial unrest, a growth tax ([Wikipedia FotS](https://en.wikipedia.org/wiki/Fall_of_the_Samurai)).
- Difficulty: critics praised that the AI was challenging at higher settings ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)); campaign difficulty levels adjust AI aggression and bonuses (recall).
- Score and sales: Metacritic 90/100; 600,000 units sold in Europe and North America by 31 March 2011 ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)).

## Story and quest design
- Story is emergent: a clan-vs-clan campaign with a historical start and a win by territory or Shogun title (recall). No scripted missions; the "quest" is the conquest goal.
- Tutorial uses a ninth faction (Wikipedia notes eight playable plus one tutorial in the base edition) ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)).
- Fall of the Samurai gives a war narrative (Boshin War): control of Kyoto and Edo and dominance decide the war; allegiance mismatch causes public order penalties ([Wikipedia FotS](https://en.wikipedia.org/wiki/Fall_of_the_Samurai)).
- Characters accrue traits and relationships so the player's own dynasty tells stories (recall).
- Historical battles are separate scenarios (recall).

## Enemy and opponent intelligence
- Steam markets "a new AI system inspired by Sun Tzu's Art of War" ([Steam](https://store.steampowered.com/app/34330/Total_War_SHOGUN_2/)). Critics said the AI improved markedly over Empire on both campaign map and battlefield ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)).
- Realm Divide turns the whole AI world into a coalition against a leading player ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)). In FotS, founding a republic causes other factions to gradually declare war ([Wikipedia FotS](https://en.wikipedia.org/wiki/Fall_of_the_Samurai)).
- Battle AI: scripted formations, flanking and retreat when outmatched (recall); it is known to be weaker at sieges than in open field (recall).
- Agent AI also conducts assassinations and counter-spying, so the player must guard generals (recall).

## Feel
- Cinematic camera and sound make big battles legible: unit banners, formations and weather read from far away (recall).
- Pause-and-order flow in real time; units keep orders until morale breaks (recall).
- Rain and fog change visibility ([Wikipedia](https://en.wikipedia.org/wiki/Total_War:_Shogun_2)).
- Naval battles show the Japanese "floating castle" warships (same source).
- Player-aimed artillery in FotS from a third-person view ([Wikipedia FotS](https://en.wikipedia.org/wiki/Fall_of_the_Samurai)).

## Primitives to steal
- **Two-Scale Loop (map plus tactical)**: slow turn-based strategic decisions feed real-time encounters. Gives meaningful stakes per fight; avoid if the tactical layer cannot be auto-resolved for tired players.
- **Coalition Rubber Band (Realm Divide)**: when the player holds a key place for four turns or hits max fame, all AI factions ally. Stops snowball finales; avoid if it feels arbitrary and unannounced.
- **Dual Tech Trees**: Bushido (military) vs Way of Chi (economy/religion/agents). Forces trade-offs with different currencies.
- **Agent Verbs With Odds**: spies/assassins act on the map with success chances the player raises. Gives non-combat players a game.
- **Weather-Modified Combat**: fog and rain alter range and sight; attrition by season. Cheap variety; needs UI cues.
- **Escalating Reform Cost (FotS)**: higher research tier raises unrest, so power has a built-in social price.

## What the designers said
- Developer quotes were not reachable in this pass. The marketing line calls the AI "inspired by Sun Tzu's Art of War" ([Steam](https://store.steampowered.com/app/34330/Total_War_SHOGUN_2/)).
- Michael Simpson is credited as the driving creative force of the Total War series ([Wikipedia](https://en.wikipedia.org/wiki/Creative_Assembly)).
- Shogun 2 was the first game to put "Total War" as the main title, meant to raise brand awareness (same source).

## Sources
- https://en.wikipedia.org/wiki/Total_War:_Shogun_2
- https://en.wikipedia.org/wiki/Fall_of_the_Samurai
- https://en.wikipedia.org/wiki/Total_War_(video_game_series)
- https://en.wikipedia.org/wiki/Creative_Assembly
- https://store.steampowered.com/app/34330/Total_War_SHOGUN_2/
