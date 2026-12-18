# Sekiro: Shadows Die Twice (2019, FromSoftware)
> Deep pass 2026-12-18. Exact rules from Fextralife wiki pages; designer intent from interviews. (recall) = unverified memory.

## Core loop and session shape
- Linear-ish hub-and-branch Sengoku map (Ashina), single fixed protagonist, no stat levelling, no character creation, no real-time multiplayer ([Wikipedia](https://en.wikipedia.org/wiki/Sekiro:_Shadows_Die_Twice)).
- Loop: scout (grapple, stealth-kill grunts, optional) -> fight minibosses/bosses -> rest at Sculptor's Idol (restores first resurrection node, resets enemies) -> spend Skill points on tree. Progression is unlocks (tools, techniques), not stats ([Xbox Wire producer interview](https://news.xbox.com/en-us/?p=112348)).
- Development began late 2015 after Bloodborne DLC; motive was a new IP, Tenchu-flavoured shinobi, "swords clashing" combat, fully single-player ([Wikipedia](https://en.wikipedia.org/wiki/Sekiro:_Shadows_Die_Twice)).

## Abilities and player possibilities
- Verbs: attack, block/deflect, step-dodge, jump (a real button), grapple, stealth takedown, prosthetic tool, resurrect. Up to 3 prosthetic tools equipped at once; tools spend spirit emblems found/bought ([Game Developer](https://www.gamedeveloper.com/design/how-i-broke-sekiro-shadows-die-twice)).
- Three skill-tree specialties: Shinobi (martial arts/stealth/acrobatics), Prosthetic (follow-ups, mid-air tool use), Ashina (posture-damage sword techniques) ([Xbox Wire](https://news.xbox.com/en-us/?p=112348)).
- Prosthetic tools have counter roles: shuriken extra damage to airborne foes and can stun; fire stuns red-eyed enemies; firecracker disorients a boss "long enough for a few extra attacks" and stops some posture recovery for several seconds ([Game Informer](https://www.gameinformer.com/index.php/2019/01/14/sekiro-shadows-die-twices-new-combat-options-means-bosses-are-a-little-different), [Fextralife Posture](https://sekiroshadowsdietwice.wiki.fextralife.com/Posture)).
- Mastery ceiling: because every attack is non-interruptible once started, mastery is reading and answering, not build optimisation. One reviewer completed it without prosthetics ([Game Developer](https://www.gamedeveloper.com/design/how-i-broke-sekiro-shadows-die-twice)).
- Verticality is a verb set, not a map feature: past FromSoft maps were "one-way" ladders and stairs; grapple plus ninja traversal made 3D free movement ([Game Informer](https://gameinformer.com/interview/2018/08/21/hidetaka-miyazaki-on-sekiro-shadows-die-twice)).

## Progression and balancing
- Vitality-gated posture regen (Fextralife table, [Posture](https://sekiroshadowsdietwice.wiki.fextralife.com/Posture)): Vitality 100-75% -> 100% recovery rate; 75-50% -> 66%; 50-25% -> 33%; 25-0% -> 1%. Player regen starts about 1 s after last posture damage; enemy posture has no delay. No regen while attacking, sprinting, grappling or staggered.
- Prayer Beads: each of up to 10 upgrades adds 80 Vitality and 30 posture (max 420 posture) ([Posture](https://sekiroshadowsdietwice.wiki.fextralife.com/Posture)).
- Resurrection economy: two nodes. Node 1 refills at an Idol, node 2 refills by killing enemies and Shinobi Deathblows; using node 1 locks node 2 until more kills. Third node from Sakura Droplet ([Resurrection](https://sekiroshadowsdietwice.wiki.fextralife.com/Resurrection)). Exact kill count not published there.
- Death penalty: dying without a node halves Sen and Skill EXP; Unseen Aid has a baseline 30% chance to prevent the loss, lowered by Rot Essence from repeated resurrections; coin purses are exempt ([Resurrection](https://sekiroshadowsdietwice.wiki.fextralife.com/Resurrection)).
- Difficulty is explicitly balanced around resurrection, "not introduced to make the game easier" ([PlayStation Blog](https://blog.playstation.com/2018/07/13/interview-miyazaki-on-the-limbs-and-lore-of-sekiro-shadows-die-twice/)).
- Critique: item/emblem economy is unreliable (too many or none); the author proposes per-tool charges reset at idols like the gourd ([Game Developer](https://www.gamedeveloper.com/design/how-i-broke-sekiro-shadows-die-twice)).

## Story and quest design
- Fixed protagonist at the centre of the plot, so the opening is easier to follow than earlier FromSoft games; story "trickles in" during play, not a clear-area/cutscene loop ([PlayStation Blog](https://blog.playstation.com/2018/07/13/interview-miyazaki-on-the-limbs-and-lore-of-sekiro-shadows-die-twice/)).
- Four endings gated by choices and items: Immortal Severance, Purification, Return, and Shura (bloodlust) ([Wikipedia](https://en.wikipedia.org/wiki/Sekiro:_Shadows_Die_Twice)).
- Failure has narrative cost: each resurrection at an Idol spreads Dragonrot among NPCs and pauses their questlines until cured ([Resurrection](https://sekiroshadowsdietwice.wiki.fextralife.com/Resurrection)). Death tied to quest state.
- Optional meditation scenes carry backstory.

## Enemy and opponent intelligence
- Enemies have posture bars too and use "life pips" (multiple lives) that must be depleted; Lady Butterfly returns after pip one with illusions ([Game Informer](https://www.gameinformer.com/index.php/2019/01/14/sekiro-shadows-die-twices-new-combat-options-means-bosses-are-a-little-different)).
- Perilous attacks, warned by a red kanji above Wolf's head and unblockable: Thrust (counter Mikiri or sidestep), Sweep (jump, then jump again on head), Grab (jump/sidestep), Lightning (jump and reverse, timed ~1-1.5 s after enemy leaves ground) ([Perilous Attacks](https://sekiroshadowsdietwice.wiki.fextralife.com/Perilous+Attacks)).
- Bosses tuned to Wolf's fixed toolkit; not every boss supports grapple or stealth ("would just get monotonous"); most bosses change tempo mid-fight ([Game Informer](https://www.gameinformer.com/index.php/2019/01/14/sekiro-shadows-die-twices-new-combat-options-means-bosses-are-a-little-different)).
- Grunt AI is exploitable; humanoid duel bosses are the best showcase; non-humanoid bosses (e.g., Demon of Hatred) conflict with posture play and camera ([Game Developer](https://www.gamedeveloper.com/design/how-i-broke-sekiro-shadows-die-twice)). Large foes carry a hidden Poise value that interrupts them for a few seconds ([Posture](https://sekiroshadowsdietwice.wiki.fextralife.com/Posture)).
- Anti-turtle: enemy posture regenerates, holding block fills your own bar, so aggression is mandatory ([Xbox Wire](https://news.xbox.com/en-us/?p=112348)). Staying close and reactive yields more repeated combos from enemies (author's observation, [Game Developer](https://www.gamedeveloper.com/design/how-i-broke-sekiro-shadows-die-twice)).

## Feel
- Deflect is the core input: small posture damage to you, high to the attacker; chained deflects hit harder; a deflect can fill your bar to full but never break it ([Posture](https://sekiroshadowsdietwice.wiki.fextralife.com/Posture)). Deflect window is not given on that page (recall: tight, about a few frames).
- Posture-broken player is stunned and takes extra damage; Step Dodge or jump during stagger shortens it and grants a safety roll ([Posture](https://sekiroshadowsdietwice.wiki.fextralife.com/Posture)).
- Deathblow window is a few seconds, then enemy recovers a little posture ([Posture](https://sekiroshadowsdietwice.wiki.fextralife.com/Posture)). Intensity comes from constant sword clash; dynamism from jump, reposition, grapple ([Game Informer](https://gameinformer.com/interview/2018/08/21/hidetaka-miyazaki-on-sekiro-shadows-die-twice)).
- Camera trouble with large enemies at close range ([Game Developer](https://www.gamedeveloper.com/design/how-i-broke-sekiro-shadows-die-twice)).

## Primitives to steal
1. **Posture Duel**: second bar filled by blocking and deflect-hits; full = finisher regardless of HP; regen rate scales with owner's HP (100/66/33/1% at 75/50/25%). Why: makes defence an offence, kills turtling and hit-and-run. Not for: non-humanoid or ranged-heavy enemies.
2. **Telegraph-Typed Counter Set**: each unblockable attack type has one named counter (thrust-Mikiri, sweep-jump, grab-dodge, lightning-reversal) flagged by a single icon. Why: turns "dodge anything" into a vocabulary. Not for: games with 20+ enemy families (counter overload).
3. **Earned Resurrection Node**: second life that refills only by dealing kills; first node refills at checkpoint. Why: preserves fear, speeds pacing, lets risky fights. Needs a death penalty (half currency, 30% mitigation) to stay tense.
4. **Failure Taxes The World**: resurrecting infects NPCs, pausing quests. Why: narrative cost for a gameplay safety net. Not for: players who dislike hidden punishments.
5. **Fixed-Kit Boss Tuning**: one protagonist lets every boss be hand-fitted to the toolset; not every boss accepts every tool. Not for: build-driven games.

## What the designers said
- Resurrection was added to keep fear of death while improving pacing, and difficulty was designed around it ([Game Informer](https://gameinformer.com/interview/2018/08/21/hidetaka-miyazaki-on-sekiro-shadows-die-twice), [PlayStation Blog](https://blog.playstation.com/2018/07/13/interview-miyazaki-on-the-limbs-and-lore-of-sekiro-shadows-die-twice/)).
- Miyazaki: making every boss work with grapple or stealth would be "monotonous and boring" ([Game Informer](https://www.gameinformer.com/index.php/2019/01/14/sekiro-shadows-die-twices-new-combat-options-means-bosses-are-a-little-different)).
- Combat keywords were "intensity" and "dynamism"; he did not want a stealth-focused game ([Game Informer](https://gameinformer.com/interview/2018/08/21/hidetaka-miyazaki-on-sekiro-shadows-die-twice)).

## Sources
- https://en.wikipedia.org/wiki/Sekiro:_Shadows_Die_Twice
- https://www.gamedeveloper.com/design/how-i-broke-sekiro-shadows-die-twice
- https://gameinformer.com/interview/2018/08/21/hidetaka-miyazaki-on-sekiro-shadows-die-twice
- https://www.gameinformer.com/index.php/2019/01/14/sekiro-shadows-die-twices-new-combat-options-means-bosses-are-a-little-different
- https://news.xbox.com/en-us/?p=112348
- https://blog.playstation.com/2018/07/13/interview-miyazaki-on-the-limbs-and-lore-of-sekiro-shadows-die-twice/
- https://sekiroshadowsdietwice.wiki.fextralife.com/Posture
- https://sekiroshadowsdietwice.wiki.fextralife.com/Resurrection
- https://sekiroshadowsdietwice.wiki.fextralife.com/Perilous+Attacks
