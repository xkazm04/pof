/**
 * L1 collection of a game's catalog: a row per stored record (`@/lib/records`), its coverage per production step graded as
 * its page grades it (`l2/stepGrade`). The owner's facets roll those steps up; a facet no step of the catalog measures is
 * `unknown` for every row.
 *
 * Pictures: a catalog's icons live in the Poof repo, not in a game root, so the media route cannot serve them; rows carry
 * no `image`. That is a stated gap, not a stand-in.
 */
import { CANON_PROFILES } from '@/lib/games/canonProfiles';
import type { StoredRecord } from '@/lib/records/types';
import type { Facet, FloorL0Area, FloorL1, L1Coverage, Row } from '@/lib/floor/types';
import { compact, roll, trunc } from '../derive';
import type { RuleStep } from '@/lib/floor/model/l2/rules';
import { catalogEntities, type GameCatalog } from '../l2/catalog';
import { openBecause, stepReader } from '../l2/stepGrade';
import type { FloorGame } from '../game';
import { readable } from '../internalWords';
import { recordName } from '../recordName';
import { stepSaid } from '../l2/stepWords';
import { GROUP_KEY, KEEP_UNMEASURED, KINDHINT, KIND_OF, OWNER } from './catalogFacets';
import { F } from './snapshot';

type L1 = FloorL1;

/** Why a started step stands where it does, with what its review said. */
const reasonOf = (x: RuleStep): string => {
  if (x.verdict?.passed === false) return x.reason === openBecause(x) ? x.reason : `${openBecause(x)}${x.verdict.older ? ' That review read an older version.' : ''}`;
  return x.verdict?.passed ? `${x.reason} Its review passed${x.verdict.score === undefined ? '' : ` with ${x.verdict.score}`}${x.verdict.older ? ', on an older version' : ''}.` : x.reason;
};

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const scalar = (v: unknown): string | number | boolean | undefined =>
  typeof v === 'string' ? trunc(v, 600) : typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'boolean' ? v : undefined;

/** A type name as words: `LightArmor` -> "Light armor". */
const spaced = (v: unknown): unknown => (typeof v === 'string' && /[a-z][A-Z]/.test(v) ? v.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`) : v);

function fieldsOf(catalogId: string, e: StoredRecord): Record<string, string | number | boolean | undefined> {
  const d = obj(e.data);
  const cp = e.categoryPath ?? [];
  const out: Record<string, string | number | boolean | undefined> = {
    category: cp.filter((x) => !['Bestiary', 'Loot Tables', 'Zones', 'Combat Map', 'Animations', 'Screens'].includes(x)).map(spaced).join(' / ') || undefined,
  };
  const level = Array.isArray(d.stats) ? (d.stats as Json[]).find((s) => obj(s).label === 'Level') : undefined;
  const pick = (m: Record<string, unknown>) => { for (const [k, v] of Object.entries(m)) out[k] = scalar(v); };
  switch (catalogId) {
    case 'items': pick({ type: d.type, subtype: spaced(d.subtype), rarity: d.rarity, equip: d.equipType, dropLevel: d.dropLevel }); break;
    case 'bestiary': pick({ tier: d.tier, role: d.role, family: d.category, class: spaced(typeof d.class === 'string' ? d.class.replace(/^A[A-Z]*Enemy_/, '') : undefined), area: d.area, level: level ? obj(level).value : undefined }); break;
    case 'spellbook': pick({ kind: d.category, element: d.element ?? (Array.isArray(d.traits) ? d.traits[0] : undefined), tier: d.tier, manaCost: d.manaCost }); break;
    case 'affixes': pick({ side: d.isPrefix === true ? 'prefix' : d.isPrefix === false ? 'suffix' : d.side, group: d.group, minRarity: d.minRarity }); break;
    case 'loot-tables': pick({ enemy: d.archetypeName, dropChance: d.dropChance, tier: cp[1] }); break;
    case 'zone-map': pick({ type: d.type, levelRange: d.levelRange, designStatus: d.status }); break;
    case 'combat-map': pick({ kind: spaced(d.kind) ?? (d.weaponCategory ? 'combo' : undefined), weapon: d.weaponCategory, theme: d.theme }); break;
    case 'state-graph': pick({ kind: spaced(d.category), frames: d.totalFrames, rootMotion: d.hasRootMotion }); break;
    case 'characters': pick({ role: spaced(d.role), archetype: spaced(d.archetype), level: obj(d.attributes).characterLevel }); break;
    case 'materials': pick({ surface: d.surfaceType }); break;
    default: break;
  }
  return out;
}

function subtitleOf(catalogId: string, f: Record<string, unknown>, e: StoredRecord): string | undefined {
  const parts = ({
    items: [f.rarity, f.type, f.subtype],
    bestiary: [f.tier, f.role, f.family],
    spellbook: [f.kind, f.element, f.tier !== undefined ? `tier ${String(f.tier)}` : undefined],
    affixes: [f.side, f.group],
  } as Record<string, unknown[]>)[catalogId] ?? [f.category];
  return trunc(parts.filter((x) => x !== undefined && x !== '').join(' \u00B7 '), 4000) ?? trunc((e.tags ?? []).join(', '), 4000);
}

/** Every step no other column covers: the design in between (numbers, rules, texts), so started work always shows. */
const REST = ['design', 'Design'] as const;

/** Whose world an entry was made for, by its title (`Diablo I (1996) ...` reads `Diablo I`). */
const madeFor = (origin: string): string => (origin === 'diablo1-ingest' ? 'copied from Diablo I as a reference'
  : `made for ${CANON_PROFILES[origin]?.title.replace(/ [(\u2014].*$/, '') ?? origin}`);

export function catalogCollection(game: FloorGame, cat: GameCatalog, area: FloorL0Area | undefined): L1 | null {
  const catalogId = cat.catalogId;
  const entities = catalogEntities(catalogId);
  if (!entities.length) return null;
  const steps = cat.steps;
  const kind = KIND_OF[catalogId] ?? 'generic';
  const named = OWNER[kind].map(([key, label, re]) => ({ key, label, steps: steps.filter((s) => re.test(s)) }));
  const rest = steps.filter((s) => !named.some((o) => o.steps.includes(s)));
  const own = named.map((o) => (o.key === REST[0] ? { ...o, steps: steps.filter((s) => o.steps.includes(s) || rest.includes(s)) } : o));
  // After the brief (or the first column), in the order production runs; a quest's rest is how the player finds it again.
  const quest = kind === 'quest';
  if (rest.length && !own.some((o) => o.key === REST[0])) own.splice(quest ? own.length - 1 : 1, 0, { key: REST[0], label: quest ? 'Journal and marker' : REST[1], steps: rest });
  const owner = own.filter((o) => o.steps.length || KEEP_UNMEASURED.has(kind));
  const facets: Facet[] = [
    ...owner.map((o) => F(o.key, o.label, o.steps.length
      ? `derived: the production steps ${o.steps.map((s) => `"${s}"`).join(', ')}, and the newest review of each`
      : 'unknown: no production step of this catalog measures it', { group: 'owner', derivedFrom: o.steps.map((s) => s.slice(0, 600)), measured: o.steps.length > 0 })),
    ...steps.map((s) => F(`step:${s}`, stepSaid(s), `real: the production step "${s}" of each entry, and its newest review`, { group: 'step', measured: true })),
  ];
  const stepsOf = stepReader(catalogId);
  const rows: Row[] = entities.map((e) => {
    const coverage: Record<string, L1Coverage> = {};
    const detail: Record<string, string> = {};
    const made = stepsOf(e.id);
    for (const x of made.all) {
      if (x.extra) continue;
      coverage[`step:${x.name}`] = x.state;
      detail[`step:${x.name}`] = trunc(x.state === 'missing' ? 'Not started.' : reasonOf(x), 4000) ?? '';
    }
    for (const o of owner) coverage[o.key] = o.steps.length ? roll(o.steps.map((st) => coverage[`step:${st}`])) : 'unknown';
    // Work made under a step this pipeline does not have still counts as started, as it does on the record page.
    const extra = made.all.filter((x) => x.extra);
    const home = owner.find((o) => o.key === REST[0]) ?? owner.find((o) => o.steps.length);
    if (extra.length && home && owner.every((o) => coverage[o.key] === 'missing' || coverage[o.key] === 'unknown')) {
      coverage[home.key] = 'partial';
      detail[home.key] = `Started outside this pipeline's steps: ${extra.map((x) => x.name).join(', ')}.`;
    }
    const f = fieldsOf(catalogId, e);
    const prov = e.provenance;
    const origin = prov?.kind === 'ingest' ? 'diablo1-ingest' : prov?.canonProfile ?? 'pof';
    // "Planned" is where every record starts; one with a step written is past it.
    const lifecycle = e.lifecycle === 'planned' && made.all.some((x) => x.state !== 'missing') ? undefined : e.lifecycle;
    const name = recordName(catalogId, e);
    return compact({
      id: e.id, name, ...(name === e.name ? {} : { code: e.name }), subtitle: subtitleOf(catalogId, f, e), ...f,
      description: trunc(readable(trunc(obj(e.data).description ?? obj(e.data).desc, 4000)), 200), tags: e.tags?.length ? e.tags.map((t) => String(t)) : undefined,
      origin, provenance: prov?.kind === 'ingest' ? trunc(`${prov.sourceGame}, ${prov.sourceFile} ${prov.sourceRow}; reference-only values`, 600) : undefined,
      lifecycle, lastTest: e.lastTestResult, ueAssets: e.ueAssets?.length || undefined,
      coverage, detail,
    }) as Row;
  });
  const origins: Record<string, number> = {};
  for (const r of rows) origins[String(r.origin)] = (origins[String(r.origin)] ?? 0) + 1;
  const gk = GROUP_KEY[catalogId] ?? 'category';
  const g: Record<string, number> = {};
  for (const r of rows) { const k = String(r[gk] ?? '(none)'); g[k] = (g[k] ?? 0) + 1; }
  const diablo = origins['diablo1-ingest'];
  return compact({
    gameId: game.id, node: catalogId, title: area?.label ?? cat.label,
    source: 'The design catalog of this room, the results of its production steps, and the newest review of each result.',
    real: true, kindHint: KINDHINT[catalogId] ?? (rows.length > 20 ? 'library' : 'table'), rows, facets,
    groups: Object.keys(g).length > 1 ? { by: gk, counts: g } : undefined,
    facts: [
      { label: 'entries', value: rows.length, source: 'the design catalog' },
      ...Object.entries(origins).map(([k, v]) => ({ label: madeFor(k), value: v, source: 'each entry\'s own record of where it came from' })),
      { label: 'pipeline steps', value: steps.length, source: 'the production steps of this catalog' },
    ],
    note: diablo ? `${diablo} rows are copied from Diablo I as a reference; their values are not made for this game and must not ship.` : undefined,
  }) as L1;
}
