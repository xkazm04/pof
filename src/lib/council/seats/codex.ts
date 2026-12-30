/**
 * The `codex` seat: `codex exec` on the operator's ChatGPT subscription, through the Poof Bridge
 * spawn door (`runChild`: prompt on stdin, metering keys stripped, tree kill by PID on abort).
 *
 * Flags checked against `codex exec --help` (codex-cli 0.177.4, 2026-12-18): `-m <model>`, the
 * reasoning effort as `-c model_reasoning_effort=<level>` (the help names that override; there is
 * no dedicated effort flag), `-i <FILE>...` (variadic, hence the `--` before the stdin `-`),
 * `-s read-only|workspace-write`, `-C <dir>`, `--json`, `-o <file>`.
 *
 *  - `text` / `judge`: the Bridge stance (`codexArgs`: read-only sandbox, tool features off, an
 *    empty temp working dir) plus the model, the effort and any images as `-i`.
 *  - `image`: the `codex-draw.mjs` pattern: built-in image_gen, `-s workspace-write -C <seat dir>`,
 *    refs as `-i`, the picture copied to `image.png` in the seat folder.
 *  - `spike`: a coding task, `-s workspace-write -C <seat dir>`; must leave `index.html` there.
 */
import { readFile } from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import { childEnv, codexArgs, parseCodexEvents, parseJsonAnswer, runChild, withTempDir } from '@pof-std/bridge';
import type { Seat } from '@/lib/council/types';
import { IMAGE_FILE, SPIKE_ENTRY, listOutputFiles, tailOf } from '@/lib/council/seats/common';
import type { SeatAdapter, SeatContext, SeatJob, SeatResult, SeatTranscript } from '@/lib/council/seats/types';

const STRIP_ENV = ['OPENAI_API_KEY', 'CODEX_API_KEY'];

export function codexModelArgs(seat: Seat): string[] {
  return ['-m', seat.model, ...(seat.effort ? ['-c', `model_reasoning_effort=${seat.effort}`] : [])];
}

/** Text and judge calls: the Bridge's no-tools stance with the seat's model, effort and images. */
export function codexTextArgs(seat: Seat, workDir: string, lastFile: string, images: readonly string[]): string[] {
  const base = codexArgs(workDir, lastFile);
  // codexArgs ends with the stdin marker `-`; the variadic -i must be closed with `--` before it.
  return [...base.slice(0, -1), ...codexModelArgs(seat), ...images.flatMap((i) => ['-i', i]), '--', '-'];
}

/** Image and spike calls: a writable sandbox confined to the seat folder. */
export function codexWorkArgs(seat: Seat, seatDir: string, lastFile: string, images: readonly string[]): string[] {
  return [
    'exec',
    '--skip-git-repo-check',
    '-s', 'workspace-write',
    '--ephemeral',
    '--color', 'never',
    '--json',
    '-C', seatDir,
    '-o', lastFile,
    ...codexModelArgs(seat),
    ...images.flatMap((i) => ['-i', i]),
    '--', '-',
  ];
}

function usageOf(stdout: string): { inputTokens?: number; outputTokens?: number } {
  const ev = parseCodexEvents(stdout);
  return {
    ...(ev.inputTokens !== undefined ? { inputTokens: ev.inputTokens } : {}),
    ...(ev.outputTokens !== undefined ? { outputTokens: ev.outputTokens } : {}),
  };
}

export function codexSeat(command = 'codex'): SeatAdapter {
  return {
    run: (seat: Seat, job: SeatJob, ctx: SeatContext): Promise<SeatResult> =>
      withTempDir(async (dir): Promise<SeatResult> => {
        const env = childEnv(STRIP_ENV);
        const lastFile = path.join(dir, 'last-message.txt');
        const images = job.images ?? [];
        if (job.kind === 'image' || job.kind === 'spike') {
          const args = codexWorkArgs(seat, ctx.seatDir, lastFile, images);
          const r = await runChild({
            command, args, stdin: job.prompt, cwd: ctx.seatDir, env, signal: ctx.signal, onSpawn: ctx.onSpawn,
          });
          const transcript: SeatTranscript = { argv: [command, ...args], stdout: r.stdout, stderr: r.stderr, code: r.code };
          if (r.aborted) return { ok: false, error: 'aborted', transcript };
          if (r.spawnError !== undefined) return { ok: false, error: `could not start codex: ${r.spawnError}`, transcript };
          const entry = job.kind === 'image' ? IMAGE_FILE : SPIKE_ENTRY;
          const text = (await readFile(lastFile, 'utf8').catch(() => '')).trim();
          if (!fs.existsSync(path.join(ctx.seatDir, entry))) {
            const ev = parseCodexEvents(r.stdout);
            return { ok: false, error: `codex made no ${entry} (exit ${String(r.code)}): ${ev.error ?? (text || tailOf(r.stderr || r.stdout))}`, usage: usageOf(r.stdout), transcript };
          }
          if (r.code !== 0) {
            const ev = parseCodexEvents(r.stdout);
            return { ok: false, error: `codex ended in an error after writing ${entry} (exit ${String(r.code)}): ${ev.error ?? tailOf(r.stderr || r.stdout)}`, usage: usageOf(r.stdout), transcript };
          }
          const files = job.kind === 'image' ? [path.relative(ctx.runOutDir, path.join(ctx.seatDir, IMAGE_FILE)).split(path.sep).join('/')] : listOutputFiles(ctx.seatDir, ctx.runOutDir, SPIKE_ENTRY);
          return { ok: true, files, ...(text ? { text } : {}), usage: usageOf(r.stdout), transcript };
        }
        // text and judge: an empty work dir inside the temp dir.
        const work = path.join(dir, 'work');
        fs.mkdirSync(work);
        const args = codexTextArgs(seat, work, lastFile, images);
        const r = await runChild({
          command, args, stdin: job.prompt, cwd: work, env, signal: ctx.signal, onSpawn: ctx.onSpawn,
        });
        const transcript: SeatTranscript = { argv: [command, ...args], stdout: r.stdout, stderr: r.stderr, code: r.code };
        if (r.aborted) return { ok: false, error: 'aborted', transcript };
        if (r.spawnError !== undefined) return { ok: false, error: `could not start codex: ${r.spawnError}`, transcript };
        const ev = parseCodexEvents(r.stdout);
        const fromFile = await readFile(lastFile, 'utf8').catch(() => undefined);
        const text = (fromFile ?? ev.lastMessage ?? '').trim();
        if (r.code !== 0 || text === '') return { ok: false, error: `codex exited ${String(r.code)}: ${ev.error ?? tailOf(r.stderr || r.stdout)}`, usage: usageOf(r.stdout), transcript };
        if (job.json) {
          const parsed = parseJsonAnswer(text);
          if (!parsed.ok) return { ok: false, error: parsed.detail, usage: usageOf(r.stdout), transcript };
          return { ok: true, text, json: parsed.value, usage: usageOf(r.stdout), transcript };
        }
        return { ok: true, text, usage: usageOf(r.stdout), transcript };
      }),
  };
}
