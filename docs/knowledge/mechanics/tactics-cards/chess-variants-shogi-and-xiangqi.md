# Chess variants: Shogi and Xiangqi (Shogi c. 16th century in modern form; Xiangqi Southern Song form, older roots)

Depth note: only Wikipedia-class sources could be fetched this session; no designer or player-interview sources exist for ancient games, so "What the designers said" is replaced by what the sources record of rule history.

## Core loop and session shape
- Two-player perfect-information alternating moves. Shogi: 9x9, 20 pieces each, black (sente) moves first ([WP Shogi](https://en.wikipedia.org/wiki/Shogi)). Xiangqi: 9x10 intersections, river in the middle, palaces; red moves first in modern tournaments ([WP Xiangqi](https://en.wikipedia.org/wiki/Xiangqi)).
- Shogi averages about 115 moves (about 140 half-moves) vs about 70 in chess; draws about 2-3% in pro play vs over 50% in chess ([WP Computer shogi](https://en.wikipedia.org/wiki/Computer_shogi), [WP Shogi](https://en.wikipedia.org/wiki/Shogi)).
- Game-tree complexity (log10): chess 123, shogi 226, xiangqi 150, go 505; state space 44, 71, 40, 170 ([WP Game complexity](https://en.wikipedia.org/wiki/Game_complexity)).

## Abilities and player possibilities
- Shogi drops: a captured piece goes to hand and may be placed on any legal empty square as a move; drops are unpromoted and a dropped pawn may not mate ([WP Shogi](https://en.wikipedia.org/wiki/Shogi)). Restrictions: two unpromoted pawns per file banned; pawns/lances not on last rank; knights not on last two.
- Promotion in the last three ranks: rook becomes dragon, bishop becomes horse, silver/knight/lance/pawn become gold-like; gold and king cannot promote (same).
- Xiangqi: cannon captures only by jumping exactly one screen; horse can be hobbled by an adjacent piece; elephant blocked at its eye and confined to its side; soldier gains sideways move after the river; generals confront ("flying general") rule ([WP Xiangqi](https://en.wikipedia.org/wiki/Xiangqi)).
- Strategy: shogi pawns capture forward so there are no pawn chains; drops let pawns repair or sacrifice; "castling" is a multi-move formation, not a move ([WP Shogi](https://en.wikipedia.org/wiki/Shogi)).
- Xiangqi: middle file vital but well defended; attacks shift to a flank; initiative matters; sacrifices mostly tactical ([WP Xiangqi](https://en.wikipedia.org/wiki/Xiangqi)).

## Progression and balancing
- Approximate xiangqi piece values: soldier 1 (2 after river), advisor 2, elephant 2, horse 4, cannon 4, chariot 9; position-dependent; horse+cannon worth more than two horses or two cannons (same).
- Shogi pieces: the source gives no numeric values. In impasse, rook/bishop count 5 points and other non-king pieces 1; fewer than 24 loses under the official rule (WP Shogi).
- Handicap: shogi stronger side (uwate) removes pieces from 1-2 up to 10 (rook, bishop, golds, silvers, knights, lances) (same). Ranks: amateur 15 kyu to 8 dan; pro 4 to 9 dan (same). Xiangqi rating similar to Elo; top China ratings in 2012 were 2667 and 2529 (WP Xiangqi).
- Repetition: shogi four-fold repetition draws, perpetual check illegal and loses; xiangqi bans perpetual check and perpetual chase of unprotected pieces, with tolerances of 6/12/18 consecutive checks or chases by 1/2/3 pieces in club rules (WP).

## Story and quest design
- Not applicable as narrative. Source of narrative: history. Drops origin is undocumented; a 13th-century text implies no drops yet; chu shogi rivalled sho shogi until sho shogi added drops ([WP Shogi](https://en.wikipedia.org/wiki/Shogi)).
- Xiangqi's modern form dates to Southern Song; likely descended from chaturanga; Korean janggi derived from it (WP Xiangqi).

## Enemy and opponent intelligence
- Shogi engines: top human pros began losing to computers in 2013; Ponanza beat Meijin Sato in 2017; AlphaZero beat elmo 90-8 with 2 draws; Floodgate top rating rose from 3054 (2011) to 4238 (2018) ([WP Computer shogi](https://en.wikipedia.org/wiki/Computer_shogi), [WP Shogi](https://en.wikipedia.org/wiki/Shogi)).
- Why shogi AI is harder: drops raise branching factor, unstable positions complicate search cutoff, endgame tablebases impractical, so tsumeshogi solvers are used instead (WP Computer shogi).
- Xiangqi engines talk UCI/UCCI/QH/WB protocols with separate GUIs; a 2004 projection expected top humans beaten before 2010 (WP Xiangqi).

## Feel
- Shogi pieces are same-colored wedge tokens identified by orientation and kanji, so captured pieces change allegiance by re-pointing (recall, widely known; not in the fetched text).
- Xiangqi readability: pieces sit on intersections; palace diagonals and river mark zones (WP Xiangqi).
- Time controls in shogi: amateurs one hour plus three minutes per move in a 2011 computer match (WP Shogi).

## Primitives to steal
1. **Capture-to-reserve drops** - captured pieces become your placeable resource (shogi). Keeps material alive, sharply increases comps/branching (10^226). Not for games needing a short readable board or AI budget.
2. **Promotion zone** - a region where pieces upgrade; gives direction to advance and rewards trading into it. Not when the board is small.
3. **Screened capture (cannon)** - an attack needing a blocker; creates battery-style tactics and makes unit order matter.
4. **Movement blockers (hobbled horse, blocked elephant)** - adjacency can neuter a unit; you defend by body placement.
5. **Anti-perpetual rules** - explicit loss for perpetual check/chase, so stalling cannot draw; relevant to any loop where AI or players can kite endlessly.
6. **Handicap by piece removal** - clean difficulty scaling between unequal players; reuse for asymmetric difficulty in tactics games.

## What the designers said
- Not available: no designers exist for these games. The source records that "material advantage and piece exchanges are more important in chess than in shogi" because of drops ([WP Shogi](https://en.wikipedia.org/wiki/Shogi)).

## Sources
- [Wikipedia: Shogi](https://en.wikipedia.org/wiki/Shogi)
- [Wikipedia: Xiangqi](https://en.wikipedia.org/wiki/Xiangqi)
- [Wikipedia: Computer shogi](https://en.wikipedia.org/wiki/Computer_shogi)
- [Wikipedia: Game complexity](https://en.wikipedia.org/wiki/Game_complexity)
