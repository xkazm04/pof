/** What the project store still does on setup and on a flip, now that no module store holds checklist progress. */
import { existsSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PROJECT_FLIP_STEPS } from '@/services/projectTransition';
import { useProjectStore } from '@/stores/projectStore';

interface Sent { url: string; body: Record<string, unknown> }
let sent: Sent[] = [];

function reply(data: unknown) {
  const body = { success: true, data };
  return { ok: true, status: 200, json: () => Promise.resolve(body), text: () => Promise.resolve(JSON.stringify(body)) };
}

beforeEach(() => {
  sent = [];
  globalThis.fetch = vi.fn((url: string, init?: { body?: string }) => {
    sent.push({ url, body: init?.body ? JSON.parse(init.body) : {} });
    return Promise.resolve(reply({ id: 'x', projects: [] }));
  }) as unknown as typeof fetch;
  useProjectStore.setState({ projectName: 'P', projectPath: 'C:/UE/P', isNewProject: false, isSetupComplete: false, recentProjects: [] });
});

describe('the project store without the module store', () => {
  it('saves a finished setup to the recent list, and sends no checklist: it holds none', async () => {
    await useProjectStore.getState().completeSetup();
    const saves = sent.filter((s) => s.body.action === 'save');
    expect(saves).toHaveLength(1);
    expect(saves[0].body).toMatchObject({ projectName: 'P', projectPath: 'C:/UE/P' });
    expect(saves[0].body).not.toHaveProperty('checklistProgress');
  });

  it('runs only teardown steps that do something', () => {
    expect(PROJECT_FLIP_STEPS).toEqual(['clear-cli-sessions', 'cancel-open-session-log', 'clear-activity-feed']);
    expect(existsSync('src/services/ProjectModuleBridge.ts')).toBe(false);
  });

  it('still cancels the outgoing session log when the project is closed', () => {
    useProjectStore.setState({ isSetupComplete: true });
    useProjectStore.getState().resetProject('delete');
    expect(sent.filter((s) => s.url === '/api/session-log').map((s) => s.body)).toEqual([{ action: 'cancel-open', projectPath: 'C:/UE/P' }]);
    expect(useProjectStore.getState().projectPath).toBe('');
  });

  it('still loads a state that an earlier version stored', async () => {
    localStorage.setItem('pof-project', JSON.stringify({ state: { projectName: 'Old', projectPath: 'C:/UE/Old', ueVersion: '5.7.3', isSetupComplete: true, isNewProject: false, setupStep: 2, dynamicContext: null, scannedPath: '' }, version: 0 }));
    await useProjectStore.persist.rehydrate();
    expect(useProjectStore.getState()).toMatchObject({ projectName: 'Old', projectPath: 'C:/UE/Old', isSetupComplete: true });
  });
});
