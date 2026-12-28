/**
 * The `claude` seat: `claude -p` on the operator's Claude subscription, through the Poof Bridge
 * spawn door (`runChild`: prompt on stdin, metering keys stripped, tree kill by PID on abort).
 *
 * Flags checked against `claude --help` (Claude Code 2.1.352, 2026-12-18): `--model <full name>`,
 * `--effort low|medium|high|xhigh|max`, `--tools`, `--allowedTools`, `--add-dir`,
 * `--permission-mode acceptEdits|dontAsk`, `--restricted` (no code-running tools, settings files
 * ignored, file tools confined to the working directories).
 *
 *  - `text` / `judge`: the Bridge stance (`--tools ""`, one turn, a neutral system prompt) unless
 *    the job has images, in which case the Read tool alone is allowed on the images' folders.
 *  - `image`: refused. Claude Code has no image-generation tool.
 *  - `spike`: Read/Write/Edit/Glob only, `acceptEdits`, cwd = the seat folder, `--add-dir` it;
 *    `--output-format stream-json --verbose` so the seat's transcript shows every step.
 *
 * Every result carries the CLI's stdout/stderr as `transcript`; the runner writes it to the seat's log. A failure carries
 * the tokens too when the CLI named them: the model was used all the same.
 */
import { writeFile } from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import { CLAUDE_STRIP_ENV, childEnv, parseClaudeResult, runChild, withTempDir } from '@pof-std/bridge';
import type { Seat } from '@/lib/council/types';
import { REFS_DIR, SPIKE_ENTRY, listOutputFiles, tailOf, uniqueDirs } from '@/lib/council/seats/common';
import type { SeatAdapter, SeatContext, SeatJob, SeatResult, SeatTranscript } from '@/lib/council/seats/types';

const SPIKE_TOOLS = 'Read,Write,Edit,Glob';
const SPIKE_MAX_TURNS = '60';
const READ_MAX_TURNS = '12';

export const CLAUDE_SEAT_SYSTEM =
  'You are one seat of a design council inside Poof, a game-making tool. Several models answer the same brief '
  + 'independently and the game\'s owner compares the answers side by side. Answer the brief directly and completely, '
  + 'in plain words, with no preamble and no questions back.';

export function claudeModelArgs(seat: Seat): string[] {
  return ['--model', seat.model, ...(seat.effort ? ['--effort', seat.effort] : [])];
}

/** Text and judge calls: no tools, or the Read tool alone on `readDirs`. */
export function claudeTextArgs(seat: Seat, systemFile: string, readDirs: readonly string[]): string[] {
  const read = readDirs.length > 0;
  return [
    '-p',
    '--output-format', 'json',
    '--tools', read ? 'Read' : '',
    ...(read ? ['--allowedTools', 'Read'] : []),
    '--restricted',
    '--strict-mcp-config',
    '--permission-mode', 'dontAsk',
    '--no-session-persistence',
    '--max-turns', read ? READ_MAX_TURNS : '1',
    '--system-prompt-file', systemFile,
    ...readDirs.flatMap((d) => ['--add-dir', d]),
    ...claudeModelArgs(seat),
  ];
}

/**
 * Spike calls: file tools only, edits auto-accepted, confined to the seat folder. `stream-json --verbose`
 * prints one JSON event per message and tool call, so the seat's transcript shows its progress; the last
 * line is the same `result` object `--output-format json` prints, which `parseClaudeResult` reads.
 */
export function claudeSpikeArgs(seat: Seat, seatDir: string): string[] {
  return [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--tools', SPIKE_TOOLS,
    '--allowedTools', SPIKE_TOOLS,
    '--restricted',
    '--strict-mcp-config',
    '--permission-mode', 'acceptEdits',
    '--no-session-persistence',
    '--max-turns', SPIKE_MAX_TURNS,
    '--add-dir', seatDir,
    ...claudeModelArgs(seat),
  ];
}

/** The tokens of the closing `result` line, which `claude -p` prints for an error too. Undefined when it named none. */
function usageOf(stdout: string): SeatResult['usage'] {
  const line = stdout.split('\n').filter((l) => l.trim().startsWith('{')).pop();
  if (!line) return undefined;
  let u: Record<string, unknown>;
  try { u = (JSON.parse(line) as { usage?: Record<string, unknown> }).usage ?? {}; } catch { return undefined; }
  const n = (k: string) => { const v = u[k]; return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0; };
  const inputTokens = n('input_tokens') + n('cache_creation_input_tokens') + n('cache_read_input_tokens');
  const outputTokens = n('output_tokens');
  return inputTokens + outputTokens > 0 ? { inputTokens, outputTokens } : undefined;
}

function fromParsed(stdout: string, wantJson: boolean): SeatResult {
  const r = parseClaudeResult(stdout, wantJson);
  if (!r.ok) return { ok: false, error: r.detail ?? r.reason, usage: usageOf(stdout) };
  return {
    ok: true,
    ...(r.output.text !== undefined ? { text: r.output.text } : {}),
    ...(r.output.json !== undefined ? { json: r.output.json } : {}),
    usage: r.usage,
  };
}

/**
 * Copy reference images into `<seatDir>/_refs/` and return the prompt note naming the copies ('' when none). A name that
 * is taken gets a number (every council image is called `image.png`), so no reference replaces another.
 */
export function copyRefsInto(images: readonly string[], seatDir: string): string {
  if (images.length === 0) return '';
  const dir = path.join(seatDir, REFS_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const names: string[] = [];
  for (const src of images) {
    const { name: stem, ext } = path.parse(src);
    let name = `${stem}${ext}`;
    for (let i = 2; names.some((n) => n.toLowerCase() === `${REFS_DIR}/${name}`.toLowerCase()); i++) name = `${stem}-${i}${ext}`;
    fs.copyFileSync(src, path.join(dir, name));
    names.push(`${REFS_DIR}/${name}`);
  }
  return `\n\nYour reference images are copied into your folder (Read them there; paths outside your folder are refused): ${names.join(', ')}. Do not link to ${REFS_DIR}/ from your page.`;
}

export function claudeSeat(command = 'claude'): SeatAdapter {
  return {
    async run(seat: Seat, job: SeatJob, ctx: SeatContext): Promise<SeatResult> {
      const env = childEnv(CLAUDE_STRIP_ENV);
      if (job.kind === 'image') {
        return { ok: false, error: 'a claude seat cannot make images (Claude Code has no image-generation tool); use a codex seat for image briefs' };
      }
      if (job.kind === 'spike') {
        const args = claudeSpikeArgs(seat, ctx.seatDir);
        // A spike seat may Read only inside its own folder (--restricted), so reference images are copied into
        // `_refs/` there (never listed as outputs) and the prompt says where they are.
        const refNote = copyRefsInto(job.images ?? [], ctx.seatDir);
        const r = await runChild({
          command, args, stdin: job.prompt + refNote, cwd: ctx.seatDir, env, signal: ctx.signal, onSpawn: ctx.onSpawn,
        });
        const transcript: SeatTranscript = { argv: [command, ...args], stdout: r.stdout, stderr: r.stderr, code: r.code };
        if (r.aborted) return { ok: false, error: 'aborted', transcript };
        if (r.spawnError !== undefined) return { ok: false, error: `could not start claude: ${r.spawnError}`, transcript };
        const parsed = fromParsed(r.stdout, false);
        if (!fs.existsSync(path.join(ctx.seatDir, SPIKE_ENTRY))) {
          const why = parsed.ok ? tailOf(parsed.text ?? '', 300) : parsed.error;
          return { ok: false, error: `claude made no ${SPIKE_ENTRY} (exit ${String(r.code)}): ${why || tailOf(r.stderr)}`, usage: parsed.usage, transcript };
        }
        // An error with a page on disk is still an error: the runner keeps the page, named unfinished.
        return parsed.ok
          ? { ...parsed, files: listOutputFiles(ctx.seatDir, ctx.runOutDir, SPIKE_ENTRY), transcript }
          : { ok: false, error: `claude ended in an error after writing ${SPIKE_ENTRY}: ${parsed.error}`, usage: parsed.usage, transcript };
      }
      // text and judge
      return withTempDir(async (dir): Promise<SeatResult> => {
        const systemFile = path.join(dir, 'system.txt');
        await writeFile(systemFile, CLAUDE_SEAT_SYSTEM, 'utf8');
        const images = job.images ?? [];
        const args = claudeTextArgs(seat, systemFile, uniqueDirs(images));
        const r = await runChild({
          command, args, stdin: job.prompt, cwd: dir, env, signal: ctx.signal, onSpawn: ctx.onSpawn,
        });
        const transcript: SeatTranscript = { argv: [command, ...args], stdout: r.stdout, stderr: r.stderr, code: r.code };
        if (r.aborted) return { ok: false, error: 'aborted', transcript };
        if (r.spawnError !== undefined) return { ok: false, error: `could not start claude: ${r.spawnError}`, transcript };
        const parsed = fromParsed(r.stdout, job.json === true);
        if (!parsed.ok && r.code !== 0 && r.stderr.trim()) return { ok: false, error: `claude exited ${String(r.code)}: ${tailOf(r.stderr)}`, usage: parsed.usage, transcript };
        return { ...parsed, transcript };
      });
    },
  };
}
