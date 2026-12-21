/**
 * The name a catalog record is shown by, everywhere it is listed: the room's row (`l1/catalog`), its page's title
 * (`l2/table`), and the directory behind Browse, links and Find (`l2/directory`). Two catalogs carry codes as names:
 * a reference affix is named by the stat it changes ("ACP (prefix)" -> "Item armour"), a loot table by its enemy
 * ("LT_Grunt" -> "Melee Grunt loot"). The code itself stays on the row (`code`), so Find still finds it.
 */
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import { affixTitle } from './l2/rules/affix';
import { enemyName } from './l2/rules/loot';

export function recordName(catalogId: string, e: StoredCatalogEntity): string {
  if (catalogId === 'affixes') return affixTitle(e.name, typeof e.data === 'object' && e.data !== null ? { ...e.data } : {});
  if (catalogId === 'loot-tables') return `${enemyName(e)} loot`;
  return e.name;
}
