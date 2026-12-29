import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { KnowhowProposal } from '@pof-std/contracts';
import { expect, it } from 'vitest';

it('accepts a distinct Japanese rule in a framework that already has a Japanese rule', async () => {
  const { applyProposal, DEFAULT_KNOWHOW_ROOT, frameworkPath, loadFramework, PROPOSALS_DIR } =
    await import('@pof-std/knowhow');
  const baseDir = join(DEFAULT_KNOWHOW_ROOT, PROPOSALS_DIR);
  const proposal = JSON.parse(readFileSync(join(baseDir, 'decision-story--branch-not-a-reskin.json'), 'utf8')) as KnowhowProposal;
  const source = loadFramework(proposal.framework);
  if (!source.ok) throw new Error('The decision-story fixture framework must load');

  const root = mkdtempSync(join(tmpdir(), 'localized-rules-'));
  const file = frameworkPath(proposal.framework, root);
  mkdirSync(dirname(file), { recursive: true });
  const [first, ...rest] = source.value.rules;
  writeFileSync(file, JSON.stringify({
    ...source.value,
    rules: [{ ...first, statement: '選択肢には、選んだときの結果が伝わる言葉を使う。' }, ...rest],
  }));
  proposal.add.rule.statement = '新しい分岐の目的、行動、場所の組み合わせは、既存の分岐と重複させない。';

  const result = applyProposal(proposal, { baseDir, root });

  expect(result.ok, result.ok ? undefined : result.reason).toBe(true);
  expect(result.ok && result.pack.rules).toContainEqual(expect.objectContaining({
    id: proposal.add.rule.id,
    statement: proposal.add.rule.statement,
  }));
});
