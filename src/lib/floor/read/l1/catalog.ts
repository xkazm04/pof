/**
 * L1 collections of a catalog game (Pillars of Fortune), ported from `derivations/l1/stage-l1.mjs` (`pofCollection`,
 * the economy flows and `llmCost`). Rows are the catalog's entities (code seeds + persisted `catalog_entities`);
 * coverage per pipeline step comes from the same grading as the record page (`l2/stepGrade`). The owner's facets roll those steps up;
 * a facet no step of the catalog measures is `unknown` for every row.
 *
 * Pictures: a catalog game's icons live in the Poof repo, not in a game root, so the media route cannot serve them;
 * rows carry no `image` (the stager's copies were staging artefacts). That is a stated gap, not a stand-in.
 */
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import { listEntitySummaries, type CatalogSummary } from '@/lib/catalog/headless';
import { seededEntities } from '@/lib/catalog/seed';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import { CANON_PROFILES } from '@/lib/games/canonProfiles';
import { getAllFlows, DEFAULT_ITEMS } from '@/lib/economy/definitions';
import type { Facet, FloorL0Area, FloorL1, L1Coverage, Row } from '@/lib/floor/types';
import { compact, roll, trunc } from '../derive';
import type { RuleStep } from '@/lib/floor/model/l2/rules';
import { openBecause, stepReader } from '../l2/stepGrade';
import type { FloorGame } from '../game';
import { readable } from '../internalWords';
import { recordName } from '../recordName';
import { modelSpend } from '../sources';
import { stepSaid } from '../l2/stepWords';
import { decisionCards, F } from './snapshot';

type L1 = FloorL1;
type OwnerFacet = readonly [string, string, RegExp];

const OWNER: Readonly<Record<string, readonly OwnerFacet[]>> = {
  asset: [
    ['concept', 'Brief', /^(Concept Brief|Concept & Role|Family Brief)$/],
    ['art', 'Art / icon', /Icon 2D Art|Concept 2D Art|Heraldry Icon|Illustration|^Sprite$|Highlight 2D|Wireframe/],
    ['mesh', 'Mesh or sprite', /3D|^Mesh|Sprite Render|Mesh \/ Sprite|^Sprite$/],
    ['inEngine', 'In engine', /UE Packaging|Test Gate|Playable Gate/],
  ],
  creature: [
    ['lore', 'Lore known', /Lore/],
    ['art', 'Art', /Concept 2D Art|Icon 2D Art|Sprite Render|Material \/ Outfit/],
    ['animations', 'Animations', /Anim|Animation|Rig & Clips/],
    ['audio', 'Audio', /^VO$|Audio|SFX|Sound/],
    ['moveset', 'Moveset', /^Abilities$|Combat Anim/],
    ['ai', 'AI designed', /AI Behavior|Behavior \(NPC\)/],
    ['inEngine', 'In engine', /UE Packaging|Test Gate/],
  ],
  ability: [
    ['concept', 'Brief', /^Concept Brief$/],
    ['design', 'Designed (logic, targeting, balance)', /Effect Logic|Targeting|^Balance$|Combo|Synergy|Applies Status/],
    ['animations', 'Animation', /^Animation$/],
    ['vfx', 'VFX', /^VFX$/],
    ['art', 'Icon', /Icon 2D Art/],
    ['inEngine', 'In engine', /UE Packaging|Test Gate/],
  ],
  achievement: [
    ['icon', 'Icon designed', /Icon 2D Art/],
    ['conditions', 'Conditions', /Trigger & Progress/],
    ['difficulty', 'Difficulty', /(?!)/],
    ['implemented', 'Implemented', /UE Packaging|Test Gate/],
  ],
  quest: [
    ['concept', 'Brief', /^Concept Brief$/],
    ['objectives', 'Objectives', /Objective Graph|Triggers/],
    ['dialogue', 'NPC and dialogue', /NPC & Dialog/],
    ['rewards', 'Rewards', /^Rewards$/],
    ['inEngine', 'In engine', /UE Packaging|Test Gate/],
  ],
  generic: [
    ['concept', 'Brief', /^(Concept Brief|Concept & Role|Family Brief|Mesh \+ Skeleton)$/],
    ['art', 'Art / icon', /Icon 2D Art|Heraldry Icon|Illustration|Wireframe|Input Glyphs/],
    ['inEngine', 'In engine', /UE Packaging|Test Gate|Playable Gate/],
  ],
};
const KIND_OF: Readonly<Record<string, string>> = {
  items: 'asset', props: 'asset', vfx: 'asset', materials: 'asset', 'icon-sets': 'asset', 'hud-elements': 'asset', currencies: 'asset',
  bestiary: 'creature', characters: 'creature', spellbook: 'ability', 'status-effects': 'ability', achievements: 'achievement', quests: 'quest',
};
/** Kinds whose owner facets are kept even when no step measures them (shown as unknown, the owner asked for them). */
const KEEP_UNMEASURED = new Set(['asset', 'creature', 'achievement', 'ability']);
const KINDHINT: Readonly<Record<string, FloorL1['kindHint']>> = {
  items: 'library', bestiary: 'library', characters: 'library', spellbook: 'library', props: 'library', vfx: 'library', music: 'library', ambient: 'library',
  'status-effects': 'library', affixes: 'library', 'state-graph': 'library', 'combat-map': 'library', materials: 'library', 'icon-sets': 'library', 'hud-elements': 'library',
  achievements: 'table', quests: 'story', 'story-arcs': 'story', 'dialog-trees': 'story', cutscenes: 'story', 'tutorial-beats': 'story', codex: 'library',
  'save-points': 'info', 'input-schemes': 'info', 'player-movement': 'info', 'screen-flow': 'table', 'zone-map': 'table', 'loot-tables': 'table',
  'crafting-recipes': 'table', currencies: 'table', vendors: 'table', factions: 'table',
};
const GROUP_KEY: Readonly<Record<string, string>> = { items: 'type', bestiary: 'tier', spellbook: 'kind', affixes: 'side', 'loot-tables': 'tier', 'zone-map': 'type', 'combat-map': 'kind', 'state-graph': 'kind' };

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

function fieldsOf(catalogId: string, e: StoredCatalogEntity): Record<string, string | number | boolean | undefined> {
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

function subtitleOf(catalogId: string, f: Record<string, unknown>, e: StoredCatalogEntity): string | undefined {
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

export function catalogCollection(game: FloorGame, cat: CatalogSummary, area: FloorL0Area | undefined): L1 | null {
  const catalogId = cat.catalogId;
  const pl = getCatalogPipeline(catalogId);
  const entities = seededEntities(catalogId);
  if (!pl || !entities.length) return null;
  const steps = pl.steps.map((s) => s.label);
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
  const lifecycle = new Map(listEntitySummaries(catalogId).map((s) => [s.id, s]));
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
    const prov = e.provenance as { kind?: string; sourceGame?: string; sourceFile?: string; sourceRow?: string | number } | undefined;
    const s = lifecycle.get(e.id);
    const origin = prov?.kind === 'ingest' ? 'diablo1-ingest' : s?.canonProfile && s.canonProfile !== 'pof' ? s.canonProfile : 'pof';
    const name = recordName(catalogId, e);
    return compact({
      id: e.id, name, ...(name === e.name ? {} : { code: e.name }), subtitle: subtitleOf(catalogId, f, e), ...f,
      description: trunc(readable(trunc(obj(e.data).description ?? obj(e.data).desc, 4000)), 200), tags: e.tags?.length ? e.tags.map((t) => String(t)) : undefined,
      origin, provenance: prov?.kind === 'ingest' ? trunc(`${prov.sourceGame}, ${prov.sourceFile} ${prov.sourceRow}; reference-only values`, 600) : undefined,
      lifecycle: s?.lifecycle, lastTest: s?.lastTestResult ? String(s.lastTestResult) : undefined, ueAssets: s?.ueAssets.length || undefined,
      coverage, detail,
    }) as Row;
  });
  const origins: Record<string, number> = {};
  for (const r of rows) origins[String(r.origin)] = (origins[String(r.origin)] ?? 0) + 1;
  const gk = GROUP_KEY[catalogId] ?? 'category';
  const g: Record<string, number> = {};
  for (const r of rows) { const k = String(r[gk] ?? '(none)'); g[k] = (g[k] ?? 0) + 1; }
  const ready = area?.health ? `${area.health.readyPct}%` : undefined;
  const diablo = origins['diablo1-ingest'];
  return compact({
    gameId: game.id, node: catalogId, title: area?.label ?? cat.label,
    source: 'The design catalog of this room, the results of its production steps, and the newest review of each result.',
    real: true, kindHint: KINDHINT[catalogId] ?? (rows.length > 20 ? 'library' : 'table'), rows, facets,
    groups: Object.keys(g).length > 1 ? { by: gk, counts: g } : undefined,
    facts: [
      { label: 'entries', value: rows.length, source: 'the design catalog' },
      ...Object.entries(origins).map(([k, v]) => ({ label: madeFor(k), value: v, source: 'each entry\'s own record of where it came from' })),
      { label: 'pipeline steps', value: steps.length, source: 'the pipeline of this catalog' },
      ...(ready ? [{ label: 'steps ready, whole catalog', value: ready, source: 'the same grading as the plan' }] : []),
    ],
    note: diablo ? `${diablo} rows are copied from Diablo I as a reference; their values are not made for this game and must not ship.` : undefined,
  }) as L1;
}

/** The economy simulator's flows: a real table with no per-row production coverage. */
export function economyFlowsCollection(game: FloorGame, area: FloorL0Area | undefined, curves: number | undefined): L1 {
  const flows = getAllFlows();
  return {
    gameId: game.id, node: 'economy', title: area?.label ?? 'Economy / progression', real: true, kindHint: 'info',
    source: 'The economy simulator\'s money flows and items, and the progression curves in the design catalog.',
    rows: flows.map((f) => compact({
      id: f.id, name: f.name, subtitle: `${f.type} \u00B7 ${f.category}`, type: f.type, category: f.category, baseAmount: f.baseAmount,
      perHour: f.frequencyPerHour, levelScaling: f.levelScaling, minLevel: f.minLevel, percentOfBalance: f.percentOfBalance, coverage: {},
    }) as Row),
    facets: [],
    facts: [
      { label: 'faucet/sink flows', value: flows.length, source: 'the economy simulator' },
      ...(['faucet', 'sink', 'converter'] as const).map((t) => ({ label: `${t}s`, value: flows.filter((f) => f.type === t).length, source: 'the economy simulator' })),
      { label: 'economy items modelled', value: DEFAULT_ITEMS.length, source: 'the economy simulator' },
      ...(curves !== undefined ? [{ label: 'progression curves (catalog)', value: curves, source: 'the design catalog' }] : []),
    ],
    note: 'These are the simulator\'s inputs, not measured play. Nothing records how far each one is built.',
  };
}

/** The decisions about models: who works on the game, the budget, AI in the shipped game. */
export const MODEL_DECISIONS = ['ship.agents', 'ship.budget', 'tech.playtimeAi'] as const;

/** The whole studio's model spend (partial: not this game's cost). */
export function llmCostCollection(game: FloorGame, title = 'LLM involvement'): L1 | null {
  const s = modelSpend();
  if (!s) return null;
  const cards = game.snapshot ? decisionCards(game, game.snapshot, MODEL_DECISIONS) : [];
  const usd = (n: number) => Math.round(n * 100) / 100;
  return compact({
    gameId: game.id, node: 'llm-cost', title, real: true, kindHint: 'info', source: 'Poof\'s own log of model runs.',
    partial: 'This is what the whole studio has spent on models, for every game together. Runs are not recorded per game, so this game\u2019s share is unknown.',
    rows: [], facets: [],
    facts: [
      { label: 'studio spend so far', value: usd(s.totalCostUsd), unit: 'USD', source: 'the log of model runs' },
      { label: 'model runs', value: s.totalRuns, source: 'the log of model runs' },
      { label: 'tokens written', value: s.totalTokensOut, source: 'the log of model runs' },
    ],
    lists: [
      { title: 'Spend by task type', items: s.byTaskType.map((t) => `${t.key}: ${t.runs} runs, ${usd(t.costUsd)} USD`), source: 'the log of model runs' },
      { title: 'Spend by day (latest 10)', items: s.daily.slice(-10).map((d) => `${d.day}: ${usd(d.costUsd)} USD, ${d.runs} runs`), source: 'the log of model runs' },
    ].filter((l) => l.items.length),
    ...(cards.length ? { cards } : {}),
  }) as L1;
}
