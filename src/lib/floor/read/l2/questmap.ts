/**
 * Quest map pages (port of the prototype's `questmap` entries): nodes and the edges a source states, nothing else.
 *
 *  - snapshot games: one page per act (`act:<id>`), its beats as nodes (`beat:<act>:<n>`, the L1 row ids) with their
 *    production state. The snapshot lists beats in order but states no prerequisite or unlock between them, so no edge
 *    is drawn: every beat is listed in `unlinked` with the reason (an order is not a dependency). A beat whose note
 *    names a quest beat by id also carries that beat's lines, speakers, place and scene. `acts` lists every act with
 *    its progress; `links` the act's quests and places.
 *  - catalog games: one page per quest of catalog `quests`, its own Objective Graph (`pipeline_artifacts`): nodes and
 *    edges as the step wrote them, terminal nodes as outcomes, cross-quest links from its `crossReferences`. The
 *    graph is a design: nothing records which of its nodes is built, so every node is `unknown`, and how far the quest
 *    is comes from its production steps (`steps`, graded as its row in the Quests room is).
 */
import { claimState, claimWords, proofReader } from '../claims';
import { compact, rowId, trunc } from '../derive';
import { isInternalWording, readable } from '../internalWords';
import { openOf } from '../proof/open';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import { arr, catalogEntities, gameCatalogs, obj, stepArtifact, str } from './catalog';
import { namedIn } from './beat';
import { stepReader } from './stepGrade';
import { actBeats, castOf, citedBeat, noteWords, questDocs, storyStore } from './quest';

const UNLINKED_NOTE = 'The beats are listed in the order the game\u2019s own record keeps them. That is an order, not a rule: nothing states that one beat unlocks another, so no links are drawn.';

/** What a quest beat adds to the act beat that names it (its lines, speakers, place and objective, by id); for any
 *  other beat, the characters its own words name. */
function sceneFields(ctx: L2Ctx, docs: ReturnType<typeof questDocs>, store: ReturnType<typeof storyStore>, a: ReturnType<typeof actBeats>[number]): Record<string, unknown> {
  const c = citedBeat(docs, a);
  if (!c) {
    const named = namedIn(ctx.game, `${a.beat.label}. ${a.beat.note ?? ''}`).map((x) => x.id);
    return named.length ? { characters: named } : {};
  }
  const said = castOf(ctx.game, c.quest, store, c.beat.lineIds);
  return compact({
    lines: c.beat.lineIds.length ? [...c.beat.lineIds] : undefined, characters: said.map((x) => x.character ?? x.id),
    zone: trunc(c.beat.objective.location, 600), objective: compact({ verb: c.beat.objective.verb, target: trunc(c.beat.objective.target, 600), location: trunc(c.beat.objective.location, 600) }),
    scene: trunc(c.beat.summary, 4000), quest: c.quest.id, questTitle: c.quest.title, questBeat: rowId.questBeat(c.quest.id, c.beat.id),
  });
}

function actPages(ctx: L2Ctx): L2Entry[] {
  const { game } = ctx;
  const acts = game.snapshot?.production?.acts ?? [];
  if (!acts.length) return [];
  const docs = questDocs(game);
  const store = storyStore(game);
  const placed = actBeats(game);
  const read = proofReader(game);
  // Every act page names all the acts with their progress, so the act tabs stand from the first paint.
  const nav = acts.map((a) => {
    const states = (a.beats ?? []).map((b) => claimState(b, read));
    const n = (s: string) => states.filter((x) => x === s).length;
    return { key: rowId.act(a.id), title: a.label, beats: states.length, done: n('done'), reported: n('reported'), partial: n('partial'), todo: n('todo') };
  });
  const zones = (game.snapshot?.production?.inventory ?? []).filter((g) => g.kind === 'environments')
    .flatMap((g) => g.items.map((it, i) => ({ act: it.act, id: rowId.inventory(g.id, i), name: it.name })));
  return acts.map((a, ai) => {
    const nodes = placed.filter((x) => x.act.id === a.id).map((x) => compact({
      id: x.id, l1Id: x.id, title: x.beat.label, kind: 'beat', act: a.id, order: x.index + 1, state: claimState(x.beat, read),
      why: claimState(x.beat, read) === 'reported' ? claimWords(x.beat, read) : undefined, open: x.beat.state === 'done' ? openOf(game, x.beat.proof) : undefined,
      summary: trunc(noteWords(x.beat.note, docs), 4000), note: trunc(x.beat.note, 4000), source: `status snapshot production.acts[${a.id}].beats[${x.index}]`, ...sceneFields(ctx, docs, store, x),
    }));
    const id = rowId.act(a.id);
    const links = [
      ...docs.filter((q) => q.act.replace(/-/g, '') === a.id.replace(/-/g, '')).map((q) => ({ kind: 'quest', key: q.id, desc: 'Quest in this act' })),
      ...zones.filter((z) => z.act === a.id).map((z) => ({ kind: 'zone', key: z.id, desc: 'Place in this act' })),
    ];
    const item = asItem(`questmap ${id}`, { ...compact({
      kind: 'questmap', l1: { node: 'acts', id, name: a.label }, title: a.label, act: a.id, summary: noteWords(a.summary), minutes: a.minutes,
      prevAct: ai > 0 ? rowId.act(acts[ai - 1].id) : undefined, nextAct: ai < acts.length - 1 ? rowId.act(acts[ai + 1].id) : undefined,
      acts: nav, links: links.length ? links : undefined,
      unlinked: nodes.map((n) => n.id), unlinkedNote: nodes.length ? UNLINKED_NOTE : undefined,
      sources: ['status snapshot production.acts', ...(nodes.some((n) => 'questBeat' in n) ? ['the quest package each beat\'s note names'] : [])],
    }), nodes, edges: [] });
    return { kind: 'questmap' as const, key: id, from: { node: 'acts', id }, item };
  });
}

/** A title or condition of the design without the engine tags it grants (`... -> Ability.Quest.X (State.Y granted)`). */
export const untagged = (text: string): string =>
  text.replace(/;? ?no close tag, State\.[\w.]+ remembered/, '').replace(/ -> (?:State|Ability)\.[\w.]+/g, '').replace(/ \((?:State\.[\w.]+ granted|[^()]*\w+ cleared)\)/g, '').trim();

/** ... and without the clauses that only name code; nothing when it is one (`forge_pact`) or opens with one. */
export function conditionWords(text: string | undefined): string | undefined {
  const clauses = untagged(text ?? '').split(/,\s+/);
  const t = isInternalWording(clauses[0]) ? '' : clauses.filter((x) => !isInternalWording(x)).join(', ').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : undefined;
}

function catalogQuests(): L2Entry[] {
  const steps = stepReader('quests');
  return catalogEntities('quests').map((e) => {
    const a = stepArtifact('quests', e.id, 'Objective Graph');
    const data = obj(a?.data);
    const graph = obj(data?.graph);
    const src = `pipeline_artifacts quests/${e.id} "Objective Graph"`;
    const rawNodes = arr(graph?.nodes).map((n) => obj(n)).filter((n): n is Record<string, unknown> => !!n && typeof n.id === 'string');
    const terminal = new Set(rawNodes.filter((n) => n.terminal === true || /^x_|abandon/i.test(String(n.id))).map((n) => String(n.id)));
    const nodes = rawNodes.map((n) => compact({
      id: String(n.id), title: untagged(str(n.label) ?? String(n.id)), written: str(n.label), kind: terminal.has(String(n.id)) ? 'outcome' : 'beat', state: 'unknown', source: `${src} graph.nodes`,
    }));
    const ids = new Set(nodes.map((n) => n.id));
    const edges = arr(graph?.edges).map((x) => obj(x)).filter((x): x is Record<string, unknown> => !!x && ids.has(String(x.from)) && ids.has(String(x.to)))
      .map((x) => compact({
        from: String(x.from), to: String(x.to), type: terminal.has(String(x.to)) ? 'branch' : terminal.has(String(x.from)) ? 'unlocks' : 'requires',
        condition: trunc(conditionWords(str(x.label)), 4000), source: trunc([`${src} graph.edges`, str(x.label)].filter(Boolean).join(': '), 4000),
      }));
    const linked = new Set(edges.flatMap((x) => [x.from, x.to]));
    const unlinked = nodes.map((n) => n.id).filter((n) => !linked.has(n));
    const xref = obj(data?.crossReferences) ?? {};
    const questLinks = Object.entries(xref).filter(([k]) => k.startsWith('quests::'))
      .map(([k, v]) => compact({ to: k.slice(8), note: trunc(readable(str(v)), 600), source: `${src} crossReferences["${k}"]` }));
    const d = obj(e.data) ?? {};
    const item = asItem(`questmap ${e.id}`, { ...compact({
      kind: 'questmap', l1: { node: 'quests', id: e.id, name: e.name }, title: e.name, summary: trunc(d.description, 4000),
      actNote: 'This game has no acts: the graph is the quest\'s own objective graph.',
      unlinked, unlinkedNote: unlinked.length ? 'No edge of the objective graph reaches these nodes; none is invented.' : undefined,
      questLinks, steps: steps(e.id).all,
      graphState: a ? `Objective Graph step ${a.status}${a.updatedAt ? ` (${a.updatedAt})` : ''}` : 'no Objective Graph artifact: the quest has no graph yet',
      sources: [src, 'catalog quests seed'],
    }), nodes, edges });
    return { kind: 'questmap' as const, key: e.id, from: { node: 'quests', id: e.id }, item };
  });
}

/** A game with its own quest packages shows those in its Quests room, so the shared catalog's quests are not its pages. */
export function questmapPages(ctx: L2Ctx): L2Entry[] {
  return [...actPages(ctx), ...(gameCatalogs(ctx.game).has('quests') && !questDocs(ctx.game).length ? catalogQuests() : [])];
}
