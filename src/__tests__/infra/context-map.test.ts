/** Every source file is in a context of `context-map.json`: the scans, the registry map and `npm run brief` see only what is on it. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { filesOf, gapsOf, withFiles } from '../../../scripts/context-map.mjs';

const context = (name: string, ...file_paths: string[]) => ({ name, file_paths });
const map = { stats: { files: 5 }, contexts: [context('plan', 'src/plan/a.ts', 'src/plan/c.ts', 'src/one.ts'), context('hall', 'src/hall/a.ts', 'src/two.ts')] };

describe('the context map', () => {
  it('lists every source file, and none that is gone; fix it with `npm run map -- --fill`', () => {
    const real = JSON.parse(readFileSync('context-map.json', 'utf8')), { missing, gone } = gapsOf(real, filesOf(), existsSync);
    expect({ missing: missing.map((m) => m.file), gone }).toEqual({ missing: [], gone: [] });
    const listed = real.contexts.flatMap((c: { file_paths: string[] }) => c.file_paths);
    expect(new Set(listed).size).toBe(listed.length);
    expect(real.stats.files).toBe(listed.length);
  });

  it('places a new file by itself only where one context clearly owns the folder', () => {
    const files = [...map.contexts.flatMap((c) => c.file_paths), 'src/plan/b.ts', 'src/newPart/x.ts', 'src/plan/b.test.ts', 'src/plan/notes.md'];
    expect(gapsOf(map, files).missing).toEqual([{ file: 'src/plan/b.ts', near: 'plan', to: 'plan' }, { file: 'src/newPart/x.ts', near: 'plan' }]);
  });

  it('accepts the tracked regression suites in their owning directories', () => {
    const suites = [
      'src/__tests__/components/floor/hall/draftConfirmation.test.tsx',
      'src/__tests__/components/floor/rooms/recordSearch.test.tsx',
      'src/__tests__/components/floor/rooms/roomReads.test.tsx',
      'src/__tests__/components/floor/rooms/stripLocate.test.tsx',
      'src/__tests__/components/voice/voiceApprovalPlayback.test.tsx',
      'src/__tests__/games/runners/liveBoard.test.ts',
      'src/__tests__/lib/copies/deduplication.test.ts',
      'src/__tests__/lib/devices/hostName.test.ts',
      'src/__tests__/lib/floor/l2-linked.test.ts',
      'src/__tests__/lib/floor/l2-loot-source.test.ts',
      'src/__tests__/lib/game-net/net.test.ts',
      'src/__tests__/lib/game-status/writes.test.ts',
      'src/__tests__/lib/games/registeredGames.test.ts',
      'src/__tests__/lib/voice/voiceExportReason.test.ts',
      'src/__tests__/scripts/pof-mcp-hall-answers.test.ts',
      'src/__tests__/scripts/pof-mcp-inbox-hook.test.ts',
      'src/__tests__/scripts/showcase-concepts.test.ts',
      'src/__tests__/scripts/starter-check.test.ts',
      'standard/packages/engine-cook/test/textureRecook.test.ts',
      'standard/packages/engine-stream/test/runtimeOrder.test.ts',
      'standard/packages/story-engine/test/gameValidate.secrets.test.ts',
      'standard/packages/story-engine/test/gameValidate.test.ts',
    ];
    const tracked = new Set(filesOf());
    expect(suites.filter((file) => !tracked.has(file))).toEqual([]);
    const real = JSON.parse(readFileSync('context-map.json', 'utf8'));
    expect(gapsOf(real, suites, existsSync)).toEqual({ missing: [], gone: [] });
  });

  it('reports a mapped test whose old path disappeared after relocation', () => {
    const oldPath = 'src/__tests__/triage/exportQuest.test.ts';
    const newPath = 'src/__tests__/lib/voice/exportQuest.test.ts';
    const previous = { stats: { files: 1 }, contexts: [context('voice', oldPath)] };
    const { missing, gone } = gapsOf(previous, [newPath]);
    expect({ missing, gone }).toEqual({ missing: [], gone: [oldPath] });
    expect(gapsOf(withFiles(previous, [], gone), [newPath])).toEqual({ missing: [], gone: [] });
  });

  it('adds, moves and removes in the form the scan writes, and leaves the other contexts as they are', () => {
    const next = withFiles(map, [{ file: 'src/plan/b.ts', to: 'plan' }, { file: 'src/two.ts', to: 'plan' }], ['src/one.ts']);
    expect(next.contexts.map((c: { file_paths: string[] }) => c.file_paths)).toEqual([['src/plan/a.ts', 'src/plan/b.ts', 'src/plan/c.ts', 'src/two.ts'], ['src/hall/a.ts']]);
    expect(next.stats.files).toBe(5);
    expect(withFiles(map, [{ file: 'src/plan/b.ts', to: 'plan' }]).contexts[1]).toBe(map.contexts[1]);
  });
});
