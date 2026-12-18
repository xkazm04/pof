# Among Us (2018, Innersloth)

Source coverage note: fan wikis (402), Medium MDA (403), NPR (timeout) and PC Gamer tips (body cut) were not readable, so exact tuning numbers are mostly (recall). Design rationale comes from Wikipedia's development section and the developers' own news posts.

## Core loop and session shape
- 4 to 15 players; up to three secretly chosen Impostors; Crewmates win by finishing all tasks or ejecting all Impostors; Impostors win by reaching parity with Crewmates (kills or ejections) or by a critical sabotage the crew fails to fix in time ([Wikipedia](https://en.wikipedia.org/wiki/Among_Us), [Steam page](https://store.steampowered.com/app/945360/Among_Us/)).
- Any living player can call a meeting (report a body or press the emergency button); discuss, vote, top vote-getter is ejected ([Wikipedia](https://en.wikipedia.org/wiki/Among_Us)).
- Loop shape: roam and do tasks (action phase), then discuss and vote (social phase), repeat. Typical round is about 10 to 15 minutes (recall).
- Origin: Marcus Bromander's idea from the party game Mafia and the film The Thing; Forest Willard programmed; Unity; started November 2017; mobile June 2018, Steam 16 Nov 2018; the 2020 surge was driven by streamers and lockdown ([Wikipedia](https://en.wikipedia.org/wiki/Among_Us), [Steam](https://store.steampowered.com/app/945360/Among_Us/)).

## Abilities and player possibilities
- Crewmate verbs: move, do tasks, report, call meeting, vote, chat. Impostor verbs: kill, vent, sabotage, fake tasks (Impostors cannot complete tasks) ([Wikipedia](https://en.wikipedia.org/wiki/Among_Us)). Dead players become ghosts who can still do tasks or sabotages but cannot interact with living players ([Wikipedia](https://en.wikipedia.org/wiki/Among_Us)).
- Role add-ons: Engineer, Scientist, Guardian Angel, Shapeshifter (2021), Detective and Viper (2025), plus a Hide and Seek mode (Dec 2022) ([Wikipedia](https://en.wikipedia.org/wiki/Among_Us)). Later ghost role Influencer sends up to three random images to one living crewmate ([Innersloth post](https://www.innersloth.com/new-ghost-crewmate-role-the-influencer-emergency-meeting-44/)).
- Tasks double as both work and alibi: visual tasks are the proof of innocence (recall from PC Gamer tips; body not readable).
- Host settings shape the game: number of Impostors, task counts, and more ([Steam](https://store.steampowered.com/app/945360/Among_Us/)); kill cooldown, speed, vision, discussion/voting times are settings (recall for exact defaults, for example 45 s kill cooldown).
- Mastery ceiling: social, not mechanical. Alibi building, vent timing, door/lights sabotage cover, voting blocs.

## Progression and balancing
- No persistent progression; cosmetics only (colour, hat, visor, skin, pet) ([Steam](https://store.steampowered.com/app/945360/Among_Us/)).
- Balance is by player count and Impostor count plus tunable settings; the team tested with eight friends and never with nine or ten players ([Wikipedia dev section](https://en.wikipedia.org/wiki/Among_Us)). That is a warning that balance at max players was unplayed.
- Sabotage: critical sabotages (reactor, O2) are deadline-gated; comms/lights are information denial; sabotage disables the emergency button on critical ones (recall).
- Design fix about Impostor tasks: the first map made the ship always in crisis and let Impostors do tasks; the team found this stressful and left too little room for detective work, so Impostors were barred from tasks ([Wikipedia](https://en.wikipedia.org/wiki/Among_Us)).

## Story and quest design
- No authored story; tasks are the quest layer (short mini-games: wires, swipe card, download, etc.) that force players to move around the map so they can be witnessed. Space setting chosen because a home setting was "boring environment" ([Wikipedia](https://en.wikipedia.org/wiki/Among_Us)). A single-player Story mode "On Guard" is in development (launch February 17, 2027, per [Innersloth news](https://innersloth.com/news)), which shows that the studio is retrofitting investigation tasks.
- Emergent narrative: accusations, alibis, betrayals told afterward.

## Enemy and opponent intelligence
- The opponent is human. Social deduction genre: hidden roles, information asymmetry, a private-knowledge phase and a public "square" phase; Among Us adds active tasks so players have something to do besides talk ([Wikipedia: Social deduction game](https://en.wikipedia.org/wiki/Social_deduction_game)). It removed Mafia's long downtime for eliminated players and the need for a referee (same page).
- Ambiguity as a design tool: Influencer images are made to have several meanings so Impostors can argue their way out of accusations ([Innersloth: Behind the Beans](https://www.innersloth.com/behind-the-beans-influencer/)).
- Original build had no sound to avoid leaking hidden info (a kill sound could reveal the Impostor); sound was added for Steam ([Wikipedia](https://en.wikipedia.org/wiki/Among_Us)).

## Feel
- Tiny maps ("The Skeld" first map; MIRA HQ is described as tightly packed and about the same size) mean players meet often ([Wikipedia](https://en.wikipedia.org/wiki/Among_Us); the reason for small size is not stated).
- Cartoon crewmates with only a colour and a hat: instantly readable identity ("Red sus") for chat callouts. Fast restart and spectating as a ghost keep the dead involved. Influencer role was added to fix ghost disengagement ([Behind the Beans](https://www.innersloth.com/behind-the-beans-influencer/)).
- Simple controls (WASD or virtual stick + one use button) lower the barrier on mobile (recall).

## Primitives to steal
1. **Task-as-alibi:** a work verb that is visible, cheap to fake only for the traitor, and keeps innocents busy and in view. Why: gives the social phase evidence. Not when all players already have enough to do.
2. **Meeting phase (stop the world, talk, vote):** a hard break where the map freezes and reports are compared. Why: converts action into information. Not for solo games without a social layer, or where chat is unavailable.
3. **No-task traitor:** the traitor's kit is kill, vent, sabotage only; they cannot finish tasks. Why: the team found letting them task made the ship too stressful and left too little room for detective work ([Wikipedia](https://en.wikipedia.org/wiki/Among_Us)). Not if you need the traitor to blend by working.
4. **Deadline sabotage:** an objective timer forces the crew to move (and thus expose themselves). Why: pushes the group off the safe option. Not where a pause or failure is already costly.
5. **Ghost engagement role:** give eliminated players a limited, ambiguous channel (Influencer: up to three random images). Why: avoids the dead checking out; ambiguity keeps the traitor able to bluff. Not when elimination is meant to end the player's involvement.
6. **Hide hidden-info leaks:** delete sound or UI cues that expose roles. Why: the original build omitted audio for this reason ([Wikipedia](https://en.wikipedia.org/wiki/Among_Us)).

## What the designers said
- The team felt letting Impostors do tasks left too little room for detective work, so they removed it ([Wikipedia dev section](https://en.wikipedia.org/wiki/Among_Us), paraphrase).
- Designer Dave on the Influencer: the best route was custom images made for the role, and every image has several meanings ([Innersloth: Behind the Beans](https://www.innersloth.com/behind-the-beans-influencer/)).
- No GDC or interview with Bromander/Willard/Liu was reachable in this run.

## Sources
- [Wikipedia: Among Us](https://en.wikipedia.org/wiki/Among_Us)
- [Wikipedia: Social deduction game](https://en.wikipedia.org/wiki/Social_deduction_game)
- [Steam store page](https://store.steampowered.com/app/945360/Among_Us/)
- [Innersloth news](https://innersloth.com/news)
- [Innersloth: Behind the Beans, Influencer](https://www.innersloth.com/behind-the-beans-influencer/)
- [Innersloth: Influencer role post](https://www.innersloth.com/new-ghost-crewmate-role-the-influencer-emergency-meeting-44/)
