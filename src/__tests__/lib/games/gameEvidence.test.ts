/**
 * The general evidence reader (WP-H1): the Godot reader's verdict cases (`src/__tests__/games/godot/readEvidence.test.ts`),
 * ported and run against BOTH envelopes, `pof.evidence/1` and the legacy `pof.godot-evidence/1`. The last case runs the
 * default deps end to end: a registered web game in a real git repo, read against its own HEAD.
 *
 * Containment: the DB and every folder live in one throwaway temp folder; HEAD is injected except where noted.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

vi.hoisted(() => {
  const started = Date.now(); // process ids are reused: a pid alone can open an older run's files
  const d = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${d}/pof-test-game-evidence-${process.pid}-${started}.db`;
});

import { readGameEvidence, parseGameEvidence, gameEvidencePath, commitNamesHead } from '@/lib/games/evidence/readEvidence';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { getRegisteredGamesDb } from '@/lib/games/registered/registeredDb';
import { gitHeadOf } from '@/lib/games/godot/readEvidence';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const HEAD = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const GAME = 'neon-run';

type Format = 'pof.evidence/1' | 'pof.godot-evidence/1';
function envelope(format: Format, over: Record<string, unknown> = {}): Record<string, unknown> {
  const base = format === 'pof.evidence/1'
    ? { schema: format, kind: 'lint', gameId: GAME, commit: HEAD, builtAt: '2026-12-16T10:00:00.000Z', engine: { kind: 'web' }, status: 'pass', summary: 'eslint clean' }
    : { schema: format, kind: 'lint', gameId: GAME, commit: HEAD, builtAt: '2026-12-16T10:00:00.000Z', godotVersion: '4.7.2', status: 'pass', summary: 'eslint clean' };
  // Until 2027-01-01 these passed without counts; such a pass is unverifiable now.
  return { ...base, counts: { passed: 4, failed: 0, skipped: 0 }, ...over };
}

let root: string;
const write = (kind: string, body: string | Record<string, unknown>, dir = 'build/evidence') => {
  mkdirSync(join(root, ...dir.split('/')), { recursive: true });
  writeFileSync(gameEvidencePath(root, kind, dir), typeof body === 'string' ? body : JSON.stringify(body));
};
const read = (kind = 'lint', head: string | null = HEAD) => readGameEvidence(root, kind, { headOf: () => head, gameId: GAME });

beforeEach(() => { root = makeTempDir('pof-game-evidence-'); });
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

  it('status pass that counted nothing, or does not say what → unverifiable, never pass', () => {
    for (const [counts, why] of [[undefined, 'does not say what it counted'], [{ passed: 0, failed: 0, skipped: 0 }, 'counted nothing'], [{ passed: 0, failed: 0, skipped: 7 }, 'counted nothing']] as const) {
      write('lint', env({ counts }));
      expect(read()).toMatchObject({ status: 'unverifiable', reason: `lint says pass at aaaaaaa but ${why}` });
    }
    write('lint', env({ counts: undefined, status: 'fail' }));
    expect(read().status).toBe('fail');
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

it('a registered game in a real git repository is read against its own HEAD', () => {
  getRegisteredGamesDb().exec('DELETE FROM registered_games');
  execFileSync('git', ['init', '-q', root]);
  execFileSync('git', ['-C', root, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'x']);
  const head = gitHeadOf(root);
  expect(head).toMatch(/^[0-9a-f]{40}$/);
  writeFileSync(join(root, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: GAME, title: 'Neon Run', framework: 'arcade-runner', engine: { kind: 'web' } }));
  expect(registerGame(root).ok).toBe(true);
  write('lint', envelope('pof.evidence/1', { commit: head }));
  expect(readGameEvidence(root, 'lint', { gameId: GAME }).status).toBe('pass');
  write('lint', envelope('pof.evidence/1', { commit: OLD }));
  expect(readGameEvidence(root, 'lint', { gameId: GAME })).toMatchObject({ status: 'deferred', reason: expect.stringMatching(/stale: evidence from bbbbbbb/) });
  getRegisteredGamesDb().exec('DELETE FROM registered_games');
});
