/**
 * Server-only (fs, git): what doc/code/diff cards read from a thread's worktree (`GET .../file`). Text only, capped
 * at `FILE_MAX_BYTES` (a longer file or diff comes back cut, `truncated: true`); paths go through the worktree door;
 * git runs through execFile (no shell) with a 10 s budget.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { GIT_TIMEOUT_MS } from '@/lib/studio/board/bindings';
import { isGitRef, lexicalWorktreePath, resolveWorktreeFile } from '@/lib/studio/board/worktreePath';

export const FILE_MAX_BYTES = 400_000;

export interface WorktreeText { path: string; text: string; truncated: boolean }
export type FileReadResult = { ok: true; file: WorktreeText } | { ok: false; status: 400 | 404 | 415 | 500; reason: string };

/** A NUL in the first 8 KB is the usual binary sniff (git's own). */
const looksBinary = (buf: Buffer) => buf.subarray(0, 8192).includes(0);

export function readWorktreeText(worktree: string, rel: string): FileReadResult {
  const r = resolveWorktreeFile(worktree, rel);
  if (!r.ok) return { ok: false, status: /not in the worktree|not a file/.test(r.reason) ? 404 : 400, reason: r.reason };
  const fd = fs.openSync(r.file, 'r');
  try {
    const len = Math.min(r.size, FILE_MAX_BYTES);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, 0);
    if (looksBinary(buf)) return { ok: false, status: 415, reason: `${rel} is not a text file` };
    return { ok: true, file: { path: rel, text: buf.toString('utf8'), truncated: r.size > FILE_MAX_BYTES } };
  } finally { fs.closeSync(fd); }
}

/** `git diff <base>...HEAD [-- <path>]` in the worktree (three dots: against the merge-base with `base`). */
export function worktreeDiff(worktree: string, base: string, rel?: string): Promise<FileReadResult> {
  if (!isGitRef(base)) return Promise.resolve({ ok: false, status: 400, reason: `${base} is not a git ref name` });
  const args = ['diff', '--no-color', '--no-ext-diff', `${base}...HEAD`];
  if (rel !== undefined) {
    const abs = lexicalWorktreePath(worktree, rel);
    if (typeof abs !== 'string') return Promise.resolve({ ok: false, status: 400, reason: abs.refused });
    args.push('--', rel.split(/[\\/]+/).join('/'));
  }
  return new Promise((resolve) => {
    execFile('git', args, { cwd: worktree, timeout: GIT_TIMEOUT_MS, maxBuffer: 16 * FILE_MAX_BYTES, encoding: 'buffer' }, (err, stdout, stderr) => {
      if (err) {
        const why = Buffer.isBuffer(stderr) ? stderr.toString('utf8').trim() : '';
        resolve({ ok: false, status: 500, reason: `git diff failed: ${why || err.message}` });
        return;
      }
      const out = stdout as Buffer;
      resolve({ ok: true, file: { path: rel ?? '', text: out.subarray(0, FILE_MAX_BYTES).toString('utf8'), truncated: out.length > FILE_MAX_BYTES } });
    });
  });
}
