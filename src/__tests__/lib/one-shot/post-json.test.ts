/** A server that answers with a page instead of JSON must be reported as that, not as a parser message. */
import { describe, it, expect } from 'vitest';
import { createPostJson } from '@/lib/one-shot/proposalPhases';

const answering = (body: string, status: number) => createPostJson((async () => new Response(body, { status })) as typeof fetch);

describe('createPostJson', () => {
  it('names the status and the route when the answer is not JSON', async () => {
    await expect(answering('<!DOCTYPE html><h1>Bad gateway</h1>', 502)('/api/one-shot/step', {})).rejects.toThrow('HTTP 502 for /api/one-shot/step');
    await expect(answering('', 500)('/api/one-shot/step', {})).rejects.toThrow('HTTP 500 for /api/one-shot/step');
  });

  it('still passes on the reason the server gave, and the data of a good answer', async () => {
    await expect(answering(JSON.stringify({ success: false, error: 'no such step' }), 404)('/x', {})).rejects.toThrow('no such step');
    await expect(answering(JSON.stringify({ success: true, data: { ok: 1 } }), 200)('/x', {})).resolves.toEqual({ ok: 1 });
  });
});
