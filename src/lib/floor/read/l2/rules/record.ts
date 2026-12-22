/**
 * Server-only: what every rules record (`item`, `table`) reads the same way: its production steps with reasons and
 * verdicts, its generated icon, and references to other records. A reference is minted only for a record
 * the game really has (its catalog is in the manifest and the row exists), so no page offers a dead link.
 */
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import type { L2Link } from '@/lib/floor/model/l2Base';
import type { RuleStep, RuleVerdict } from '@/lib/floor/model/l2/rules';
import { listArtifactVerdicts } from '@/lib/pipeline-artifacts-db';
import { listVerdicts } from '@/lib/status/judge-verdicts-db';
import { asCombo } from '@/lib/combat/combo-analysis';
import { trunc } from '../../derive';
import type { FloorGame } from '../../game';
import { catalogEntities, gameCatalogs, obj, stepArtifact } from '../catalog';
import { chainReason } from '../../stepPurpose';
import { blockedSteps } from '../stepBlocked';
import { gradedStep, newestByStep } from '../stepGrade';

export type Json = Record<string, unknown>;

export const TABLE_CATALOGS = ['affixes', 'loot-tables', 'crafting-recipes', 'currencies', 'vendors', 'factions', 'status-effects'] as const;
export type TableCatalog = (typeof TABLE_CATALOGS)[number];
export const isTableCatalog = (c: string): c is TableCatalog => (TABLE_CATALOGS as readonly string[]).includes(c);

export const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
/** A number at the start of a text value ("+16", "50 HP", "+10/s"); undefined for a word ("Heavy"). */
export function leadingNumber(v: unknown): number | undefined {
  if (typeof v === 'number') return num(v);
  const m = typeof v === 'string' ? /^\s*([+-]?\d+(?:\.\d+)?)/.exec(v) : null;
  return m ? Number(m[1]) : undefined;
}
export const text = (v: unknown, n = 600): string | undefined => (typeof v === 'string' ? trunc(v, n) : undefined);
export const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj).filter((x): x is Json => !!x) : []);
export const isReference = (e: StoredCatalogEntity): boolean => obj(e.provenance)?.kind === 'ingest';

export interface RecordCtx {
  game: FloorGame;
  catalogs: Set<string>;
  entity: StoredCatalogEntity;
  catalogId: string;
  data: Json;
  /** One step's artifact body, or undefined. */
  step: (label: string) => Json | undefined;
}

export function recordCtx(game: FloorGame, catalogId: string, key: string): RecordCtx | null {
  const catalogs = gameCatalogs(game);
  if (!catalogs.has(catalogId)) return null;
  const entity = catalogEntities(catalogId).find((e) => e.id === key);
  if (!entity) return null;
  return { game, catalogs, entity, catalogId, data: obj(entity.data) ?? {}, step: (label) => obj(stepArtifact(catalogId, key, label)?.data) };
}

export interface Ref { kind: string; key: string }

/** The page a catalog row opens, when this game has the row and its kind has pages. */
export function refTo(ctx: RecordCtx, catalogId: string, id: string): { ref?: Ref; name?: string; entity?: StoredCatalogEntity } {
  if (!ctx.catalogs.has(catalogId)) return {};
  const e = catalogEntities(catalogId).find((x) => x.id === id);
  if (!e) return {};
  const kind = catalogId === 'items' ? (obj(e.data)?.type === 'Weapon' ? 'weapon' : 'item')
    : catalogId === 'bestiary' || catalogId === 'characters' ? 'character'
    : catalogId === 'spellbook' ? 'spell'
    : isTableCatalog(catalogId) ? 'table' : undefined;
  return { name: e.name, entity: e, ...(kind ? { ref: { kind, key: e.id } } : {}) };
}

/** Whether a stored address (`items::item-1`, `items::item-1 Iron Longsword`, `item-1`) names this record. */
export const pointsAt = (v: unknown, id: string): boolean => typeof v === 'string' && new RegExp(`(^|::)${id}(?![\\w-])`).test(v);

/** `items::item-1 Iron Longsword` (or a bare id of `fallback`) as a reference. */
export function refOf(ctx: RecordCtx, address: unknown, fallback = 'items'): { ref?: Ref; name?: string; entity?: StoredCatalogEntity } {
  if (typeof address !== 'string') return {};
  const m = /^(?:([a-z-]+)::)?([\w-]+)/.exec(address);
  return m ? refTo(ctx, m[1] ?? fallback, m[2]) : {};
}

export const linkOf = (r: { ref?: Ref }, desc: string): L2Link[] => (r.ref ? [{ kind: r.ref.kind, key: r.ref.key, desc }] : []);

/** Design prose for a reader: a record address becomes the record's name; engine names and canon notes in brackets go. */
export function prose(ctx: RecordCtx, v: unknown, n = 1500): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v
    .replace(/\s*\((?:canon|State\.|[a-z-]+::|[A-Z][a-z]+[A-Z]|[A-Z]{3,}_|Stock\.)[^)]*\)/g, '')
    .replace(/ under the [A-Z]\w*(?:\.\w+)+ tag/g, '')
    .replace(/\bitem-\d+ (?=[A-Z])/g, '')
    .replace(/\s*\u2014\s*State\.[\w.]*\w(?:, immunity State\.[\w.]*\w)?/g, '')
    .replace(/\b([a-z][a-z-]+)::([a-z][\w-]*\w)/g, (_, c: string, id: string) => refTo(ctx, c, id).name ?? id.replace(/^[a-z]+-/, '').replace(/-/g, ' '));
  return trunc(t, n);
}
/** Its first sentence. */
export const firstSentence = (t: string | undefined): string | undefined => t?.split(/(?<=[.!?])\s+(?=[A-Z])/)[0];

const NAMED_AS: Readonly<Record<string, string>> = {
  items: 'Item', spellbook: 'Ability', 'status-effects': 'Status effect', bestiary: 'Enemy', characters: 'Character', 'loot-tables': 'Loot table',
  vendors: 'Vendor', factions: 'Faction', currencies: 'Currency', 'crafting-recipes': 'Recipe', affixes: 'Affix',
};
/** Records a step names by address (`status-effects::status-dazed`), each once, with what it is. */
export function namedIn(ctx: RecordCtx, body: Json | undefined, limit = 6): L2Link[] {
  const seen = new Set<string>([`${ctx.catalogId}::${ctx.entity.id}`]);
  const out: L2Link[] = [];
  for (const m of JSON.stringify(body ?? {}).matchAll(/\b([a-z][a-z-]+)::([a-z][\w-]+)/g)) {
    if (seen.has(m[0]) || !NAMED_AS[m[1]]) continue;
    seen.add(m[0]);
    out.push(...linkOf(refTo(ctx, m[1], m[2]), `${NAMED_AS[m[1]]} named in its design`));
    if (out.length >= limit) break;
  }
  return out;
}

const ICON_STEPS = ['Icon 2D Art', 'Heraldry Icon'];
const ICON_URL = /\/api\/visual-gen\/icon\/[\w.-]+/;

/** Every pipeline step in order, then any step produced outside the pipeline. Same states as the room's row. */
export function readSteps(ctx: RecordCtx): { steps: RuleStep[]; icon?: { url: string; verdict?: RuleVerdict } } {
  const { catalogId, entity } = ctx;
  const labels = getCatalogPipeline(catalogId)?.steps.map((s) => s.label) ?? [];
  const arts = new Map(listArtifactVerdicts(catalogId).filter((a) => a.entityId === entity.id).map((a) => [a.step, a]));
  const judged = newestByStep(listVerdicts(catalogId).filter((v) => v.entityId === entity.id));
  const all = [...labels, ...[...arts.keys()].filter((s) => !labels.includes(s))];
  const blocked = blockedSteps(catalogId, entity.id);
  const chain = catalogId === 'combat-map' && !!asCombo(entity.data);
  let icon: { url: string; verdict?: RuleVerdict } | undefined;
  const steps = all.map((name): RuleStep => {
    const a = arts.get(name);
    const graded = gradedStep(name, a, judged.get(name), labels.includes(name), catalogId, blocked(entity.id, name));
    const other = chain && graded.state === 'missing' ? chainReason(name) : undefined;
    const step = other ? { ...graded, reason: other } : graded;
    const url = a?.status === 'pass' && ICON_STEPS.includes(name) ? ICON_URL.exec(a.reason ?? '')?.[0] : undefined;
    if (url) icon = { url, ...(step.verdict ? { verdict: step.verdict } : {}) };
    return step;
  });
  return { steps, ...(icon ? { icon } : {}) };
}

/** The record's overall state, from its steps (all missing is missing, all done is done, else partial). */
export function rollSteps(steps: readonly RuleStep[]): 'done' | 'partial' | 'missing' {
  const own = steps.filter((s) => !s.extra);
  if (own.length && own.every((s) => s.state === 'done')) return 'done';
  return steps.some((s) => s.state !== 'missing') ? 'partial' : 'missing';
}

/** Where the record's facts come from, for Sources. */
export function sourcesOf(ctx: RecordCtx, steps: readonly RuleStep[]): string[] {
  const p = obj(ctx.entity.provenance);
  const made = steps.filter((s) => s.state !== 'missing').map((s) => s.name);
  return [
    isReference(ctx.entity) ? `${text(p?.sourceGame)}, ${text(p?.sourceFile)} ${text(p?.sourceRow) ?? ''}; ${text(p?.sourceProject) ?? ''}`.trim() : `Design catalog "${ctx.catalogId}", row ${ctx.entity.id}`,
    ...(made.length ? [`Production steps written: ${made.join(', ')}`] : []),
  ];
}
