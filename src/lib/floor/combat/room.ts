/**
 * The Combat lab's place in the address (`at=combat-lab`): a chosen pair `at=combat-lab/pair:<weapon id>~<enemy id>`, a
 * chosen weapon `weapon:<id>`, a chosen enemy `enemy:<id>`. No collection of a game can take this name. Client-safe.
 */
export const COMBAT_ROOM = 'combat-lab';
export const COMBAT_KINDS = ['pair', 'weapon', 'enemy'] as const;
export type CombatKind = (typeof COMBAT_KINDS)[number];
/** Never part of a weapon's or enemy's id. */
export const PAIR_MARK = '~';
