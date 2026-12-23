import { spellbookIdForName } from './seed-spellbook';
import type { CatalogLink, CharacterEntry } from './types';

/**
 * Characters catalog seed. The starter (`char-captain-vael`) is the Catalog
 * Pipeline target asset for the Game-Assets / Character row — designed here
 * end-to-end so the design `data` is the single source the UE artifacts
 * (AARPGNPCActor config + DT_AttributeDefaults row + VSCharacterVaelTest) mirror.
 *
 * Ability names resolve to real `spellbook` ids through the shared `spellbookIdForName`
 * (the bestiary uses the same one) so a missing ability is dropped rather than faked.
 * The spellbook links are DERIVED from `data.abilities` by `withAbilityLinks` — one list,
 * never a second hand copy in `links` that could drift from it.
 */
function abilityLinks(abilityNames: readonly string[]): CatalogLink[] {
  const links: CatalogLink[] = [];
  for (const name of abilityNames) {
    const id = spellbookIdForName(name);
    if (id) links.push({ catalogId: 'spellbook', entityId: id, role: 'ability' });
  }
  return links;
}

/** Prepend the spellbook links derived from the entry's own `data.abilities`. */
function withAbilityLinks(entry: CharacterEntry): CharacterEntry {
  return { ...entry, links: [...abilityLinks(entry.data.abilities), ...(entry.links ?? [])] };
}

const CAPTAIN_VAEL: CharacterEntry = withAbilityLinks({
  id: 'char-captain-vael',
  catalogId: 'characters',
  name: 'Captain Vael',
  categoryPath: ['NPC'],
  tags: ['named', 'quest-giver'],
  lifecycle: 'planned',
  data: {
    description:
      'A veteran human officer who anchors the early-game hub as a quest-giver — ' +
      'plate-armored, martially capable, but a talker first.',
    npcId: 'CaptainVael',
    role: 'QuestGiver',
    archetype: 'human-officer',
    facePlayerInDialogue: true,
    attributeRowName: 'CaptainVael',
    // Canonical stats. criticalDamage follows canon arpg-damage-model (crit base ×2.5);
    // the UE DT_AttributeDefaults row + VSCharacterVaelTest still assert the legacy ×1.6
    // and are flagged for the next UE session (see .claude/green-loop/UE-FOLLOWUP.md) —
    // app-side leads the correction, UE follows.
    attributes: {
      health: 220, maxHealth: 220, mana: 60, maxMana: 60,
      strength: 16, dexterity: 12, intelligence: 11,
      armor: 30, attackPower: 24, criticalChance: 0.08, criticalDamage: 2.5,
      characterLevel: 5,
    },
    abilities: ['Melee Attack', 'Heavy Attack'],
    bodyMesh: {
      skeletalMesh: '/MoverTests/Characters/Mannequins/Meshes/SKM_Manny',
      animClass: '/MoverTests/Characters/Mannequins/Animations/ABP_Manny.ABP_Manny_C',
    },
  },
  // spellbook ability links are derived from data.abilities (withAbilityLinks); dialogue is a
  // planned cross-catalog dependency on `dialog-trees` (owned by that row) — see plan.md Session Findings.
  links: [],
});

/**
 * The duel's named Sith Lord — the browser realization's boss and the target of
 * quests::quest-lords-challenge. Deliberately thin on combat numbers: those belong to
 * the bestiary ARCHETYPE he wears (bestiary-sith-lord). What lives here is the individual:
 * identity, role, outfit, VO.
 */
const DARTH_MALGRAVE: CharacterEntry = withAbilityLinks({
  id: 'char-darth-malgrave',
  catalogId: 'characters',
  name: 'Darth Malgrave',
  categoryPath: ['NPC'],
  tags: ['named', 'boss', 'duel'],
  lifecycle: 'planned',
  data: {
    description:
      "The named Sith Lord of the arena duel — the individual who wears the " +
      'bestiary-sith-lord archetype. Crimson blade, near-black robe, rare loot class.',
    npcId: 'DarthMalgrave',
    // NPCRole is the AARPGNPCActor INTERACTION role (quest-giver / merchant / …) and it
    // drives the world indicator. A hostile duel boss offers no interaction, so 'None'
    // is the truthful value — his boss-ness lives in the tags and the encounter, not in
    // an indicator he must never display.
    role: 'None',
    archetype: 'sith-lord',
    facePlayerInDialogue: true,
    attributeRowName: 'DarthMalgrave',
    // Every character owns a DT_AttributeDefaults row (canon char-stat-source), so this
    // block has to exist. health 50, attackPower 12 and characterLevel 3 were copied by hand
    // from the duel-scale Stat Block written for bestiary-sith-lord on 2026-07-22 (commit
    // f2b4271ad). That step's content is kept in the app's database, not in this tree, so
    // nothing here checks the copy; the archetype's seed row (sub_bestiary/data-expanded.ts)
    // holds other figures, HP 82 and ATK 70. If the Stat Block moves, change this row by hand.
    attributes: {
      health: 50, maxHealth: 50, mana: 100, maxMana: 100,
      strength: 14, dexterity: 12, intelligence: 16,
      armor: 0, attackPower: 12, criticalChance: 0.05, criticalDamage: 2.5,
      characterLevel: 3,
    },
    abilities: ['Melee Attack', 'Heavy Attack'],
    bodyMesh: {
      skeletalMesh: '/MoverTests/Characters/Mannequins/Meshes/SKM_Manny',
      animClass: '/MoverTests/Characters/Mannequins/Animations/ABP_Manny.ABP_Manny_C',
    },
  },
  links: [
    { catalogId: 'bestiary', entityId: 'bestiary-sith-lord', role: 'archetype' },
    { catalogId: 'dialog-trees', entityId: 'dialog-duel-intro', role: 'host' },
    { catalogId: 'quests', entityId: 'quest-lords-challenge', role: 'target' },
  ],
});

/** Seed the characters catalog (currently the single designed target asset). */
export function seedCharacterEntries(): CharacterEntry[] {
  // Vael stays first: the e2e walker opens entities[0].
  return [CAPTAIN_VAEL, DARTH_MALGRAVE];
}
