/** The control beside a claim opens the file, says in plain words when it can not, and gives the keyboard back. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import DeskDialog from '@/components/floor/l2/DeskDialog';
import { indentJson } from '@/components/floor/l2/proof/pretty';
import { ProofButton } from '@/components/floor/l2/proof/ProofButton';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import type { OpenFile } from '@/lib/floor/model/shared';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function Desk({ open }: { open: OpenFile | undefined }) {
  const [dialog, setDialog] = useState<{ title: string; body: ReactNode } | null>(null);
  const ctx = { gameId: 'g', dialog: (title: string, body: ReactNode) => setDialog({ title, body }) } as unknown as DeskContext;
  return (
    <section data-testid="floor-l2" tabIndex={-1}>
      <ProofButton ctx={ctx} open={open} />
      {dialog ? <DeskDialog title={dialog.title} onClose={() => setDialog(null)}>{dialog.body}</DeskDialog> : null}
    </section>
  );
}

const LOG: OpenFile = { kind: 'text', path: 'logs/run.json', name: 'run.json', home: 'game' };
const answer = (body: string, meta: object) => new Response(body, { headers: { 'X-Poof-File': encodeURIComponent(JSON.stringify({ name: 'run.json', home: 'game', size: body.length, modified: '2026-12-20T10:00:00Z', ...meta })) } });
const press = () => { const b = screen.getByRole('button', { name: 'Open the proof: logs/run.json' }); b.focus(); fireEvent.click(b); return b; };

describe('open the proof', () => {
  it('draws nothing without a file', () => {
    render(<Desk open={undefined} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('shows the text with its file, folder and date, and closing returns to the control', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer('{"passed":true,"id":12345678901234567890}', {})));
    render(<Desk open={LOG} />);
    const button = press();
    const region = await screen.findByRole('region', { name: 'The text of run.json' });
    expect(region.textContent).toContain('"id": 12345678901234567890');
    expect(document.body.textContent).toContain('In the game\u2019s folder');
    expect(document.body.textContent).toContain('20 Dec 2026');
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(button);
  });
  it('says what is left out of a long file, between its two ends', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer('start\nend\n', { size: 3_000_010, cut: { at: 6, omitted: 3_000_000 } })));
    render(<Desk open={LOG} />);
    press();
    const region = await screen.findByRole('region', { name: 'The text of run.json' });
    expect(region.textContent).toBe('start\n\u2026 3.0 MB left out of the middle \u2026end\n');
  });
  it('says a refusal in the server\u2019s words', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: false, error: 'The file is no longer there: logs/run.json' }), { status: 404 })));
    render(<Desk open={LOG} />);
    press();
    expect((await screen.findByRole('alert')).textContent).toBe('The file is no longer there: logs/run.json');
  });
});

describe('indented JSON', () => {
  it('changes only the space between the parts', () => {
    expect(indentJson('{"a":[1.50,{}],"b":"x, {y}","c":[]}')).toBe('{\n  "a": [\n    1.50,\n    {}\n  ],\n  "b": "x, {y}",\n  "c": []\n}');
    expect(indentJson('not json {')).toBe('not json {');
  });
});
