/** One half-written line (a dispatcher that died mid-write) must not hide every other delegated task. */
import { describe, it, expect, vi } from 'vitest';
import { parseLedger, summarizeLedger, type LedgerEntry } from '@/lib/codex-exec/ledger';

const entry = (id: string): LedgerEntry => ({
  id, at: '2026-12-01T00:00:00.000Z', tier: 'bulk', taskClass: 'test', model: 'm', effort: 'low',
  verdict: 'accepted', rounds: 1, secs: 5, outputTokens: 10, notes: '',
});

describe('parseLedger', () => {
  it('reads the good lines around a torn one and says how many it skipped', () => {
    const warn = vi.spyOn(console, 'error').mockImplementation(() => {});
    const jsonl = [JSON.stringify(entry('a')), JSON.stringify(entry('b')).slice(0, 40), 'null', JSON.stringify(entry('c'))].join('\n');
    const read = parseLedger(jsonl);
    expect(read.map((e) => e.id)).toEqual(['a', 'c']);
    expect(summarizeLedger(read)[0].n).toBe(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('2 unreadable'));
    warn.mockClear();
    parseLedger(JSON.stringify(entry('a')) + '\n');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
