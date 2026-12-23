/**
 * The general evidence reader (WP-H1): the Godot reader's verdict cases (`src/__tests__/games/godot/readEvidence.test.ts`),
 * ported and run against BOTH envelopes — `pof.evidence/1` and the legacy `pof.godot-evidence/1` — and the L2 static
 * branch for a `web` / `story` game (lint + unit-tests, a stale commit defers with its reason). The last case runs the
 * default deps end to end: a registered web game in a real git repo, graded from its own evidence.
 *
 * Containment: the DB and every folder live in one throwaway temp folder; HEAD is injected except where noted.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.hoisted(() => {
  const d = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${d}/pof-test-game-evidence-${process.pid}.db`;
});

import { readGameEvidence, parseGameEvidence, gameEvidencePath, commitNamesHead } from '@/lib/games/evidence/readEvidence';
import {
  staticVerdictForGame, verifyStaticAll, defaultGodotL2, type EvidenceL2Deps, type StaticVerifyDeps,
} from '@/lib/catalog/acceptance/staticVerify';
import type { UeChecker } from '@/lib/catalog/acceptance/ueStaticCheckers';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { getRegisteredGamesDb } from '@/lib/games/registered/registeredDb';
import { gitHeadOf } from '@/lib/games/godot/readEvidence';

const HEAD = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const GAME = 'neon-run';

type Format = 'pof.evidence/1' | 'pof.godot-evidence/1';
function envelope(format: Format, over: Record<string, unknown> = {}): Record<string, unknown> {
  const base = format === 'pof.evidence/1'
    ? { schema: format, kind: 'lint', gameId: GAME, commit: HEAD, builtAt: '2026-12-16T10:00:00.000Z', engine: { kind: 'web' }, status: 'pass', summary: 'eslint clean' }
    : { schema: format, kind: 'lint', gameId: GAME, commit: HEAD, builtAt: '2026-12-16T10:00:00.000Z', godotVersion: '4.7.2', status: 'pass', summary: 'eslint clean' };
  return { ...base, ...over };
}

let root: string;
const write = (kind: string, body: string | Record<string, unknown>, dir = 'build/evidence') => {
  mkdirSync(join(root, ...dir.split('/')), { recursive: true });
  writeFileSync(gameEvidencePath(root, kind, dir), typeof body === 'string' ? body : JSON.stringify(body));
};
const read = (kind = 'lint', head: string | null = HEAD) => readGameEvidence(root, kind, { headOf: () => head, gameId: GAME });

beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'pof-game-evidence-')); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

describe('readGameEvidence: file absent', () => {
  it('→ deferred "no evidence yet"', () => {
    const v = read();
    expect(v.status).toBe('deferred');
    expect(v.reason).toMatch(/^no evidence yet/);
    expect(v.evidence).toBeUndefined();
  });
  it('unparseable → fail; an unknown schema → fail naming both accepted formats', () => {
    write('lint', '{ not json');
    expect(read()).toMatchObject({ status: 'fail', reason: expect.stringMatching(/unparseable JSON/) });
    write('lint', envelope('pof.evidence/1', { schema: 'pof.evidence/2' }));
    expect(read()).toMatchObject({ status: 'fail', reason: expect.stringMatching(/schema "pof.evidence\/2", expected pof.evidence\/1 or pof.godot-evidence\/1/) });
  });
});

describe.each<Format>(['pof.evidence/1', 'pof.godot-evidence/1'])('readGameEvidence verdicts (%s)', (format) => {
  const env = (over: Record<string, unknown> = {}) => envelope(format, over);

  it('kind mismatch → fail (a unit-tests file under lint.json is not lint evidence)', () => {
    write('lint', env({ kind: 'unit-tests' }));
    expect(read()).toMatchObject({ status: 'fail', reason: expect.stringMatching(/kind "unit-tests", expected lint/) });
  });

  it('a null optional key → fail (absent values are omitted, never null)', () => {
    write('lint', env({ counts: null }));
    expect(read()).toMatchObject({ status: 'fail', reason: expect.stringMatching(/counts is null/) });
  });

  it('another game’s evidence → fail', () => {
    write('lint', env({ gameId: 'pof' }));
    expect(read()).toMatchObject({ status: 'fail', reason: expect.stringMatching(/gameId pof, expected neon-run/) });
  });

  it('a missing required field or a bad counts / status shape → fail', () => {
    const noCommit = env();
    delete noCommit.commit;
    write('lint', noCommit);
    expect(read()).toMatchObject({ status: 'fail', reason: expect.stringMatching(/commit/) });
    write('lint', env({ counts: { passed: 1 } }));
    expect(read().status).toBe('fail');
    write('lint', env({ status: 'green' }));
    expect(read().status).toBe('fail');
  });

  it('stale commit → deferred "stale: evidence from <sha7>, HEAD <sha7>"', () => {
    write('lint', env({ commit: OLD }));
    const v = read();
    expect(v.status).toBe('deferred');
    expect(v.reason).toBe(`stale: evidence from ${OLD.slice(0, 7)}, HEAD ${HEAD.slice(0, 7)}`);
    expect(v.evidence?.commit).toBe(OLD);
  });

  it('a stale FAIL is still deferred: staleness is judged before status', () => {
    write('lint', env({ commit: OLD, status: 'fail' }));
    expect(read().status).toBe('deferred');
  });

  it('HEAD unknown (git failed) → deferred with the reason, never pass', () => {
    write('lint', env());
    const v = read('lint', null);
    expect(v.status).toBe('deferred');
    expect(v.reason).toMatch(/cannot read the game HEAD/);
  });

  it('status fail at HEAD → fail', () => {
    write('unit-tests', env({ kind: 'unit-tests', status: 'fail', summary: '2 tests failed', counts: { passed: 10, failed: 2, skipped: 0 } }));
    const v = read('unit-tests');
    expect(v.status).toBe('fail');
    expect(v.detail).toBe('unit-tests: 2 tests failed (10 passed, 2 failed, 0 skipped)');
  });

  it('reads a file PowerShell saved: UTF-8 with a byte order mark, or UTF-16', () => {
    const text = JSON.stringify(env());
    write('lint', `\uFEFF${text}`);
    expect(read().status).toBe('pass');
    writeFileSync(gameEvidencePath(root, 'lint', 'build/evidence'), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]));
    expect(read().status).toBe('pass');
  });

  it('status pass with failed counts → fail: the file contradicts itself, so it certifies nothing', () => {
    write('unit-tests', env({ kind: 'unit-tests', summary: 'done', counts: { passed: 10, failed: 3, skipped: 0 } }));
    const v = read('unit-tests');
    expect(v.status).toBe('fail');
    expect(v.reason).toBe('unit-tests says pass at aaaaaaa but counts 3 failed');
  });

  it('status pass at HEAD → pass, carrying the evidence as pof.evidence/1', () => {
    write('lint', env({ metrics: { warnings: 0 }, artifacts: ['lint.txt'] }));
    const v = read();
    expect(v.status).toBe('pass');
    expect(v.reason).toBeUndefined();
    expect(v.evidence?.schema).toBe('pof.evidence/1');
    expect(v.evidence?.artifacts).toEqual(['lint.txt']);
    expect(v.evidence?.engine.kind).toBe(format === 'pof.evidence/1' ? 'web' : 'godot');
  });
});

describe('the general reader’s additions', () => {
  it('an abbreviated commit names HEAD when HEAD starts with it (the contract allows 7..64 hex)', () => {
    expect(commitNamesHead('aaaaaaa', HEAD)).toBe(true);
    expect(commitNamesHead('aaaaaa', HEAD)).toBe(false);
    write('lint', envelope('pof.evidence/1', { commit: 'aaaaaaa' }));
    expect(read().status).toBe('pass');
  });
  it('reads a manifest-declared evidence folder', () => {
    write('lint', envelope('pof.evidence/1'), 'out/checks');
    expect(readGameEvidence(root, 'lint', { headOf: () => HEAD, gameId: GAME, evidenceDir: 'out/checks' }).status).toBe('pass');
    expect(read().status).toBe('deferred');
  });
  it('parseGameEvidence is pure and names the contract issue path', () => {
    const r = parseGameEvidence(JSON.stringify(envelope('pof.evidence/1', { builtAt: 'yesterday' })), 'lint');
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/builtAt: /) });
  });
});

// ── L2 static verify for a web / story game ──

const ueRan: (string | null)[] = [];
const checks: UeChecker[] = [(r) => { ueRan.push(r); return { label: 'x', tier: 'L2', status: 'pass', detail: 'ue' }; }];
const both = (status: 'pass' | 'fail', commit = HEAD) => {
  write('lint', envelope('pof.evidence/1', { status, commit }));
  write('unit-tests', envelope('pof.evidence/1', { kind: 'unit-tests', status, commit, counts: { passed: 4, failed: status === 'fail' ? 1 : 0, skipped: 0 } }));
};
const evidence = (engine: 'web' | 'story' = 'web'): EvidenceL2Deps => ({
  engineOf: () => engine, rootFor: () => root, read: (r, k, g) => readGameEvidence(r, k, { headOf: () => HEAD, gameId: g }),
});
const verdict = (deps: EvidenceL2Deps = evidence()) => staticVerdictForGame(checks, 'Stat Block', GAME, null, () => null, defaultGodotL2, deps);

describe('L2 static verify, web / story branch', () => {
  beforeEach(() => { ueRan.length = 0; });

  it('lint + unit-tests pass at HEAD → pass, without running a UE checker (web and story)', () => {
    both('pass');
    expect(verdict()).toMatchObject({ status: 'pass', tier: 'L2', label: 'Stat Block' });
    expect(verdict(evidence('story'))).toMatchObject({ status: 'pass', tier: 'L2' });
    expect(ueRan).toEqual([]);
  });

  it('a failing kind → fail naming it; nothing yet → deferred naming both', () => {
    write('lint', envelope('pof.evidence/1'));
    write('unit-tests', envelope('pof.evidence/1', { kind: 'unit-tests', status: 'fail' }));
    expect(verdict()).toMatchObject({ status: 'fail', detail: '1/2 web evidence kinds failed', reason: expect.stringMatching(/^unit-tests: /) });
    rmSync(join(root, 'build'), { recursive: true, force: true });
    expect(verdict()).toMatchObject({ status: 'deferred', detail: '0/2 web evidence kinds pass', reason: expect.stringMatching(/lint: no evidence yet.*; unit-tests: no evidence yet/) });
  });

  it('a stale commit defers with the reason', () => {
    both('pass', OLD);
    const v = verdict();
    expect(v?.status).toBe('deferred');
    expect(v?.reason).toBe(`lint: stale: evidence from ${OLD.slice(0, 7)}, HEAD ${HEAD.slice(0, 7)}; unit-tests: stale: evidence from ${OLD.slice(0, 7)}, HEAD ${HEAD.slice(0, 7)}`);
  });

  it('no game root → deferred-unbound with "no game root"; no checks → null; an unresolvable game → deferred-unbound', () => {
    expect(verdict({ ...evidence(), rootFor: () => null })).toMatchObject({ status: 'deferred', detail: 'engine project unbound', reason: expect.stringMatching(/^no game root for neon-run/) });
    expect(staticVerdictForGame([], 'Stat Block', GAME, null, () => null, defaultGodotL2, evidence())).toBeNull();
    expect(verdict({ ...evidence(), engineOf: () => null })).toMatchObject({ status: 'deferred', reason: expect.stringMatching(/no game root for neon-run/) });
    expect(ueRan).toEqual([]);
  });

  it('gtai keeps the Godot branch through the default engine lookup', () => {
    const v = staticVerdictForGame(checks, 'Stat Block', 'gtai', null, () => null, { rootFor: () => null, read: () => { throw new Error('unreached'); } });
    expect(v).toMatchObject({ status: 'deferred', reason: expect.stringMatching(/^no game root for gtai \(Godot 4\.7\.2\)/) });
  });

  it('verifyStaticAll reads each kind once per sweep for a web game', () => {
    both('pass');
    const read = vi.fn(evidence().read);
    const deps: StaticVerifyDeps = {
      resolveUeRoot: () => 'C:/ue',
      listArtifacts: () => [
        { catalogId: 'bestiary', entityId: 'neon-a', step: 'Stat Block', status: 'deferred' },
        { catalogId: 'bestiary', entityId: 'neon-b', step: 'Stat Block', status: 'deferred' },
      ],
      getStaticChecks: () => checks,
      upsertStatus: vi.fn(),
      entityGame: () => GAME,
      evidence: { ...evidence(), read },
    };
    expect(verifyStaticAll({}, deps, { apply: false }).results.map((r) => r.to)).toEqual(['pass', 'pass']);
    expect(read).toHaveBeenCalledTimes(2);
    expect(ueRan).toEqual([]);
  });

  it('end to end with the default deps: a registered web game in a real git repo is graded from its own evidence', () => {
    getRegisteredGamesDb().exec('DELETE FROM registered_games');
    execFileSync('git', ['init', '-q', root]);
    execFileSync('git', ['-C', root, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'x']);
    const head = gitHeadOf(root);
    expect(head).toMatch(/^[0-9a-f]{40}$/);
    writeFileSync(join(root, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: GAME, title: 'Neon Run', framework: 'arcade-runner', engine: { kind: 'web' } }));
    expect(registerGame(root).ok).toBe(true);
    both('pass', head as string);
    expect(staticVerdictForGame(checks, 'Stat Block', GAME, null, () => null)).toMatchObject({ status: 'pass', tier: 'L2' });
    both('pass', OLD);
    expect(staticVerdictForGame(checks, 'Stat Block', GAME, null, () => null)).toMatchObject({ status: 'deferred', reason: expect.stringMatching(/stale: evidence from bbbbbbb/) });
    getRegisteredGamesDb().exec('DELETE FROM registered_games');
  });
});
