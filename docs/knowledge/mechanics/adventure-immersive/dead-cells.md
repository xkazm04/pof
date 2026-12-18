# Dead Cells (2017 early access / 2018 release, Motion Twin)

## Core loop and session shape
- 2D roguevania: permadeath run through procedurally assembled biomes; dying removes most weapons and upgrades except a few permanent items; cells (currency) are only spent at the end of a section, so dying early loses them; blueprints must be carried out to count ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells)).
- Origin: follow-up to the co-op tower defense Die2Nite; in 2014 they went single-player and cut the preparation phase to focus on constant action; combat took about a year to work out (to end of 2015) ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells)).
- Early access 10 May 2017 at roughly 30-40% complete with tight combat; lead designer Sebastien Benard estimated 40-50% of final features came from early-access feedback; full release 7 Aug 2018 ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells)).
- Route shape: 6 stages; one biome per stage per run; passages between biomes offer blueprints, cells, gear, mutations, healing ([Biomes](https://deadcells.wiki.gg/wiki/Biomes)).

## Abilities and player possibilities
- Kit: two weapon slots, two skill slots (turrets, grenades, traps), amulet, mutations; dodge-roll through enemies, jump over attacks, slam to stun ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells)). About 50 weapons, each iterated to have distinct animation or behavior ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells)).
- Build space = three colored stats: Brutality (quick melee; bleed, fire, oil; no defensive skills), Tactics (ranged, turrets; electricity, poison; low HP), Survival (two-handers, shields, big HP; stun, root, slow, freeze) ([Stats](https://deadcells.wiki.gg/wiki/Stats)).
- Dual-stat items scale from the higher of their two stats; colorless items and dive attacks use your highest stat (tie order Brutality, Tactics, Survival) ([Stats](https://deadcells.wiki.gg/wiki/Stats)).
- Mutations: 56 passive upgrades (12 per color plus 20 colorless), up to 3 slots (one per cleared area), reset cost 1,000 doubling to 8,000 gold ([Mutations](https://deadcells.wiki.gg/wiki/Mutations)). Examples: Vengeance +60% damage 8 s after being hit and 30% less damage taken for 3 s; Counterattack +210 base damage after a parry; Dead Inside doubles max HP but disables healing ([Mutations](https://deadcells.wiki.gg/wiki/Mutations)).
- Design intent: stop players settling on one weapon/skill combo, so roguelike elements push them to try new ones ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells)).

## Progression and balancing
- Scroll of Power: +1 to one stat; Assassin's/Minotaur's/Guardian's scrolls give two-stat choices; Epic scroll +1 to all three (Daily Run); 4 Scroll Fragments = 1 scroll; fragments only appear at 3+ Boss Stem Cells ([Scrolls](https://deadcells.wiki.gg/wiki/Scrolls)).
- Damage scaling: each stat point multiplies DPS by 1.15 compounding, 1.15^(s-1); DPS doubles about every 5 points; Brutality 1 to 20 is 14.23x ([Stats](https://deadcells.wiki.gg/wiki/Stats)).
- Health scaling is quadratic with caps (max HP = 100 x three multipliers; caps about 12.375x Brutality, 7.25x Tactics, 22x Survival; Survival is largest per point) ([Stats](https://deadcells.wiki.gg/wiki/Stats)). So damage is exponential, health has diminishing returns, favoring one dominant stat (wiki advice: put all scrolls in one).
- Boss Stem Cells (0-5) as opt-in difficulty ladder: 1 Hard (fountains only every other passage), 2 Very Hard (cells x2, no fountains), 3 Expert (item level +1, scroll fragments), 4 Nightmare (cells x3, item level +3, mobs detect farther and most teleport to you), 5 Hell (Malaise active, 7th Astrolab stage). Cells earned by beating bosses at current level; changed only at the start ([Boss Stem Cells](https://deadcells.wiki.gg/wiki/Boss_Stem_Cells)).
- Biome tiers: stage 1 tiers 1-3, stage 2 3-7, stage 3 6-13, stage 4 14-20, stage 5 19-24, stage 6 17-27; late game Astrolab tier 37-46 ([Biomes](https://deadcells.wiki.gg/wiki/Biomes)).
- Timed doors reward speed: e.g. Promenade 2 min, Ramparts 8 min, Black Bridge door 15 min, Graveyard 19 min 30 s, Slumbering Sanctuary 26 min ([Biomes](https://deadcells.wiki.gg/wiki/Biomes)).

## Story and quest design
- Story was not planned at first; a minor narrative was added in early access after players found the world compelling, kept vague so players piece it together ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells)).
- The run structure is the quest: runes (Vine, Teleport, Spider, Ram, etc.) are metroidvania gates that open alternative exits, each requiring earlier ones ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells), [Biomes](https://deadcells.wiki.gg/wiki/Biomes)).
- Post-launch narrative via DLC (Bad Seed, Fatal Falls, Queen and the Sea, Return to Castlevania with Konami license) ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells)).

## Enemy and opponent intelligence
- Archetypes: melee chasers, ranged, teleporters (Runner, Dark Tracker), area denial (Hammer bombs, Shocker), self-destruct, supporters (Protector invincibility, Apostate revives, Masker invisibility fog), shielded (Shieldbearer immune frontally unless stunned), ambushers (Scorpion) ([Enemies](https://deadcells.wiki.gg/wiki/Enemies)).
- Telegraphs: visible wind-ups (Thorny roll, Guardian Knight charge), delayed grenades, ground-emergence warning, hop-back cues, charge counts (Librarian laser up to 3x); Dancer delays and re-executes if parried ([Enemies](https://deadcells.wiki.gg/wiki/Enemies)).
- Elites: aura and name tag; higher attack/speed/health plus 20% control resistance; first damage or under 50% HP slows time and knocks you back; random ability from a pool (invisibility, clones at 55% HP, lasers, crystal force field respawning after 6 s, electric cages); gear two levels higher, 6% legendary ([Enemies](https://deadcells.wiki.gg/wiki/Enemies)).
- Difficulty AI: BSC 4+ widens detection range and most mobs teleport to the player ([Boss Stem Cells](https://deadcells.wiki.gg/wiki/Boss_Stem_Cells)). Enemy pools swap with difficulty (Rampagers replace Zombies at BSC III) ([Biomes](https://deadcells.wiki.gg/wiki/Biomes)).
- Level generation: predesigned sections merged in random configurations ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells)); shops and treasure follow predetermined patterns ([Biomes](https://deadcells.wiki.gg/wiki/Biomes)).

## Feel
- Tight, responsive combat was the first thing proven and the reason early access launched at 30-40% content ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells)).
- Readable threat: hop-backs, wind-ups, elite name flash, aura ([Enemies](https://deadcells.wiki.gg/wiki/Enemies)).
- Hit-pause on elite phase change (time slows briefly) ([Enemies](https://deadcells.wiki.gg/wiki/Enemies)). Further input buffering details were not found (recall: buffered rolls and attack cancels).

## Primitives to steal
1. **Three-color stat with exponential damage, diminishing health.** Rule: DPS x 1.15 per point, health quadratic capped; items color-tagged to a stat. Why: one clear build identity per run, readable item value. Not when: you want balanced generalist builds.
2. **Opt-in difficulty cells earned by winning.** Rule: 0-5 cells; each adds enemy aggression, removes healing fountains, raises loot/cell multipliers (x2, x3) and item level. Why: players buy risk with reward, pacing tied to mastery. Not when: you need one fair competitive ladder.
3. **Timed doors.** Rule: biome exits that open only if you arrive under a threshold (2, 8, 15, 19.5, 26 min). Why: reward fluency without punishing slow play. Not when: players with accessibility needs rely on pacing.
4. **Rune-gated route graph.** Why: metroidvania progression inside a roguelike with permanent unlocks. Not when: linear campaign.
5. **Elite = ability from pool + phase trigger** at first hit/50% HP, with timed slow. Why: cheap variety. Not when: no readable telegraphs.
6. **Hand-built chunks stitched randomly** with fixed shop/treasure patterns.

## What the designers said
- Motion Twin described the pitch as "something hardcore, ultra-niche, with pixel art and ridiculous difficulty" ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells)).
- Benard: 40-50% of final features came from early-access feedback ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells)).
- Team wanted roguelike elements to push players off a single weapon/skill combo ([Wikipedia](https://en.wikipedia.org/wiki/Dead_Cells)). No GDC talk could be fetched (Game Developer pages returned listings only).

## Sources
- https://en.wikipedia.org/wiki/Dead_Cells
- https://deadcells.wiki.gg/wiki/Stats
- https://deadcells.wiki.gg/wiki/Scrolls
- https://deadcells.wiki.gg/wiki/Boss_Stem_Cells
- https://deadcells.wiki.gg/wiki/Biomes
- https://deadcells.wiki.gg/wiki/Enemies
- https://deadcells.wiki.gg/wiki/Mutations
