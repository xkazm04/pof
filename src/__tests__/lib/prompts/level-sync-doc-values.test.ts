/** The sync check compares the code with the design, so the prompt must hold the design values it asks about. */
import { describe, it, expect } from 'vitest';
import { buildSyncCheckPrompt } from '@/lib/prompts/level-design';
import { GOLDEN_LEVEL_DOC } from './builder-fixtures';

describe('buildSyncCheckPrompt', () => {
  it('names each room by the id the report must use, with its spawns and pacing', () => {
    const p = buildSyncCheckPrompt(GOLDEN_LEVEL_DOC, { projectName: 'PoF', projectPath: 'C:\\proj\\PoF', ueVersion: '5.8.0' });
    const withSpawns = GOLDEN_LEVEL_DOC.rooms.find((r) => r.spawnEntries.length > 0)!;
    for (const r of GOLDEN_LEVEL_DOC.rooms) {
      expect(p).toContain(`\`${r.id}\``);
      expect(p).toContain(`pacing ${r.pacing}`);
    }
    for (const s of withSpawns.spawnEntries) expect(p).toContain(`${s.enemyClass} x${s.count}, wave ${s.wave}, delay ${s.spawnDelay}s`);
  });
});
