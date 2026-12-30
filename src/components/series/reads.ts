import { apiFetch } from '@/lib/api-utils';
import type { CanonQuery, CanonRead, CanonRow } from '@/lib/series/wire';

export const seriesApi = (id: string) => `/api/series/${encodeURIComponent(id)}`;

export function readCanon(id: string, query: CanonQuery, signal?: AbortSignal): Promise<CanonRead> {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) search.set(key, String(value));
  }
  return apiFetch<CanonRead>(`${seriesApi(id)}/canon?${search}`, { signal });
}

export async function* canonPages(id: string, query: CanonQuery = {}, signal?: AbortSignal) {
  let offset = query.offset ?? 0;
  for (;;) {
    const page = await readCanon(id, { ...query, offset }, signal);
    yield page.entries;
    if (page.nextOffset === null || page.nextOffset <= offset) return;
    offset = page.nextOffset;
  }
}

export async function readCanonRows(id: string, query: CanonQuery, signal?: AbortSignal): Promise<CanonRow[]> {
  const rows: CanonRow[] = [];
  for await (const page of canonPages(id, query, signal)) rows.push(...page);
  return rows;
}

export async function findCanonEntry(id: string, entry: string, signal?: AbortSignal): Promise<CanonRead> {
  for await (const rows of canonPages(id, {}, signal)) {
    const found = rows.find((row) => row.id === entry);
    if (found) return { entries: [found], total: 1, offset: 0, nextOffset: null };
  }
  return { entries: [], total: 0, offset: 0, nextOffset: null };
}
