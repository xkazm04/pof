import { describe, expect, it } from 'vitest';
import { InboxItemSchema, VoiceClickSchema } from '../src/index.ts';

describe('the payload of a voice click', () => {
  const payload = { event: 'asked', store: 'gtai', character: 'dent', applied: 'You asked for voices for Dent', note: 'gravel' };

  it('is strict', () => {
    expect(VoiceClickSchema.safeParse(payload).success).toBe(true);
    expect(VoiceClickSchema.safeParse({ ...payload, extra: 1 }).success).toBe(false);
    expect(VoiceClickSchema.safeParse({ ...payload, event: 'sung' }).success).toBe(false);
  });

  it('travels in an inbox item of kind voice', () => {
    const item = { id: 'i1', gameId: 'rtai', createdAt: '2026-12-24T10:00:00.000Z', kind: 'voice', payload, state: 'pending', expiresAt: '2026-12-31T10:00:00.000Z' };
    expect(InboxItemSchema.safeParse(item).success).toBe(true);
  });
});
