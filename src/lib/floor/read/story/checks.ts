/**
 * Pure: the story validator's errors and warnings over the imported story, said about the quest they are in. What can
 * only be said in code terms, or is in no quest, is counted in one note.
 */
import { validateStoryGraph } from '@/lib/story/validate';
import type { StoryFindingCode, StoryGraph } from '@/lib/story/types';
import type { StoryProblem } from '@/lib/floor/model/story';
import { quoted } from './words';

const SAY: Readonly<Partial<Record<StoryFindingCode, string>>> = {
  ORPHAN_NODE: 'has a part the story never leads to',
  ENDING_UNREACHABLE: 'has an ending the player can not reach',
  NO_ENDING_REACHABLE: 'leads to no ending',
  UNDECLARED_TERMINAL: 'stops with nothing after it and no ending',
  VAR_NO_REACHING_WRITE: 'depends on something that nothing before it does',
  FALSE_CHOICE: 'has a choice where two answers do the same',
  CHOICE_TOO_FEW_OPTIONS: 'has a choice with fewer than two answers',
  GATE_WITHOUT_CONDITION: 'has a gate that stops nobody',
  DANGLING_EDGE: 'has a link to a part that is missing',
  TEXT_BUDGET_EXCEEDED: 'has a line that is too long for its box',
};

export function storyChecks(graph: StoryGraph, ownerOf: (nodeId: string) => { id: string; title: string } | undefined): { problems: StoryProblem[]; unsaid: number } {
  const found = new Map<string, { code: StoryFindingCode; id: string; title: string; n: number }>();
  let unsaid = 0;
  for (const f of validateStoryGraph(graph)) {
    if (f.severity !== 'error' && f.severity !== 'warn') continue;
    const owner = f.nodes.map(ownerOf).find(Boolean);
    if (!owner || !SAY[f.code]) { unsaid++; continue; }
    const key = `${f.code}:${owner.id}`, had = found.get(key);
    if (had) had.n++;
    else found.set(key, { code: f.code, id: owner.id, title: owner.title, n: 1 });
  }
  const problems = [...found].map(([key, x]): StoryProblem => ({ id: `story-check:${key}`, kind: 'story-check', say: `${quoted(x.title)} ${SAY[x.code]}${x.n > 1 ? ` (${x.n} places)` : ''}.`, quests: [x.id] }));
  return { problems, unsaid };
}
