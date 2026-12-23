import { describe, it, expect, vi } from 'vitest';
import { generateUATCommand, uatCommandError } from '@/lib/packaging/uat-command-generator';
import { cookExecutor, type CookEvent } from '@/lib/packaging/cook-executor';
import type { BuildProfile } from '@/lib/packaging/build-profiles';

const profile = (over: Partial<BuildProfile> = {}, maps: string[] = [], customFlags: string[] = []): BuildProfile => ({
  id: 'p', name: 'p', platform: 'Win64', config: 'Shipping', isDefault: false,
  cookSettings: {
    mapsToInclude: maps, pluginsToDisable: [], usePak: true, compressPak: false, encryptPak: false,
    useIoStore: false, iterativeCooking: false, cookOnTheFly: false, textureStreamingBudgetMB: 0, compressTextures: false,
  },
  platformSettings: { architecture: 'x64', customFlags },
  outputDir: '', stage: true, archive: false, archiveDir: '', runAfterPackage: false,
  createdAt: '2026-05-19T00:00:00.000Z', updatedAt: '2026-05-19T00:00:00.000Z', ...over,
});
const PATH = 'C:\\Games\\R&D (new)\\PoF';

const BAD: Array<[string, BuildProfile, string, string, string]> = [
  ['a project name that closes the quote', profile(), PATH, 'x" & calc & "', '5.8'],
  ['a project name that leaves the folder', profile(), PATH, '..\\..\\Other\\Game', '5.8'],
  ['a project path that closes the quote', profile(), 'C:\\P" & calc & "', 'PoF', '5.8'],
  ['an engine version that is a path', profile(), PATH, 'PoF', '5\\..\\..\\evil.8'],
  ['a map list with a command in it', profile({}, ['/Game/A&calc']), PATH, 'PoF', '5.8'],
  ['a custom flag with a pipe', profile({}, [], ['-foo | calc']), PATH, 'PoF', '5.8'],
  ['a custom flag that opens a quote', profile({}, [], ['-foo="bar']), PATH, 'PoF', '5.8'],
  ['a custom flag that expands a variable', profile({}, [], ['-foo=%COMSPEC%']), PATH, 'PoF', '5.8'],
  ['an output folder that closes the quote', profile({ outputDir: 'D:\\out" & calc & "' }), PATH, 'PoF', '5.8'],
  ['a line break in the archive folder', profile({ archive: true, archiveDir: 'D:\\a\ncalc' }), PATH, 'PoF', '5.8'],
];

describe('the cook command never carries a second command', () => {
  it.each(BAD)('refuses %s', async (_name, p, projectPath, projectName, ueVersion) => {
    expect(uatCommandError(p, projectPath, projectName, ueVersion)).toEqual(expect.any(String));
    const spawnFn = vi.fn();
    const events: CookEvent[] = [];
    for await (const ev of cookExecutor({ profile: p, projectPath, projectName, ueVersion, spawnFn })) events.push(ev);
    expect(spawnFn).not.toHaveBeenCalled();
    expect(events.at(-1)).toMatchObject({ type: 'error', status: 'failed' });
  });

  it('accepts a real folder with & and brackets, a patch version and a quoted flag', () => {
    const p = profile({ outputDir: 'D:\\R&D out' }, ['/Game/Maps/A', '/Game/Maps/B'], ['-manifests', '-dir="C:\\a & b"']);
    expect(uatCommandError(p, PATH, 'PoF', '5.7.3')).toBeNull();
    expect(generateUATCommand(p, PATH, 'PoF', '5.7.3')).toContain('-map=/Game/Maps/A+/Game/Maps/B');
  });
});
