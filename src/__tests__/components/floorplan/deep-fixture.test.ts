import { describe, expect, it } from 'vitest';
import { parseStatusSnapshot } from '@pof-std/contracts';
import { deepSnapshot } from '@/components/layout-lab/game/floorplan/dev/deepFixture';

describe('deepSnapshot (dev projection)', () => {
  const snap = deepSnapshot();

  it('passes the status-snapshot/4 contract', () => {
    const r = parseStatusSnapshot(snap);
    const issues = r.ok ? '' : r.issues.map((i) => `${i.path}: ${i.message}`).join('\n');
    expect(r.ok, issues).toBe(true);
  });

  it('carries the 23 open problems, ranked, with the rank-1 one dominant', () => {
    expect(snap.blockers.length).toBe(23);
    expect(snap.blockers.map((b) => b.rank)).toEqual(snap.blockers.map((_, i) => i + 1));
    expect(snap.dominant?.kind === 'blocker' && snap.dominant.blocker).toBe(snap.blockers[0].id);
  });

  it('has a view for every area, the cast sheet, and eight milestones', () => {
    for (const a of snap.areas) expect(snap.views[a.id], a.id).toBeDefined();
    expect(snap.views['story.cast']?.hall?.[0]?.type).toBe('cards');
    expect(snap.meta.milestones?.length).toBe(8);
  });

  it('keeps the 65 real decisions in display order and a capped, newest-first history', () => {
    expect(Object.keys(snap.dimensions).length).toBe(65);
    expect(Object.keys(snap.dimensions)[0]).toBe('vision.pitch');
    expect(snap.history.length).toBe(240);
    const ids = snap.history.map((h) => h.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort((a, b) => b - a)).toEqual(ids);
    expect(snap.history.every((h) => h.at <= snap.asOf)).toBe(true);
  });

  it('is deterministic', () => {
    expect(JSON.stringify(deepSnapshot())).toBe(JSON.stringify(snap));
  });
});
