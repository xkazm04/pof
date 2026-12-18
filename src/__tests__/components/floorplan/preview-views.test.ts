/**
 * The dev-only preview views (`floorplan/dev/previewViews.ts`, `?views=preview`): each one must be a view the write
 * door would accept (`StatusViewSchema`, a valid target), follow the guide's room rules (an area room draws a visual
 * block at rest, `asks` only in a hall), link asks to real decisions, and lay over a live snapshot without dropping
 * the live targets it does not write.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_DIMENSIONS, StatusViewSchema, ViewTargetSchema, type StatusView } from '@pof-std/contracts';
import { PREVIEW_VIEWS, withPreviewViews } from '@/components/layout-lab/game/floorplan/dev/previewViews';
import { restBlockOf } from '@/components/layout-lab/game/floorplan/planModel';
import { snapshot } from './fixture';

const AREAS = DEFAULT_DIMENSIONS.areas.map((a) => a.id);
const DECISIONS = new Set(DEFAULT_DIMENSIONS.dimensions.map((d) => d.id));

describe('PREVIEW_VIEWS', () => {
  it.each(Object.entries(PREVIEW_VIEWS))('%s passes StatusViewSchema and is a valid target', (target, v) => {
    const r = StatusViewSchema.safeParse(v);
    expect(r.success ? [] : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)).toEqual([]);
    expect(ViewTargetSchema.safeParse(target).success).toBe(true);
  });

  it('writes a room and a hall for every one of the eight areas, each room drawing a block at rest', () => {
    for (const a of AREAS) {
      const v = PREVIEW_VIEWS[a];
      expect(v?.room?.length, a).toBeGreaterThan(0);
      expect(v?.hall?.length, a).toBeGreaterThan(0);
      expect(restBlockOf(v.room), `${a} draws nothing at rest`).toBeDefined();
    }
  });

  it('puts asks only in halls, each linked to a decision of the set when it names one', () => {
    for (const [target, v] of Object.entries(PREVIEW_VIEWS)) {
      expect((v.room ?? []).some((b) => b.type === 'asks'), `${target} room has asks`).toBe(false);
      for (const b of v.hall ?? []) {
        if (b.type !== 'asks') continue;
        for (const ask of b.items) if (ask.dimension) expect(DECISIONS.has(ask.dimension), `${target}: ${ask.dimension}`).toBe(true);
      }
    }
  });

  it("keeps the progress's parts in step with its whole", () => {
    const p = PREVIEW_VIEWS.vision.room?.[0];
    if (p?.type !== 'progress' || !p.parts) throw new Error('vision room is not a progress with parts');
    const sum = (k: 'built' | 'estimate') => p.parts!.reduce((s, x) => s + x[k], 0);
    expect(sum('built')).toBe(p.built);
    expect(p.parts.reduce((s, x) => s + (x.designed ?? x.built), 0)).toBe(p.designed);
    expect(sum('estimate')).toBe(p.estimate);
  });
});

describe('withPreviewViews', () => {
  const live: StatusView = { hall: [{ type: 'text', text: 'live only' }], by: 'Claude Code', updatedAt: '2026-12-18T10:00:00.000Z' };

  it('lays the preview over the live views and keeps the live targets it does not write', () => {
    const snap = snapshot({ views: { 'play.camera': live, tech: live } });
    const out = withPreviewViews(snap);
    expect(out.views['play.camera']).toBe(live);
    expect(out.views.tech).toBe(PREVIEW_VIEWS.tech);
    expect(Object.keys(out.views).sort()).toEqual([...new Set(['play.camera', 'tech', ...Object.keys(PREVIEW_VIEWS)])].sort());
    expect(snap.views).toEqual({ 'play.camera': live, tech: live });
    expect({ ...out, views: snap.views }).toEqual(snap);
  });
});
