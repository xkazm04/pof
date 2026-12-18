# Gran Turismo 4 (2004, Polyphony Digital)
> Deep pass 2026-12-18. Search budget ran out, and every accessible page is Wikipedia (6 read: GT4 Prologue, GT4, GT series, GT 1997, GT3 A-Spec, Yamauchi). GT wiki, GTPlanet and review sites returned 402/403. No postmortem or interview was reachable, so quotes are few and lighter than the target. Roughly 25% of the claims are (recall) or inferred.

## Core loop and session shape
- Two career halves: A-Spec (you drive; each event win earns up to 200 A-Spec points, once per event, so re-winning with a car with a smaller advantage over the AI earns more) and B-Spec (you are crew chief) ([Wikipedia GT4](https://en.wikipedia.org/wiki/Gran_Turismo_4), [GT4 Prologue](https://en.wikipedia.org/wiki/Gran_Turismo_4_Prologue)).
- Loop: earn credits in races, buy or tune cars, qualify via licence tests, enter events restricted by car type, win prize cars. Players start with about 10,000 credits in the series, buy from manufacturer shops or used dealers and tune at parts stores ([Wikipedia GT series](https://en.wikipedia.org/wiki/Gran_Turismo_(series))).
- Scale: over 721 cars from 80 manufacturers (1886 Daimler to 2022 concepts) and 51 tracks ([Wikipedia GT4](https://en.wikipedia.org/wiki/Gran_Turismo_4)). Sessions are 3-minute races up to multi-hour endurance events (GT3 note: events range from short beginner races to multi-hour endurance, [Wikipedia GT3](https://en.wikipedia.org/wiki/Gran_Turismo_3:_A-Spec)).

## Abilities and player possibilities
- Verbs: throttle/brake/steer on a simulation model; assists exist for newcomers ([Wikipedia GT series](https://en.wikipedia.org/wiki/Gran_Turismo_(series))); tune parts; pick pit strategy in B-Spec; Photo Mode as an expression verb ([GT4 Prologue](https://en.wikipedia.org/wiki/Gran_Turismo_4_Prologue)).
- Physics: weight transfer, suspension response and understeer/oversteer; in GT4 cars pitch under braking and barriers have more friction than in GT3, but car-to-car friction is still minimal so bumping rivals remains an advantage ([Wikipedia GT series](https://en.wikipedia.org/wiki/Gran_Turismo_(series)), [GT4 Prologue](https://en.wikipedia.org/wiki/Gran_Turismo_4_Prologue)).
- B-Spec: you set the driver's aggression, passing and pit stops from tyre wear and fuel; time can run at 3x but resets after each pit stop; unavailable on wet, dirt and snow ([GT4 Prologue](https://en.wikipedia.org/wiki/Gran_Turismo_4_Prologue)). The B driver gains skill over the career ([Wikipedia GT series](https://en.wikipedia.org/wiki/Gran_Turismo_(series))).
- Build space is the car list itself (collecting is the progression) plus performance and appearance mods ([Wikipedia GT series](https://en.wikipedia.org/wiki/Gran_Turismo_(series))). Limits: events restrict vehicle types, so one car cannot do everything.
- Mastery ceiling: real race craft, since the sim model rewards real technique; the AI is weak enough that experts win by margins.

## Progression and balancing
- A-Spec points are experience, not currency; credits are the money ([GT4 Prologue](https://en.wikipedia.org/wiki/Gran_Turismo_4_Prologue)). The "less advantage over the AI earns more" rule is a built-in handicap system: re-run the event in a worse car.
- Driving Missions: 34 in the Prologue-era listing; each awards 250 A-Spec points and at least 1,000 credits; four sets (The Pass, 3 Lap Battle, Slipstream Battle, 1 Lap Magic), and finishing each set gives a prize car; contact or wall hits cost a 5-second penalty during which speed is limited to 50 km/h ([GT4 Prologue](https://en.wikipedia.org/wiki/Gran_Turismo_4_Prologue)). The first-pass file cited five licence sets (B, A, IB, IA, S) of 16 tests; this pass could not re-verify that number, so treat it as (recall).
- Roster growth: 150 cars in GT1 to 1,200 in GT6; GT3 cut from 650 (GT2) to about 180 to polish models ([Wikipedia GT series](https://en.wikipedia.org/wiki/Gran_Turismo_(series)), [GT3](https://en.wikipedia.org/wiki/Gran_Turismo_3:_A-Spec)).
- GT3 shipped a prize car at every 25% completion ([Wikipedia GT3](https://en.wikipedia.org/wiki/Gran_Turismo_3:_A-Spec)); the same ratchet is (recall) in GT4.
- Difficulty is mostly licence and car-class gating, not AI tuning. Complaint: in the first game "passing a licensing exam can be more difficult than winning the race" it unlocks ([Wikipedia GT 1997](https://en.wikipedia.org/wiki/Gran_Turismo_(1997_video_game))).

## Story and quest design
- No story; structure is a progression map of championships, manufacturer cups and licence gates. Story is told by what you own: a garage of cars grows from entry cars to concepts ([Wikipedia GT series](https://en.wikipedia.org/wiki/Gran_Turismo_(series))).
- Quest types: licence tests (teach), Driving Missions (set-piece puzzles with a fixed rule), championships (multi-race), endurance (long), B-Spec (managerial). Each type is a different skill axis ([GT4 Prologue](https://en.wikipedia.org/wiki/Gran_Turismo_4_Prologue)).
- Choice and consequence: restricted events force picking a car; B-Spec lets you delegate.

## Enemy and opponent intelligence
- Reviewers said GT4 AI racers largely ignore the human's position on track; a 5-second penalty on contact applied in some modes regardless of fault; common criticisms: no visible damage, shortcuts on some tracks, weak AI ([Wikipedia GT4](https://en.wikipedia.org/wiki/Gran_Turismo_4)).
- Yamauchi said of the first game that the AI was better than competitors but he was not satisfied with it ([Wikipedia GT 1997](https://en.wikipedia.org/wiki/Gran_Turismo_(1997_video_game))).
- Series default grid is 6 cars (Tourist Trophy cut AI from the usual 5 to 3 opponents) ([Wikipedia GT series](https://en.wikipedia.org/wiki/Gran_Turismo_(series))).
- Handicap design: because AI is fixed-line, difficulty is chosen by the player's car (A-Spec points rule above), not by AI aggression.

## Feel
- Wheel and controller feedback is driven by the physics (rumble and GT Force wheel developed with Logitech for GT3) ([Wikipedia GT series](https://en.wikipedia.org/wiki/Gran_Turismo_(series)), [GT3](https://en.wikipedia.org/wiki/Gran_Turismo_3:_A-Spec)).
- Readability: licence tests and 5-second penalty with speed limit make errors costly and legible. Photo Mode and replays sell the cars as objects.
- Camera and HUD specifics are (recall).

## Primitives to steal
1. **Diminishing-return reward by advantage.** Each event pays up to 200 points once; re-winning pays more only if your car has less advantage. Why: converts grinding into a self-imposed challenge. Not where players cannot see the advantage.
2. **Teaching gate (licence).** Short deterministic tests that unlock event classes. Why: teaches the verb before the stakes. Do not gate the whole game on it (the 1997 critique: the exam can be harder than the race).
3. **Set-piece Driving Missions.** One-rule scenarios (overtake within a distance, draft-only, win from a time penalty) each paying a fixed prize. Why: cheap authorable variety with exact pass/fail. Not as the whole game.
4. **Delegation mode (B-Spec).** Player sets aggression, passing and pit rules for an AI driver that gains skill, with a 3x speed-up. Why: serves long events and tired players. Not where moment-to-moment is the point.
5. **Restricted-class events.** Events limited by vehicle type so the garage matters. Why: collection becomes functional. Not if the player cannot afford the class.

## What the designers said
- Yamauchi on the first game: development took five years and "we could not see the end"; he estimated the game used about 75% of PlayStation performance ([Wikipedia GT 1997](https://en.wikipedia.org/wiki/Gran_Turismo_(1997_video_game))).
- Yamauchi's pitch for a realistic racer was rejected by Sony until his arcade racers succeeded ([Wikipedia GT series](https://en.wikipedia.org/wiki/Gran_Turismo_(series))).
- No direct GT4-era design quote was reachable.

## Sources
- [Wikipedia: Gran Turismo 4](https://en.wikipedia.org/wiki/Gran_Turismo_4)
- [Wikipedia: Gran Turismo 4 Prologue](https://en.wikipedia.org/wiki/Gran_Turismo_4_Prologue)
- [Wikipedia: Gran Turismo (series)](https://en.wikipedia.org/wiki/Gran_Turismo_(series))
- [Wikipedia: Gran Turismo (1997)](https://en.wikipedia.org/wiki/Gran_Turismo_(1997_video_game))
- [Wikipedia: Gran Turismo 3 A-Spec](https://en.wikipedia.org/wiki/Gran_Turismo_3:_A-Spec)
- [Wikipedia: Kazunori Yamauchi](https://en.wikipedia.org/wiki/Kazunori_Yamauchi)
