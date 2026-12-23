/** The spend page names every kind of run; an unnamed one shows its internal id to the operator. */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { TASK_TYPE_LABELS } from '@/lib/cli-spend/preflight';

/** Every task type the app attributes a run to, read from the call sites. */
function attributedTaskTypes(dir: string, out = new Set<string>()): Set<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '__tests__') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) attributedTaskTypes(p, out);
    else if (/\.tsx?$/.test(e.name)) for (const m of fs.readFileSync(p, 'utf8').matchAll(/\btaskType: '([a-z-]+)'/g)) out.add(m[1]);
  }
  return out;
}

describe('spend labels', () => {
  it('has a plain name for every task type a run is booked under', () => {
    const used = attributedTaskTypes(path.join(process.cwd(), 'src'));
    expect(used.size).toBeGreaterThan(5);
    expect([...used].filter((t) => !TASK_TYPE_LABELS[t]).sort()).toEqual([]);
  });
});
