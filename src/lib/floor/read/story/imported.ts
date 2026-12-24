/**
 * Server-only: the imported story of THIS game (`story_graphs`, the newest that can be read). It adds links and choices
 * to the quests it names (`realises`, else the same id); its own quests join only when no other source has a quest.
 * Never another game's import.
 */
import { resolveContainment } from '@/lib/story/structure';
import { storyGraphSchema } from '@/lib/story/schema';
import type { StoryGraph, StoryNode } from '@/lib/story/types';
import { parseJsonWith } from '@/lib/floor/door';
import { logDamaged } from '@/lib/game-status/damaged';
import type { FloorStory } from '@/lib/floor/model/story';
import { trunc } from '../derive';
import { hasTable, marks, type FloorGame } from '../game';
import type { Board, Draft, Ref } from './draft';
import { quoted, shortSteps, spoken, SUMMARY_CHARS } from './words';

export interface Imported { meta: NonNullable<FloorStory['imported']>; graph: StoryGraph; ownerOf: (nodeId: string) => Draft | undefined; others: number }

interface Row { project: string; graphId: string; name: string; hash: string; updatedAt: number; json: string }

function newest(game: FloorGame, notes: string[]): { row: Row; graph: StoryGraph } | undefined {
  if (!hasTable(game.db, 'story_graphs')) return undefined;
  const rows = game.db.prepare(`SELECT project, graph_id AS graphId, name, hash, updated_at AS updatedAt, json FROM story_graphs
    WHERE project IN (${marks(game.dataIds)}) ORDER BY updated_at DESC, id`).all(...game.dataIds) as Row[];
  for (const row of rows) {
    const parsed = parseJsonWith(storyGraphSchema, row.json);
    if (parsed.ok) return { row, graph: parsed.data as StoryGraph };
    logDamaged(game.id, 'story graph', row.graphId, row.json);
    notes.push(`The imported story ${quoted(row.name)} can not be read.`);
  }
  return undefined;
}

const ACT = /(^|[^a-z])(act|chapter|episode|season)s?($|[^a-z])/i;
const QUEST = /(^|[^a-z])(quest|mission|contract|job|task)s?($|[^a-z])/i;

/** What a container is: by the name of its class, else by whether it holds other containers. */
function sorter(graph: StoryGraph, parentOf: ReadonlyMap<string, string>): (n: StoryNode) => 'act' | 'quest' | undefined {
  const classes = new Map((graph.profile.nodeClasses ?? []).map((c) => [c.id, `${c.id} ${c.label}`]));
  const holds = new Set(graph.nodes.filter((n) => n.kind === 'container').flatMap((n) => parentOf.get(n.id) ?? []));
  return (n) => {
    if (n.kind !== 'container') return undefined;
    const said = (n.class && classes.get(n.class)) || n.class || '';
    if (QUEST.test(said)) return 'quest';
    if (ACT.test(said)) return 'act';
    return holds.has(n.id) ? 'act' : 'quest';
  };
}

export function readImported(game: FloorGame, board: Board, sources: string[], notes: string[]): Imported | undefined {
  const found = newest(game, notes);
  if (!found) return undefined;
  const { row, graph } = found, byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const { parentOf } = resolveContainment(graph, new Set(byId.keys()));
  const sort = sorter(graph, parentOf), owners = new Map<string, Draft>();
  const chain = (id: string): string[] => { const out: string[] = []; for (let at: string | undefined = id; at !== undefined; at = parentOf.get(at)) out.push(at); return out; };
  const alone = !board.hasQuests();
  if (alone) {
    for (const n of graph.nodes.filter((x) => sort(x) === 'quest')) {
      const act = chain(n.id).slice(1).map((id) => byId.get(id)).find((x) => x && sort(x) === 'act');
      const inside = graph.nodes.filter((x) => x.kind !== 'container' && parentOf.get(x.id) === n.id);
      owners.set(n.id, board.add({
        id: `story:${n.id}`, title: n.title ?? spoken(n.id), kind: 'quest', from: 'import', rows: [], act: act ? act.title ?? spoken(act.id) : undefined,
        state: 'unknown', why: 'The imported story does not say how far it is built.', summary: trunc(n.text, SUMMARY_CHARS),
        steps: shortSteps(inside.map((x) => x.title ?? '')), source: `The imported story ${quoted(row.name)}.`,
      }));
    }
    if (owners.size) sources.push(`The imported story ${quoted(row.name)} (${owners.size}).`);
  } else {
    for (const n of graph.nodes) {
      const named = [...(n.realises ?? []).flatMap((r) => [`${r.catalogId}/${r.entityId}`, r.entityId]), n.id];
      const d = named.map((id) => board.find(id)).find((x) => x?.kind === 'quest');
      if (d) owners.set(n.id, d);
    }
    if (owners.size) sources.push(`The imported story ${quoted(row.name)}, for what leads where.`);
  }
  const ownerOf = (id: string) => { for (const at of chain(id)) { const d = owners.get(at); if (d) return d; } return undefined; };
  const others = graph.nodes.filter((n) => {
    if (ownerOf(n.id) || n.kind === 'entry' || n.kind === 'ending') return false;
    // A quest of the story counts once, not once per part; a part of an unmatched quest is that quest.
    const inQuest = chain(n.id).slice(1).some((id) => { const p = byId.get(id); return p && sort(p) === 'quest'; });
    return !inQuest && (n.kind === 'container' ? sort(n) === 'quest' : true);
  }).length;
  if (others) notes.push(`${others} ${others === 1 ? 'part' : 'parts'} of the imported story ${others === 1 ? 'is no quest' : 'are no quests'} of the game.`);
  addLinks(graph, ownerOf);
  return { meta: { project: row.project, graphId: row.graphId, hash: row.hash, name: row.name, updatedAt: new Date(row.updatedAt).toISOString() }, graph, ownerOf, others };
}

/** A link between parts of two quests is a link between the quests; several ways in are alternatives, `all` ones are not. */
function addLinks(graph: StoryGraph, ownerOf: (id: string) => Draft | undefined): void {
  const into = new Map<Draft, Map<Draft, boolean>>();
  for (const e of graph.edges) {
    if (e.kind !== 'then' && e.kind !== 'option' && e.kind !== 'gate') continue;
    const from = ownerOf(e.from), to = ownerOf(e.to);
    if (e.kind === 'option' && from) from.choice = true;
    if (!from || !to || from === to) continue;
    const ways = into.get(to) ?? new Map<Draft, boolean>();
    ways.set(from, ways.get(from) === true || e.mode === 'all');
    into.set(to, ways);
  }
  for (const n of graph.nodes) { const d = n.kind === 'choice' ? ownerOf(n.id) : undefined; if (d) d.choice = true; }
  for (const [to, ways] of into) {
    const ref = (d: Draft): Ref => ({ key: d.id, name: d.title });
    const either = [...ways].filter(([, all]) => !all).map(([d]) => d);
    const every = [...ways].filter(([, all]) => all).map(([d]) => d);
    if (either.length === 1) every.push(either[0]);
    const had = new Set((to.needs ?? []).map((r) => r.key));
    to.needs = [...(to.needs ?? []), ...every.filter((d) => !had.has(d.id)).map(ref)];
    const listed = new Set([...had, ...every.map((d) => d.id), ...(to.after ?? []).map((r) => r.key)]);
    to.after = [...(to.after ?? []), ...(either.length > 1 ? either.filter((d) => !listed.has(d.id)).map(ref) : [])];
  }
}
