# Night in the Woods (2017, Infinite Fall)
> Deep pass 2026-12-18. Source quality note: the GDC 2018 talk video/slides could not be read (GDC Vault is members-only, 80.lv and Game Developer pages were summaries only). Mechanics numbers are thin; (recall) = unverified memory.

## Core loop and session shape
- Mae Borowski, a college dropout, returns to Possum Springs and spends about two weeks, late October to early November, in town ([Wikipedia: Mae Borowski](https://en.wikipedia.org/wiki/Mae_Borowski)).
- Benson names the key player actions as "explore, converse, see and touch"; Holowka calls it "narrative-focused" rather than gameplay-first (same page).
- Day shape (recall): wake at home, talk to mom, walk the town for chatter and small touchables, pick one evening hangout, sleep, next day. Mae's journal gets a drawing per major event ([Wikipedia: NITW](https://en.wikipedia.org/wiki/Night_in_the_Woods)).
- Roughly 3.5 years concept to release, about 3.75 with the Weird Autumn edition; Holowka had shipped Aquaria, Benson and Hockenberry had no prior games ([Game Developer, Road to the IGF](https://gamedeveloper.com/business/road-to-the-igf-infinite-fall-s-i-night-in-the-woods-i-)).

## Abilities and player possibilities
- Verbs are deliberately tiny: walk, jump (2D platforming tagged on [Steam](https://store.steampowered.com/app/481510/Night_in_the_Woods/)), talk, touch. There is no build space, no stats.
- Touchables over descriptions: fliers you can move around, a yarn ball that is "so much fun" to throw ([Game Developer: Helping players relate](https://gamedeveloper.com/design/helping-players-relate-to-the-heroine-of-i-night-in-the-woods-i-)).
- Mini-games are intentionally ones you can fail: "Mae doesn't know what she's doing either" (same source). Known set (recall): band practice rhythm bits, knife fight, shoplifting at the mall, the Demon Tower roguelike (playable roguelike by Adam Saltsman / Infinite Ammo, Kickstarter-funded per [Wikipedia: NITW](https://en.wikipedia.org/wiki/Night_in_the_Woods)).
- Mastery ceiling: none by design; the replay variable is social, not mechanical.

## Progression and balancing
- No numeric progression. The only "currency" is time and whom you spend it with: hanging out with someone changes how well you know them by the end and whether you see their storyline ([Wikipedia: Mae Borowski](https://en.wikipedia.org/wiki/Mae_Borowski)).
- The next-day conversation is with Bea or Gregg depending on whom you interacted with most (same page).
- Stretch goals were capped by the team to avoid scope creep (same page): extra funding paid for animator Charles Huettner and the roguelike.
- Difficulty: nothing to tune; failure states are cosmetic (recall).

## Story and quest design
- Returning-home structure: Mae has history with many townspeople, and the town has its own history that does not depend on her ([Game Developer, Road to the IGF](https://gamedeveloper.com/business/road-to-the-igf-infinite-fall-s-i-night-in-the-woods-i-)).
- Characters "need their own interests and problems that you, as a player, can't access in any hands-on way" (Benson, same source). The player cannot fix everyone.
- "Mae was not a vessel for the player"; the game is not about fixing her life ([same](https://gamedeveloper.com/business/road-to-the-igf-infinite-fall-s-i-night-in-the-woods-i-), [Game Developer: relate](https://gamedeveloper.com/design/helping-players-relate-to-the-heroine-of-i-night-in-the-woods-i-)).
- Some puzzles have no solution (Benson, Road to the IGF).
- Mystery plot (recall): a missing-persons and cult-adjacent thread layered under the slice-of-life; the reveal is subordinate to the relationships.
- Writing rule from Hockenberry: "Everyone messes up, says something they wish they hadn't" (Road to the IGF).
- Tooling: dialogue authored in Yarn, an in-house open-source tool "kind of like Twine" (Holowka, same source). Wikipedia credits Secret Lab with the narrative engine.

## Enemy and opponent intelligence
- No enemies in the traditional sense. Opponents are social pressure and inertia: Mae's dissociative episodes (a doctor gave her the journal after one six years earlier, [Wikipedia: NITW](https://en.wikipedia.org/wiki/Night_in_the_Woods)).
- Knife-fight and similar set pieces are authored beats, not AI (recall).

## Feel
- Heavy reading is a feature: players on the go found it easy to fit into their lives ([Game Developer: relate](https://gamedeveloper.com/design/helping-players-relate-to-the-heroine-of-i-night-in-the-woods-i-)).
- Slack-to-implementation speed: one coffee-shop idea implemented the same day; a late-game scene with music built in about seven hours (same source). Fun moments were allowed to "break some kind of game design rules".
- Humor in the animation: straight-stick cat paws were kept because they were funny (same).
- Optional thought-bubble dialogue and ambient chatter that changes by time of day (recall).

## Primitives to steal
- **Hangout ledger**: each evening the player picks one of N companions; the picked storyline advances, the others stall, and the ending conversation is with whoever you saw most. Why: scarcity makes content a choice at the cost of only N authored tracks. Do not use when players cannot see what they skipped.
- **Unfixable cast**: give every NPC goals the player cannot hands-on solve. Why: the world feels bigger than the protagonist and cuts the scope of reactive branching. Do not use for power-fantasy hero stories.
- **Failable mini-games as characterization**: let mini-games be bad at, tied to protagonist traits. Why: low-stakes variety with zero balance work. Do not use in games where mini-games gate progression.
- **Fast idea lane**: allow same-day, tiny authored moments (a scene, a touchable) outside the plan. Why: Benson's examples show cheap moments become the memorable ones. Do not use without a final tone/consistency pass.
- **Writer-owned dialogue tool**: a Twine-like node tool (Yarn) so writers ship without engineers. Why: throughput. Do not use when dialogue needs heavy engine state (move it behind variables).

## What the designers said
- Benson: Mae is not a vessel for the player; characters have their own problems the player cannot touch ([Road to the IGF](https://gamedeveloper.com/business/road-to-the-igf-infinite-fall-s-i-night-in-the-woods-i-)).
- Benson on Mae: "Mae is Mae, with all of her warts and all"; failing mini-games is deliberate ([Game Developer](https://gamedeveloper.com/design/helping-players-relate-to-the-heroine-of-i-night-in-the-woods-i-)).
- Benson on crunch: "The reason we're killing ourselves is money and deadlines" ([PC Gamer](https://www.pcgamer.com/night-in-the-woods-dev-slams-crunch-work-culture-people-are-going-to-die)); a scope-discipline lesson.

## Sources
- [Wikipedia: Night in the Woods](https://en.wikipedia.org/wiki/Night_in_the_Woods)
- [Wikipedia: Mae Borowski (redirect to NITW content)](https://en.wikipedia.org/wiki/Mae_Borowski)
- [Game Developer: Road to the IGF](https://gamedeveloper.com/business/road-to-the-igf-infinite-fall-s-i-night-in-the-woods-i-)
- [Game Developer: Helping players relate](https://gamedeveloper.com/design/helping-players-relate-to-the-heroine-of-i-night-in-the-woods-i-)
- [Game Developer: postmortem video listing (summary only)](https://gamedeveloper.com/design/video-nuke-possum-springs---a-i-night-in-the-woods-i-postmortem)
- [Steam page](https://store.steampowered.com/app/481510/Night_in_the_Woods/)
- [PC Gamer](https://www.pcgamer.com/night-in-the-woods-dev-slams-crunch-work-culture-people-are-going-to-die)
- Read but empty of content: [80.lv GDC18](https://80.lv/articles/gdc18-the-design-of-night-in-the-woods), [GDC Vault](https://www.gdcvault.com/play/1024934/The-Design-of-Night-in) (wrong talk).
