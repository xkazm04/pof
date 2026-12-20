// @vitest-environment node
/**
 * scripts/storage (scratch.mjs, sweep.mjs, mark.mjs) over throwaway temp workspaces. Nothing here reads the live tree.
 * Each guard is exercised by a case that would delete the wrong thing if the guard were removed.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { capRuns, readMarker, safeToRemove, writeMarker } from '../../../scripts/storage/scratch.mjs';
import { main as sweep, survey } from '../../../scripts/storage/sweep.mjs';
import { main as mark } from '../../../scripts/storage/mark.mjs';

const DAY = 86400000;
const NOW = Date.parse('2026-12-20T12:00:00Z');
const roots: string[] = [];

function tmp(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'poof-sweep-'));
  roots.push(d);
  return d;
}
/** Write a file and set its mtime `daysOld` days before NOW. */
function file(p: string, daysOld: number, body = 'x'.repeat(100)): void {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, body);
  const t = new Date(NOW - daysOld * DAY);
  fs.utimesSync(p, t, t);
}
function scratchDir(p: string, daysOld: number, ttlDays: number | null = 7): string {
  file(path.join(p, 'out', 'frame.png'), daysOld);
  writeMarker(p, { owner: 'gtai', purpose: 'test run', ttlDays });
  return p;
}
type Row = { rel: string; kind: string; verdict: string };
const quiet = { out: () => {}, err: () => {}, now: NOW };

afterEach(() => { for (const r of roots.splice(0)) fs.rmSync(r, { recursive: true, force: true }); });

describe('marker', () => {
  it('round-trips and keeps createdAt on refresh', () => {
    const d = tmp();
    const first = writeMarker(d, { owner: 'poof', purpose: 'p', ttlDays: 3 });
    const again = writeMarker(d, { owner: 'poof', purpose: 'p2', ttlDays: null });
    expect(again.createdAt).toBe(first.createdAt);
    expect(readMarker(d)).toMatchObject({ ok: true, marker: { purpose: 'p2', ttlDays: null } });
  });
  it('treats a malformed marker as no permission', () => {
    const d = tmp();
    fs.writeFileSync(path.join(d, '.poof-scratch.json'), '{"schema":1,"owner":"x","purpose":"y","ttlDays":0}');
    expect(readMarker(d).ok).toBe(false);
    expect(safeToRemove(path.dirname(d), d).ok).toBe(false);
  });
});

describe('survey verdicts', () => {
  it('classifies scratch, repo, unclaimed and loose files', () => {
    const root = tmp();
    scratchDir(path.join(root, 'old-run'), 10);
    scratchDir(path.join(root, 'new-run'), 2);
    scratchDir(path.join(root, 'kept-run'), 40, null);
    scratchDir(path.join(root, 'pinned-run'), 40);
    file(path.join(root, 'pinned-run', '.keep'), 40, '');
    file(path.join(root, 'mystery', 'big.bin'), 30);
    fs.mkdirSync(path.join(root, 'game', '.git'), { recursive: true });
    file(path.join(root, 'stray.log'), 1);
    const rows: Row[] = survey(root, { now: NOW });
    const v = (rel: string) => rows.find((r) => r.rel === rel)?.verdict;
    expect(v('old-run')).toBe('stale');
    expect(v('new-run')).toBe('kept: young');
    expect(v('kept-run')).toBe('kept: no ttl (keep)');
    expect(v('pinned-run')).toBe('kept: pinned (.keep)');
    expect(v('mystery')).toBe('unclaimed');
    expect(v('game')).toBe('repo');
    expect(rows.find((r) => r.kind === 'loose')).toMatchObject({ count: 1 });
  });

  it('judges a marked folder nested in a repo, but keeps it when git tracks a file there', () => {
    const root = tmp();
    const repo = path.join(root, 'game');
    fs.mkdirSync(repo);
    execFileSync('git', ['init', '-q', repo]);
    scratchDir(path.join(repo, 'build', 'n1'), 10);
    scratchDir(path.join(repo, 'build', 'n2'), 10);
    execFileSync('git', ['-C', repo, 'add', '-f', 'build/n2/out/frame.png']);
    const rows: Row[] = survey(root, { now: NOW });
    expect(rows.find((r) => r.rel === 'game/build/n1')?.verdict).toBe('stale');
    expect(rows.find((r) => r.rel === 'game/build/n2')?.verdict).toBe('kept: holds tracked files');
  });
});

describe('nesting', () => {
  it('judges expiring scratch under a keep folder and does not count its bytes twice', () => {
    const root = tmp();
    const show = path.join(root, 'showcase');
    file(path.join(show, 'games', 'a', 'index.html'), 30, 'y'.repeat(1000));
    writeMarker(show, { owner: 'poof', purpose: 'showcase', ttlDays: null });
    scratchDir(path.join(show, 'run'), 30, 14);
    const rows: (Row & { bytes: number })[] = survey(root, { now: NOW });
    const top = rows.find((r) => r.rel === 'showcase');
    expect(top?.verdict).toBe('kept: no ttl (keep)');
    expect(rows.find((r) => r.rel === 'showcase/run')?.verdict).toBe('stale');
    expect(top!.bytes).toBeLessThan(1200);
  });
  it('a .keep anywhere inside pins the whole ttl folder', () => {
    const root = tmp();
    const run = scratchDir(path.join(root, 'old-run'), 30);
    file(path.join(run, 'deep', 'er', '.keep'), 30, '');
    sweep(['--root', root, '--apply'], quiet);
    expect(fs.existsSync(run)).toBe(true);
  });
});

describe('sweep --apply', () => {
  it('removes only stale marked folders; unclaimed and young survive', () => {
    const root = tmp();
    scratchDir(path.join(root, 'old-run'), 10);
    scratchDir(path.join(root, 'new-run'), 2);
    file(path.join(root, 'mystery', 'big.bin'), 300);
    file(path.join(root, 'stray.log'), 1);
    const lines: string[] = [];
    expect(sweep(['--root', root, '--apply'], { ...quiet, out: (l: string) => lines.push(l) })).toBe(0);
    expect(lines.some((l) => l.includes('loose') && l.includes('1 file(s)'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'old-run'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'new-run'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'mystery', 'big.bin'))).toBe(true);
  });

  it('never deletes through or around a junction', () => {
    const root = tmp();
    const precious = tmp();
    file(path.join(precious, 'keep.txt'), 100);
    const run = scratchDir(path.join(root, 'old-run'), 10);
    fs.symlinkSync(precious, path.join(run, 'link'), 'junction');
    fs.symlinkSync(precious, path.join(root, 'toplink'), 'junction');
    sweep(['--root', root, '--apply'], quiet);
    expect(fs.existsSync(path.join(precious, 'keep.txt'))).toBe(true);
    expect(fs.existsSync(run)).toBe(true);
  });

  it('refuses a folder outside the root', () => {
    const root = tmp();
    const other = scratchDir(path.join(tmp(), 'x'), 30);
    expect(safeToRemove(root, other)).toMatchObject({ ok: false, reason: 'outside the workspace root' });
  });

  it('--strict exits 1 over budget', () => {
    const root = tmp();
    file(path.join(root, 'mystery', 'big.bin'), 1, 'x'.repeat(2048));
    expect(sweep(['--root', root, '--strict', '--budget-gb', '0'], quiet)).toBe(1);
    expect(sweep(['--root', root, '--strict', '--budget-gb', '5'], quiet)).toBe(0);
  });

  it('counts keep folders toward the budget', () => {
    const root = tmp();
    scratchDir(path.join(root, 'art-lab'), 1, null);
    expect(sweep(['--root', root, '--strict', '--budget-gb', '0'], quiet)).toBe(1);
  });
});

describe('capRuns', () => {
  function runs(parent: string, n: number): void {
    for (let i = 0; i < n; i++) {
      const d = path.join(parent, `r${i}`);
      file(path.join(d, 't002.png'), n - i);
      const t = new Date(NOW - (n - i) * DAY);
      fs.utimesSync(d, t, t);
    }
  }
  it('keeps the newest N, pinned and cited runs, removes the rest', () => {
    const game = tmp();
    const shots = path.join(game, 'shots');
    runs(shots, 6);
    file(path.join(shots, 'r0', '.keep'), 6, '');
    file(path.join(game, 'STATE.md'), 0, 'see shots/r1/t002.png');
    const res: { name: string; verdict: string }[] = capRuns(shots, { keepNewest: 2, citedIn: [path.join(game, 'STATE.md')] });
    const v = Object.fromEntries(res.map((r) => [r.name, r.verdict]));
    expect(v).toEqual({ r5: 'kept: newest', r4: 'kept: newest', r3: 'removed', r2: 'removed', r1: 'kept: cited', r0: 'kept: pinned (.keep)' });
  });
  it('refuses a parent that is not a capture folder', () => {
    const d = path.join(tmp(), 'src');
    runs(d, 3);
    capRuns(d, { keepNewest: 0 });
    expect(fs.readdirSync(d)).toHaveLength(3);
  });
});

describe('mark CLI', () => {
  it('claims a folder and refuses a repo root', () => {
    const d = tmp();
    expect(mark([d, '--owner', 'poof', '--purpose', 'film frames', '--ttl-days', '14'], quiet)).toBe(0);
    expect(readMarker(d)).toMatchObject({ ok: true, marker: { ttlDays: 14 } });
    fs.mkdirSync(path.join(d, 'repo', '.git'), { recursive: true });
    expect(mark([path.join(d, 'repo'), '--owner', 'x', '--purpose', 'y'], quiet)).toBe(2);
  });
});
