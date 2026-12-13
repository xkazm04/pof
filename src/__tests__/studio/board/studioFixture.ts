/**
 * Test helpers for the Studio board suites: thread rows in the (vitest throwaway) DB, door bindings that resolve
 * everything, and a temp git repo isolated from every real config (`GIT_CONFIG_GLOBAL` -> an empty temp file,
 * `GIT_CONFIG_NOSYSTEM`, cwd inside `os.tmpdir()`). Never the game repo, never a real Claude CLI.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { DoorBindings } from '@/lib/studio/boardDoor';
import { getStudioDb } from '@/lib/studio/studioDb';
import type { ThreadRow } from '@/lib/studio/threadStore';

export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

export const resolvesAll: DoorBindings = {
  ask: () => null, artRound: () => null, night: () => null, entityStep: () => null, voiceCharacter: () => null,
  worktreeFile: () => null, worktreePath: () => null, gitRef: () => null, simPreset: () => null,
};

export const uniqueSlug = (prefix = 't') => `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 10)}`;

/** Inserts a studio_threads row (the FK target of cards/ops) and returns it as a ThreadRow. */
export function insertThread(over: Partial<ThreadRow> = {}): ThreadRow {
  const now = new Date().toISOString();
  const slug = over.slug ?? uniqueSlug();
  const row = {
    gameId: 'gtai', slug, title: `Thread ${slug}`, state: 'running' as ThreadRow['state'], branch: `studio/${slug}`,
    turn: 1, createdAt: now, updatedAt: now, ...over,
  };
  const info = getStudioDb().prepare(`INSERT INTO studio_threads (game_id, slug, title, state, branch, worktree, turn, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(row.gameId, row.slug, row.title, row.state, row.branch, row.worktree ?? null, row.turn, now, now);
  return { ...row, id: Number(info.lastInsertRowid) };
}

export interface GitSandbox { base: string; repo: string; git: (...args: string[]) => string; cleanup: () => void }

/** A temp repo on `main` with one commit, then `studio/<slug>` checked out with `extra` more commits. */
export function makeGitSandbox(slug: string, extra = 2): GitSandbox {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-studio-git-'));
  const cfg = path.join(base, 'empty.gitconfig');
  fs.writeFileSync(cfg, '');
  const saved = { g: process.env.GIT_CONFIG_GLOBAL, s: process.env.GIT_CONFIG_NOSYSTEM };
  process.env.GIT_CONFIG_GLOBAL = cfg;
  process.env.GIT_CONFIG_NOSYSTEM = '1';
  const repo = path.join(base, 'repo');
  fs.mkdirSync(repo);
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Studio Test', '-c', 'user.email=studio-test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, stdio: 'pipe' }).toString();
  git('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'README.md'), '# game\n');
  git('add', 'README.md');
  git('commit', '-q', '-m', 'base');
  git('checkout', '-q', '-b', `studio/${slug}`);
  fs.mkdirSync(path.join(repo, 'docs'));
  for (let i = 1; i <= extra; i++) {
    fs.writeFileSync(path.join(repo, 'docs', 'design.md'), `# design\n\nrevision ${i}\n`);
    git('add', '.');
    git('commit', '-q', '-m', `rev ${i}`);
  }
  return {
    base, repo, git,
    cleanup: () => {
      if (saved.g === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = saved.g;
      if (saved.s === undefined) delete process.env.GIT_CONFIG_NOSYSTEM; else process.env.GIT_CONFIG_NOSYSTEM = saved.s;
      fs.rmSync(base, { recursive: true, force: true });
    },
  };
}
