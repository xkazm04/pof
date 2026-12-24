/** The one-time clean-up of old test leftovers, on fixture temp dirs: what it lists, what it removes and what it never does. */
import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { runLeftovers, surveyTemp } from '../../../scripts/storage/leftovers.mjs';
import { makeTempDir } from './temp-dirs';

const LATER = () => Date.now() + 25 * 3600_000;
/** Ours: a test's own name. Not ours, or in use: everything else. */
const OURS = ['pof-voice-Ab12cd', 'floor-media-zZ9900', 'poof clone q1W2e3', 'pof-test-registered-games-123-4567', 'pof-test-x-9.db', 'pof-test-x-9.db-wal'];
const NOT_OURS = ['claude', 'pof', 'pof-judge', 'poof-council-slots', 'poof-phase3-shots', 'pof-voice-Ab12cd-mine', 'refs-Ab12cd', 'floor-real-Ab12cd', 'tmpAb12cd', 'pof-run-4242', 'pof.db'];

function fixture(): string {
  const root = makeTempDir('pof-leftovers-');
  for (const name of [...OURS, ...NOT_OURS]) {
    if (name.includes('.db')) fs.writeFileSync(path.join(root, name), 'x');
    else { fs.mkdirSync(path.join(root, name)); fs.writeFileSync(path.join(root, name, 'f'), 'x'); }
  }
  fs.mkdirSync(path.join(root, 'pof-vitest'));
  fs.writeFileSync(path.join(root, 'pof-vitest', 'pof-test-1.db'), 'x');
  return root;
}
const left = (root: string) => fs.readdirSync(root).sort();

describe('temp leftovers', () => {
  it('lists without removing, and removes nothing young', () => {
    const root = fixture();
    const before = left(root);
    const lines: string[] = [];
    expect(runLeftovers({ root, out: (l: string) => lines.push(l), now: LATER() })).toBe(0);
    expect(lines.join('\n')).toMatch(/7 matched .*7 older than 24 h/);
    runLeftovers({ root, apply: true, out: () => {} });
    expect(left(root)).toEqual(before);
  });

  it('with apply removes only the names tests give, and keeps a pinned folder', () => {
    const root = fixture();
    fs.writeFileSync(path.join(root, 'floor-media-zZ9900', '.keep'), '');
    expect(runLeftovers({ root, apply: true, out: () => {}, now: LATER() })).toBe(0);
    expect(left(root)).toEqual([...NOT_OURS, 'floor-media-zZ9900', 'pof-vitest'].sort());
    expect(left(path.join(root, 'pof-vitest'))).toEqual([]);
  });

  it('removes a junction as a link, never what it points at', () => {
    const root = makeTempDir('pof-leftovers-');
    const outside = makeTempDir('pof-leftovers-outside-');
    fs.writeFileSync(path.join(outside, 'precious.txt'), 'keep');
    fs.mkdirSync(path.join(root, 'pof-copies-Ab12cd'));
    fs.symlinkSync(outside, path.join(root, 'pof-copies-Ab12cd', 'link'), 'junction');
    fs.symlinkSync(outside, path.join(root, 'pof-copies-Zz12cd'), 'junction');
    expect(surveyTemp(root, { now: LATER() }).groups.flatMap((g: { entries: unknown[] }) => g.entries)).toHaveLength(1);
    runLeftovers({ root, apply: true, out: () => {}, now: LATER() });
    expect(left(root)).toEqual(['pof-copies-Zz12cd']);
    expect(fs.readFileSync(path.join(outside, 'precious.txt'), 'utf8')).toBe('keep');
  });
});
