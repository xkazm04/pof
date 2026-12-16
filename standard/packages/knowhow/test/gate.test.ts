import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_KNOWHOW_ROOT,
  PROPOSALS_DIR,
  applyProposal,
  applyProposalFile,
  bumpPatch,
  frameworkPath,
  loadFramework,
  type GateResult,
} from '@pof-std/knowhow';
import { tmpRoot } from './tmpRoot.ts';

const PROPOSALS = join(DEFAULT_KNOWHOW_ROOT, PROPOSALS_DIR);
const ACCEPTED = join(PROPOSALS, 'decision-story--branch-not-a-reskin.json');
const REFUSED = join(PROPOSALS, 'web-action--no-hype-copy.json');

const disposers: (() => void)[] = [];
afterEach(() => {
  while (disposers.length > 0) disposers.pop()?.();
});

const readJson = (file: string): Record<string, any> => JSON.parse(readFileSync(file, 'utf8')) as Record<string, any>;
/** The worked accepted proposal, as a mutable object, judged from the proposals folder. */
const base = (): Record<string, any> => structuredClone(readJson(ACCEPTED));
const judge = (proposal: unknown, root?: string): GateResult =>
  applyProposal(proposal, root === undefined ? { baseDir: PROPOSALS } : { baseDir: PROPOSALS, root });

function expectRefused(r: GateResult, reason: string) {
  expect(r.ok).toBe(false);
  if (r.ok) throw new Error('accepted');
  expect(r.reason).toBe(reason);
  return r;
}

describe('the worked examples', () => {
  it('the accepted proposal is accepted: rule appended with source gate, version patch-bumped', () => {
    const before = readFileSync(frameworkPath('decision-story'), 'utf8');
    const r = applyProposalFile(ACCEPTED);
    expect(r.ok, r.ok ? '' : `${r.reason}: ${r.detail}`).toBe(true);
    if (!r.ok) return;
    expect(r.framework).toBe('decision-story');
    expect(r.previousVersion).toBe('0.1.0');
    expect(r.pack.version).toBe('0.1.1');
    const last = r.pack.rules[r.pack.rules.length - 1];
    expect(last).toEqual(r.rule);
    expect(last).toMatchObject({ id: 'branch-not-a-reskin', check: 'fingerprint-unique', source: 'gate', since: '0.1.1' });
    expect(r.runs.pass.status).toBe('pass');
    expect(r.runs.fail.status).toBe('fail');
    expect(r.runs.fail.findings.map((f) => f.where)).toContain('branch-archive');
    // Without `write` nothing on disk moves.
    expect(r.written).toBe(false);
    expect(readFileSync(frameworkPath('decision-story'), 'utf8')).toBe(before);
  });

  it('the refused proposal is refused because its fail fixture passes', () => {
    const r = expectRefused(applyProposalFile(REFUSED), 'fail-fixture-passed');
    expect(r.detail).toContain('editorial-tells');
  });
});

describe('write', () => {
  it('writes the updated pack, which then loads; the same proposal is then a duplicate', () => {
    const t = tmpRoot(true);
    disposers.push(t.dispose);
    const r = applyProposalFile(ACCEPTED, { root: t.root, write: true });
    expect(r.ok && r.written).toBe(true);
    const reloaded = loadFramework('decision-story', t.root);
    expect(reloaded.ok && reloaded.value.version).toBe('0.1.1');
    expect(reloaded.ok && reloaded.value.rules.some((x) => x.id === 'branch-not-a-reskin' && x.source === 'gate')).toBe(true);
    expectRefused(applyProposalFile(ACCEPTED, { root: t.root }), 'duplicate-rule');
  });
});

describe('each refusal reason', () => {
  it('pass-fixture-failed: the check fails the pass fixture, with its findings', () => {
    const p = base();
    p.fixture = { pass: p.fixture.fail, fail: p.fixture.pass };
    const r = expectRefused(judge(p), 'pass-fixture-failed');
    expect(r.findings.length).toBeGreaterThan(0);
    expect(r.findings[0].message).toMatch(/^DUPLICATE_SHAPE/);
  });

  it('fail-fixture-passed: the check passes the fail fixture', () => {
    const p = base();
    p.fixture = { pass: p.fixture.pass, fail: p.fixture.pass };
    expectRefused(judge(p), 'fail-fixture-passed');
  });

  it('unknown-check: the rule names a check the registry lacks', () => {
    const p = base();
    p.add.rule.check = 'no-such-check';
    expectRefused(judge(p), 'unknown-check');
  });

  it('duplicate-rule: an existing rule id, or an existing statement under a new id', () => {
    const p = base();
    p.add.rule.id = 'no-false-choice';
    expectRefused(judge(p), 'duplicate-rule');
    const story = loadFramework('decision-story');
    if (!story.ok) throw new Error('decision-story does not load');
    const q = base();
    q.add.rule.statement = story.value.rules[0].statement.toUpperCase();
    expect(expectRefused(judge(q), 'duplicate-rule').detail).toContain(story.value.rules[0].id);
  });

  it('invalid-proposal: malformed, a rule with no check, an unknown framework, a missing or malformed fixture', () => {
    const wrongFormat = base();
    wrongFormat.format = 'pof.knowhow-proposal/2';
    expect(expectRefused(judge(wrongFormat), 'invalid-proposal').issues.map((i) => i.path)).toEqual(['format']);

    const noCheck = base();
    delete noCheck.add.rule.check;
    expectRefused(judge(noCheck), 'invalid-proposal');

    const escape = base();
    escape.fixture.pass = '../outside.json';
    expectRefused(judge(escape), 'invalid-proposal');

    const unknownFramework = base();
    unknownFramework.framework = 'no-such-framework';
    expectRefused(judge(unknownFramework), 'invalid-proposal');

    const missingFixture = base();
    missingFixture.fixture.pass = 'decision-story--branch-not-a-reskin/absent.json';
    expectRefused(judge(missingFixture), 'invalid-proposal');

    // A proposal file is itself a JSON object, not a check subject: a strict subject door refuses it.
    const notASubject = base();
    notASubject.fixture.fail = 'decision-story--branch-not-a-reskin.json';
    const r = expectRefused(judge(notASubject), 'invalid-proposal');
    expect(r.issues.every((i) => i.path.startsWith('fixture.fail'))).toBe(true);

    expectRefused(applyProposalFile(join(PROPOSALS, 'absent.json')), 'invalid-proposal');
  });
});

describe('bumpPatch', () => {
  it.each([
    ['0.1.0', '0.1.1'],
    ['1.9.9', '1.9.10'],
    ['2.0.0-rc.1', '2.0.0'],
  ])('%s -> %s', (from, to) => {
    expect(bumpPatch(from)).toBe(to);
  });
});
