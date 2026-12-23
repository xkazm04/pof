import { describe, expect, it } from 'vitest';
import { MODULE_FEATURE_DEFINITIONS } from '@/lib/feature-definitions';
import { SUB_MODULES, getModuleChecklist } from '@/lib/module-registry';

const text = JSON.stringify([
  SUB_MODULES.map((m) => [m.knowledgeTips, m.checklist]),
  MODULE_FEATURE_DEFINITIONS,
]);
const prompt = (module: Parameters<typeof getModuleChecklist>[0], id: string) => getModuleChecklist(module).find((i) => i.id === id)!.prompt;

/** Checked against the UE 5.8 headers. The left name exists nowhere in the engine. */
describe('registry prompts name things Unreal 5.8 has', () => {
  it.each([
    // [wrong, right]
    ['ALevelStreamingDynamic', 'ULevelStreamingDynamic'],
    ['UAssetToolsModule', 'FAssetToolsModule'],
    ['UOnlineSessionInterface', 'IOnlineSession'],
    ['Enable Async Scene', 'Tick Physics Async'],
    ['net.ListNetPackets', 'stat net'],
  ])('%s is %s', (wrong) => {
    expect(text.includes(wrong)).toBe(false);
  });

  it('gives relevancy distances in the squared unit the property takes', () => {
    const p = prompt('multiplayer', 'mp-6');
    expect(p).toContain('SetNetCullDistanceSquared');
    expect(p).toContain('SetNetUpdateFrequency');
    expect(p).not.toMatch(/enemies at 5000,/);
  });
});
