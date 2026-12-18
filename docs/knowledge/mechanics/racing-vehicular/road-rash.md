# Road Rash (1991 Genesis original; 1994 3DO remake, Electronic Arts)
> Research note: web search budget ran out; design-interview pages were not reachable. All facts come from Wikipedia articles on the 1991 game, Road Rash II, Road Rash 3, the 1994 version and the series. Items marked (recall) are unverified.

## Core loop and session shape
- Ride a motorcycle through five levels; win five races per level; finish third or better (1994) among 14 other racers to advance (in the 1991 article the cutoff is fourth or better) ([Wikipedia 1994](https://en.wikipedia.org/wiki/Road_Rash_(1994_video_game)), [Wikipedia 1991](https://en.wikipedia.org/wiki/Road_Rash_(video_game))).
- Cash prizes fund bike purchases and upgrades; repair bills and police fines drain money; if you cannot pay, the game ends ([Wikipedia 1994](https://en.wikipedia.org/wiki/Road_Rash_(1994_video_game))).
- Modes in 1994: Big Game Mode (campaign) and Thrash Mode (any track, any difficulty); two players alternate; Windows adds up to eight online.
- Genesis games saved progress by password ([Wikipedia 1991](https://en.wikipedia.org/wiki/Road_Rash_(video_game))).

## Abilities and player possibilities
- Punch the nearest rider by default; hold a direction for a backhand or kick ([Wikipedia 1994](https://en.wikipedia.org/wiki/Road_Rash_(1994_video_game))).
- Take a weapon (club, chain) by hitting an opponent mid-swing. Road Rash II added chains; Road Rash 3 added nunchaku, crowbars, maces, cattle prods and oil cans, with maces, prods and oil cans having ten charges each ([Wikipedia II](https://en.wikipedia.org/wiki/Road_Rash_II), [Wikipedia 3](https://en.wikipedia.org/wiki/Road_Rash_3)).
- Road Rash 3 was the first to let players keep weapons between races and hold several ([Wikipedia series](https://en.wikipedia.org/wiki/Road_Rash_(series))).
- Nitrous: tap accelerate twice on bikes with charges ([Wikipedia 1994](https://en.wikipedia.org/wiki/Road_Rash_(1994_video_game))).
- Build space: bikes differ in weight, speed and steering; Road Rash 3 has 15 bikes with four part upgrades each (engine, chassis, tires, suspension), only once per area ([Wikipedia 3](https://en.wikipedia.org/wiki/Road_Rash_3), [series](https://en.wikipedia.org/wiki/Road_Rash_(series))).
- 1994 characters: smaller ones accelerate faster, larger ones hit harder; characters differ in starting money and some begin with a weapon.
- Risk: crashing into cows, deer, cars or trees ejects you; running out of stamina in fights does too; run back to your bike.

## Progression and balancing
- Starting money $1,000 in Road Rash II and 3; five levels of five races ([Wikipedia II](https://en.wikipedia.org/wiki/Road_Rash_II), [3](https://en.wikipedia.org/wiki/Road_Rash_3)).
- Each level: faster bikes, more aggressive opponents, longer and more dangerous tracks ([Wikipedia 1994](https://en.wikipedia.org/wiki/Road_Rash_(1994_video_game))). Repair bills and fines rise each level and officers appear more often ([Wikipedia II](https://en.wikipedia.org/wiki/Road_Rash_II)).
- Bike damage meter: fill it and the race ends with a bill (1994). Road Rash 3 softens the fail state: unable to pay, you become a repo man or police snitch and must catch a marked opponent; failing ends the game ([Wikipedia 3](https://en.wikipedia.org/wiki/Road_Rash_3)).
- Faster bikes become necessary as levels progress: the economy forces an upgrade cadence.
- Road Rash 3D (1998) shifted toward racing over combat ([Wikipedia series](https://en.wikipedia.org/wiki/Road_Rash_(series))).

## Story and quest design
- Minimal. 1994 added full-motion video and a reputation and gossip system ([Wikipedia series](https://en.wikipedia.org/wiki/Road_Rash_(series))). 1991 added named rivals, police pursuits and cartoon-influenced crash animations ([Wikipedia 1991](https://en.wikipedia.org/wiki/Road_Rash_(video_game))).
- World as structure: California in the original, five US states in II, seven countries in 3 (Australia, Kenya, Japan, Italy, Brazil, Germany, UK); artist Michael Hulme proposed worldwide settings, ten concepts trimmed to seven ([Wikipedia 3](https://en.wikipedia.org/wiki/Road_Rash_3)).
- The repo man/snitch penalty is a mini-quest triggered by failure ([Wikipedia 3](https://en.wikipedia.org/wiki/Road_Rash_3)).

## Enemy and opponent intelligence
- Rival bikers carry weapons and swing them; hitting them mid-swing steals the weapon.
- Sega CD version: the colour of an opponent's stamina meter shows how aggressive they are ([Wikipedia 1994](https://en.wikipedia.org/wiki/Road_Rash_(1994_video_game))): aggression made legible.
- Police: motor officers appear sporadically; if one catches you after a crash the race ends and a fine is deducted. In Road Rash II officers can take damage and fight back, a new feature; a police helicopter in 3 signals that an officer is near ([Wikipedia II](https://en.wikipedia.org/wiki/Road_Rash_II), [3](https://en.wikipedia.org/wiki/Road_Rash_3)).
- Aggression scales with level, not with player performance as far as sources read; rubber-banding unconfirmed (recall).

## Feel
- Genesis road effect used curvature code Dan Geisler reused from his earlier racer Vette!; the road alone took about six months; development lasted about 21 months ([Wikipedia 1991](https://en.wikipedia.org/wiki/Road_Rash_(video_game))).
- Motorcycles allowed more vehicles on screen and more expressive riders; combat was inspired by Grand Prix riders shoving each other (same source).
- Crash animations drew on sports games and cartoons (same source).
- 8-megabit cartridge, up from 5 megabits, enabled split-screen in II ([Wikipedia II](https://en.wikipedia.org/wiki/Road_Rash_II)).
- 1994 audio: licensed alternative rock (Soundgarden, Monster Magnet, Swervedriver) only on Sega CD ([Wikipedia 1994](https://en.wikipedia.org/wiki/Road_Rash_(1994_video_game))).

## Primitives to steal
1. **Take-the-weapon-mid-swing.** Rule: a successful hit on a swinging rival transfers their weapon. Why: the opponent's attack is your reward window; combat rewards timing. Not for: games without close-range contact.
2. **Money as the fail state.** Crash and bust cost currency; only an unpayable bill ends the run ([Wikipedia 1994](https://en.wikipedia.org/wiki/Road_Rash_(1994_video_game))). Why: losses feel real without wiping progress. Not for: when cash is not otherwise needed.
3. **Failure side-quest instead of game over.** Repo man or snitch, catch a marked opponent (Road Rash 3). Why: converts a loss into a task. Not for: strict roguelikes.
4. **Charged pickups.** Ten charges each on heavy weapons: a clear spend limit. Why: readable resource without a UI bar.
5. **Aggression meter colour.** Opponent stamina bar colour shows how aggressive they are. Why: telegraph threat cheaply.
6. **Once-per-area upgrade gating.** Upgrade a part only once per area (Road Rash 3). Why: spreads economy over the campaign.

## What the designers said
- Producer Randy Breen wanted a more accessible racer than Indianapolis 500: The Simulation and proposed motorcycles ([Wikipedia 1991](https://en.wikipedia.org/wiki/Road_Rash_(video_game))).
- Breen said Road Rash 3 outsold previous Genesis Road Rash titles ([Wikipedia 3](https://en.wikipedia.org/wiki/Road_Rash_3)).
- Dan Geisler proposed Road Rash 3 after frustration with another project (same source). Combat blurred the genre for EA management (1991 article).

## Sources
- https://en.wikipedia.org/wiki/Road_Rash_(1994_video_game)
- https://en.wikipedia.org/wiki/Road_Rash_(video_game)
- https://en.wikipedia.org/wiki/Road_Rash_II
- https://en.wikipedia.org/wiki/Road_Rash_3
- https://en.wikipedia.org/wiki/Road_Rash_(series)
