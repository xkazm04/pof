/**
 * The chosen pair, weapon or enemy and the way back, as one history model with the shell (`shell/route.ts`). On a desktop
 * choosing replaces; on a phone what is chosen is a step of its own, so Back undoes it.
 */
import { COMBAT_KINDS, COMBAT_ROOM, PAIR_MARK, type CombatKind } from '@/lib/floor/combat/room';
import type { FloorAt } from '@/lib/floor/url';
import { onePaneNow } from '../hall/onePane';
import { navigate, navigateBack } from '../shell/route';

export type Chosen = { kind: 'pair'; weapon: string; enemy: string } | { kind: 'weapon'; weapon: string } | { kind: 'enemy'; enemy: string };

/** What the address names on the Combat lab; `null` for none or for a pair without its two halves. */
export function chosenOf(at: FloorAt): Chosen | null {
  if (at.layer !== 'item' || at.room !== COMBAT_ROOM || !(COMBAT_KINDS as readonly string[]).includes(at.kind)) return null;
  const kind = at.kind as CombatKind;
  if (kind === 'weapon') return { kind, weapon: at.key };
  if (kind === 'enemy') return { kind, enemy: at.key };
  const cut = at.key.indexOf(PAIR_MARK);
  return cut > 0 && cut < at.key.length - 1 ? { kind, weapon: at.key.slice(0, cut), enemy: at.key.slice(cut + 1) } : null;
}

export function combatAt(chosen: Chosen | null): FloorAt {
  if (!chosen) return { layer: 'room', room: COMBAT_ROOM };
  const key = chosen.kind === 'pair' ? `${chosen.weapon}${PAIR_MARK}${chosen.enemy}` : chosen.kind === 'weapon' ? chosen.weapon : chosen.enemy;
  return { layer: 'item', room: COMBAT_ROOM, kind: chosen.kind, key };
}

/** One name for what is chosen; '' for nothing. */
export const chosenKey = (chosen: Chosen | null): string => { const at = combatAt(chosen); return at.layer === 'item' ? `${at.kind}:${at.key}` : ''; };

/** `step`: the next one of a list takes the place of the one shown, so on a phone Back still leads to the list. */
export function choose(chosen: Chosen | null, step = false): void {
  const phone = onePaneNow();
  if (!chosen) { if (phone) navigateBack(combatAt(null)); else navigate(combatAt(null), 'replace'); return; }
  navigate(combatAt(chosen), phone && !step ? 'push' : 'replace');
}
