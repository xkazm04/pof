/** How one mark looks: its colour role and its sign. A state is never told by colour alone. */
import { COVERAGE_STATE } from '@/lib/floor/states';
import type { StoryQuest } from '@/lib/floor/model/story';

export type MarkLook = 'cause' | 'after' | 'you' | StoryQuest['state'];

export function markLook(q: Pick<StoryQuest, 'state' | 'stuck' | 'you'>): { look: MarkLook; sign: string } {
  if (q.stuck?.kind === 'cause') return { look: 'cause', sign: '!' };
  if (q.you) return { look: 'you', sign: '?' };
  if (q.stuck) return { look: 'after', sign: '' };
  return { look: q.state, sign: COVERAGE_STATE[q.state].glyph };
}
