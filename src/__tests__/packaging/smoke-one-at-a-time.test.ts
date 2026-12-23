/** A smoke test ends every process under the build's folder, so two at once condemn a good build. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/packaging/smoke-test', async (orig) => ({ ...(await orig<object>()), runSmokeTest: vi.fn() }));
vi.mock('@/lib/packaging/build-history-store', () => ({ getBuild: vi.fn(), attachSmokeResultToBuild: vi.fn(() => ({ build: { id: 1, status: 'success' } })) }));

import { POST } from '@/app/api/packaging/smoke-test/route';
import { runSmokeTest, type SmokeTestResult } from '@/lib/packaging/smoke-test';
import { getBuild, attachSmokeResultToBuild, type BuildRecord } from '@/lib/packaging/build-history-store';
import { runCookJob, __resetCookJobsForTests } from '@/lib/packaging/cook-jobs';

const smoke = (buildId: number) => POST(new Request('http://localhost/api/packaging/smoke-test', { method: 'POST', body: JSON.stringify({ buildId }) }));
const PASS = { status: 'pass', gameAlive: true, observedMs: 1, gameImage: 'PoF.exe' } as SmokeTestResult;

beforeEach(() => {
  __resetCookJobsForTests();
  vi.mocked(attachSmokeResultToBuild).mockClear();
  vi.mocked(getBuild).mockImplementation((id) => ({
    id, projectId: 'c:/pof', platform: 'Win64', config: 'Shipping', status: 'success',
    outputPath: id === 3 ? 'D:/other/PoF.exe' : id === 2 ? 'c:\\OUT\\PoF.exe' : 'C:/out/PoF.exe',
  }) as BuildRecord);
});

describe('smoke tests of one staged folder', () => {
  it('refuses a second one while the first runs, whichever build row names the folder', async () => {
    let end!: (r: SmokeTestResult) => void;
    vi.mocked(runSmokeTest).mockReset().mockImplementationOnce(() => new Promise((r) => { end = r; })).mockResolvedValue(PASS);
    const first = smoke(1);
    await vi.waitFor(() => expect(runSmokeTest).toHaveBeenCalledTimes(1));
    expect((await smoke(1)).status).toBe(409);
    expect((await smoke(2)).status).toBe(409);
    expect((await smoke(3)).status).toBe(200);
    end(PASS);
    expect((await first).status).toBe(200);
    expect((await smoke(1)).status).toBe(200);
  });

  it('frees the folder when a run throws', async () => {
    vi.mocked(runSmokeTest).mockReset().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(PASS);
    expect((await smoke(1)).status).toBe(500);
    expect((await smoke(1)).status).toBe(200);
  });

  it('refuses while a cook of the same project is rewriting the folder', async () => {
    vi.mocked(runSmokeTest).mockReset().mockResolvedValue(PASS);
    runCookJob({ projectPath: 'C:\\PoF', profileId: 'p', kind: 'nightly' }, (_e, signal) => new Promise((r) => signal.addEventListener('abort', () => r('x'))));
    expect((await smoke(1)).status).toBe(409);
    expect(runSmokeTest).not.toHaveBeenCalled();
  });
});
