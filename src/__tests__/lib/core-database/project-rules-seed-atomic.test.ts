/**
 * The first seeding of the canon writes ~66 rules one by one and only then records its marker.
 * It ran outside a transaction, so a failure on rule 3 left a table of 2 rules with no marker, and
 * the next read took that for a table the owner had curated: it adopted the 2 rules for good.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const fault = vi.hoisted(() => ({ failOnCall: 0, calls: 0 }));
vi.mock('@/lib/catalog/canon/canonSync', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/catalog/canon/canonSync')>();
  return {
    ...real,
    canonTextHash: (rule: Parameters<typeof real.canonTextHash>[0]) => {
      fault.calls += 1;
      if (fault.calls === fault.failOnCall) throw new Error('disk I/O error');
      return real.canonTextHash(rule);
    },
  };
});

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-rules-seed-'));
process.env.POF_DB_PATH = path.join(DIR, 'pof.db');
const { getDb } = await import('@/lib/db');
const { listRules } = await import('@/lib/project-rules-db');
const { CANON_SEED } = await import('@/lib/catalog/canon/canon-seed');

afterAll(() => {
  getDb().close();
  fs.rmSync(DIR, { recursive: true, force: true });
});

describe('the first canon seeding', () => {
  it('leaves nothing behind when it fails, so the next read seeds every rule', () => {
    fault.failOnCall = 3;
    expect(() => listRules()).toThrow('disk I/O error');

    const rules = listRules();
    const ids = new Set(rules.map((r) => r.id));
    expect(CANON_SEED.filter((r) => !ids.has(r.id)).map((r) => r.id)).toEqual([]);
  });
});
