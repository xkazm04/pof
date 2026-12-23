import { describe, it, expect } from 'vitest';
import { readJsonObject, readJsonObjectOrNull } from '@/lib/api-utils';

function req(raw: string): Request {
  return new Request('http://localhost/x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw });
}

describe('readJsonObjectOrNull', () => {
  it('returns the parsed object', async () => {
    expect(await readJsonObjectOrNull(req('{"a":1}'))).toEqual({ a: 1 });
    expect(await readJsonObjectOrNull(req('{}'))).toEqual({}); // empty is an object, not a missing body
  });

  it.each(['null', '[]', '"s"', '7', 'true', '{"a":', ''])('answers null for %j', async (raw) => {
    expect(await readJsonObjectOrNull(req(raw))).toBeNull();
  });
});

describe('readJsonObject', () => {
  it('returns the parsed object', async () => {
    const r = await readJsonObject(req('{"a":1}'));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data).toEqual({ a: 1 });
  });

  it.each(['null', '[]', '"s"', '7', 'true'])('refuses non-object JSON %s with a 400 envelope', async (raw) => {
    const r = await readJsonObject(req(raw));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.status).toBe(400);
      const body = await r.error.json();
      expect(body.success).toBe(false);
      expect(body.error).toBe('Body must be a JSON object');
    }
  });

  it('refuses malformed JSON with a 400 envelope', async () => {
    const r = await readJsonObject(req('{"a":'));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.status).toBe(400);
      expect((await r.error.json()).error).toBe('Invalid JSON body');
    }
  });
});
