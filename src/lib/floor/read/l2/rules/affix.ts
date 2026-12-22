/**
 * An affix's sheet. The game's own affixes state everything; a Diablo I reference row carries only a power code, so
 * its stat is named here from Diablo I's own item text (the units are that game's: "+20% damage", "+10 to life").
 */
import type { AffixSheet } from '@/lib/floor/model/l2/tableSheets';
import { obj } from '../catalog';
import { list, num, text, type RecordCtx } from './record';

interface Power { stat: string; unit?: string; flag?: true }
const P = (stat: string, unit?: string): Power => ({ stat, ...(unit ? { unit } : {}) });
const F = (stat: string): Power => ({ stat, flag: true });

const POWERS: Readonly<Record<string, Power>> = {
  ACP: P('Item armour', '%'), ALLRES: P('All resistances', '%'), CHARGES: P('Staff charges', '\u00d7'), DAMP: P('Weapon damage', '%'),
  FIREDAM: P('Added fire damage'), FIRERES: P('Fire resistance', '%'), LIGHTDAM: P('Added lightning damage'), LIGHTRES: P('Lightning resistance', '%'),
  MAGICRES: P('Magic resistance', '%'), MANA: P('Maximum mana'), SPLLVLADD: P('Spell levels'), TOHIT: P('Chance to hit', '%'),
  TOHIT_DAMP: P('Damage and chance to hit', '%'), ABSHALFTRAP: F('Half damage from traps'), ATTRIBS: P('All attributes'), DAMMOD: P('Added damage'),
  DEX: P('Dexterity'), DUR: P('Durability', '%'), FASTATTACK: P('Attack speed'), FASTBLOCK: P('Block speed'), FASTRECOVER: P('Hit recovery speed'),
  FIRE_ARROWS: P('Fire arrow damage'), GETHIT: P('Damage taken per hit'), INDESTRUCTIBLE: F('Cannot break'), KNOCKBACK: F('Knocks the target back'),
  LIFE: P('Maximum life'), LIGHT: P('Light radius'), LIGHT_ARROWS: P('Lightning arrow damage'), MAG: P('Magic'), NOMANA: F('Spells cost no mana'),
  STEALLIFE: P('Life stolen per hit', '%'), STEALMANA: P('Mana stolen per hit', '%'), STR: P('Strength'), TARGAC: P('Armour of the target'),
  THORNS: P('Damage back to attackers'), VIT: P('Vitality'),
};
/** Powers whose good form takes something away (less damage taken, less armour on the target). */
const REDUCES = new Set(['GETHIT', 'TARGAC']);

export function powerOf(code: unknown): (Power & { curse: boolean; reduces: boolean }) | undefined {
  if (typeof code !== 'string') return undefined;
  const base = code.replace(/_CURSE$/, '');
  const p = POWERS[base];
  return p ? { ...p, curse: base !== code, reduces: REDUCES.has(base) } : undefined;
}

/** The note on how a borrowed bonus carries over, with attributes by their words and the game not by its code. */
const plainReason = (t: string | undefined): string | undefined => t?.replace(/\b[A-Z][a-z]+(?:[A-Z][a-z]+)+\b/g, (w) => attribute(w)?.toLowerCase() ?? w).replace(/\bPoF\b/g, 'this game');

/** `UARPGAttributeSet.FireResistance` -> `Fire resistance`. */
const attribute = (t: unknown): string | undefined => {
  const s = text(t)?.split('.').pop();
  return s ? s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, (c) => c.toUpperCase()) : undefined;
};

export function affixTitle(name: string, data: Record<string, unknown>): string {
  const p = powerOf(data.power);
  return p ? `${p.stat}${p.curse ? ' (curse)' : ''}` : name;
}

export function affixSheet(ctx: RecordCtx): AffixSheet {
  const d = ctx.data;
  const p = powerOf(d.power);
  const derived = obj(d.derived);
  const rows = list(d.tiers).map((t) => {
    const min = num(t.valueMin);
    const max = num(t.valueMax);
    const hasRange = !p?.flag && min !== undefined && max !== undefined && max > 0;
    const w = num(t.weight);
    const on = Array.isArray(t.itemTypes) ? t.itemTypes.map(String) : undefined;
    const alignment = text(t.alignment);
    return {
      name: text(t.name) ?? text(t.tier) ?? 'Tier', opensAt: num(t.minItemLevel) ?? 1, ...(hasRange ? { min, max } : {}),
      ...(w !== undefined ? { weight: w } : {}), ...(on?.length ? { on } : {}), ...(alignment && alignment !== 'Any' ? { alignment } : {}),
    };
  }).sort((a, b) => a.opensAt - b.opensAt || (a.min ?? 0) - (b.min ?? 0));
  const own = Array.isArray(d.itemTypes) ? d.itemTypes.map(String) : [];
  const spawnsOn = [...new Set([...own, ...rows.flatMap((r) => r.on ?? [])])];
  const grade = derived?.grade;
  return {
    type: 'affix', side: d.isPrefix === true || d.side === 'prefix' ? 'prefix' : 'suffix',
    stat: p?.stat ?? attribute(d.statTarget) ?? ctx.entity.name, ...(p?.unit ? { unit: p.unit } : {}),
    ...(p && p.curse !== p.reduces ? { lowers: true } : {}), ...(p?.flag ? { flag: true } : {}),
    spawnsOn, ...(text(d.minRarity) ? { minRarity: text(d.minRarity) } : {}),
    ...(grade === 'full' || grade === 'approximate' || grade === 'dropped'
      ? { carry: { grade, reason: plainReason(text(derived?.reason)) ?? 'No reason is written.', targets: (Array.isArray(derived?.targets) ? derived.targets : []).map(attribute).filter((x): x is string => !!x) } } : {}),
    tiers: rows,
  };
}
