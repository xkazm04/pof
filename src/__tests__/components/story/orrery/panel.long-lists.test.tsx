/** Long lists in the inspector: every row can be reached, and what the document declares is never dropped in silence. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { AuditBody } from '@/components/story/orrery/panel/AuditBody';
import { OverviewBody } from '@/components/story/orrery/panel/OverviewBody';
import { Connections } from '@/components/story/orrery/panel/Connections';
import { buildOrreryModel } from '@/lib/story/orrery';
import { honestyGraph, honestyModel, ix } from '@/__tests__/components/story/orrery/panelFixture';

afterEach(cleanup);

const more = (c: HTMLElement) => [...c.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Show '));

describe('declared endings', () => {
  it('an ending whose node is missing is listed as missing, so the rows add up to the count', () => {
    const g = honestyGraph();
    const model = buildOrreryModel({ ...g, endings: [...g.endings, { node: 'e.gone', label: 'The lost ending' }] }, 'gone');
    const { container } = render(<OverviewBody model={model} onSelect={vi.fn()} />);
    expect(container.textContent).toContain('2 declared');
    const rows = [...container.querySelectorAll('[aria-label="Declared endings"] [data-role=orrery-rel]')].map((r) => r.textContent);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toContain('The lost ending');
    expect(rows[1]).toContain('no node e.gone in this story');
  });
});

describe('long lists in the inspector', () => {
  it('the audit shows its later findings on request', () => {
    const base = honestyModel();
    const items = Array.from({ length: 75 }, (_, k) => ({ i: ix(base, 'l.half'), text: `finding ${k + 1}` }));
    const model = { ...base, audit: [{ id: 'g', title: 'Group', why: 'why', severity: 'warn' as const, items }] };
    const { container } = render(<AuditBody model={model} onActivate={vi.fn()} />);
    const rows = () => container.querySelectorAll('[data-role=orrery-audit-item]').length;
    expect(rows()).toBe(60);
    expect(more(container)?.textContent).toBe('Show 15 more');
    fireEvent.click(more(container)!);
    expect(rows()).toBe(75);
    expect(more(container)).toBeUndefined();
  });

  it('a busy node shows all its connections on request, and the next node starts short again', () => {
    const g = honestyGraph();
    const edges = Array.from({ length: 25 }, (_, k) => ({ id: `m${k}`, from: 'l.zero', to: 'l.none', kind: 'then' as const }));
    const model = buildOrreryModel({ ...g, edges: [...g.edges, ...edges] }, 'busy');
    const { container, rerender } = render(<Connections model={model} i={ix(model, 'l.zero')} onSelect={vi.fn()} />);
    const rows = () => container.querySelectorAll('[data-role=orrery-rel]').length;
    expect(rows()).toBe(18);
    fireEvent.click(more(container)!);
    expect(rows()).toBe(26);
    rerender(<Connections model={model} i={ix(model, 'l.none')} onSelect={vi.fn()} />);
    expect(rows()).toBe(18);
  });
});
