/**
 * The proposal gate: the only way a framework's rule list grows.
 *
 * A `pof.knowhow-proposal/1` names a rule, the check that proves it, and two fixtures (each a
 * `CheckSubject` in JSON, its path relative to the proposal file). The gate runs the check on both
 * and accepts only when the pass fixture PASSES and the fail fixture FAILS: a check that cannot
 * tell the two apart proves nothing about the rule. On accept the rule is appended with
 * `source: 'gate'`, the pack's version goes up by a patch, and the rule's `since` is that new
 * version (the version that introduced it, whatever the proposal claimed). Nothing is written
 * unless `write` is true. Nothing here throws.
 *
 * Refusals, checked in this order: `invalid-proposal` (malformed proposal, unknown framework,
 * unreadable or malformed fixture, a check that does not apply to the pack's engine),
 * `unknown-check`, `duplicate-rule` (same id, or the same statement under another id),
 * `pass-fixture-failed`, `fail-fixture-passed`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  parseKnowhowProposal,
  type FrameworkPack,
  type FrameworkRule,
  type KnowhowProposal,
  type ParseIssue,
} from '@pof-std/contracts';
import { getCheck } from './checks/registry.ts';
import { parseCheckSubject } from './checks/subject.ts';
import type { CheckFinding, CheckResult, CheckSubject } from './checks/types.ts';
import { DEFAULT_KNOWHOW_ROOT, frameworkPath, loadFramework, validateFrameworkPack } from './packs.ts';

export type GateRefusalReason = 'pass-fixture-failed' | 'fail-fixture-passed' | 'unknown-check' | 'duplicate-rule' | 'invalid-proposal';

export type GateOptions = {
  /** The folder the proposal's fixture paths are relative to (the proposal file's folder). */
  baseDir: string;
  /** The know-how root holding `frameworks/`. Default: `standard/knowhow/`. */
  root?: string;
  /** Write the updated pack over its framework.json on accept. Default false. */
  write?: boolean;
};

export type GateAccepted = {
  ok: true;
  framework: string;
  rule: FrameworkRule;
  /** The pack with the rule appended and the version bumped. */
  pack: FrameworkPack;
  previousVersion: string;
  runs: { pass: CheckResult; fail: CheckResult };
  written: boolean;
  /** Present only when a write was asked for and failed. */
  writeError?: string;
};

export type GateRefused = {
  ok: false;
  reason: GateRefusalReason;
  detail: string;
  /** The check's findings behind the refusal (the half that misbehaved); empty for other reasons. */
  findings: CheckFinding[];
  /** Validation issues behind an `invalid-proposal`; empty otherwise. */
  issues: ParseIssue[];
};

export type GateResult = GateAccepted | GateRefused;

const refuse = (reason: GateRefusalReason, detail: string, findings: CheckFinding[] = [], issues: ParseIssue[] = []): GateRefused =>
  ({ ok: false, reason, detail, findings, issues });

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/;

/** The next patch version: `0.1.0` -> `0.1.1`; a prerelease `1.2.3-rc.1` -> its release `1.2.3`. */
export function bumpPatch(version: string): string {
  const m = SEMVER.exec(version);
  if (m === null) return version;
  if (m[4] !== undefined) return `${m[1]}.${m[2]}.${m[3]}`;
  return `${m[1]}.${m[2]}.${Number(m[3]) + 1}`;
}

const normStatement = (s: string): string => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim() || s.trim();

type Loaded = { ok: true; subject: CheckSubject } | { ok: false; detail: string; issues: ParseIssue[] };

function loadSubject(baseDir: string, rel: string, which: 'pass' | 'fail'): Loaded {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(join(baseDir, rel), 'utf8'));
  } catch (e) {
    return { ok: false, detail: `the ${which} fixture ${JSON.stringify(rel)} is not readable JSON: ${(e as Error).message}`, issues: [] };
  }
  const parsed = parseCheckSubject(raw);
  if (!parsed.ok) {
    return {
      ok: false,
      detail: `the ${which} fixture ${JSON.stringify(rel)} is not a check subject`,
      issues: parsed.issues.map((i) => ({ path: `fixture.${which}${i.path === '' ? '' : `.${i.path}`}`, message: i.message })),
    };
  }
  return { ok: true, subject: parsed.value };
}

/** Judge a proposal (any JSON value; it is validated here). */
export function applyProposal(input: unknown, opts: GateOptions): GateResult {
  const root = opts.root ?? DEFAULT_KNOWHOW_ROOT;

  const parsed = parseKnowhowProposal(input);
  if (!parsed.ok) return refuse('invalid-proposal', `not a pof.knowhow-proposal/1`, [], parsed.issues);
  const proposal: KnowhowProposal = parsed.value;
  const proposed = proposal.add.rule;

  const check = getCheck(proposed.check);
  if (check === undefined) return refuse('unknown-check', `the registry has no check ${JSON.stringify(proposed.check)}`);

  const loaded = loadFramework(proposal.framework, root);
  if (!loaded.ok) return refuse('invalid-proposal', `framework ${JSON.stringify(proposal.framework)} does not load`, [], loaded.issues);
  const pack = loaded.value;

  if (!check.appliesTo.includes(pack.engine)) {
    return refuse('invalid-proposal', `check ${JSON.stringify(check.id)} does not apply to engine ${JSON.stringify(pack.engine)} of ${pack.id}`);
  }

  const sameId = pack.rules.find((r) => r.id === proposed.id);
  if (sameId !== undefined) return refuse('duplicate-rule', `${pack.id} already has a rule ${JSON.stringify(proposed.id)}`);
  const sameStatement = pack.rules.find((r) => normStatement(r.statement) === normStatement(proposed.statement));
  if (sameStatement !== undefined) {
    return refuse('duplicate-rule', `${pack.id} already states this rule as ${JSON.stringify(sameStatement.id)}`);
  }

  const passSubject = loadSubject(opts.baseDir, proposal.fixture.pass, 'pass');
  if (!passSubject.ok) return refuse('invalid-proposal', passSubject.detail, [], passSubject.issues);
  const failSubject = loadSubject(opts.baseDir, proposal.fixture.fail, 'fail');
  if (!failSubject.ok) return refuse('invalid-proposal', failSubject.detail, [], failSubject.issues);

  const passRun = check.run(passSubject.subject);
  if (passRun.status !== 'pass') {
    return refuse('pass-fixture-failed', `${check.id} fails the pass fixture: the check would refuse the very thing the rule allows`, passRun.findings);
  }
  const failRun = check.run(failSubject.subject);
  if (failRun.status !== 'fail') {
    return refuse('fail-fixture-passed', `${check.id} passes the fail fixture: the check does not catch what the rule forbids`, failRun.findings);
  }

  const version = bumpPatch(pack.version);
  const rule: FrameworkRule = { id: proposed.id, statement: proposed.statement, check: proposed.check, source: 'gate', since: version };
  const next: FrameworkPack = { ...pack, version, rules: [...pack.rules, rule] };

  const valid = validateFrameworkPack(next);
  if (!valid.ok) return refuse('invalid-proposal', `the pack with this rule does not validate`, [], valid.issues);

  const accepted: GateAccepted = {
    ok: true,
    framework: pack.id,
    rule,
    pack: valid.value,
    previousVersion: pack.version,
    runs: { pass: passRun, fail: failRun },
    written: false,
  };
  if (opts.write === true) {
    try {
      writeFileSync(frameworkPath(pack.id, root), `${JSON.stringify(valid.value, null, 2)}\n`, 'utf8');
      accepted.written = true;
    } catch (e) {
      accepted.writeError = (e as Error).message;
    }
  }
  return accepted;
}

/** Read a proposal file and judge it; fixture paths resolve from the file's folder. */
export function applyProposalFile(file: string, opts: Omit<GateOptions, 'baseDir'> = {}): GateResult {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    return refuse('invalid-proposal', `proposal file is not readable JSON: ${(e as Error).message}`);
  }
  return applyProposal(raw, { ...opts, baseDir: dirname(file) });
}
