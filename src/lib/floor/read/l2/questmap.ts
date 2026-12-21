/**
 * Quest map pages (port of the prototype's `questmap` entries): nodes and the edges a source states, nothing else.
 *
 *  - snapshot games: one page per act (`act:<id>`), its beats as nodes (`beat:<act>:<n>`, the L1 row ids) with their
 *    production state. The snapshot lists beats in order but states no prerequisite or unlock between them, so no edge
 *    is drawn: every beat is listed in `unlinked` with the reason (an order is not a dependency). Neighbouring acts
 *    are linked as `prevAct` / `nextAct` (the snapshot's act order).
 *  - catalog games: one page per quest of catalog `quests`, its own Objective Graph (`pipeline_artifacts`): nodes and
 *    edges as the step wrote them, terminal nodes as outcomes, cross-quest links from its `crossReferences`.
 */
import { compact, rowId, trunc } from '../derive';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import { arr, catalogEntities, gameCatalogs, obj, stepArtifact, stepState, str } from './catalog';

const UNLINKED_NOTE = 'No source relates these beats to each other (the snapshot lists them in order, but an order is not a prerequisite or an unlock); they are shown unlinked, not given invented edges.';

function actPages(ctx: L2Ctx): L2Entry[] {
  const acts = ctx.game.snapshot?.production?.acts ?? [];
  return acts.map((a, ai) => {
    const beats = a.beats ?? [];
    const nodes = beats.map((b, i) => compact({
      id: rowId.beat(a.id, i), l1Id: rowId.beat(a.id, i), title: b.label, kind: 'beat', act: a.id, order: i + 1, state: b.state,
      summary: trunc(b.note, 4000), source: `status snapshot production.acts[${a.id}].beats[${i}]`,
    }));
    const id = rowId.act(a.id);
    const item = asItem(`questmap ${id}`, { ...compact({
      kind: 'questmap', l1: { node: 'acts', id, name: a.label }, title: a.label, act: a.id, summary: a.summary, minutes: a.minutes,
      prevAct: ai > 0 ? rowId.act(acts[ai - 1].id) : undefined, nextAct: ai < acts.length - 1 ? rowId.act(acts[ai + 1].id) : undefined,
      nodes, edges: [],
      unlinked: nodes.map((n) => n.id), unlinkedNote: nodes.length ? UNLINKED_NOTE : undefined,
      sources: ['status snapshot production.acts'],
    }), nodes, edges: [] });
    return { kind: 'questmap' as const, key: id, from: { node: 'acts', id }, item };
  });
}

function catalogQuests(): L2Entry[] {
  return catalogEntities('quests').map((e) => {
    const a = stepArtifact('quests', e.id, 'Objective Graph');
    const data = obj(a?.data);
    const graph = obj(data?.graph);
    const src = `pipeline_artifacts quests/${e.id} "Objective Graph"`;
    const rawNodes = arr(graph?.nodes).map((n) => obj(n)).filter((n): n is Record<string, unknown> => !!n && typeof n.id === 'string');
    const terminal = new Set(rawNodes.filter((n) => n.terminal === true || /^x_|abandon/i.test(String(n.id))).map((n) => String(n.id)));
    const nodes = rawNodes.map((n) => compact({
      id: String(n.id), title: str(n.label) ?? String(n.id), kind: terminal.has(String(n.id)) ? 'outcome' : 'beat', state: stepState(a), source: `${src} graph.nodes`,
    }));
    const ids = new Set(nodes.map((n) => n.id));
    const edges = arr(graph?.edges).map((x) => obj(x)).filter((x): x is Record<string, unknown> => !!x && ids.has(String(x.from)) && ids.has(String(x.to)))
      .map((x) => compact({
        from: String(x.from), to: String(x.to), type: terminal.has(String(x.to)) ? 'branch' : terminal.has(String(x.from)) ? 'unlocks' : 'requires',
        condition: trunc(x.label, 4000), source: `${src} graph.edges`,
      }));
    const linked = new Set(edges.flatMap((x) => [x.from, x.to]));
    const unlinked = nodes.map((n) => n.id).filter((n) => !linked.has(n));
    const xref = obj(data?.crossReferences) ?? {};
    const questLinks = Object.entries(xref).filter(([k]) => k.startsWith('quests::'))
      .map(([k, v]) => compact({ to: k.slice(8), note: trunc(v, 600), source: `${src} crossReferences["${k}"]` }));
    const d = obj(e.data) ?? {};
    const item = asItem(`questmap ${e.id}`, { ...compact({
      kind: 'questmap', l1: { node: 'quests', id: e.id, name: e.name }, title: e.name, summary: trunc(d.description, 4000),
      actNote: 'This game has no acts: the graph is the quest\'s own objective graph.',
      unlinked, unlinkedNote: unlinked.length ? 'No edge of the objective graph reaches these nodes; none is invented.' : undefined,
      questLinks,
      graphState: a ? `Objective Graph step ${a.status}${a.updatedAt ? ` (${a.updatedAt})` : ''}` : 'no Objective Graph artifact: the quest has no graph yet',
      sources: [src, 'catalog quests seed'],
    }), nodes, edges });
    return { kind: 'questmap' as const, key: e.id, from: { node: 'quests', id: e.id }, item };
  });
}

export function questmapPages(ctx: L2Ctx): L2Entry[] {
  return [...actPages(ctx), ...(gameCatalogs(ctx.game).has('quests') ? catalogQuests() : [])];
}
