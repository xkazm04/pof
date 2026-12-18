# Phoenix Wright: Ace Attorney (2001, Capcom, dir. Shu Takumi)
> Researched 2026-12-18. Mostly Wikipedia pages with Takumi interview material; no GDC talk was reachable. (recall) marks unverified memory.

## Core loop and session shape
- Visual novel with two alternating phases per case: investigation (talk, examine, move, present evidence) and courtroom (listen to testimony, press, present). Cases play in order the first time; each solved case unlocks the next ([Wikipedia](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney)).
- Five cases: The First Turnabout (defend Larry Butz), Turnabout Sisters, the Will Powers case, Turnabout Goodbyes (defend Edgeworth), and DS-added Rise from the Ashes ([Wikipedia](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney)). A case spans at most three days ([Wikipedia: Ace Attorney](https://en.wikipedia.org/wiki/Ace_Attorney)).
- Each case opens with a cutscene (often the murder), then you defend the prime suspect. A chapter ends when enough evidence is gathered ([Wikipedia: JfA](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney_%E2%80%93_Justice_for_All)).

## Abilities and player possibilities
- Verbs: examine with a cursor, move, talk, present evidence or profile; in court "press" a statement or "present" the contradicting item ([Wikipedia](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney)).
- The DS version adds voice commands for the shout, and the Rise from the Ashes case adds forensics: luminol for bloodstains, aluminum powder for prints, microphone blow, 3D evidence rotation on touchscreen.
- Series evolution of the verb space: Psyche-Locks and magatama (Justice for All), perceive (Apollo Justice), Mood Matrix and revisualization (Dual Destinies), divination seances (Spirit of Justice), joint reasoning (Great Ace Attorney), Logic and Mind Chess in the Investigations/Prosecutor spin-offs ([Wikipedia: Ace Attorney](https://en.wikipedia.org/wiki/Ace_Attorney)).
- No build space; the player's expression is the inference: which line contradicts which exhibit. Takumi's two candidate designs were joint reasoning (correct a detective) vs courtroom contradiction; courtroom won ([Wikipedia: Takumi](https://en.wikipedia.org/wiki/Shu_Takumi)).

## Progression and balancing
- Penalty system: five exclamation marks; each wrong presentation removes one; zero means the client is found guilty and you restart ([Wikipedia](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney), [Ace Attorney](https://en.wikipedia.org/wiki/Ace_Attorney)).
- Justice for All changed this to a judge's-patience bar: wrong presentations drain it; breaking all Psyche-Locks on a topic restores 50 percent; finishing an episode restores 100 percent; you cannot lose while breaking locks ([Wikipedia: JfA](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney_%E2%80%93_Justice_for_All), [T&T](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney_%E2%80%93_Trials_and_Tribulations)). Deeper secrets have more locks.
- Reviewer friction: Eurogamer found courtroom sections "maddening" because specific evidence was required; wanted the meter to refill on correct answers. IGN noted puzzles were simple because testimony can be paused. 1UP said T&T clues arrived at a "very reasonable rate" ([JfA](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney_%E2%80%93_Justice_for_All), [T&T](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney_%E2%80%93_Trials_and_Tribulations), [PW](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney)).
- New-tool-per-case gating (luminol, powder) is how the first game escalates difficulty (Wikipedia: PW).

## Story and quest design
- Takumi had six months in 2000 from Shinji Mikami to make any game; seven people made it in about ten months ([Wikipedia: Ace Attorney](https://en.wikipedia.org/wiki/Ace_Attorney), [PW](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney)).
- Case 1 reveals the culprit up front so the thrill is catching him; it had to stay short while introducing the world. He ranked episodes by importance: first, second, then the finale ([Wikipedia: PW](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney)).
- Original concept was a private-detective game; he moved to the courtroom because "finding contradictions" fit it better ([Wikipedia: Ace Attorney](https://en.wikipedia.org/wiki/Ace_Attorney)).
- Takumi wanted a linear story to feel player-driven; critics (IGN) faulted the linearity ([Wikipedia: PW](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney)).
- Memory budget: T&T's content was 2.3 times the first game's with the same memory, forcing cuts ([Wikipedia: T&T](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney_%E2%80%93_Trials_and_Tribulations)). One Justice for All episode was cut and reused in T&T.

## Enemy and opponent intelligence
- The opponent is a lie. A witness testimony is the HP bar: the weak statement contradicts a known fact or exhibit; pressing expands statements and sometimes changes testimony ([Wikipedia: T&T](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney_%E2%80%93_Trials_and_Tribulations)).
- Prosecutors (Edgeworth, von Karma, Franziska) escalate rhetoric, not rules; testimony ordering is rigid, which Nintendo World Report criticized (same page).
- Psyche-Locks mark a hidden secret and force a different sub-puzzle; Perceive and Mood Matrix add "tell" reading (Wikipedia: Ace Attorney).

## Feel
- Shout of "Objection!" is voice-acted and became the brand ((recall); the existing guide records the clip was added late).
- Takumi wanted the game easy enough for his mother to play; music was chosen so it would not disturb thinking in deduction scenes ([Wikipedia: PW](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney)).
- GBA hardware drove 2D sprites; the 3DS allowed 3D for Dual Destinies ([Wikipedia: Ace Attorney](https://en.wikipedia.org/wiki/Ace_Attorney)).

## Primitives to steal
- **Testimony-as-boss** - a list of statements, each pressable; exactly one hides the contradiction with a held exhibit. Why: gives a puzzle with a visible target and failure meter. Not for: open-ended simulation.
- **Penalty tokens** - 5 marks, one per wrong present, 0 = loss; Justice for All softens with +50 percent restore per topic cleared. Why: forgiving guess limit. Not for: games where the player cannot see what they did wrong.
- **Locks over secrets** - Psyche-Locks: n locks per hidden topic, break each with different exhibit. Why: bypass for evidence-gating.
- **Culprit-first case 1** - reveal the killer early so the mystery is "how to prove it". Why: teaches the verb with low load. Not for: whodunnit.
- **One new tool per case** - luminol, powder, etc., unlocked by chapter. Why: steady escalation.

## What the designers said
- Takumi: the appeal is "fun from solving puzzles and...calling witnesses out in their lies and evidence" ([Wikipedia: PW](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney)).
- On Justice for All: asked for five episodes on a tight deadline, he called it "completely insane"; the lock idea came fast but the visual design took over a month ([Wikipedia: JfA](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney_%E2%80%93_Justice_for_All)).
- On T&T: he added no mechanics because he was happy with JfA, and wanted to end on time before the series declined ([Wikipedia: T&T](https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney_%E2%80%93_Trials_and_Tribulations)).

## Sources
- https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney
- https://en.wikipedia.org/wiki/Ace_Attorney
- https://en.wikipedia.org/wiki/Shu_Takumi
- https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney_%E2%80%93_Justice_for_All
- https://en.wikipedia.org/wiki/Phoenix_Wright:_Ace_Attorney_%E2%80%93_Trials_and_Tribulations
