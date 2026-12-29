/**
 * Server-only: the `pipeline` pages: every record of the game's own collections (`./ownRecords`), and, for the built-in
 * samples, every catalog no other family draws, so a catalog added later has a page from its first day.
 */
import { catalogDecl } from '@/lib/records/vocabulary';
import type { PipelineStep } from '@/lib/floor/model/l2/pipeline';
import type { Block } from '@/lib/floor/model/l2/pipelineBlocks';
import type { L2Link } from '@/lib/floor/model/l2Base';
import { compact, trunc } from '../derive';
import type { FloorGame } from '../game';
import { soundCatalogs } from './audioCatalog';
import { catalogEntities, gameCatalogs } from './catalog';
import { asItem, type L2Entry } from './entry';
import type { L2Family } from './family';
import { GRAPH_CATALOGS } from './graph';
import { blocksOf, sayer } from './pipelineBlocks';
import { assetFileIndex, assetFilePage } from './assetFile';
import { ownIndex, ownPage } from './ownRecords';
import { overviewOf } from './pipelineOverview';
import { firstSentence, linkOf, list, namedIn, readSteps, recordCtx, refTo, rollSteps, sourcesOf, TABLE_CATALOGS, text, type RecordCtx } from './rules/record';
import { calm, headline, label, legible } from './pipelineWords';
import { stepsOfCatalog } from './stepGrade';
import { purposeOf, stepSaid, withPurpose } from './stepWords';

/** Catalogs whose rows open another kind of page; the level curves have no room of their own (they fold into Economy). */
const DRAWN = new Set<string>([
  ...TABLE_CATALOGS, ...Object.keys(GRAPH_CATALOGS), 'items', 'spellbook', 'bestiary', 'characters', 'quests', 'achievements', 'zone-map', 'economy', 'progression-curves', 'combat-map',
]);
export function pipelineCatalogs(game: FloorGame): string[] {
  const sound = new Set(soundCatalogs(game));
  return [...gameCatalogs(game)].filter((c) => !DRAWN.has(c) && !sound.has(c));
}

const SHELF: Readonly<Record<string, string>> = {
  cutscenes: 'Cutscene', materials: 'Material', 'player-movement': 'Movement', contracts: 'Contract', codex: 'Codex entry', 'hud-elements': 'HUD element', 'icon-sets': 'Icon set',
  vfx: 'Effect', props: 'Prop', 'save-points': 'Save point', 'character-pipeline': 'Generated character',
};
const BRIEFS = ['Concept Brief', 'Family Brief'];

/** Steps whose result the opening view already draws: the same drawing (by title) stands in for the raw fields named beside it. */
const DRAWN_AS: Readonly<Record<string, { show: readonly string[]; not: readonly string[] }>> = {
  'Beat Sheet & Shot List': { show: ['On one clock', 'Beat by beat'], not: ['Beats'] }, 'Blend Space Grid': { show: ['Which clip plays, by direction and speed'], not: ['Created', ''] },
  'Import Mixamo Clips': { show: ['The clips'], not: ['Created', 'Skipped'] }, Parameters: { show: ['Tint', 'Its settings, each on its working range'], not: ['Params', 'Units'] }, 'Rig & Clips': { show: ['It moves'], not: ['Clips'] },
  'LOD/Perf Budget': { show: ['What it costs to draw'], not: ['Perf budget'] }, 'State Logic': { show: ['What the bar shows as life runs out', 'What changes its state'], not: ['States', 'Transitions'] },
  Behavior: { show: ['From hit to gone'], not: ['Phases', 'Timing', 'Layers'] }, 'GPU / LOD Budget': { show: ['What it costs', 'By distance'], not: ['Lod tiers'] }, 'Destruction States': { show: ['As it takes damage'], not: ['Destruction states'] },
  Taxonomy: { show: ['The sheet, family by family'], not: ['Members'] }, 'Save Triggers': { show: ['When the game saves by itself'], not: ['Autosave triggers'] }, 'Load-Time Budget': { show: ['How long a load takes'], not: ['Load budget'] },
  Plan: { show: ['What happens', 'Who is in it'], not: ['Beats', 'Characters'] }, Guards: { show: ['Checked before it is built'], not: ['Guards'] }, 'Lore Body': { show: ['What the player reads'], not: ['Lore body', ''] },
};

function stepsOf(r: RecordCtx, overview: readonly Block[]): { steps: PipelineStep[]; notes: string[] } {
  const notes: string[] = [];
  const fields = new Map((catalogDecl(r.catalogId)?.steps ?? []).map((s) => [s.label, s.field]));
  const steps = withPurpose(readSteps(r), r.catalogId).map((x) => {
    const data = x.state === 'missing' ? undefined : r.step(x.name), purpose = purposeOf(x.name, r.catalogId);
    if (!data) return purpose ? { ...x, purpose } : x;
    const raw = blocksOf(r, data, fields.get(x.name)), { left, cut } = raw, noted = raw.notes.length, as = DRAWN_AS[x.name];
    if (raw.notes.length) notes.push(`${x.name}, written for the engine or the tools: ${trunc(raw.notes.join(' | '), 2500)}`);
    const drawn = as ? overview.filter((b) => b.title && as.show.includes(b.title)) : [];
    const blocks = [...drawn, ...(drawn.length ? raw.blocks.filter((b) => !as.not.includes(b.title ?? '') && !(b.t === 'swatches' && drawn.some((d) => d.t === 'swatches'))) : raw.blocks)].map((b) => ({ ...b }));
    if (blocks[0]?.title?.toLowerCase() === x.name.toLowerCase()) delete blocks[0].title; // the panel already says it
    return { ...x, ...(purpose ? { purpose } : {}), ...(blocks.length ? { blocks } : {}), ...(left ? { left } : {}), ...(cut ? { cut } : {}), ...(noted ? { noted } : {}) };
  });
  return { steps: steps.map((x) => ({ ...x, name: stepSaid(x.name) })), notes };
}

/** Without a treatment of its own a record opens on what its first written steps say. */
function fallback(steps: readonly PipelineStep[]): Block[] {
  return steps.filter((x) => x.blocks).slice(0, 3).flatMap((x) => (x.blocks ?? []).slice(0, 2).map((b, i) => (i === 0 && !b.title ? { ...b, title: x.name } : b)));
}

const LINKS_SHOWN = 12, SHELF_SHOWN = 6;

/** Records the design links to, by the reason it gives. */
function linksOf(r: RecordCtx, own: readonly L2Link[]): { links: L2Link[]; cut: number } {
  const labels = stepsOfCatalog(r.catalogId);
  const linked = (catalogId: string, id: string, desc: string) => [
    ...linkOf(refTo(r, catalogId, id), desc), ...pipelineRef(r, catalogId, id, desc),
  ];
  const out = [...own, ...(r.entity.links ?? []).flatMap((l) => linked(l.catalogId, l.entityId, 'Named on its catalog row'))];
  for (const s of labels) {
    const data = r.step(s);
    if (!data) continue;
    out.push(...list(data.links).flatMap((l) => linked(String(l.catalogId), String(l.entityId), `Named in \u201C${s}\u201D`)));
    if (BRIEFS.includes(s)) out.push(...namedIn(r, { brief: data.brief }));
  }
  const all = [...new Map(out.reverse().map((l) => [`${l.kind}:${l.key}`, l])).values()].reverse();
  return { links: all.slice(0, LINKS_SHOWN), cut: Math.max(0, all.length - LINKS_SHOWN) };
}
/** Rows of this family's own catalogs, which `refTo` does not know. */
function pipelineRef(r: RecordCtx, catalogId: string, id: string, desc: string): L2Link[] {
  return id !== r.entity.id && pipelineCatalogs(r.game).includes(catalogId) && catalogEntities(catalogId).some((e) => e.id === id) ? [{ kind: 'pipeline', key: id, desc }] : [];
}

function build(r: RecordCtx): L2Entry {
  const { entity: e, catalogId } = r;
  const o = overviewOf(r), { steps, notes } = stepsOf(r, o.blocks), say = sayer(r);
  const brief = BRIEFS.map((s) => r.step(s)?.brief).find(Boolean), made = steps.some((x) => x.state !== 'missing');
  const intro = o.intro ?? firstSentence(say(brief, 700)) ?? (made || !/fixture/i.test(text(r.data.description) ?? '') ? text(r.data.description) : 'A row kept ready for the next contract. Its steps fill when a quest folder is read.');
  const named = linksOf(r, o.links ?? []), neighbours = catalogEntities(catalogId).filter((x) => x.id !== e.id);
  const shelf = neighbours.slice(0, SHELF_SHOWN).map((x) => ({ kind: 'pipeline' as const, key: x.id, desc: 'On the same shelf' }));
  const links = [...named.links, ...shelf], linksCut = named.cut + Math.max(0, neighbours.length - SHELF_SHOWN);
  const shelfName = SHELF[catalogId] ?? catalogDecl(catalogId)?.area?.label ?? label(catalogId), tags = (e.categoryPath ?? []).map(label).filter((t) => t !== shelfName);
  const item = asItem(`pipeline/${e.id}`, compact({
    kind: 'pipeline', l1: { node: catalogId, id: e.id, name: e.name }, title: e.name, subtitle: headline(intro && legible(calm(intro))), state: rollSteps(steps),
    shelf: shelfName, tags: tags.length ? tags : undefined,
    figures: o.figures?.length ? o.figures : undefined, overview: o.blocks.length ? o.blocks : fallback(steps), steps, caveat: o.caveat,
    links: links.length ? links : undefined, linksCut: linksCut || undefined, sources: [...sourcesOf(r, steps), ...notes],
  }));
  return { kind: 'pipeline', key: e.id, from: { node: catalogId, id: e.id }, item };
}

export const pipelineFamily: L2Family = {
  kinds: ['pipeline'],
  index: ({ game }) => [...ownIndex(game), ...assetFileIndex(game), ...pipelineCatalogs(game).flatMap((c) => catalogEntities(c).map((e) => ({ kind: 'pipeline' as const, key: e.id, from: { node: c, id: e.id }, name: e.name })))],
  page: (ctx, _kind, key) => {
    const { game } = ctx, own = ownPage(ctx, key) ?? assetFilePage(game, key);
    if (own) return own;
    const c = pipelineCatalogs(game).find((x) => catalogEntities(x).some((e) => e.id === key));
    const r = c ? recordCtx(game, c, key) : null;
    return r ? build(r) : null;
  },
};
