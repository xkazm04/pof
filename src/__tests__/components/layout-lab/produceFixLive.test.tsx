// @vitest-environment jsdom
/**
 * "Produce fix" in live mode starts a paid session that takes minutes. The button used to unlock at once (a
 * second click started a second session) and a refusal went to the log only. fetch is mocked: no real CLI runs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
import { ArchetypeStep } from '@/components/layout-lab/steps/ArchetypeStep';
import { ItemAnimations } from '@/components/layout-lab/steps/ItemAnimAudio';
import { LIVE_PRODUCE_KEY } from '@/components/layout-lab/labProduceMode';
import { useLabPipelineStore } from '@/components/layout-lab/labPipelineStore';
import { clearJudgeVerdictCache } from '@/components/layout-lab/hooks/useStepJudgeVerdicts';
import { LAB_THEMES } from '@/components/layout-lab/theme';
import type { StepSpec } from '@/lib/catalog/stepSpec';
import type { LabEntity } from '@/components/layout-lab/useLabCatalogData';

const t = LAB_THEMES[0];
const entity: LabEntity = { id: 'fx9', name: 'Bramble', lifecycle: 'planned', data: {} };
const spec: StepSpec = {
  archetype: 'brief', label: 'Concept Brief', view: { kind: 'prose', field: 'brief', emptyText: 'No brief yet' },
  produce: () => ({ data: { ok: true } }),
  accept: (d) => (d.ok ? { label: 'Brief', status: 'pass', tier: 'L0', detail: 'ok' } : { label: 'Brief', status: 'fail', tier: 'L0', detail: 'none', reason: 'no brief authored' }),
};

let settle: (answer: { ok: boolean; status: number; json: () => Promise<unknown> }) => void;
let sent = 0;
beforeEach(() => {
  sent = 0;
  useLabPipelineStore.setState({ byEntity: {} });
  localStorage.setItem(LIVE_PRODUCE_KEY, '1');
  clearJudgeVerdictCache();
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (!String(url).includes('/api/one-shot/step')) return Promise.resolve({ ok: true, json: async () => ({ success: true, data: [] }) });
    sent += 1;
    return new Promise((r) => { settle = r; });
  }));
});
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

const fix = () => screen.getByTestId('acceptance-produce-fix') as HTMLButtonElement;

describe.each([
  ['a generic step', () => <ArchetypeStep t={t} entity={entity} step="Concept Brief" spec={spec} catalogId="bestiary" />],
  ['an Items step', () => <ItemAnimations t={t} entity={{ ...entity, id: 'item-1' }} step="Animations" />],
])('Produce fix on %s', (_name, ui) => {
  it('stays off until the session ends, then says why it was not accepted', async () => {
    render(ui());
    fireEvent.click(fix());
    await act(async () => {});
    expect(fix().disabled).toBe(true);
    fireEvent.click(fix());
    expect(sent).toBe(1);
    await act(async () => { settle({ ok: true, status: 200, json: async () => ({ success: true, data: { outcome: 'fail', status: 'fail', reason: 'two clips missing', stepName: 'x', artifactData: {}, ueAssets: [] } }) }); });
    expect(screen.getByTestId('acceptance-fix-result').textContent).toContain('two clips missing');
    expect(fix().disabled).toBe(false);
  });

  it('shows the reason when the call itself fails, and clears it on the next try', async () => {
    render(ui());
    fireEvent.click(fix());
    await act(async () => { settle({ ok: false, status: 409, json: async () => ({ success: false, error: 'a session is already running' }) }); });
    expect(screen.getByTestId('acceptance-fix-result').textContent).toContain('a session is already running');
    fireEvent.click(fix());
    await act(async () => {});
    expect(screen.queryByTestId('acceptance-fix-result')).toBeNull();
  });
});
