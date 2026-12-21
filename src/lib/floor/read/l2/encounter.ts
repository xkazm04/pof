/**
 * Server-only: the `encounter` pages, one per row of the combat catalog. A row is an arena (its written design as a plan,
 * see `encounterArena`) or a chain of weapon strikes, whose figures are compared with every other chain of the catalog.
 */
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import { asCombo, comboMetrics, lintCombo, type ComboLike } from '@/lib/combat/combo-analysis';
import type { Combo } from '@/lib/floor/model/l2/encounter';
import { compact } from '../derive';
import { catalogEntities, gameCatalogs, obj } from './catalog';
import { arenaOf, introOf } from './encounterArena';
import { asItem, type L2Entry } from './entry';
import type { L2Family } from './family';
import { withPurpose } from './stepWords';
import { linkOf, list, readSteps, recordCtx, refTo, rollSteps, sourcesOf, text, type RecordCtx } from './rules/record';

const CATALOG = 'combat-map';
const r1 = (v: number) => Math.round(v * 10) / 10;

interface Row { entity: StoredCatalogEntity; combo: ComboLike }
const combosOf = (): Row[] => catalogEntities(CATALOG).flatMap((entity) => { const combo = asCombo(entity.data); return combo ? [{ entity, combo: { ...combo, name: entity.name } }] : []; });

/** The chain analysis speaks to a developer; its rules in the reader's words. */
function findingText(rule: string, c: ComboLike, message: string): string {
  if (rule === 'combo') return `Nothing stands out against the other ${c.weaponCategory.toLowerCase()} chains.`;
  if (rule === 'chain-hits') return `The row says ${c.hits} strikes but names ${c.chain.length}.`;
  if (rule === 'long-commitment') return `It takes ${comboMetrics(c).timeSec} s. The player needs a way out of it, or a large reward.`;
  const times = /([\d.]+)\u00d7/.exec(message)?.[1];
  if (rule === 'dps-outlier-high') return `${times ? `${times} times` : 'Far above'} the usual damage of a ${c.weaponCategory.toLowerCase()} chain. It may make the others pointless.`;
  if (rule === 'dps-outlier-low') return `Well below the usual damage of a ${c.weaponCategory.toLowerCase()} chain. It may feel weak.`;
  return message;
}

const FIGURES = [
  ['damage', 'Damage per second', undefined, (m) => m.dps, undefined],
  ['time', 'Length', 's', (m) => m.timeSec, undefined],
  ['total', 'Damage of the whole chain', undefined, (m) => r1(m.totalDamage), 'Damage per second times its length.'],
  ['hit', 'Average per strike', undefined, (m) => r1(m.damagePerHit), 'The whole chain divided by its strikes. The damage of each strike is not written.'],
  ['pace', 'Strikes per second', undefined, (m) => Math.round(m.hitsPerSecond * 100) / 100, undefined],
] as const satisfies readonly (readonly [string, string, string | undefined, (m: ReturnType<typeof comboMetrics>) => number, string | undefined])[];

function comboOf(id: string, c: ComboLike, all: readonly Row[]): Combo {
  const m = comboMetrics(c);
  return {
    weapon: c.weaponCategory, strikes: c.chain, seconds: m.timeSec, damagePerS: c.dps,
    figures: FIGURES.map(([key, label, unit, of, note]) => compact({
      key, label, unit, note, value: of(m),
      others: all.map((x) => ({ id: x.entity.id, name: x.entity.name, value: of(comboMetrics(x.combo)) })).sort((a, b) => a.value - b.value),
    })),
    field: all.map((x) => ({ id: x.entity.id, name: x.entity.name, weapon: x.combo.weaponCategory, seconds: comboMetrics(x.combo).timeSec, damagePerS: x.combo.dps, strikes: x.combo.hits })),
    findings: lintCombo(c, all.map((x) => x.combo)).filter((f) => !(all.find((x) => x.entity.id === id) === undefined && f.rule === 'combo')).map((f) => ({ ok: f.severity === 'ok', text: findingText(f.rule, c, f.message) })),
  };
}

/** The catalog row and the written design may name different enemies: say so instead of drawing both. */
function conflictsOf(r: RecordCtx): string[] {
  const used = list(r.step('Waves & Spawns')?.links).filter((l) => l.role === 'spawn').map((l) => refTo(r, String(l.catalogId), String(l.entityId)).name).filter(Boolean);
  const row = (r.entity.links ?? []).filter((l) => l.role === 'spawn').map((l) => refTo(r, l.catalogId, l.entityId).name).filter(Boolean);
  const other = row.filter((n) => !used.includes(n));
  return used.length && other.length ? [`The catalog row lists ${other.join(' and ')}. The written waves use ${[...new Set(used)].join(' and ')}, so this page does too.`] : [];
}

const PLACE_STEP = '3D / Terrain';
function pictureOf(r: RecordCtx) {
  const url = text(obj(r.step(PLACE_STEP)?.iconBinding)?.url);
  return url && /^\/api\/visual-gen\/icon\/[\w.-]+$/.test(url) ? { url } : undefined;
}

const LINK_WORDS: Readonly<Record<string, string>> = { bestiary: 'Fights here', spellbook: 'An attack used here', 'loot-tables': 'What the enemies drop' };

export const encounterFamily: L2Family = {
  kinds: ['encounter'],
  index: (ctx) => (gameCatalogs(ctx.game).has(CATALOG) ? catalogEntities(CATALOG).map((e) => ({ kind: 'encounter' as const, key: e.id, from: { node: CATALOG, id: e.id }, name: e.name })) : []),
  page(ctx, kind, key): L2Entry | null {
    const r = kind === 'encounter' ? recordCtx(ctx.game, CATALOG, key) : null;
    if (!r) return null;
    const { entity: e } = r;
    const { steps, icon } = readSteps(r);
    const all = combosOf(), me = all.find((x) => x.entity.id === key);
    const arena = me ? undefined : arenaOf(r);
    const links = list(r.step('Waves & Spawns')?.links).flatMap((l) => (LINK_WORDS[String(l.catalogId)] ? linkOf(refTo(r, String(l.catalogId), String(l.entityId)), LINK_WORDS[String(l.catalogId)]) : []));
    const conflicts = me ? [] : conflictsOf(r);
    const item = asItem(`encounter/${key}`, compact({
      kind: 'encounter', l1: { node: CATALOG, id: e.id, name: e.name }, title: e.name, state: rollSteps(steps),
      subtitle: me ? `${me.combo.hits === 1 ? 'One strike' : `${me.combo.hits} strikes`} with the ${me.combo.weaponCategory.toLowerCase()}: ${me.combo.chain.join(', ').toLowerCase()}.` : introOf(r),
      steps: withPurpose(steps), icon, picture: me ? undefined : pictureOf(r), arena, combo: me ? comboOf(key, me.combo, all) : undefined,
      links: links.length ? links : undefined, conflicts: conflicts.length ? conflicts : undefined, sources: sourcesOf(r, steps),
    }));
    return { kind: 'encounter', key, from: { node: CATALOG, id: e.id }, item };
  },
};
