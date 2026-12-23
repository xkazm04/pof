/** An unreadable setting is kept once, however often a write on top of it is refused. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rows = vi.hoisted(() => new Map<string, string>());
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('@/lib/db', () => ({
  getSetting: (k: string) => rows.get(k) ?? null,
  setSetting: (k: string, v: string) => { rows.set(k, v); },
  getDb: () => ({
    prepare: () => ({
      all: (like: string) => {
        const prefix = like.slice(0, -1).replace(/\\(.)/g, '$1');
        return [...rows].filter(([k]) => k.startsWith(prefix)).map(([key, value]) => ({ key, value })).sort((a, b) => (a.key < b.key ? 1 : -1));
      },
    }),
  }),
}));

import { listQuarantined, SettingsBlobCorruptError, updateSettingsBlob, type SettingsBlobSpec } from '@/lib/settings/settings-blob';

const spec: SettingsBlobSpec<{ n: number }> = {
  key: 'my_settings', absent: () => ({ n: 0 }), corrupt: () => ({ n: -1 }), hydrate: (v) => v as { n: number },
};
const refuse = () => {
  try { updateSettingsBlob(spec, (v) => v); } catch (e) { return (e as SettingsBlobCorruptError).quarantineKey; }
  throw new Error('the write was not refused');
};

beforeEach(() => { rows.clear(); vi.useFakeTimers({ now: new Date('2026-12-23T01:00:00Z') }); return () => { vi.useRealTimers(); }; });

describe('settings blob: the kept copy', () => {
  it('three refused writes on the same bytes keep one copy, and name it each time', () => {
    rows.set(spec.key, '{"n":');
    const names = [0, 1, 2].map(() => { vi.advanceTimersByTime(1000); return refuse(); });
    expect(listQuarantined(spec.key)).toHaveLength(1);
    expect(new Set(names).size).toBe(1);
    expect(rows.get(names[0]!)).toBe('{"n":');
  });

  it('other bytes are kept beside the first', () => {
    rows.set(spec.key, '{"n":');
    refuse();
    rows.set(spec.key, '{"n":7');
    expect(rows.get(refuse()!)).toBe('{"n":7');
    expect(listQuarantined(spec.key).map((q) => q.value).sort()).toEqual(['{"n":', '{"n":7']);
  });
});
