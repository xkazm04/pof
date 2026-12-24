/** The name a record's page goes by. Apart from `L2Page`, so the shell can name the tab without loading the page's code. */
import type { FloorL2 } from '@/lib/floor/types';

export function recordTitle(page: FloorL2): string {
  const it = page.item;
  if ('title' in it && typeof it.title === 'string') return it.title;
  if ('l1' in it && it.l1 && typeof it.l1 === 'object' && 'name' in it.l1 && it.l1.name) return String(it.l1.name);
  return it.kind === 'graphics' ? 'Graphics' : page.key;
}
