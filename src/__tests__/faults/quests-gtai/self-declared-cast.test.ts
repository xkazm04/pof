import fs from 'node:fs';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { readQuestSnapshot } from '@/lib/games/quests/questRead';
import { questPackage, write } from '../../lib/games/quests/questFixture';

it('flags an existing character whose only cast entry comes from the quest being checked', () => {
  const root = fs.mkdtempSync(path.join(process.cwd(), 'quest-cast-test-'));
  vi.stubEnv('POF_GAME_ROOT_GTAI', root);
  try {
    const id = 'fax-jam';
    const character = 'missing-clerk';
    const draft = questPackage(id);
    write(root, `games/gtai/quests/${id}/quest.json`, {
      ...draft,
      characters: [
        draft.characters[0],
        { id: character, name: 'Missing Clerk', status: 'existing', role: 'target' },
      ],
    });

    const shown = readQuestSnapshot(root, id);
    const story = shown.guards.verdict?.guards.find((guard) => guard.guard === 'story');
    expect(story?.findings).toContainEqual(expect.objectContaining({
      code: 'UNKNOWN_EXISTING_CHARACTER',
      ref: character,
      severity: 'error',
    }));
  } finally {
    vi.unstubAllEnvs();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
