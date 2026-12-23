/**
 * `/api/catalog-entities` — a client makes a user-created entity RESOLVABLE by the server
 * through this route, never by writing SQLite itself. The id-collision refusal is the
 * load-bearing case: a code seed always wins the union in `seededEntities`, so a persisted
 * row with a seed's id would be silently inert — it is refused with the collision named.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-catalog-entities-route-${process.pid}.db`;
});

import { GET, POST, DELETE } from '@/app/api/catalog-entities/route';
import { listEntities, deleteEntity, upsertEntity, getLifecycle, upsertLifecycle } from '@/lib/catalog-db';
import { deleteArtifact, upsertArtifact } from '@/lib/pipeline-artifacts-db';
import { seededEntities, codeSeededEntities } from '@/lib/catalog/seed';

const CATALOG = 'bestiary';

const post = (body: unknown) =>
  POST(new NextRequest('http://localhost/api/catalog-entities', {
    method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
  }));
const get = (qs: string) => GET(new NextRequest(`http://localhost/api/catalog-entities?${qs}`));
const del = (qs: string) =>
  DELETE(new NextRequest(`http://localhost/api/catalog-entities?${qs}`, { method: 'DELETE' }));

beforeEach(() => {
  for (const r of listEntities(CATALOG)) deleteEntity(CATALOG, r.entityId);
});

describe('POST /api/catalog-entities', () => {
  it('persists an entity the server can then resolve', async () => {
    const res = await post({ catalogId: CATALOG, entityId: 'user-wight', name: 'Barrow Wight', source: 'one-shot', data: { stats: {} } });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.entityId).toBe('user-wight');
    expect(json.data.source).toBe('one-shot');

    expect(seededEntities(CATALOG).map((e) => e.id)).toContain('user-wight');
  });

  it('is idempotent on (catalogId, entityId)', async () => {
    await post({ catalogId: CATALOG, entityId: 'user-wight', name: 'A' });
    await post({ catalogId: CATALOG, entityId: 'user-wight', name: 'B' });
    const rows = listEntities(CATALOG);
    expect(rows).toHaveLength(1);
    expect(rows[0].entity.name).toBe('B');
  });

  it('a re-POST keeps what it does not mention: a rename does not erase the design', async () => {
    upsertEntity({
      catalogId: CATALOG, entityId: 'd1-MT_KEEP', source: 'ingest',
      entity: {
        id: 'd1-MT_KEEP', catalogId: CATALOG, name: 'Zombie', categoryPath: ['Undead'], tags: ['undead'], lifecycle: 'planned',
        data: { hp: 12 }, links: [{ catalogId: 'loot-tables', entityId: 'lt-Brute', role: 'loot' }],
      },
    });
    expect((await post({ catalogId: CATALOG, entityId: 'd1-MT_KEEP', name: 'Rotting Zombie' })).status).toBe(200);
    const row = listEntities(CATALOG).find((r) => r.entityId === 'd1-MT_KEEP')!;
    expect(row.source).toBe('ingest');
    expect(row.entity).toMatchObject({
      name: 'Rotting Zombie', data: { hp: 12 }, tags: ['undead'], categoryPath: ['Undead'],
      links: [{ catalogId: 'loot-tables', entityId: 'lt-Brute', role: 'loot' }],
    });
  });

  it('a re-POST replaces what it does send, empty lists included', async () => {
    await post({ catalogId: CATALOG, entityId: 'user-wight', name: 'A', tags: ['x'], data: { hp: 1 } });
    await post({ catalogId: CATALOG, entityId: 'user-wight', name: 'A', tags: [], data: { hp: 2 } });
    const row = listEntities(CATALOG).find((r) => r.entityId === 'user-wight')!;
    expect(row.entity.tags).toEqual([]);
    expect(row.entity.data).toEqual({ hp: 2 });
  });

  it('refuses an id that a code seed already owns, naming the collision', async () => {
    const seed = codeSeededEntities(CATALOG)[0];
    const res = await post({ catalogId: CATALOG, entityId: seed.id, name: 'IMPOSTOR' });
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error).toContain(seed.id);
    expect(listEntities(CATALOG)).toHaveLength(0);
  });

  it('refuses a catalog that does not exist, where no list would ever show the entity', async () => {
    const res = await post({ catalogId: 'bestiarry', entityId: 'user-lost', name: 'Lost' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('bestiarry');
  });

  it('requires catalogId, entityId and name', async () => {
    expect((await post({ catalogId: CATALOG, entityId: 'x' })).status).toBe(400);
  });

  it('refuses wrongly-typed ids, name, tags and categoryPath instead of persisting them', async () => {
    const base = { catalogId: CATALOG, entityId: 'user-typed', name: 'Typed' };
    for (const bad of [
      { entityId: 42 }, { catalogId: ['bestiary'] }, { name: 7 },
      { tags: 'undead' }, { tags: ['ok', 3] }, { categoryPath: 'Monsters/Undead' },
    ]) {
      const res = await post({ ...base, ...bad });
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }
    expect(listEntities(CATALOG)).toHaveLength(0);
  });

  it('rejects an unknown source rather than storing it', async () => {
    const res = await post({ catalogId: CATALOG, entityId: 'user-x', name: 'X', source: 'imagination' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/source/i);
  });

  it('is a privileged endpoint — a cross-origin browser POST is refused', async () => {
    const res = await POST(new NextRequest('http://localhost/api/catalog-entities', {
      method: 'POST',
      body: JSON.stringify({ catalogId: CATALOG, entityId: 'user-evil', name: 'E' }),
      headers: { 'Content-Type': 'application/json', origin: 'https://evil.example' },
    }));
    expect(res.status).toBe(403);
    expect(listEntities(CATALOG)).toHaveLength(0);
  });
});

describe('GET /api/catalog-entities', () => {
  it('lists persisted rows for a catalog', async () => {
    await post({ catalogId: CATALOG, entityId: 'user-wight', name: 'Barrow Wight' });
    const json = await (await get(`catalogId=${CATALOG}`)).json();
    expect(json.data.entities.map((e: { entityId: string }) => e.entityId)).toEqual(['user-wight']);
    expect(json.data.collisions).toEqual([]);
  });

  it('404s a single entity that was never persisted', async () => {
    expect((await get(`catalogId=${CATALOG}&entityId=nope`)).status).toBe(404);
  });
});

describe('DELETE /api/catalog-entities', () => {
  it('reports the REAL deleted count — a second delete is 0', async () => {
    await post({ catalogId: CATALOG, entityId: 'user-wight', name: 'Barrow Wight' });
    expect((await (await del(`catalogId=${CATALOG}&entityId=user-wight`)).json()).data.deleted).toBe(1);
    expect((await (await del(`catalogId=${CATALOG}&entityId=user-wight`)).json()).data.deleted).toBe(0);
  });

  it('requires both ids — there is no whole-catalog wipe surface', async () => {
    expect((await del(`catalogId=${CATALOG}`)).status).toBe(400);
  });
});

describe('DELETE takes the lifecycle row of an entity that is gone', () => {
  const stored = (entityId: string) => {
    upsertEntity({ catalogId: CATALOG, entityId, source: 'user', entity: { id: entityId, catalogId: CATALOG, name: 'X', categoryPath: [], tags: [], lifecycle: 'planned', data: {} } as never });
    upsertLifecycle({ catalogId: CATALOG, entityId, lifecycle: 'planned', ueAssets: [] });
  };

  it('a discarded entity leaves no lifecycle row behind', async () => {
    stored('user-gone');
    const body = await (await del(`catalogId=${CATALOG}&entityId=user-gone`)).json();
    expect(body.data.deleted).toBe(1);
    expect(getLifecycle(CATALOG, 'user-gone')).toBeNull();
  });

  it('keeps the row while artifacts still stand under it, and for an entity the code seeds', async () => {
    stored('user-half-gone');
    upsertArtifact({ catalogId: CATALOG, entityId: 'user-half-gone', step: 'Lore', data: {}, ueAssets: [], status: 'pass', tier: 'L0' });
    await del(`catalogId=${CATALOG}&entityId=user-half-gone`);
    expect(getLifecycle(CATALOG, 'user-half-gone')).not.toBeNull();
    deleteArtifact(CATALOG, 'user-half-gone', 'Lore');

    const seed = codeSeededEntities(CATALOG)[0].id;
    stored(seed);
    await del(`catalogId=${CATALOG}&entityId=${seed}`);
    expect(getLifecycle(CATALOG, seed)).not.toBeNull();
  });
});

describe('GET ?all=1 + source ingest (/diablo backlog B2/B6)', () => {
  it('accepts source "ingest" — the widened union is not rejected by a stale list', async () => {
    const res = await post({ catalogId: CATALOG, entityId: 'd1-MT_TEST', name: 'Zombie', source: 'ingest' });
    expect(res.status).toBe(200);
    expect((await res.json()).data.source).toBe('ingest');
  });

  it('lists every persisted row across catalogs for the lab hydration', async () => {
    await post({ catalogId: CATALOG, entityId: 'd1-MT_ALL', name: 'Ghoul', source: 'ingest' });
    const json = await (await get('all=1')).json();
    expect(json.success).toBe(true);
    expect(json.data.entities.map((e: { entityId: string }) => e.entityId)).toContain('d1-MT_ALL');
  });

  it('still refuses a GET with neither catalogId nor all=1', async () => {
    expect((await get('')).status).toBe(400);
  });
});
