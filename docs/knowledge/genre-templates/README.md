# Genre templates: pre-tuned character and weapon genomes

The legacy genome gallery shipped two sets of hand-tuned starting points: **8 sub-genre template sets** (one character
genome plus one weapon genome each, so 16 templates) and **5 generic character archetypes**. The code goes away with the legacy
module shell, so this page keeps the numbers.

Sources at commit `4c2bf1b4f`:
- `src/lib/genome/genre-genome-templates.ts` (sub-genre sets, lines 75-379)
- `src/lib/genome/archetype-templates.ts` (archetypes, lines 47-123)
- `src/lib/genome/defaults.ts:15-39` (the defaults every template overrides)

Only the legacy `GenreTemplateGallery` (`src/components/modules/core-engine/GenreTemplateGallery.tsx`) and its tests import
either template file. The sub-genre identity lines below come from `src/lib/genre-evolution-engine.ts:23-118`, which stays
live (`/api/telemetry` and `src/components/cli/skills.ts` import it). For the full description, trigger patterns and extra
checklist items, read that file.

**How to read this.** Each template overrides a few fields and keeps the default for the rest, so the tables list only the
overrides. Units follow UE `UCharacterMovementComponent` conventions: speeds in cm/s, acceleration in cm/s², turn rate in
deg/s. Times are in seconds unless the name ends in `Ms`. These are **hand-authored constants**: no simulation or playtest
produced them. Treat them as a starting point with a clear identity, not as balanced values.

## Defaults (the baseline every template edits)

`src/lib/genome/defaults.ts:15-39`

| Profile | Default values |
|---|---|
| movement | maxWalkSpeed 400, maxSprintSpeed 780, acceleration 2048, deceleration 2048, turnRate 540, airControl 0.35, jumpZVelocity 520, gravityScale 1.0 |
| combat | baseDamage 25, attackSpeed 1.2, comboWindowMs 400, hitReactionDuration 0.3, critChance 0.15, critMultiplier 2.0, attackRange 200, cleaveAngle 120 |
| dodge | distance 500, duration 0.5, iFrameStart 0.05, iFrameDuration 0.3, cooldown 0.8, staminaCost 25, cancelWindowStart 0.35, cancelWindowEnd 0.5 |
| camera | armLength 800, lagSpeed 10, fovBase 90, fovSprintOffset 5, swayMaxRoll 1.5, swayMaxPitch 0.8, swayInterpSpeed 4.0, socketOffsetZ 60 |
| attributes | baseHP 1000, hpPerLevel 50, baseStamina 100, staminaPerLevel 5, baseMana 0, manaPerLevel 0, baseArmor 50, armorPerLevel 3, staminaRegenPerSec 15, manaRegenPerSec 0 |

## The weapon genome model (shared by all 8 weapon templates)

- **Four trait axes, always all four:** offensive, defensive, utility, economic. Each axis has a weight from 0 to 1 and a set of
  affinity stat tags. An axis the template leaves out gets weight **0.05** with no tags, so the item roller always sees four
  axes (`genre-genome-templates.ts:60-67`).
- **Coherence anchor:** the axis with the highest weight is the weapon's identity (`dominantAxis`, line 427). Every weapon
  template puts one axis at **0.80-0.90** and keeps the others at or below 0.40. That spread is what "high coherence" means here.
- **Three mutation tiers** (lines 69-71):
  - Deliberate: rate 0.04, max 1 mutation, no wild mutation. Use it for readable, predictable rolls.
  - Standard: rate 0.08, max 1, no wild mutation.
  - Volatile: rate 0.16, max 2, wild mutation on. Use it for chase items whose rolls should vary a lot.
- **Lineage:** every instantiated genome gets a `based-on:<templateId>` tag, a fresh id and an `updatedAt` time, so repeated
  imports never collide and the origin stays traceable (`archetype-templates.ts:14-25`, `genre-genome-templates.ts:396-424`).

## Sub-genre template sets

### 1. Souls-like (`souls-like`)

Identity: precise dodge-based combat, punishing difficulty, stamina management, deliberate attack timing
(`genre-evolution-engine.ts:25`).

**Character "Deliberate Vanguard"** (`genre-genome-templates.ts:78-92`). A patient bruiser gated by stamina: every swing and
every roll is a committed decision that can be punished.

| Profile | Overrides |
|---|---|
| movement | walk 360, sprint 600, accel 1500, turn 480 |
| combat | damage 42, attackSpeed 0.75, comboWindowMs 520, hitReaction 0.35, crit 0.10, range 240, cleave 130 |
| dodge | distance 480, duration 0.55, iFrame 0.05 + 0.35, cooldown 0.9, stamina 30 |
| attributes | HP 1400 (+70/lvl), stamina 140 (+7/lvl), staminaRegen 12, armor 80 (+5/lvl) |

The defining combination: slow attacks, generous i-frames (0.35 s), a deep stamina pool with slow regen (12/s).

**Weapon "Greatsword of Poise"** (lines 93-111). Offensive 0.9 (Strength, AttackPower, CritDamage, PenArmor); defensive 0.2
(Armor). Deliberate mutation, minimum rarity Rare.

Guides: [mechanics/arpg-soulslike.md](../mechanics/arpg-soulslike.md) and its cards `dark-souls.md`, `elden-ring.md`,
`sekiro-shadows-die-twice.md`, `bloodborne.md`, `nioh-2.md`.

### 2. Character action (`character-action`)

Identity: stylish, combo-heavy combat with air juggles, style rankings and flashy abilities (`genre-evolution-engine.ts:38`).

**Character "Stylish Slayer"** (lines 116-130). A fast combo machine: quick attacks, tight cancel windows and air mobility for
juggle chains.

| Profile | Overrides |
|---|---|
| movement | walk 460, sprint 880, accel 2800, turn 720, airControl 0.6, jumpZ 620 |
| combat | damage 26, attackSpeed 1.9, comboWindowMs 300, hitReaction 0.18, crit 0.20 ×2.2, range 180, cleave 110 |
| dodge | distance 600, duration 0.4, iFrame 0.3, cooldown 0.5, stamina 18, cancel window 0.25-0.4 |
| camera | lagSpeed 12 |
| attributes | HP 750 (+35/lvl), stamina 150 (+9/lvl), staminaRegen 22, armor 25 (+2/lvl) |

**Weapon "Stinger Blade"** (lines 131-149). Offensive 0.85 (AttackSpeed, CritChance, CritDamage); utility 0.3
(CooldownReduction). Standard mutation, minimum Rare.

Guides: [mechanics/shooter-action.md](../mechanics/shooter-action.md) (`devil-may-cry-5.md`, `bayonetta.md`, `vanquish.md`),
plus `arpg-soulslike/kingdom-hearts-ii.md`.

### 3. Diablo-like (`diablo-like`)

Identity: loot-driven isometric combat with deep itemization, procedural affixes and build diversity
(`genre-evolution-engine.ts:50`).

**Character "Loot Hunter"** (lines 154-168). A crit-stacking farmer built to clear packs fast and turn kills into drops.

| Profile | Overrides |
|---|---|
| movement | walk 420, sprint 760, accel 2200 |
| combat | damage 30, attackSpeed 1.3, comboWindowMs 380, crit 0.30 ×2.4, range 200, cleave 140 |
| dodge | distance 520, cooldown 0.7, stamina 22 |
| camera | armLength 900, fov 92 (pulled back for the isometric read) |
| attributes | HP 1000 (+55/lvl), stamina 110, armor 55 (+4/lvl) |

**Weapon "Endgame Affixroller"** (lines 169-187). Offensive 0.8 (CritChance, CritDamage, AttackPower); economic 0.35
(MagicFind, GoldFind). Volatile mutation, minimum Epic. This is the chase item: wide affix variety is the point.

Guides: [genres/browser-arpg.md](../genres/browser-arpg.md); [mechanics/arpg-soulslike.md](../mechanics/arpg-soulslike.md)
(`diablo.md`, `diablo-ii.md`, `diablo-iii.md`, `path-of-exile.md`, `last-epoch.md`, `grim-dawn.md`, `torchlight-ii.md`).

### 4. ARPG shooter (`arpg-shooter`)

Identity: ranged-focused combat with projectile variety, spread patterns and ability synergies (`genre-evolution-engine.ts:62`).

**Character "Precision Marksman"** (lines 192-206). A kite-and-shoot specialist with long reach, sharp crits and enough mobility
that it never gets cornered.

| Profile | Overrides |
|---|---|
| movement | walk 440, sprint 820, accel 2600, decel 2600 |
| combat | damage 32, attackSpeed 1.0, comboWindowMs 600, crit 0.28 ×2.3, **range 1200, cleave 30** |
| dodge | distance 560, duration 0.4, cooldown 0.7, stamina 20 |
| camera | armLength 950, fov 95 |
| attributes | HP 700 (+32/lvl), stamina 120, armor 25 (+2/lvl) |

**Weapon "Precision Rifle"** (lines 207-225). Offensive 0.88 (CritChance, AttackPower, PenArmor, AttackSpeed); utility 0.25
(MoveSpeed, for kiting). Deliberate mutation, minimum Rare.

Guides: `mechanics/arpg-soulslike/borderlands-2.md` and `destiny-2.md`; [mechanics/shooter-action.md](../mechanics/shooter-action.md);
[genres/mech-shooter.md](../genres/mech-shooter.md) for the ranged-combat side.

### 5. Tactical ARPG (`tactical-arpg`)

Identity: squad-based combat with companion AI, formation control and ability synergies (`genre-evolution-engine.ts:74`).

**Character "Squad Commander"** (lines 230-244). A durable anchor that keeps the party going: built to survive, sustain itself and
keep abilities cycling.

| Profile | Overrides |
|---|---|
| movement | walk 400, sprint 720, accel 1900 |
| combat | damage 28, attackSpeed 1.0, range 220, crit 0.14 |
| dodge | distance 420, cooldown 0.9, stamina 26 |
| camera | armLength 880 |
| attributes | HP 1150 (+58/lvl), mana 120 (+10/lvl), manaRegen 6, armor 70 (+4/lvl) |

**Weapon "Tactician's Warstaff"** (lines 245-263). Utility 0.85 (CooldownReduction, AreaOfEffect, ManaRegen); offensive 0.2;
defensive 0.15. Standard mutation, minimum Rare. It is the only weapon whose identity is utility, with no offensive anchor.

Guides: [mechanics/crpg-party.md](../mechanics/crpg-party.md) (`divinity-original-sin-2.md`, `pillars-of-eternity-ii-deadfire.md`
for the tactical pause); `mechanics/arpg-soulslike/dragons-dogma.md` (companion pawns).

### 6. Open-world ARPG (`open-world-arpg`)

Identity: a large explorable world with zone streaming, dynamic events and environmental storytelling
(`genre-evolution-engine.ts:86`).

**Character "Wanderer"** (lines 268-282). An endurance traveller: fast and springy, built to cover ground between encounters.

| Profile | Overrides |
|---|---|
| movement | walk 480, **sprint 950**, accel 2400, airControl 0.5, jumpZ 560 |
| combat | damage 30, attackSpeed 1.1, range 210, crit 0.16 |
| dodge | distance 520, cooldown 0.7, stamina 22 |
| camera | armLength 920 |
| attributes | HP 950 (+48/lvl), stamina 150 (+8/lvl), staminaRegen 20, armor 45 (+3/lvl) |

**Weapon "Wayfarer's Edge"** (lines 283-301). Utility 0.8 (MoveSpeed, CooldownReduction); offensive 0.35; economic 0.2
(MagicFind). Standard mutation, minimum Rare.

Guides: `mechanics/arpg-soulslike/elden-ring.md`; [mechanics/adventure-immersive.md](../mechanics/adventure-immersive.md)
(`the-legend-of-zelda-breath-of-the-wild.md`, `red-dead-redemption-2.md`).

### 7. Roguelite ARPG (`roguelite-arpg`)

Identity: run-based progression with procedural elements, permanent unlocks and high replayability
(`genre-evolution-engine.ts:98`).

**Character "Run Survivor"** (lines 306-320). A nimble glass build that snowballs as boons stack during a run.

| Profile | Overrides |
|---|---|
| movement | walk 470, sprint 900, accel 2900, turn 760 |
| combat | damage 24, attackSpeed 1.6, comboWindowMs 320, crit 0.25 ×2.2, range 180 |
| dodge | **distance 700**, duration 0.36, iFrame 0.3, **cooldown 0.4**, stamina 16 |
| attributes | HP 700 (+30/lvl), stamina 160 (+10/lvl), staminaRegen 24, armor 20 (+1/lvl) |

**Weapon "Boon Channel"** (lines 321-339). Offensive 0.82 (CritChance, CritDamage, AttackSpeed); utility 0.35
(CooldownReduction); economic 0.15. Volatile mutation, minimum Epic. Each run rerolls it toward a different identity.

Guides: `mechanics/arpg-soulslike/hades.md`; `mechanics/adventure-immersive/dead-cells.md` and `spelunky.md`;
`mechanics/fundamentals/vampire-survivors.md` and `balatro.md` for the run-scaling economy.

### 8. Survival ARPG (`survival-arpg`)

Identity: resource gathering, crafting and base building with ARPG combat (`genre-evolution-engine.ts:110`).

**Character "Frontier Survivor"** (lines 344-358). A tough, tireless homesteader that outlasts threats through long gathering
loops.

| Profile | Overrides |
|---|---|
| movement | walk 400, sprint 700, accel 1900 |
| combat | damage 26, attackSpeed 1.0, range 200, crit 0.12 |
| dodge | distance 420, cooldown 0.8, stamina 24 |
| attributes | HP 1200 (+60/lvl), **stamina 170 (+10/lvl)**, staminaRegen 20, armor 60 (+3/lvl) |

**Weapon "Forged Cleaver"** (lines 359-377). Economic 0.82 (CraftBonus, ItemQuantity, GoldFind); offensive 0.4 (Strength,
AttackPower). Standard mutation, minimum **Uncommon** (the lowest floor of the eight). It is a tool and a weapon at once.

Guides: `mechanics/adventure-immersive/minecraft.md`, `terraria.md`, `stardew-valley.md`. **Gap:** no `docs/knowledge/genres/`
playbook covers survival crafting.

## Generic character archetypes (5)

`src/lib/genome/archetype-templates.ts:47-123`. These are role archetypes that apply to any genre. Each template is forked into
an editable copy named `<name> Fork` with a `based-on:` tag (`forkTemplate`, line 128).

| Archetype | Feel | Defining overrides |
|---|---|---|
| Berserker (`berserker`, line 48) | Reckless brawler that snowballs by staying on the enemy | damage 50, attackSpeed 1.5, crit 0.25 ×2.3, cleave 140; walk 420 / sprint 820, accel 2400; HP 900, armor 30, staminaRegen 18 |
| Glass Cannon (`glass-cannon`, line 63) | Maximum damage, paper-thin defenses | damage 70, attackSpeed 0.7, crit 0.40 ×2.8, range 1100, cleave 40; HP 450 (+20/lvl), armor 10, mana 250 (+20/lvl), manaRegen 10; camera arm 950, fov 95 |
| Tank (`tank`, line 78) | Slow wall that holds aggro and outlasts the fight | walk 320 / sprint 580, accel 1400, turn 420; damage 28, attackSpeed 0.7, cleave 160, hitReaction 0.15; dodge 280 with cooldown 1.2, stamina 35; HP 1800 (+100/lvl), armor 110 (+7/lvl) |
| Speedster (`speedster`, line 93) | Hit-and-run skirmisher that is never where the hit lands | walk 520 / sprint 980, accel and decel 3200, turn 820, airControl 0.55; damage 20, attackSpeed 2.0, comboWindowMs 280; dodge 750 / 0.35 s, iFrame 0.03 + 0.28, cooldown 0.35, stamina 18; HP 650, staminaRegen 25; camera lag 14 |
| Spellblade (`spellblade`, line 108) | Swordplay boosted by spells, mixing weapon and arcane damage | range 320, cleave 90, damage 34, crit 0.18 ×2.1, comboWindowMs 450; HP 900, mana 140 (+12/lvl), manaRegen 6, armor 40; camera arm 850 |

`defaults.ts:166-200` also holds four older presets (Warrior, Rogue, Mage, Paladin). The genome store uses them, they are not
part of the gallery, and they leave with the same package if their store goes too.

## Patterns these templates encode

These are observations about the constants above, not measured balance rules.

- **Identity comes from two or three extreme fields.** The other fields stay close to the defaults. Examples: Souls-like has
  slow attacks plus long i-frames plus slow stamina regen; Roguelite has a 700 dodge distance with a 0.4 s cooldown; the Shooter
  has range 1200 with a 30° cleave.
- **Camera follows role.** Ranged and isometric builds pull the arm back to 900-950 and widen the FOV to 92-95. Fast melee builds
  raise camera lag speed to 12-14 so the camera keeps up.
- **HP growth tracks base HP.** hpPerLevel is about 4.3-5.6 % of base HP in every template (Tank 100/1800, Glass Cannon 20/450).
- **Mutation volatility matches the item's role.** Chase and endgame weapons (Diablo-like, Roguelite) use Volatile with a minimum
  of Epic. Weapons that should feel predictable (Souls-like, Shooter) use Deliberate.
