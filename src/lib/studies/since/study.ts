import { answerSince, changesSince, dayOf } from '@/lib/studies/since/changes';
import type { Study } from '@/lib/studies/world';

export const study: Study = (world, query) => {
  const from = dayOf(query.get('since'), world.now), who = query.get('who');
  return who === null ? changesSince(world, from) : answerSince(world, from, who);
};
