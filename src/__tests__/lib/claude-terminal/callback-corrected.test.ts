/**
 * A session often sends its callback twice: once malformed (or as an empty template it quotes), then right.
 * The first VALID block per id counts; a body wrapped in a code fence is still the body.
 */
import { describe, it, expect, vi } from 'vitest';
import { parseAllCallbackMarkers, parseCallbackMarker, mergeCallbackBody, type TaskCallback } from '@/lib/claude-terminal/callbacks';
import { settleRunCallbacks } from '@/lib/claude-terminal/run-callbacks';

const BAD = '@@CALLBACK:cb-1\n{ "completed": <true or false>, }\n@@END_CALLBACK';
const GOOD = '@@CALLBACK:cb-1\n{ "completed": true }\n@@END_CALLBACK';
const FENCED = '@@CALLBACK:cb-1\n```json\n{ "completed": true }\n```\n@@END_CALLBACK';
const CB: TaskCallback = { id: 'cb-1', url: '/api/checklist/complete', method: 'POST', staticFields: { itemId: 'i' }, schemaHint: '' };

const settle = (text: string) => {
  const post = vi.fn(async () => ({ success: true }));
  return settleRunCallbacks({ text, callbacks: [CB], appOrigin: 'http://localhost:3000', post }).then((r) => ({ r, post }));
};

describe('a corrected callback', () => {
  it('the first valid marker of a message is the one read', () => {
    expect(parseCallbackMarker(`${BAD}\nSorry, corrected:\n${GOOD}`)?.data).toEqual({ completed: true });
  });

  it('is posted once although a malformed block came first', async () => {
    const { r, post } = await settle(`${BAD}\n${GOOD}\n${GOOD}`);
    expect(r).toEqual({ status: 'confirmed', failed: [] });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ body: { completed: true, itemId: 'i' } }));
  });

  it('a run whose only block is malformed still fails with its payload', async () => {
    const { r, post } = await settle(BAD);
    expect(r.status).toBe('failed');
    expect(r.failed[0]).toMatchObject({ callbackId: 'cb-1', error: 'Invalid JSON in callback payload' });
    expect(post).not.toHaveBeenCalled();
  });
});

describe('a fenced callback body', () => {
  it('is parsed as its JSON by every reader', async () => {
    expect(parseCallbackMarker(FENCED)?.data).toEqual({ completed: true });
    expect(parseAllCallbackMarkers(FENCED)[0].payload).toBe('{ "completed": true }');
    expect(mergeCallbackBody({}, '```\n{ "completed": true }\n```')).toEqual({ ok: true, body: { completed: true } });
    expect((await settle(FENCED)).r.status).toBe('confirmed');
  });

  it('a fence inside a string value is left alone', () => {
    const body = JSON.stringify({ note: 'use ```ts\nx\n``` here' });
    expect(parseCallbackMarker(`@@CALLBACK:cb-1\n${body}\n@@END_CALLBACK`)?.data).toEqual({ note: 'use ```ts\nx\n``` here' });
  });
});
