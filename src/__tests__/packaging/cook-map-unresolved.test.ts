import { describe, it, expect } from 'vitest';
import { checkConfigSanity } from '@/lib/packaging/preflight';
import { resolveCookMaps } from '@/lib/packaging/preflight-runner';

const GAME = '[/Script/EngineSettings.GeneralProjectSettings]\nProjectID=AB';
const ENGINE = '[/Script/EngineSettings.GameMapsSettings]\nGameDefaultMap=/Game/A\nGlobalDefaultGameMode=/Game/M';

describe('a cook map that is not a /Game path', () => {
  it('is named instead of being left out of the count', async () => {
    const cookMaps = { ...(await resolveCookMaps('C:/nowhere', ENGINE, ['/Game/A', 'Arena'])), missing: [] };
    const r = checkConfigSanity({ defaultGameIni: GAME, defaultEngineIni: ENGINE, cookMaps });
    expect(r.status).toBe('warn');
    expect(r.issues.join('\n')).toContain('Arena');
  });
});
