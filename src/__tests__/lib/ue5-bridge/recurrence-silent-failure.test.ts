/** A failed build with no readable error (time limit, crash, never started) proves nothing about its lane. */
import { describe, it, expect } from 'vitest';
import { deriveRecurringErrors, type RecurrenceBuild } from '@/lib/ue5-bridge/build-error-recurrence';

const mk = (buildId: string, createdAt: string, o: Partial<RecurrenceBuild>): RecurrenceBuild => ({
  buildId, createdAt, targetName: 'Did', targetType: 'Editor', configuration: 'Development', platform: 'Win64',
  status: 'success', errorCount: 0, diagnosticsJson: null, ...o,
});
const broken = mk('b1', '2026-12-01T10:00:00Z', {
  status: 'failed', errorCount: 1,
  diagnosticsJson: JSON.stringify([{ severity: 'error', file: 'A.cpp', code: 'C2065', message: "'UFoo': undeclared identifier" }]),
});

describe('deriveRecurringErrors after a silent failure', () => {
  it('keeps the error failing', () => {
    const [e] = deriveRecurringErrors([broken, mk('b2', '2026-12-01T11:00:00Z', { status: 'failed' })]);
    expect(e).toMatchObject({ stillFailing: true, wasResolved: false });
  });

  it('a clean success still resolves it', () => {
    const [e] = deriveRecurringErrors([broken, mk('b2', '2026-12-01T11:00:00Z', {})]);
    expect(e).toMatchObject({ stillFailing: false, wasResolved: true });
  });
});
