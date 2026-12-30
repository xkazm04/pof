import fs from 'node:fs';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { readQuestSnapshot } from '@/lib/games/quests/questRead';
import { questPackage, write } from './questFixture';

it('does not apply the working-copy score to a rewritten line in the game', () => {
  const root = fs.mkdtempSync(path.join(process.cwd(), 'quest-judge-test-'));
  const game = path.join(root, 'game');
  vi.stubEnv('POF_GAME_ROOT_GTAI', game);
  try {
    const id = 'fax-jam';
    const draft = questPackage(id);
    const line = draft.lines[0];
    const unchanged = { ...line, id: 'l2', text: 'It still refuses the cover sheet.' };
    draft.lines = [line, unchanged];
    const questDir = `games/gtai/quests/${id}`;
    write(root, `${questDir}/quest.json`, draft);
    write(root, `${questDir}/verdicts/lines.judge.json`, {
      schema: 'gtai.lineJudge/1',
      judgeSeat: 'grok',
      authorSeat: 'claude',
      judgedAt: '2026-11-02',
      lines: [line, unchanged].map(({ id: lineId }) => ({ lineId, earned: 1, voiceFit: 4, note: 'The order gives away the gag.' })),
    });
    const scored = (snapshot: ReturnType<typeof readQuestSnapshot>) =>
      snapshot.guards.verdict?.guards.find((guard) => guard.guard === 'lines')?.findings;
    const rejectedLine = expect.objectContaining({ code: 'LINE_NOT_EARNED', ref: line.id });
    expect(scored(readQuestSnapshot(root, id))).toContainEqual(rejectedLine);

    write(game, `project/quests/${id}/quest.json`, {
      ...draft,
      lines: [{ ...line, text: 'Feed it one page at a time. It gets nervous.' }, unchanged],
    });
    const shown = readQuestSnapshot(root, id);
    expect(shown.origin.from).toBe('game');
    const findings = scored(shown);
    expect(findings).toContainEqual(expect.objectContaining({ code: 'LINE_UNJUDGED', ref: line.id }));
    expect(findings).toContainEqual(expect.objectContaining({ code: 'LINE_NOT_EARNED', ref: unchanged.id }));
    expect(findings).not.toContainEqual(rejectedLine);
  } finally {
    vi.unstubAllEnvs();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
