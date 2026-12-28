# Prologue "Good Unit": dialog phase (lines only)

The owner picked the scenario and threw away every line written so far. You write ONE complete alternative dialog for the same scene. Four other writers are doing the same under different humor directions; do not look for their files.

## The owner's verdict on the previous lines (2026-11-21, verbatim)

> "The lines are not good, the style of humor is cringe, warden-peg-dolan takes the dialog down with his approach."

Earlier verdicts that still bind (verbatim):

> "Crazy Rivet should make in head conspiration humans destroyed the factory, thinks cops are here to finish him, conflict is driven by hate to them and confusion what is happening (voices, factory destroyed)"
> "sergeant-tug-mulroney lines design are heading the right direction, metro-cop also should be kept in tone scared from Rivet"
> "lieutenant-dale-winnick is thought well. but lets kill him right after first or second line as he is overtalking and calm approach does not fit the madness happening in the factory, where Rivet in carnage liquidates waves of policemen"
> "Don Fax is misdesigned. Imagine his tone as older italian mafia boss. He starts the conversation by appreciating the craft done on humans, trying to calm down Rivet. Rivet does not trust him after first line, but Don calms him down, telling cops all around city will chase him now, Rivet can hide in safety in return for listening what Don wants to offer"
> Tone: "learn from games like GTA San Andreas and GTA Vice City, where each character introduction and delivery is funny through its over-expression, absurdity and craziness. We should never act as characters in real life, with this fictional world we can invent our own problems and situations, powered by crazy and unhinged characters not hesitating to be vulgar, violent and irrational."

## What "cringe" means here: read the rejected lines, then do not write like them

The rejected lines are in `proposals.fable.json` in this folder. Their faults, as the Director reads the verdict:
- Quirky-random jokes that wink at the audience ("my mother was a mimeograph from Palermo"), puns on robot parts, cute similes. Nobody in a GTA cutscene knows they are funny.
- Rivet narrating his own jokes in long, shouty paragraphs with CAPS on every third word and "..." beats. Volume is not character.
- The Appliance Control warden's baby-talk-to-a-pet bit ("Who's a good unit?"): one joke repeated, soft where the scene is carnage.
- Every character speaks in the same rhythm.

What works in the games the owner names: characters who are dead serious about an absurd priority, who say the brutal thing plainly, who interrupt and misunderstand each other, whose vulgarity is casual and specific, and whose lines are SHORT enough to shout over gunfire. Menace and comedy in the same breath. If a line would get a polite smile, cut it.

## The scene (fixed: do not change the spine)

After the factory is destroyed and Rivet has killed three policemen (the trailer). Night, the burning Allied Motorworks plant, its lot and street.
- **Beat 1, `a1-good-unit` (hands).** The first responders arrive: Appliance Control (the city's catchers for malfunctioning robots: catch-poles, a van) with a few beat cops. Rivet has only his hands; his welder's grip electrocutes. The player learns melee. A ghost kills one enemy from Rivet's position, uncontrolled; nobody understands it.
- **Beat 2, `a2-over-here` (first gun).** An armed patrol under Sergeant Tug Mulroney arrives. Lieutenant Dale Winnick, a calm crisis negotiator, gets one or two lines and dies abruptly. Rivet takes a dead cop's pistol and learns to shoot; it runs dry; a second ghost intervention.
- **Beat 3, `a3-who-calls-a-fire` (the call).** The last cop falls. A payphone rings in the firelight. Don Fax: appreciates the craft, calms Rivet, warns that every cop in the city is coming, offers shelter in return for listening, invites him to his place. Rivet distrusts him, then goes.

## Characters
- **Rivet** (the player; factory welder robot). Mad, hears voices he does not understand, has decided humans destroyed his factory and these cops came to finish him. Hate and confusion, not fear and not apology.
- **Sergeant Tug Mulroney.** Loud, vulgar, practical, furious at his own men. Reference lines the owner liked: "Dale, shut the fuck up! YOU! Toaster! Hands up or I shoot you in the dick! ...Where's the dick on that thing? Somebody find me its dick!" and his "plan B" escalation.
- **Metro cops** (generic, several voices). Terrified of Rivet. Reference the owner kept: the cop reporting there is "a guy in the guy".
- **Lieutenant Dale Winnick.** Soft-spoken negotiator. One or two lines, then dead mid-thought.
- **The Appliance Control warden.** The owner said the previous take dragged the dialog down. You decide: recast the warden so the lines hit as hard as the rest (no pet-owner baby talk), reduce them to one or two lines, or leave them silent. Say which.
- **Don Fax.** Older Italian mafia boss: unhurried, courteous, flattering, completely in control; a few Italian words at most. No gimmick vocabulary.
- The **voices/ghosts** have no lines. Rivet may answer them.

Canon limits: do not name or explain the ghosts; do not reveal who destroyed the factory (Rivet's theory is his own); no vehicles in play; the pistol does not stay with him.

## Deliver

Write `dialog.<your variant id>.json` in this folder, valid JSON:

```
{ "id": "<variant id>", "title": "<2-4 words>", "direction": "<your assigned humor direction, one sentence>",
  "warden": "<recast | minimal | silent>: <one sentence>",
  "lines": [ { "beat": "a1-good-unit" | "a2-over-here" | "a3-who-calls-a-fire",
               "speaker": "rivet" | "mulroney" | "metro-cop" | "winnick" | "warden" | "don-fax" | "dispatch",
               "cue": "<when it plays, 3-10 words: e.g. 'first melee kill', 'pistol runs dry'>",
               "text": "<the line>" } ],
  "note": "<under 60 words: what you bet on>" }
```

- 22 to 30 lines, in play order. Beat 3 is a real exchange: at least 3 Don lines and 3 Rivet lines.
- Combat lines (beats 1 and 2) are barks: most under 18 words, none over 35. The Don may run longer.
- Rivet has at least 9 lines; Mulroney at least 4; metro-cop at least 4.
- Every line must be speakable aloud by a voice actor. No stage directions inside `text`. Use capitals for at most one word per line.
- Follow YOUR assigned humor direction all the way; do not average it toward the others.

Do not edit any other file. Final reply under 120 words: title, the warden decision, and your three best lines quoted.
