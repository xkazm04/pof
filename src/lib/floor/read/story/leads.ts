/**
 * Pure: a finished walk of the imported story, said about the quests of the board. A quest is "not reached" only when no
 * measured part of it was; a part the walk did not measure says nothing (the story check covers what can never be led to).
 */
import type { StoryGraph, WalkerReport } from '@/lib/story/types';
import type { StoryLeadItem } from '@/lib/floor/model/storyPlay';
import { quoted, spoken } from './words';

type Owner = (nodeId: string) => { id: string; title: string } | undefined;

const ORDER: Record<StoryLeadItem['kind'], number> = { unreached: 0, stuck: 1, ending: 2, part: 3, answer: 4 };

export function leadsOf(report: WalkerReport, graph: StoryGraph, ownerOf: Owner): { plays: number; items: StoryLeadItem[]; elsewhere: number } {
  const plays = report.samples * report.cohorts.length;
  const inPlays = `In ${plays.toLocaleString('en-US')} ${plays === 1 ? 'play' : 'plays'}`;
  const reach = report.evidence.reach ?? {};
  /** `undefined`: not measured. */
  const reached = (id: string): boolean | undefined => (reach[id] ? Object.values(reach[id]).some((v) => v > 0) : undefined);
  const items = new Map<string, StoryLeadItem>();
  const elsewhere = new Set<string>();
  const add = (kind: StoryLeadItem['kind'], key: string, quest: string | null, say: string) => {
    if (!items.has(`${kind}:${key}`)) items.set(`${kind}:${key}`, { id: `${kind}:${key}`, kind, quest, say });
  };

  const endings = new Map(graph.endings.map((e) => [e.node, e]));
  const quests = new Map<string, { title: string; hit: number; missed: number }>();
  for (const n of graph.nodes) {
    const got = reached(n.id);
    if (got === undefined || n.kind === 'entry' || endings.has(n.id) || n.kind === 'ending') continue;
    const q = ownerOf(n.id);
    if (!q) { if (!got) elsewhere.add(n.id); continue; }
    const t = quests.get(q.id) ?? { title: q.title, hit: 0, missed: 0 };
    if (got) t.hit++; else t.missed++;
    quests.set(q.id, t);
  }
  for (const [id, t] of quests) {
    if (!t.missed) continue;
    if (!t.hit) add('unreached', id, id, `${inPlays} nobody reached ${quoted(t.title)}.`);
    else add('part', id, id, `${inPlays} nobody reached a part of ${quoted(t.title)}.`);
  }

  const titles = new Map(graph.nodes.map((n) => [n.id, n.title]));
  const endingName = (node: string) => quoted(endings.get(node)?.label || titles.get(node) || spoken(node));
  for (const [node] of endings) {
    if (reached(node) === false) add('ending', node, ownerOf(node)?.id ?? null, `${inPlays} no play reached the ending ${endingName(node)}.`);
  }

  for (const f of report.findings) {
    const node = f.nodes[0];
    if (node === undefined) continue;
    if (f.code === 'ENDING_BELOW_FLOOR') {
      if (reached(node) !== false) add('ending', node, ownerOf(node)?.id ?? null, `${inPlays} the ending ${endingName(node)} was reached less often than the story asks.`);
      continue;
    }
    const kind = f.code === 'SOFTLOCK_LEAD' || f.code === 'LIVELOCK_LEAD' ? 'stuck' as const
      : f.code === 'OPTION_NEVER_OFFERED' || f.code === 'GUARD_UNSATISFIABLE' ? 'answer' as const : null;
    if (!kind) continue;
    const q = f.nodes.map(ownerOf).find(Boolean);
    if (!q) { elsewhere.add(node); continue; }
    const say = f.code === 'SOFTLOCK_LEAD' ? `${inPlays} a play got stuck in ${quoted(q.title)}, with no way on.`
      : f.code === 'LIVELOCK_LEAD' ? `${inPlays} a play went round in ${quoted(q.title)} with no way to an ending.`
        : f.code === 'OPTION_NEVER_OFFERED' ? `${inPlays} a choice in ${quoted(q.title)} had an answer no play was offered.`
          : `${quoted(q.title)} asks for something that can never be true.`;
    add(kind, `${f.code}:${q.id}`, q.id, say);
  }

  return { plays, items: [...items.values()].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]), elsewhere: elsewhere.size };
}
