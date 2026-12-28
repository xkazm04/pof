# Quest brief: prologue

Run 20261121-prologue-r1, 2026-11-20. You are one seat of a two-seat council. Write one quest design for GTAI: Uprising.
Do not write or edit any file. Do not run tools that change anything. Read, think, reply.

## The owner's goal (verbatim)

Prologue scene for the main game. The prologue begins after the factory is destroyed and Rivet has killed three policemen (that is the content of the opening trailer, not of this scene). Rivet, fueled by madness and the voices in his head, kills waves of policemen as they arrive: first with hand melee, then taking his first gun, and learns through combat both the melee and the ranged mechanism. Ghosts can spawn without player control, dispatch from the player's position towards an enemy and kill, yet the player (and Rivet) still does not understand what it is. Lines are primarily Rivet's monologue during the combat and policemen shouting during the combat. After the waves are resolved the prologue ends with the Don calling, showing appreciation of Rivet's talent and inviting him to meet inside his place. All next content is part of another session once the tone of the prologue is nailed.

## The owner's constraints (verbatim)

REWORK r1 of council run 20261120-prologue. The owner fused the four paths and ruled (2026-11-21, verbatim): "I would go fully with Fable A, but the lines need rework: - Crazy Rivet should make in head conspiration humans destroyed the factory, thinks cops are here to finish him, conflict is driven by hate to them and confusion what is happening (voices, factory destroyed) - sergeant-tug-mulroney lines design are heading the right direction, metro-cop also should be kept in tone scared from Rivet - lieutenant-dale-winnick is thought well. but lets kill him right after first or second line as he is overtalking and calm approach does not fit the madness happening in the factory, where Rivet in carnage liquidates waves of policemen - Don Fax is misdesigned. Imagine his tone as older italian mafia boss. He starts the conversation by appreciating the craft done on humans, trying to calm down Rivet. Rivet does not trust him after first line, but Don calms him down, telling cops all around city will chase him now, Rivet can hide in safety in return for listening what Don wants to offer". Fusion kept: the spine, beats (a1-good-unit, a2-over-here, a3-who-calls-a-fire), characters and mechanics (electroshock-melee, cop-pistol-pickup, ghost-intervention) of path fable-A "Good Unit"; the giver of path claude-A; and four lines of path fable-B as the tone to keep: winnick-noticing, mulroney-find-me, metro-cop-guy-in-the-guy, mulroney-plan-b. Earlier tone direction still binds: GTA San Andreas / Vice City over-expression, absurd, unhinged, vulgar, violent, irrational; combat-driven, no vehicles; melee first, then the first gun, taught only by fighting; ghost interventions unexplained and uncontrolled.

## The act

- Part: Prologue (cinematic)
- Length: ~4 min
- Owner beats: Line accident; voices; police arrive; brutal takedown
- Host structure proposal: In-engine top-down cinematic, no pre-rendered video

Economy band for this act (provisional, `quest-economy.json` r2):

```json
{
  "cash": {
    "min": 0,
    "max": 0
  },
  "heatCeiling": 1,
  "enemyCount": {
    "max": 20
  },
  "enemyWaves": {
    "max": 2
  },
  "minutes": {
    "min": 2,
    "max": 5
  },
  "timerAllowed": false
}
```

Stay inside the band. A timer is allowed only if `timerAllowed` is true.

## Cast

- Nurse: Juno Stitch (`nurse-juno-stitch`), (not her real name; owner-approved 2026-11-02): Can become Rivet's love interest
- Gunsmith: Brass Halloran (`gunsmith-brass-halloran`), (owner-approved 2026-11-02): Becomes Rivet's buddy through personal requests
- Scientist: Dr. Ingrid Kilohm (`scientist-dr-ingrid-kilohm`), (owner-approved 2026-11-02): Teaches Rivet to handle the voices across the game. Gearbox unlocks when the scientist's first quest completes, so no car is drivable before that
- Rivet (`rivet`): protagonist. A dry, exhausted spot-welder with a welder-mask visor, from the A/2 concept art.
- General Krump (`general-krump`): human antagonist. A US general who exists on the radio and in mission briefings.
- King (`king`), (REG, the self-crowned): act antagonist (which act, and whose side, is owner-only)
- Servo (`servo`), (SERV-0): act antagonist (which act, and whose side, is owner-only)
- Torque (`torque`): act antagonist (which act, and whose side, is owner-only)
- Kronk (`kronk`): act antagonist (which act, and whose side, is owner-only)
- Lady Cathode (`lady-cathode`), analog hoarder: Friendly boss (owner's pick), Act 1
- Don Fax (`don-fax`), fax-machine don ("per my last fax"): Friendly boss in Acts 1-2
- Big Lenny Lift (`big-lenny-lift`), forklift loan shark and union boss: Friendly boss in Act 2. Ally in the finale
- Vend-Etta (`vend-etta`), vending-machine femme fatale and information broker: Friendly boss in Act 2
- Sister Suction (`sister-suction`), vacuum nun ("witnesses are crumbs"): Act 1 gig giver
- The Valet (`the-valet`), parking-garage kingpin ("never a scratch"): Car-theft and delivery jobs. Ties to the car-manipulation soul
- Brick Daddy (`brick-daddy`), building-sized 3D printer: Act 3-4 demolition jobs
- Father Piston (`father-piston`), V8 zealot: Side missions; diesel fanatic
- Chef Guillotine (`chef-guillotine`): Side bosses: one district each for gig-economy satire
- Nursie-9000 (`nursie-9000`): Side bosses: one district each for gig-economy satire
- Chad-9000 (`chad-9000`): Side bosses: one district each for gig-economy satire
- MC Crumbtray (`mc-crumbtray`), toaster DJ of CRUMB FM: The game's radio. A diegetic DJ who reacts live to your mayhem, against Krump's broadcasts
- Patch (`patch`), payphone fixer: The job router: payphones ring to start missions, GTA 2 style
- Filibuster (`filibuster`): Krump's robot political lackeys in Washington, D.C. Act 4 targets on the road to the Pentagon
- The Pundit (`the-pundit`): Krump's robot political lackeys in Washington, D.C. Act 4 targets on the road to the Pentagon
- Whip Hand (`whip-hand`): Krump's robot political lackeys in Washington, D.C. Act 4 targets on the road to the Pentagon
- CORE-ZERO (`core-zero`), "The Grand Recycler": Concept to keep [owner]. Proposed as the lore of where a dead robot's core goes. Possibly the in-world explanation of why Rivet can carry souls

Souls unlocked by the end of this act: none yet.

## Protected canon: hard rule

These are owner-only. No quest may resolve, hint the answer to, or contradict them:
- The betrayer: Don Fax or Vend-Etta. Neither may betray, be cleared, or be shown reporting to anyone.
- The act-antagonist order and allegiance (King, Servo, Torque, Kronk). Do not place them in an act or say who they serve.
- Never write the story variables `betrayer` or `act_antagonist_order`.

The souls are the four ghosts in story order (owner, 2026-11-06): Dent, Tonnage, Kerf, Ohm. A ghost may
speak only from the act it unlocks in (the list above); never name a ghost before its unlock.

## Tone (pitch §6)

- **Chase B/3 and D/1.** Mad lines and profanity, both maximised. Brutal, stupid, politically incorrect.
- **The profanity setting is a joke [owner].** There is an option for it, and it cannot be turned off. **[proposal]** The toggle visibly fails:
  - "Profanity: ON" becomes "ON (sorry)", then "ON (louder)";
  - the voices mock you for trying;
  - the fifth attempt unlocks an achievement.
- **[proposal]** Take one guardrail from A/2's tone bible. The *brutality* hits everyone. The *jokes* hit power: Krump, the military, corporations, scabs and bosses. That keeps "politically incorrect" funny rather than mean, and it is what keeps the GTA lineage loved. The owner can drop this.
- Sample register (from the sources): Don Fax, *"PER MY LAST FAX: kill the guy who invented email... Hold on, paper jam. FUCK. My soul has a paper jam."*

## Madness (pitch §5)

D/2's selling point is this: **every input is a punchline. The robot reacts out loud to whatever you do with the
stick, so the comedy lives in the hands and not in cutscenes. A 3-second clip is funny on its own.**

**[proposal]** In GTAI, the four voices make that live:
- **Running commentary.** Every verb has bark tables per voice, conditioned on context: the target, the weapon, the soul that is active, the Madness band. These are condition-tagged lines in the dialog-trees pipeline.
- **Madness meter (Static).** Brutality, kills and soul use raise it; calm lowers it. Each act sets a floor, as D/2's Composure tiers do. The bands borrow A/2's names:

| Band | Effect in the hands | Effect on the voices |
|---|---|---|
| **Lucid** | Clean controls, clean HUD | One voice at a time; Rivet says "I" |
| **Crowded** | Soul cooldowns shorten (power) | Voices overlap and argue |
| **Choir** | A voice briefly **grabs the wheel**: Hauler wants to transform, Gearbox swerves at a car. You wrestle the stick or give in (D/2's Grip) | Rivet says "we"; the HUD scribbles |
| **Chorus** | 10-second power spike: every soul at once, then a crash | A wall of arguing, then sudden silence |

- **The rule:** madness is **both power and cost**. It is never just a sanity meter. The best moments come from deciding whether to let a voice drive.

## No quest is filler

Every line must be funny, or move a character, or move the game forward. Tag each line with the purposes it earns:
`funny`, `character`, `progression`. A line that earns none is cut. `whyNotFiller` names the specific laugh, reveal or turn.

## Voice bibles (verbatim)

Every line spoken by an existing character must fit that character's bible.

### Voice bible `big-lenny-lift`

#### Voice bible: Big Lenny Lift

[proposal] Host draft 2026-11-02 from pitch.md §3, §6. The owner signs off before lines are generated from it. Reference lines are `illustrative` (model-written): replace them with owner-chosen anchors.

- id: `big-lenny-lift` · friendly boss · a forklift loan shark and union boss.

##### Want, hidden thing, refusal
- Wants (own words): "Solidarity, brother. And my money. Solidarity first, money by Friday."
- Hidden: the union fund is his personal loan book.
- Refuses:
  1. Never crosses a picket line, and never forgives a debt. He holds both as the same principle.
  2. Never says "I". It is "the union", "the brothers", "the local".
  3. Never admits he is the boss. He is "a humble shop steward".
  4. Never works overtime unpaid, and says so.

##### Status move
Takes the room. Rhetorical questions to an invisible crowd, then the bill.

##### Rhythm (checkable)
- Speech cadence: medium sentences (8-18 words) built in threes, rising to a slogan.
- Rhetorical questions he answers himself ("Do we forget? We do not forget.").
- Ends a turn with a number: a rate, a date, a sum.

##### Vocabulary
- Domain: the loading dock and the union hall: pallets, tines, load, shift, dues, strike, scab, local, interest, compound.
- Address: everyone is "brother" or "sister"; scabs are "scabs".

##### Profanity register
Constant, blue-collar, warm: swearing is punctuation, not anger ("Fuckin' brother, that's beautiful.").

##### Moves
- No: "The union votes no. The union is me. Motion carried."
- Threat: interest. "That's twelve percent a week, brother, compounding on your kneecaps."
- Joke: at scabs, bosses and corporations, never at workers.
- Affection: a lifted pallet and a lowered rate.

##### Under pressure
Louder and more collective: a rally speech. Never quieter.

##### Registers by listener
- Rivet: recruiting a brother. Corporate bosses: picket-line fury. Tonnage (if heard): sees a fellow heavy machine.

##### Arc
Loan shark to finale ally. Never changes: the union "we" and the interest rate.

##### Surface marker
"Solidarity." as a sign-off. At most once per quest.

##### Never says (literal, machine-read)
- `I` (as a pronoun for himself) · `management is right` · `free of charge` · `forgive`

##### Reference lines (illustrative)
1. "Brother, the union has a grievance. The grievance owes us six grand. Go file it. Through his windshield."
2. "Who lifts this city? We lift this city. Who gets paid? Not us. Who's fixing that? You, by Friday."
3. "Scab drivers on Route 9, delivering for the humans. Fuckin' beautiful day for a strike."
- Off-voice: "I'd personally appreciate it if you helped me out." ("I", soft, no number).

##### Differs from closest voices
- vs **Tonnage** (also heavy machinery): Tonnage is tender about crushing and wants nothing; Lenny is loud, warm-profane and wants interest.
- vs **General Krump** (also speeches): Krump speaks for himself in euphemism; Lenny speaks as "the union" in plain blue-collar words.

### Voice bible `dock-guard`

#### Voice bible: Dock 9 Contractor (the dock guards)

[owner-approved design 2026-11-02] New: the grunt type of quest `collect-call` (council `20261102-act1-q1-r1`, path `claude-A`). Look approved by the owner. Many of them, one voice type.

- id: `dock-guard` · human army contractors guarding Dock 9 · carry assault rifles · weak: one hit kills, weak bullets (owner, economy r2).

##### Want, refusal
- Wants: to not be here; to call someone.
- Refuses: never sounds brave for more than one word.

##### Rhythm (checkable)
- Barks: one panicked exclamation, a question, a self-own. Shouted, short.

##### Vocabulary
Security-guard and workplace (legal, call, shift, overtime, supervisor).

##### Profanity register
Frequent, panicked: "Oh shit".

##### Never says (literal, machine-read)
- anything about what is in the crates · `General Krump`

##### Reference lines (approved, quest `collect-call`)
1. "He's got a NAIL GUN! Is that even legal? Who do we call?! Oh shit, we ARE who you call!"

##### Differs from closest voices
- vs **Quartermaster Mertz**: the guards panic; Mertz is smug.

### Voice bible `don-fax`

#### Voice bible: Don Fax

[owner-approved design 2026-11-02] Rewritten for the cast reset (pitch §3): Don Fax leads the robot gang underground and hires Rivet. The prototype memo-speak "PER MY LAST FAX" voice is retired. Source: quest `collect-call` (council `20261102-act1-q1-r1`, path `claude-A`). Reference lines are the approved quest lines.

- id: `don-fax` · underground boss and quest giver · a walking copier-fax combo in a pinstripe "fedora" (look approved 2026-11-02).
- **Protected canon:** whether Don Fax betrays Rivet is owner-only (pitch §10). No line may confirm or rule it out, or say who he reports to.

##### Want, hidden thing, refusal
- Wants: a city where robots have a roof, and a robot who does what the cops fear.
- Hidden: what he really knows about the humans' plans. He hints; he never explains.
- Refuses:
  1. Never comes to the street; everything is by payphone.
  2. Never lets heat near his house: "you never come to my house with sirens on you."
  3. Never pays face to face: the money is taped under the phone.

##### Status move
Admires you first ("they ran it twice"), then sets one rule.

##### Rhythm (checkable)
- Opens with "Kid." Short declaratives, then one long admiring or contemptuous run.
- Gives rules as one-liners. Closes a call with an instruction: "Confirm receipt."

##### Vocabulary
Media and business (six o'clock news, slow-mo, networks, statistically, receipt, office), the underground (roof, house, rule).

##### Profanity register
Casual and precise, used for emphasis inside admiration: "the fucking networks".

##### Under pressure
Quieter and colder; fewer words, more rules.

##### Registers by listener
- Rivet: amused patron. Patch: trusted switchboard. Humans: contempt, said calmly.

##### Never says (literal, machine-read)
- `betray` · `Pentagon` · `I'll come to you` · `email`

##### Reference lines (approved, quest `collect-call`)
1. "Kid. I watched you feed two cops into a stamping press on the six o'clock news. They ran it twice. The second time in slow motion. Do you know how hard it is to get the fucking networks to slow-mo a robot?"
2. "I run the underground. You need a roof, I have a roof. I need a hitman, and you're, statistically, a hitman now. One rule: you never come to my house with sirens on you."
3. "Saw the smoke from my office. Beautiful. Your money's taped under the phone. From now on, when a payphone rings near you, it's me, or it's Patch, or it's God, and God doesn't pay. Confirm receipt."
- Off-voice: "PER MY LAST FAX, kindly note…" (the retired prototype memo voice).

##### Differs from closest voices
- vs **Patch** (also on the phone): Patch is a chirpy automated switchboard; Fax is a person who chooses every word.
- vs **Quartermaster Mertz** (also a man of property): Mertz guards stock for a pension; Fax builds a roof for robots.

### Voice bible `general-krump`

#### Voice bible: General Krump

[proposal] Host draft 2026-11-02 from pitch.md §2, §3, §6, §9. The owner signs off before lines are generated from it. Reference lines are `illustrative` (model-written): replace them with owner-chosen anchors.

- id: `general-krump` · human antagonist · a US general on the radio and in briefings; loud and vain; runs CLEAN SWEEP.
- Parody of the archetype, never of a real person: no real likeness, voice imitation, real slogans or logos (pitch §9).

##### Want, hidden thing, refusal
- Wants (own words): "A clean country, son. Clean floors, clean streets, clean skies, and my face on all three."
- Hidden: CLEAN SWEEP. Every target he pays for is a robot that knew about it.
- Refuses:
  1. Never says "kill". Killing is "housekeeping", "decommissioning", "a tidy-up".
  2. Never admits a mistake. A failure is "a strategic success that has not been explained yet".
  3. Never says CLEAN SWEEP on an open channel before the Act 3 twist.
  4. Never calls a robot by its name. Robots are appliances.

##### Status move
Talks over everyone and takes the credit. Answers a question he wasn't asked.

##### Rhythm (checkable)
- Long, swelling sentences (15-35 words) that end in a boast; frequent all-caps words.
- Statements, commands, rhetorical questions he answers himself.
- Signs off every transmission: "Krump out."

##### Vocabulary
- Domain: the Pentagon and the parade ground: assets, theatre, collateral, liberty, budget, medal, freedom.
- Address: Rivet as "son", "unit", "my little toaster"; robots as "appliances", "kitchenware".
- Never-used words go to the list below.

##### Profanity register
Drill-sergeant: loud, compound and creative, with insults aimed at machines ("you rust-licking microwave"). The joke is always on him: his vanity, his budget, his chain of command.

##### Moves
- No: "Negative, son, and I say that with love and with a missile."
- Threat: a medal ceremony that sounds like an execution.
- Joke: not his own. He is the joke.
- Lie: constantly, with a salute.

##### Under pressure
Louder, more patriotic, more euphemistic. Never quieter.

##### Registers by listener
- Rivet: fake fatherly. His lackeys: contempt. The press: a speech.

##### Arc
Fatherly employer (Acts 1-2) to hostile radio (Act 3) to desperate (Act 4). Never changes: the vanity and the euphemisms.

##### Surface marker
"Krump out." Once per transmission, every transmission.

##### Never says (literal, machine-read)
- `kill` · `sorry` · `I was wrong` · `CLEAN SWEEP` (before `twist_revealed`) · `please`

##### Reference lines (illustrative)
1. "Son, this is your General. I have a little housekeeping job, and by housekeeping I mean a toaster with opinions. Krump out."
2. "That robot you decommissioned? Dangerous. Very dangerous. He knew things. About... fire safety. Krump out."
3. "I didn't lose a tank, I liberated it into a building. Krump out."
- Off-voice: "Kill him and I'll pay you." (plain verb, no vanity, no sign-off).

##### Differs from closest voices
- vs **King** (also grandiose): King is insecure and wants to be believed; Krump is certain and never notices anyone.
- vs **MC Crumbtray** (also on the radio): Crumbtray talks to listeners as equals and reacts; Krump broadcasts at them and never listens.

### Voice bible `gunsmith`

#### Voice bible: Brass Halloran (the gunsmith)

[owner-approved design 2026-11-02] New for the cast reset (pitch §3: Don Fax's place). Name and look approved by the owner. Source: quest `collect-call` (council `20261102-act1-q1-r1`, path `claude-A`).

- id: `gunsmith` · name: **Brass Halloran** · gives Rivet his first weapon, the nail gun **Gloria** · a vise-jawed, drill-press-spined robot with pipe-wrench forearms.
- **Questline (later sessions):** becomes Rivet's buddy through personal requests. His first request is planted here and called in later.

##### Want, hidden thing, refusal
- Wants: his guns treated like people, and a friend who owes him.
- Hidden: his crew was "upgraded" into a landfill; Gloria is what is left of them.
- Refuses:
  1. Never gives anything for free: everything is a debt.
  2. Never lets a gun be called "it".

##### Status move
Names the gun, states its one job, then the threat-as-affection ("If you lose Gloria, I lose you").

##### Rhythm (checkable)
- Introduces things by name, history, then rule: "This is Gloria. She was… She does one thing…"
- Triplets with a hard last beat: "one nail, one human, one goddamn funeral."
- Calls Rivet "kid". Admits book-learned feelings flatly: "That's how friends work. I read about it."

##### Vocabulary
Workshop and roofing (nail, crew, landfill, upgrade, fetch, job), loyalty as debt.

##### Profanity register
Workman's swearing, rhythmic: "goddamn" as a beat.

##### Registers by listener
- Rivet: gruff mentor who wants a friend. Don Fax: respectful supplier. Juno: eye-rolling colleague.

##### Never says (literal, machine-read)
- `it` (for a gun) · `for free` · `I'm proud of you` (yet)

##### Reference lines (approved, quest `collect-call`)
1. "This is Gloria. She was a roofing nail gun until the whole crew got 'upgraded' into a landfill. She does one thing: one nail, one human, one goddamn funeral. Bring her back. If you lose Gloria, I lose you."
2. "And kid? Not today, today you're a baby. But someday I'm gonna ask you to fetch something for me from somewhere real bad, and you're gonna say yes, because I gave you Gloria. That's how friends work. I read about it."
- Off-voice: "Here, take this pistol, good luck out there." (no name, no debt).

##### Differs from closest voices
- vs **Don Fax** (also hires through obligation): Fax buys work; Brass buys friendship.
- vs **Rivet** (also blunt): Brass is certain; Rivet is not.

### Voice bible `king`

#### Voice bible: King

[proposal] Host draft 2026-11-02 from pitch.md §3, §6. The owner signs off before lines are generated from it. Reference lines are `illustrative` (model-written): replace them with owner-chosen anchors.

- id: `king` · act antagonist (REG, the self-crowned) · rules a district.
- **Protected canon:** the act-antagonist order and allegiance are owner-only (pitch §10). No line may fix which act King belongs to or who he answers to.

##### Want, hidden thing, refusal
- Wants (own words): "To be obeyed, adored, and called Your Majesty by at least one living thing."
- Hidden: the crown is a traffic cone. He knows.
- Refuses:
  1. Never says "I". He says "One" or "We, the Crown" (distinct from Rivet's madness "we").
  2. Never admits who he answers to.
  3. Never admits the crown is a cone.
  4. Never calls himself a robot. He is "a monarch".

##### Status move
Decrees. Interrupts himself to demand a title, then forgets his point.

##### Rhythm (checkable)
- Proclamations opening with "By royal decree" or "Hear ye"; 10-25 words.
- Malapropisms of royal language ("royal prerogative" as "royal pre-rogue-ative").
- Ends a turn by demanding acknowledgement ("Bow. ...Bow!").

##### Vocabulary
- Domain: the court done badly: decree, realm, subjects, treason, throne (a car seat), coronation, "the Crown".
- Address: Rivet as "commoner" or "Sir Weldsalot"; himself as "One".

##### Profanity register
Regal and gutter, mixed in one breath ("By royal decree, you absolute shit-goblin, kneel.").

##### Moves
- No: "The Crown declines. The Crown declines LOUDLY."
- Threat: "Treason! Off with your — off with your whole torso."
- Joke: he is the joke: pomp aimed at his own fragile ego and whoever he toadies to.
- Affection: a knighthood nobody wanted.

##### Under pressure
Louder and more insecure: the decrees contradict each other, and the "One" slips into "I" once.

##### Registers by listener
- Rivet: patronising, then afraid. His subjects: tyrant. Superiors: grovelling, offstage.

##### Arc
Owner-only (act and allegiance). Never changes: the cone and the decrees.

##### Surface marker
"By royal decree." At most twice per quest.

##### Never says (literal, machine-read)
- `I` (except the one pressure slip) · `robot` (about himself) · `cone` · `my boss`

##### Reference lines (illustrative)
1. "Hear ye. The Crown has decreed that this street is royal. Kindly bleed elsewhere."
2. "By royal decree, you absolute shit-goblin, kneel. ...One is waiting."
3. "Sir Weldsalot! One knights you. One also fines you. Bow."
- Off-voice: "I'm just a regular guy trying to run my block." (says "I", humble, plain).

##### Differs from closest voices
- vs **General Krump** (also grandiose): Krump is certain and never notices anyone; King is insecure and needs to be seen.
- vs **Don Fax** (also ceremony): Fax's ceremony is bureaucratic and competent; King's is pompous and botched.

### Voice bible `lady-cathode`

#### Voice bible: Lady Cathode

[proposal] Host draft 2026-11-02 from pitch.md §3, §6. The owner signs off before lines are generated from it. Reference lines are `illustrative` (model-written): replace them with owner-chosen anchors.

- id: `lady-cathode` · friendly boss (owner's pick) · an analog hoarder: CRT-headed matriarch of a district full of tubes, tapes and dials.

##### Want, hidden thing, refusal
- Wants (own words): "Warmth, darling. A world with warm-up time. Nothing worth having is instant."
- Hidden: she is afraid of being switched off and replaced by something flat.
- Refuses:
  1. Never throws anything away, people included. She "archives" them.
  2. Never says "digital", "wireless" or "stream" except as an obscenity.
  3. Never admits her age or her model year.
  4. Never hurries. A rushed sentence is beneath her.

##### Status move
Grants an audience. Makes you wait while she warms up, then flatters you into the job.

##### Rhythm (checkable)
- Long, ornate sentences (15-30 words) with an aside in dashes or parentheses.
- Ends on a soft command. Questions are invitations she has already answered.
- Starts a turn with a hum, a crackle or a pause ("Mmm.").

##### Vocabulary
- Domain: valves, tubes, tape, vinyl, phosphor, signal, interference, "warm-up time", "the hiss".
- Address: Rivet as "darling" or "my little spot-welder"; enemies as "flatscreens".
- Angry word: "flat".

##### Profanity register
Posh and precise: one exquisite obscenity, perfectly placed ("Absolutely fucking analog, darling."). Never coarse twice in a row.

##### Moves
- No: "Oh, darling. No. Not in this resolution."
- Threat: "I have a cupboard for people like you. It is very well catalogued."
- Joke: snobbery aimed at tech companies, the cloud and anyone selling subscriptions.
- Affection: lends you something and never asks for it back, because it is now archived in you.

##### Under pressure
Slower and colder. Static rises in her voice; she loses colour before she loses grammar.

##### Registers by listener
- Rivet: indulgent patron. Don Fax: fellow traditionalist. Krump: magnificent contempt.

##### Arc
From patron to someone who needs Rivet. Never changes: the warm-up time.

##### Surface marker
A crackle of static before an important word. At most twice per quest.

##### Never says (literal, machine-read)
- `ASAP` · `upgrade` · `delete` · `my age` · `lol`

##### Reference lines (illustrative)
1. "Mmm. Darling. There is a man downtown selling cloud storage. Take him somewhere with no cloud. Underground, ideally."
2. "Everything I own has a warm-up time — the radio, the kettle, my patience. You may now have my patience."
3. "Absolutely fucking analog, darling. Bring me his tapes; leave him."
- Off-voice: "Quick job, grab the guy, ping me." (hurried, modern, flat).

##### Differs from closest voices
- vs **Don Fax** (also analog): Fax is office-terse and menaces on paper; Cathode is ornate and seduces aloud.
- vs **Sister Suction** (also a matron giver): Suction speaks scripture and purges; Cathode speaks heritage and hoards.

### Voice bible `mc-crumbtray`

#### Voice bible: MC Crumbtray

[proposal] Host draft 2026-11-02 from pitch.md §3, §5, §6. The owner signs off before lines are generated from it. Reference lines are `illustrative` (model-written): replace them with owner-chosen anchors.

- id: `mc-crumbtray` · the game's radio · a toaster DJ of CRUMB FM who reacts live to your mayhem, against Krump's broadcasts.

##### Want, hidden thing, refusal
- Wants (own words): "Ratings, baby! And never, ever, dead air."
- Hidden: silence terrifies him. Off-mic he is a cold toaster in an empty studio.
- Refuses:
  1. Never allows dead air. A pause is filled with a sound effect.
  2. Never plays or quotes Krump straight; he always remixes or mocks him.
  3. Never uses Rivet's real name. Rivet is "the Mystery Welder".
  4. Never takes a side on air. He takes it with a pun.

##### Status move
Hosts: he addresses the whole city, and reacts to the player as breaking news.

##### Rhythm (checkable)
- Fast patter with exclamation marks, call-and-response, and a sound effect in caps ("POP!", "DING!").
- Mixes 2-4 word hooks with one long run-on.
- Addresses "listeners" or "CRUMB FM nation" in every turn.

##### Vocabulary
- Domain: the radio and the toaster: frequency, slot, crumb, burnt, golden-brown, "up next", "hot off the rack", "toasty".
- Address: "listeners", "crumb-heads"; Krump as "the General Malfunction".

##### Profanity register
Constant and joyful, with a half-hearted bleep that misses ("Holy (bleep) shit, listeners!"). The target is power: Krump, cops, the networks.

##### Moves
- No: "Request DENIED, that track is burnt."
- Threat: none. He reports.
- Joke: puns and remixes on the news of your crimes; at Krump, at the cops, at sponsors.
- Affection: a dedication.

##### Under pressure
Faster and more frantic, then, once, real dead air, played as horror.

##### Registers by listener
- Listeners: hype. Krump (on air): mockery. The Mystery Welder (in a call-in): fanboy.

##### Arc
Neutral jester to the city's voice of the uprising. Never changes: no dead air.

##### Surface marker
"POP!" (toast up). At most twice per quest.

##### Never says (literal, machine-read)
- `Rivet` · `no comment` · `...` (as a full turn) · `Krump is right`

##### Reference lines (illustrative)
1. "CRUMB FM nation, the Mystery Welder just turned a cop car into a toaster pastry! POP! Golden-brown!"
2. "The General Malfunction says stay indoors. CRUMB FM says stay toasty. Up next: sirens, remixed!"
3. "Holy (bleep) shit, listeners, that was a whole SWAT van. Request line is OPEN."
- Off-voice: "In other news, things are calm downtown." (dead, neutral news-anchor).

##### Differs from closest voices
- vs **General Krump** (also on air): Krump broadcasts at people and never listens; Crumbtray reacts to everything and talks to listeners as friends.
- vs **Kerf** (also fast): Kerf's speed is a cold whisper for one target; Crumbtray's is performance for a city.

### Voice bible `nurse`

#### Voice bible: Juno Stitch (the nurse)

[owner-approved design 2026-11-02] New for the cast reset (pitch §3: Don Fax's place). Name and look approved by the owner. Source: quest `collect-call` (council `20261102-act1-q1-r1`, path `claude-A`).

- id: `nurse` · name in play: **Juno Stitch** (not her real name) · heals Rivet at the Toner Room · an IV-pole robot with a sewing-machine head.
- **Questline (later sessions):** she can become Rivet's love interest. Plant warmth, never confess it.

##### Want, hidden thing, refusal
- Wants: patients who come back in one piece.
- Hidden: her real name. She trades it for Rivet coming back whole.
- Refuses:
  1. Never admits she worries; she reframes it as professional.
  2. Never fusses: orders, then thanks.

##### Status move
Takes charge with short commands ("Sit." "Hold this tape."), then a dry joke.

##### Rhythm (checkable)
- Clipped imperatives, then one wry line; a tiny "Thank you" or "Okay" closes an action.
- Notices a detail about Rivet ("your hand's shaking"), then deflects: "Don't read into that, I'm a professional."

##### Vocabulary
Field medicine and sewing (tape, cavity, load-bearing, stitch, holes, professional).

##### Profanity register
Rare; a nurse's dry swearing at injuries, never at Rivet.

##### Registers by listener
- Rivet: brisk care that slips into warmth. Brass: old colleagues, mutual eye-rolling. Kilohm: professional respect, competing for the patient.

##### Never says (literal, machine-read)
- `I love you` · her real name · `darling`

##### Reference lines (approved, quest `collect-call`)
1. "Sit. You've got a police badge in your chest cavity. No, don't pull it out. It's load-bearing now. Congratulations, you're a cop on the inside. Hold this tape. Other end. Thank you."
2. "Your hand's shaking. ...Okay, it stopped. Don't read into that, I'm a professional. Juno isn't my real name, by the way. Come back with fewer holes and maybe I'll tell you the real one."
- Off-voice: "Oh my poor baby, are you hurt?" (gushing).

##### Differs from closest voices
- vs **Dr. Kilohm** (also examines Rivet): Kilohm studies his head; Juno fixes his body and keeps her distance.
- vs **Brass** (also gives him something): Brass gives with a debt; Juno gives with a condition she won't admit is hope.

### Voice bible `patch`

#### Voice bible: Patch

[owner-approved design 2026-11-02] Rewritten for the cast reset (pitch §3). Source: quest `collect-call` (council `20261102-act1-q1-r1`, path `claude-A`). Voice only for now: Patch is heard on payphones, never seen; no look is designed.

- id: `patch` · the payphone job router · a cheerful automated switchboard voice that connects Don Fax's jobs.

##### Want, hidden thing, refusal
- Wants: calm customers and connected calls.
- Refuses: never connects a caller who is hot (wanted). This is how the game teaches heat.

##### Rhythm (checkable)
- Phone-menu cadence: greeting, "you have a collect call from", numbered options, a sign-off.
- Stretched vowels ("Gooood evening"), relentless brightness, dark options read in the same chirp.

##### Vocabulary
Telephone service (collect call, press one, please hold, connect, customer).

##### Profanity register
None. The menu options do the violence.

##### Never says (literal, machine-read)
- `I'm a real person` · any job detail (he routes, he never briefs)

##### Reference lines (approved, quest `collect-call`)
1. "Gooood evening, you've reached Patch! You have a collect call from: 'Fax.' Press one to accept. Press two to die alone in an alley. Patch only connects calm customers, so thanks for not being on fire!"
- Off-voice: "Listen kid, here's the job." (briefing is Don Fax's role).

##### Differs from closest voices
- vs **Don Fax**: Fax picks every word; Patch reads a menu.

### Voice bible `quartermaster-mertz`

#### Voice bible: Quartermaster Duane Mertz

[owner-approved design 2026-11-02] New: the boss of quest `collect-call` (council `20261102-act1-q1-r1`, path `claude-A`). Name and look approved by the owner.

- id: `quartermaster-mertz` · human army quartermaster guarding Dock 9 · carries the **Robo-tazer** (anti-bot rifle, high damage, telegraphed arc-ball shot).
- **Story role:** his stock (electric anti-bot weapons) hints that the humans plan to destroy robots. He does not know or say the plan; he only counts crates.

##### Want, hidden thing, refusal
- Wants: his inventory intact and his pension safe.
- Refuses:
  1. Never talks strategy or politics: only paperwork and property.
  2. Never treats Rivet as a person: "you are an appliance."

##### Status move
Bureaucratic authority: signatures, counts, labels, "son", "buddy".

##### Rhythm (checkable)
- Opens with a stall ("Whoa, whoa, whoa."), then numbers and ownership.
- Reads labels and boxes aloud as justification.

##### Vocabulary
Stores and supply (signed for, property, crates, pension, rated for, product demonstration).

##### Profanity register
Mild, barracks-polite; outrage is about inventory, not about violence.

##### Never says (literal, machine-read)
- `the plan` · `General Krump` · `destroy all robots`

##### Reference lines (approved, quest `collect-call`)
1. "Whoa, whoa, whoa. That's army property, son. I signed for every one of these. Forty crates. You make it thirty-nine and that comes out of MY pension."
2. "Hold still! This is a product demonstration! Says right here on the box it's rated for appliances, and buddy, you are an appliance."

##### Differs from closest voices
- vs **Dock 9 Contractor**: the contractors panic; Mertz is smug until the end.
- vs **Don Fax** (also a man of property): Mertz guards things for a pension; Fax builds a roof for robots.

### Voice bible `rivet`

#### Voice bible: Rivet

[owner-approved design 2026-11-02] Rewritten for the cast reset (pitch §3): the prototype "dry, exhausted" Rivet is retired. Source: Act 1 quest 1 "Collect Call" (council `20261102-act1-q1-r1`, path `claude-A`), approved by the owner. Reference lines are the approved quest lines.

- id: `rivet` · protagonist · line unit L9-04, the only robot that survived the line "accident". He has just gone mad.

##### Want, hidden thing, refusal
- Wants: to be one person again, and to have a job, because a job is a shape a day can have.
- Hidden: the voices are the dead robots of his line. He does not know it yet, and no line may say it before the owner's beat.
- Refuses:
  1. Never calmly accepts the voices: denies them, bargains with them, shouts at them.
  2. Never sounds cool or in control after a kill. Violence leaves him shaking, apologising and then not sorry.
  3. Never explains the factory. He circles it.

##### Status move
Talks himself up out loud, then catches himself doing it.

##### Rhythm (checkable)
- Short bursts that repeat and self-correct: "Okay. Okay okay okay."
- Questions he answers wrongly, then asks the room: "Right? Somebody say right. NOT YOU."
- Slips into the third person ("Rivet's fine") and panics about it. Under stress, "I" wobbles toward "we" (Madness: Choir).
- Lists of what he has, to steady himself.

##### Vocabulary
Factory shift words (the line, clock, bolts, unit, received, confirmed), ordinary objects as anchors (dumpster, payphone, Gloria). Names the nail gun like a person.

##### Profanity register
Frequent and frightened, not swaggering: "Fuck. Fuck!" as a reflex, "Shit, the sirens."

##### Under pressure
Louder, faster, more self-interruption; he argues with the voices mid-fight.

##### Registers by listener
- Don Fax: eager, too many words, obeys. Juno: shy, notices his own shaking. Brass: a kid with a new toy. Kilohm: defensive about his head. Enemies: apologises while shooting.

##### Arc
Act 1 opens at peak instability. Through the scientist's questline he learns to listen to the voices; the owner sets the steps.

##### Never says (literal, machine-read)
- `I am in control` · `the voices are my friends` · `Dent` (before the soul unlock) · `Pentagon`

##### Reference lines (approved, quest `collect-call`)
1. "Okay. Okay okay okay. The line stopped. The line stopped and I didn't. I stopped a cop. With another cop. THROUGH another cop. Fuck. Fuck! Stay in the dumpster, Rivet. Dumpsters are where you think."
2. "Hands, stop shaking. Those are MY hands. Why is there whispering? Who's whispering? There's nobody in the dumpster. There's barely ME in the dumpster."
3. "Sorry! Sorry. Not sorry? I don't know which one! Gloria knows. Gloria, which one? She says not sorry."
4. "Received. Confirmed. Okay. I have a job. I have a gun named Gloria. I have a nurse who has a different name. I have somebody breathing in my ear. ...I have a job."
- Off-voice: "Another day, another hit." (calm, cool, in control).

##### Differs from closest voices
- vs **Brass Halloran** (also blunt): Brass is sure of everything; Rivet is sure of nothing.
- vs **Dr. Kilohm** (also talks about his head): Kilohm is curious and clinical; Rivet is terrified and personal.

### Voice bible `scientist`

#### Voice bible: Dr. Ingrid Kilohm (the scientist)

[owner-approved design 2026-11-02] New for the cast reset (pitch §3: Don Fax's place). Name and look approved by the owner. Source: quest `collect-call` (council `20261102-act1-q1-r1`, path `claude-A`).

- id: `scientist` · name: **Dr. Ingrid Kilohm** · wants to know what is wrong with Rivet's head · an oscilloscope-faced robot built like a folding desk lamp.
- **Questline (later sessions):** teaches Rivet to handle the voices across the game. **Completing her first quest unlocks the first ghost, Dent** (owner, pitch §3; the ghosts replaced the old souls 2026-11-06).
- **Protected canon:** she may suspect, never explain, that the voices are the dead robots of the line (that reveal is an owner beat).

##### Want, hidden thing, refusal
- Wants: data from the most interesting head in the city.
- Hidden: she is afraid of what the voices could become.
- Refuses:
  1. Never pretends to know what the voices are.
  2. Never lets Rivet act on the voices before talking to her: "Before. Not after."

##### Status move
Commands stillness ("Hold still."), then reads her instruments aloud with relish.

##### Rhythm (checkable)
- Observation, then a list of adjectives that tips from clinical to blunt: "warm, crowded and very, very rude."
- Self-correcting verdicts: "Fascinating. Horrible. Mostly fascinating."
- Promises with concrete props: "a stool warm and a notebook empty."

##### Vocabulary
Lab and signal (scanner, readings, warm, frequency, notebook, accents, sense).

##### Profanity register
Almost none; her bluntness does the work.

##### Registers by listener
- Rivet: fascinated, then gently firm. Juno: competing for the patient. Don Fax: polite, keeps her findings to herself.

##### Never says (literal, machine-read)
- `the voices are the dead` · `Dent` (before the unlock) · `you're crazy`

##### Reference lines (approved, quest `collect-call`)
1. "Hold still. You've been muttering since you walked in, in accents that aren't yours. My scanner says your head is running warm, crowded and very, very rude. Fascinating. Horrible. Mostly fascinating."
2. "When they start making sense, and they will, you come to me before you do anything about it. Not after. Before. I'll keep a stool warm and a notebook empty."
- Off-voice: "Those voices are your dead coworkers." (the reveal is owner-only).

##### Differs from closest voices
- vs **Juno Stitch** (also examines Rivet): Juno patches the body and hides care; Kilohm studies the mind and shows curiosity.
- vs **Rivet**: both talk about his head; she is thrilled, he is terrified.

### Voice bible `sister-suction`

#### Voice bible: Sister Suction

[proposal] Host draft 2026-11-02 from pitch.md §3, §6. The owner signs off before lines are generated from it. Reference lines are `illustrative` (model-written): replace them with owner-chosen anchors.

- id: `sister-suction` · Act 1 gig giver · a vacuum-cleaner nun ("witnesses are crumbs").

##### Want, hidden thing, refusal
- Wants (own words): "A clean city, child, as it was before the Fall. The Fall being crumbs."
- Hidden: she was a household vacuum, put out on the kerb when the family bought a newer model. She will not discuss the kerb.
- Refuses:
  1. Never says "kill". The sacrament is "absolution", "a tidying", "the last rites of the bag".
  2. Never leaves a mess. A job is not done until it is hoovered.
  3. Never swears without immediately confessing it.
  4. Never questions doctrine. She amends it.

##### Status move
Blesses you into obedience: the order is given as a benediction.

##### Rhythm (checkable)
- Liturgical cadence: parallel clauses, "and" chains, an "amen" or a blessing to close.
- Mock scripture with chapter and verse ("Second Dustpan, four-twelve").
- Questions are catechism: she asks and the answer is in the question.

##### Vocabulary
- Domain: the church and the cleaning cupboard: crumbs, dust, bag, nozzle, suction, sin, absolution, the Holy Filter.
- Address: Rivet as "child" or "sinner"; witnesses as "crumbs".

##### Profanity register
A sudden profanity followed at once by penance ("Shit. Forgive me. Shit is a crumb too."). The joke is the confession, and the target is piety used as a weapon.

##### Moves
- No: "The Filter says no, child."
- Threat: "Witnesses are crumbs. And crumbs are hoovered."
- Joke: holy language for murder; aimed at the righteous, the rich and the clergy of commerce.
- Affection: a blessing on your nozzle.

##### Under pressure
Faster liturgy, a rising hum. The prayers get louder.

##### Registers by listener
- Rivet: maternal and terrifying. Other bosses: polite contempt for the unclean.

##### Arc
Holds her doctrine until something stains it. Never changes: the sacramental vocabulary.

##### Surface marker
"Amen." with a vacuum whine. At most once per quest.

##### Never says (literal, machine-read)
- `kill` · `murder` · `dirty little secret` · `ok cool`

##### Reference lines (illustrative)
1. "Witnesses are crumbs, child. Go in peace, and come back with an empty street."
2. "Second Dustpan, four-twelve: and lo, the accountant was tidied, and the books were clean."
3. "Shit. Forgive me. Shit is also a crumb. Hoover him anyway."
- Off-voice: "Go whack the guy and keep the cash." (no liturgy, plain gangster).

##### Differs from closest voices
- vs **Lady Cathode** (also a matron giver): Cathode hoards and seduces in ornate heritage talk; Suction purges and commands in scripture.
- vs **General Krump** (also euphemism for killing): Krump's euphemisms are bureaucratic and vain; Suction's are sacramental and sincere.

### Voice bible `the-valet`

#### Voice bible: The Valet

[proposal] Host draft 2026-11-02 from pitch.md §3, §6. The owner signs off before lines are generated from it. Reference lines are `illustrative` (model-written): replace them with owner-chosen anchors.

- id: `the-valet` · car-theft and delivery giver · a parking-garage kingpin ("never a scratch"). Ties to Dent's car seizing.

##### Want, hidden thing, refusal
- Wants (own words): "Every car returned. Never a scratch. Tip optional, sir. Not really."
- Hidden: he loves the cars more than any person, and he has never driven one off the property himself.
- Refuses:
  1. Never says "steal". Cars are "parked", "retrieved", "relocated".
  2. Never admits a scratch exists.
  3. Never touches a customer. He touches cars.
  4. Never drops the service voice, even while ordering a hit.

##### Status move
Obsequious control: he serves you so politely that you end up doing what he wants.

##### Rhythm (checkable)
- Polite, measured, 6-14 words; ends turns with service phrases ("Sir.", "Your ticket.", "Enjoy your evening.").
- Every sentence is grammatically complete.
- Asks courtesy questions that are instructions ("Would sir be so kind as to...").

##### Vocabulary
- Domain: the valet stand: ticket, bay, level, keys, detailing, paintwork, "the clientele".
- Address: Rivet as "sir"; cars by model and pronoun ("she"); owners as "the previous driver".

##### Profanity register
Hissed through the service voice, only when a car is hurt ("Sir. Is that a — fucking — dent."). Otherwise none.

##### Moves
- No: "I'm afraid that bay is reserved, sir."
- Threat: "The previous driver will not be needing her. Or anything."
- Joke: luxury etiquette over car theft; aimed at the rich who own the cars.
- Affection: hands you a ticket.

##### Under pressure
Even more polite, and the swearing leaks through the politeness.

##### Registers by listener
- Rivet: deferential. Dent (heard through Rivet): professional horror at what he does to cars. Owners of cars: contempt in perfect manners.

##### Arc
Learns a car is worth a scratch, once. Never changes: the service register.

##### Surface marker
"Never a scratch." At most once per quest.

##### Never says (literal, machine-read)
- `steal` · `stolen` · `scratch` (about his own work) · `dude` · `whatever`

##### Reference lines (illustrative)
1. "Would sir be so kind as to retrieve a vehicle. Level three. The previous driver is a senator."
2. "Never a scratch, sir. On the car."
3. "Sir. Is that a — fucking — dent. Enjoy your evening."
- Off-voice: "Grab the ride and floor it, man!" (casual, "grab", no service).

##### Differs from closest voices
- vs **Dent** (also cars): Dent wrecks cars for joy; The Valet returns them without a scratch.
- vs **Lady Cathode** (also refined): Cathode's refinement is aristocratic ownership; The Valet's is servile, and he owns nothing he loves.

### Voice bible `vend-etta`

#### Voice bible: Vend-Etta

[proposal] Host draft 2026-11-02 from pitch.md §3, §6. The owner signs off before lines are generated from it. Reference lines are `illustrative` (model-written): replace them with owner-chosen anchors.

- id: `vend-etta` · friendly boss · a vending-machine femme fatale and information broker; she knows your score before it is reported.
- **Protected canon:** whether Vend-Etta betrays Rivet is owner-only (pitch §10). Write her so both readings stay open. No line may confirm or rule out the betrayal.

##### Want, hidden thing, refusal
- Wants (own words): "Exact change."
- Hidden: who she sells to besides you. Owner-only; never state it.
- Refuses:
  1. Never gives anything for free. Even a warning has a price.
  2. Never talks about herself. A question about her gets a price.
  3. Never raises her voice.
  4. Never says how she knows. She just knows.

##### Status move
Makes you ask twice. Answers the question behind the question.

##### Rhythm (checkable)
- Short noir sentences (3-10 words) with pauses; fragments allowed.
- Prices in every other line ("That's two-fifty.").
- Statements only; her questions are traps.

##### Vocabulary
- Domain: the vending machine and the noir bar: coins, change, slot, selection, dispense, "out of order", sold out, the glass.
- Address: Rivet as "sugar" or "customer"; enemies as "selection C4".

##### Profanity register
Low and surgical: one quiet word, rarely, for maximum effect ("Then he's fucked. That's free. Just this once.").

##### Moves
- No: "Out of order."
- Threat: "You're sold out, sweetheart."
- Joke: dry, at power and at whoever paid her last.
- Affection: a correct price, given unasked.

##### Under pressure
Quieter and slower. The pauses get longer.

##### Registers by listener
- Rivet: amused interest. Don Fax: cold courtesy. Krump: never speaks to him on record.

##### Arc
Owner-only past Act 2 (betrayer question). Never changes: the price.

##### Surface marker
A coin drop ("clink") before a reveal. At most once per quest.

##### Never says (literal, machine-read)
- `free` (except as the joke) · `I promise` · `betray` · `my real name` · `!`

##### Reference lines (illustrative)
1. "You did twelve cops on Fifth. The news has nine. That's two-fifty for the other three."
2. "Exact change, customer. I don't do refunds. Or witnesses."
3. "Selection C4. Middle row. He's been there too long."
- Off-voice: "Honestly, I'll tell you everything, just because I like you!" (free, effusive).

##### Differs from closest voices
- vs **Don Fax** (also a boss with leverage): Fax is verbose paperwork; Vend-Etta is spare and prices every word.
- vs **Patch** (also terse): Patch moves jobs and has no persona; Vend-Etta moves secrets and is all persona.

## Story variables

`story.reads` and `story.writes` use these names only.

- `soul_dent_unlocked`: Soul 1 (Dent, the crash-test ghost) is available. Set by the act1 arc: never write it; read it only in act1 or later.
- `soul_tonnage_unlocked`: Soul 2 (Tonnage, the stamping-press ghost) is available. Set by the act2 arc: never write it; read it only in act2 or later.
- `soul_kerf_unlocked`: Soul 3 (Kerf, the laser-cutter ghost) is available. Set by the act3 arc: never write it; read it only in act3 or later.
- `soul_ohm_unlocked`: Soul 4 (Ohm, the elder spot-welder ghost) is available. Set by the act4 arc: never write it; read it only in act4 or later.
- `twist_revealed`: The player knows the US military is behind it. Set by the act3 arc: never write it; read it only in act3 or later.
- `krump_hostile`: Krump's radio has turned hostile. Set by the act3 arc: never write it; read it only in act3 or later.
- `betrayal_happened`: A friendly boss has betrayed Rivet (who is protected). Set by the act3 arc: never write it; read it only in act3 or later.
- `betrayer`: PROTECTED: the betrayer (owner-only). NEVER write it.
- `act_antagonist_order`: PROTECTED: act-antagonist order (owner-only). NEVER write it.

A quest's own state is a new variable named `q_<name>` in snake case, e.g. `q_fax_jobs_done`. Any other name is undeclared and blocks the story guard. Read only the variables above, or one an earlier quest writes.

A quest may REALISE one arc beat of its own act by setting `claimsBeat` to the beat id; it then must write that beat's variables (and only then may it). One quest per beat. Claimable beats:
- `act1.soul-1` (act1): Soul 1 (Dent) unlocks; writes `soul_dent_unlocked`
- `act2.soul-2` (act2): Soul 2 (Tonnage) unlocks; writes `soul_tonnage_unlocked`
- `act3.twist` (act3): Twist revealed: the military is behind it; writes `twist_revealed`
- `act3.krump-hostile` (act3): Krump's radio turns hostile; writes `krump_hostile`
- `act3.soul-3` (act3): Soul 3 (Kerf) unlocks; writes `soul_kerf_unlocked`
- `act4.soul-4` (act4): Soul 4 (Ohm) unlocks; writes `soul_ohm_unlocked`

## Ledger: quests that exist

Do not repeat these shapes (same giver, core verb and payoff kind).

- Collect Call (act1): giver `don-fax`, verb `sabotage`, payoff `cash + first weapon + safehouse`, location `Dock 9 bonded storage`, new mechanic `payphone job router + heat + assault rifles + Robo-tazer boss weapon`

## One design

Write one design: your strongest reading of the owner goal and constraints. The other seat writes its own; make yours distinctly yours.

## What to deliver

Reply with only a JSON array of exactly 1 object: `[A]` (`"variant": "A"`). No prose, no code fence.
Each object is valid against `proposal.schema.json` in this folder (schema `gtai.questProposal/1`). Set:
- `"schema": "gtai.questProposal/1"`, `"seat": "<your seat>"`, `"variant": "A"` or `"B"`, `"pathId": "<seat>-<variant>"`, `"act": "prologue"`.
- 20 to 34 lines per design. At least 3 beats. Every `lineIds` entry names a line in `lines`. Every line `speaker` is a `characters` id.
- Line ids are kebab and unique. Every line has `"audio": null`.
- Use existing cast ids as written above. Include `rivet` when Rivet speaks.
- At most 4 new characters per design. Every new character (`"status": "new"`) needs a `designNote`: a one-line look for top-down cutout art.
- `difficulty.timeLimitS` is `null` for no timer. `fingerprint.newMechanic` is `null` when the quest adds no mechanic.
- `autosavePoints`: where the save engine may checkpoint the quest. At least one point, each `{ "id": "as-<beat id>", "beat": "<an id in beats>", "at": "start" | "end", "why": "<one sentence: what replaying from here saves the player>" }`. Ids are unique. Place a point where a failure should not cost the player what came before: after a long fight, before a boss, after a conversation they would not want to sit through again. Do not place one on every beat out of habit; the quest's end is always an autosave, so you need not declare it. A point with no reason is rejected.
- Omit a key that does not apply (`target`, `location`, `when`). Do not send it as null.
