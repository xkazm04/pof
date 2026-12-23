/** The reason under an entity's verdict is that entity's own, not the first one the step recorded. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { EvidenceModal } from '@/components/status/EvidenceModal';
import { buildSwimlane, type StepMeta } from '@/lib/status/statusModel';
import type { ArtifactVerdictRow } from '@/lib/pipeline-artifacts-db';
import type { StatusVerdictRead } from '@/components/status/statusVerdictSource';

vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock', variable: 'font-var-mock' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const STEP: StepMeta = { label: 'Stats', engine: 'Claude' };
const row = (entityId: string, reason?: string): ArtifactVerdictRow => ({ catalogId: 'cat', entityId, step: 'Stats', status: 'deferred', tier: 'L3', contentHash: entityId, ...(reason ? { reason } : {}) });
const ROWS = [row('a', 'editor was closed'), row('b', 'test not found'), row('c')];
const VERDICTS: StatusVerdictRead = { ok: true, all: [], byCatalog: new Map() };

describe('EvidenceModal, reason of the selected entity', () => {
  it('follows the selection, and says nothing for an entity that recorded none', () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true, data: [] }) })));
    render(<EvidenceModal catalogId="cat" step={STEP} cell={buildSwimlane('cat', 'cat', [STEP], ROWS).cells[0]} rows={ROWS} verdicts={VERDICTS} onClose={vi.fn()} />);
    const said = (id: string) => { fireEvent.click(screen.getByTestId(`ledger-select-${id}`)); return screen.getByTestId('evidence-verdict').textContent ?? ''; };
    expect(said('b')).toContain('test not found');
    expect(said('b')).not.toContain('editor was closed');
    expect(said('c')).not.toContain('editor was closed');
    expect(said('a')).toContain('editor was closed');
  });
});
