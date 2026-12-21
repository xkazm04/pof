/** The other records on the same shelf, near this one first in catalog order; at most a dozen, this one left out. */
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import type { Sibling } from '@/lib/floor/model/l2/rules';
import { trunc } from '../../derive';

const MAX = 12;

export function siblingRows(
  rows: readonly StoredCatalogEntity[], key: string, kind: string, sub: (e: StoredCatalogEntity) => string | undefined, name: (e: StoredCatalogEntity) => string = (e) => e.name,
): Sibling[] | undefined {
  const at = rows.findIndex((r) => r.id === key);
  const others = rows.filter((r) => r.id !== key);
  const start = Math.max(0, Math.min(at - MAX / 2, others.length - MAX));
  const out = others.slice(start, start + MAX).map((e) => { const s = trunc(sub(e), 600); return { kind, key: e.id, name: name(e), ...(s ? { sub: s } : {}) }; });
  return out.length ? out : undefined;
}
