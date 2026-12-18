# The Sims (2000, Maxis)

## Core loop and session shape
- Open-ended household simulation: manage Sims' needs, skills, careers and relationships in a house you can build. The base game has no defined goal or win condition ([Wikipedia: The Sims](https://en.wikipedia.org/wiki/The_Sims), [Wikipedia: The Sims (video game)](https://en.wikipedia.org/wiki/The_Sims_(video_game))).
- Three modes: Live (direct control), Build and Buy (time pauses). Each family starts with 20,000 simoleons, enough for a small house or a vacant lot ([Wikipedia: video game](https://en.wikipedia.org/wiki/The_Sims_(video_game))).
- Rhythm: a daily cycle of needs, work schedule and bills, with the player alternating between care (Live) and spending (Buy).
- Origin: Wright lost his home in the 1991 Oakland firestorm and rebuilt; the concept began as an architecture simulator in which Sims existed to evaluate houses, then characters took over. Codenamed "Project X", built in the background while Maxis finished SimCity 2000; Wright got one lent programmer, Jamie Doornbos. A focus group reacted poorly ([Wikipedia: video game](https://en.wikipedia.org/wiki/The_Sims_(video_game)), [Wikipedia: Will Wright](https://en.wikipedia.org/wiki/Will_Wright_(game_designer))).
- Scale: over 6.3 million copies by March 2002, top-selling PC game at that time; almost 60% of players female per a 2008 report (Wikipedia: video game).

## Abilities and player possibilities
- Verbs: queue actions for a Sim, cancel queued actions, build walls and rooms on a tile grid, buy objects (150+ items in eight categories: seating, surfaces, decorations, electronics, appliances, plumbing, lighting, miscellaneous), schedule skill practice (exercise, reading, creativity, logic), socialise, hold jobs, sell home-made art ([Wikipedia: video game](https://en.wikipedia.org/wiki/The_Sims_(video_game))).
- Free will is optional: with it on, Sims act autonomously and the player can cancel the queue; they still need explicit commands to pay bills, find jobs, exercise or conceive ([Wikipedia: video game](https://en.wikipedia.org/wiki/The_Sims_(video_game))).
- Needs and skills: Sims have needs such as hygiene and eating, neglect can kill; eight motives and six skills are the usual list (recall; exact set not verified in a fetched source).
- Careers: promotions depend on skills and friendships; each promotion changes job title, wage and hours ([Wikipedia: video game](https://en.wikipedia.org/wiki/The_Sims_(video_game))).
- Economy loop: objects cost money, better objects raise need recovery rates, jobs pay for objects, jobs need skills and friends, skills and friends need free time (recall for rates; loop structure from Wikipedia above).
- Mastery: the player is a house designer and time manager; the optimisation puzzle is room layout and schedule. Design intent is the player in the design role, with many ways to solve problems ([Wikipedia: Will Wright](https://en.wikipedia.org/wiki/Will_Wright_(game_designer))).

## Progression and balancing
- No fixed progression. The pressure is need decay plus bills; progression is career levels and house upgrades.
- Wright's stated approach: simple rules with elements form "possibility spaces"; games that cannot be won or lost are "software toys"; "failure is a better teacher than success" ([Wikipedia: Will Wright](https://en.wikipedia.org/wiki/Will_Wright_(game_designer))).
- Early autonomy problem: the original AI was "too good", so "almost anything the player did was worse than the Sims running on autopilot" ([PC Gamer headline, article body not retrievable](https://www.pcgamer.com/games/the-sims/will-wright-says-the-original-sims-ai-was-actually-too-good-almost-anything-the-player-did-was-worse-than-the-sims-running-on-autopilot)). Free will therefore became optional and needs explicit commands (Wikipedia above).
- Decay rates per motive: not found in a fetched source; do not quote numbers.
- Expansion-driven content: 7 expansions for the first game from 2000 to 2003; EA backed the project because of expansion potential ([Wikipedia: Maxis](https://en.wikipedia.org/wiki/Maxis)). Maxis released modding tools before launch ([Wikipedia: video game](https://en.wikipedia.org/wiki/The_Sims_(video_game))).

## Story and quest design
- Player-authored narrative: "a story may emerge from the actions of the player"; the player is closer to author than reader, though emergent narrative "would only partially be created by the player" ([Wikipedia: Emergent gameplay](https://en.wikipedia.org/wiki/Emergent_gameplay)).
- Social systems were added when the team found character interaction compelling: visits between houses and long-term relationships ([Wikipedia: video game](https://en.wikipedia.org/wiki/The_Sims_(video_game))). Later games added aspirations, wants and fears (The Sims 2) and small wishes offered as optional opportunities (The Sims 3) ([Wikipedia: The Sims](https://en.wikipedia.org/wiki/The_Sims)).
- A 1999 E3 demo where two female Sims kissed at a wedding led to relationship rules depending on player actions (Wikipedia: video game): emergent behaviour shaped design.
- Satire of U.S. consumer culture was a stated intent ([Wikipedia: The Sims](https://en.wikipedia.org/wiki/The_Sims)); the buy loop is the commentary.

## Enemy and opponent intelligence
- The opponent is the Sims' own needs. AI is a utility system: each Sim has current needs, each object or activity carries a score for satisfying a need, and the combined values rank the possible actions; this was among the first visible uses of utility AI in games ([Wikipedia: Utility system](https://en.wikipedia.org/wiki/Utility_system)).
- The Sims 3 changed selection to a modified Boltzmann distribution with a "temperature" (low when happy so the best action usually wins, high when unhappy so low-utility actions become likelier) and added personality traits as preferences (same page).
- Influences named for the AI: Alexander's A Pattern Language, Maslow's 1943 hierarchy of needs and Hampden-Turner's Maps of the Mind ([Wikipedia: The Sims](https://en.wikipedia.org/wiki/The_Sims)).
- Objects advertise what they satisfy (the "smart object" idea): the Wikipedia utility article describes this without the term; the exact mechanism details beyond that are (recall).

## Feel
- Pre-rendered dimetric houses and objects with 3D-rendered Sims; square-tile grid; walls can cross tiles diagonally ([Wikipedia: video game](https://en.wikipedia.org/wiki/The_Sims_(video_game))).
- Abstraction as invitation: Scott McCloud's Understanding Comics influenced the use of abstraction to draw players in (same page). Sims speak "Simlish", a design choice to avoid translated dialogue (recall).
- Action queue at the top of the screen with cancel gives control without micromanagement; need bars give readable state (queue from Wikipedia; bar readability recall).
- Soundtrack with 37 tracks; build-mode tracks by a jazz pianist (Wikipedia: video game).

## Primitives to steal
- **Need Bars With Decay.** Each need is a bar that decays; the lowest bar drives behaviour and mood. Why: readable pressure with no scripting. Not when needs would be a tedious chore; keep count small. Exact decay values not sourced here.
- **Advertising Objects.** Objects broadcast what need they satisfy and how well; the agent scores and picks. Why: new content equals new object data, no agent code ([Wikipedia: Utility system](https://en.wikipedia.org/wiki/Utility_system)). Not when objects must have unique scripted behaviours.
- **Optional Free Will.** Autonomy that can be switched off or cancelled by the player queue, but which does not do everything (bills, jobs need commands). Why: avoids the "autopilot beats the player" failure. Not in games that want pure automation.
- **Software Toy Framing.** No win or loss, many solution paths, failure as teacher. Why: players invent goals and stories. Not for goal-driven audiences without an optional goal layer (later Sims added wants and wishes).
- **Boltzmann Selection by Mood.** Choose actions by softmax with temperature tied to happiness. Why: unhappy agents act erratically, which reads as personality. Not where agents must be predictable ([Wikipedia: Utility system](https://en.wikipedia.org/wiki/Utility_system)).
- **Emergence From Expressive Tools.** Give relationship, build and object tools and let rare surprises (the E3 wedding) steer design. Not when moderation of emergent content is costly.

## What the designers said
- Wright: players should be in "the design role" and a game's solution space should be large enough for ownership ([Wikipedia: Will Wright](https://en.wikipedia.org/wiki/Will_Wright_(game_designer))).
- Wright on his games: "failure is a better teacher than success" (same page).
- Wright, on the original AI: it was "too good", most player actions were worse than autopilot ([PC Gamer headline](https://www.pcgamer.com/games/the-sims/will-wright-says-the-original-sims-ai-was-actually-too-good-almost-anything-the-player-did-was-worse-than-the-sims-running-on-autopilot)).

## Sources
Fetched and read: [Wikipedia: The Sims](https://en.wikipedia.org/wiki/The_Sims), [Wikipedia: The Sims (video game)](https://en.wikipedia.org/wiki/The_Sims_(video_game)), [Wikipedia: Utility system](https://en.wikipedia.org/wiki/Utility_system), [Wikipedia: Will Wright](https://en.wikipedia.org/wiki/Will_Wright_(game_designer)), [Wikipedia: Maxis](https://en.wikipedia.org/wiki/Maxis), [Wikipedia: Emergent gameplay](https://en.wikipedia.org/wiki/Emergent_gameplay), [PC Gamer](https://www.pcgamer.com/games/the-sims/will-wright-says-the-original-sims-ai-was-actually-too-good-almost-anything-the-player-did-was-worse-than-the-sims-running-on-autopilot) (headline only). Failed: Grand Text Auto (cert error), Sims wikis (404/402/403), StrategyWiki (403), GDC Vault. Motive decay, mood formulas and career tables are NOT sourced; search budget ran out.
