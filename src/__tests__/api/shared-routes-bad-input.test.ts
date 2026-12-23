/** A bad body or an unknown id is the caller's mistake: 400 or 404 with a reason, never a 500 or a stored nonsense row. */
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-vitest/shared-bad-input-${process.pid}/pof.db`;
});

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import * as testing from '@/app/api/ai-testing/route';
import { PUT as putPolicy } from '@/app/api/model-policy/route';
import { POST as oracle } from '@/app/api/asset-code-oracle/route';
import { POST as director, DELETE as directorDelete } from '@/app/api/game-director/route';
import { POST as importReview } from '@/app/api/feature-matrix/import/route';
import { POST as importScan } from '@/app/api/module-scan/import/route';
import { DELETE as deleteRule } from '@/app/api/project-rules/route';
import { POST as recent } from '@/app/api/recent-projects/route';

vi.spyOn(console, 'error').mockImplementation(() => {});

const req = (body: unknown, method = 'POST') =>
  new NextRequest('http://localhost/api/x', { method, body: typeof body === 'string' ? body : JSON.stringify(body) });
const del = (q: string) => new NextRequest(`http://localhost/api/x?${q}`, { method: 'DELETE' });
const json = async (r: Response) => (await r.json()).data;

describe('a body that is not a JSON object is answered 400', () => {
  it.each([
    ['ai-testing POST', (b: string) => testing.POST(req(b))],
    ['ai-testing PUT', (b: string) => testing.PUT(req(b, 'PUT'))],
    ['model-policy PUT', (b: string) => putPolicy(req(b, 'PUT'))],
    ['asset-code-oracle POST', (b: string) => oracle(req(b))],
  ])('%s', async (_n, call) => {
    for (const b of ['{', 'null', '[]', '5']) expect([b, (await call(b)).status]).toEqual([b, 400]);
  });
});

describe('ai-testing', () => {
  it('refuses fields of the wrong kind, an unknown status and an unknown suite', async () => {
    expect((await testing.POST(req({ action: 'create-suite', name: { a: 1 } }))).status).toBe(400);
    expect((await testing.POST(req({ action: 'create-scenario', suiteId: 99999, name: 'x' }))).status).toBe(404);

    const { suite } = await json(await testing.POST(req({ action: 'create-suite', name: 'Guards' })));
    expect((await testing.POST(req({ action: 'create-scenario', suiteId: suite.id, name: 'x', stimuli: 'none' }))).status).toBe(400);
    const { scenario } = await json(await testing.POST(req({ action: 'create-scenario', suiteId: suite.id, name: 'x' })));
    expect((await testing.PUT(req({ action: 'update-scenario', id: scenario.id, status: 'great' }, 'PUT'))).status).toBe(400);
    expect((await testing.PUT(req({ action: 'update-scenario', id: scenario.id, name: 5 }, 'PUT'))).status).toBe(400);
    expect((await testing.PUT(req({ action: 'update-scenario', id: scenario.id, status: 'ready' }, 'PUT'))).status).toBe(200);
  });
});

describe('game-director', () => {
  it('refuses a session with no name, and says when there is nothing to delete', async () => {
    expect((await director(req({ action: 'create', buildPath: 'C:/b' }))).status).toBe(400);
    expect((await director(req({ action: 'create', name: 5, buildPath: 'C:/b' }))).status).toBe(400);
    expect((await directorDelete(del('sessionId=gd-none'))).status).toBe(404);
    const made = await json(await director(req({ action: 'create', name: 'First', buildPath: 'C:/b', config: {} })));
    expect((await directorDelete(del(`sessionId=${made.id}`))).status).toBe(200);
  });
});

describe('review and scan imports', () => {
  it('answers 400 for a review file that holds null and for a project path that is no text', async () => {
    const root = mkdtempSync(join(tmpdir(), 'pof-review-null-'));
    mkdirSync(join(root, '.pof', 'matrix'), { recursive: true });
    writeFileSync(join(root, '.pof', 'matrix', 'arpg-combat.json'), 'null');
    try {
      expect((await importReview(req({ moduleId: 'arpg-combat', projectPath: root }))).status).toBe(400);
      expect((await importReview(req({ moduleId: 'arpg-combat', projectPath: 5 }))).status).toBe(400);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('refuses a scan for a module that does not exist', async () => {
    expect((await importScan(req({ moduleId: 'no-such-module', findings: [] }))).status).toBe(400);
    expect((await importScan(req({ moduleId: 'arpg-combat', findings: [] }))).status).toBe(200);
  });
});

describe('an id nobody has', () => {
  it('is a 404 when a rule is deleted', async () => {
    expect((await deleteRule(del('id=no-such-rule'))).status).toBe(404);
  });

  it('is reported as not touched and not removed in recent projects, and a save names the current engine', async () => {
    expect((await json(await recent(req({ action: 'touch', projectId: 'nobody' })))).touched).toBe(false);
    expect((await json(await recent(req({ action: 'remove', projectId: 'nobody' })))).removed).toBe(false);
    const saved = await json(await recent(req({ action: 'save', projectName: 'Rift', projectPath: 'C:/Rift' })));
    expect(saved.projects[0].ueVersion).toMatch(/^5\.8/);
    expect((await json(await recent(req({ action: 'touch', projectId: saved.id })))).touched).toBe(true);
    expect((await json(await recent(req({ action: 'remove', projectId: saved.id })))).removed).toBe(true);
  });
});
