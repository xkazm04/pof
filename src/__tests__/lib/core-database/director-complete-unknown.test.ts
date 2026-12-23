/**
 * `complete` stores a harness's measured result. For a session that is not there it updated no row and
 * still answered ok, while its sibling actions answer 404.
 */
import { expect, it } from 'vitest';
import { POST } from '@/app/api/game-director/route';
import { createSession, getSession, updateSessionStatus } from '@/lib/game-director-db';

const complete = (sessionId: string) => POST(new Request('http://localhost/api/game-director', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ action: 'complete', sessionId, summary: { overallScore: 50 }, durationMs: 1, systemsTestedCount: 1, findingsCount: 0 }),
}));

it('completing a session that does not exist answers 404', async () => {
  const res = await complete('core-db-gone');
  expect(res.status).toBe(404);
  expect(await res.json()).toMatchObject({ success: false, error: 'Session not found' });
});

it('completing one that exists stores its summary', async () => {
  createSession('core-db-here', 'Here', '', {} as Parameters<typeof createSession>[3]);
  expect((await complete('core-db-here')).status).toBe(200);
  expect(getSession('core-db-here')?.summary).toMatchObject({ overallScore: 50 });
  expect(updateSessionStatus('core-db-gone', 'failed')).toBe(false);
});
