/**
 * Seat transcripts: every seat's CLI stdout + stderr land in `<runOutDir>/_logs/<seatId>.log`, outside
 * the seat's own folder so a transcript never lands in a round. The runner writes a header when the
 * seat is queued, a line when it holds a slot, and the CLI output (capped, head + tail) when it ends,
 * whatever the outcome (done, failed, timed out, cancelled). Writing a log never fails a seat.
 *
 * The CLI output reaches the file when the seat ends, not line by line: the Bridge's `runChild` has no
 * output callback (it hands back the buffered stdout/stderr, also on abort).
 */
import fs from 'node:fs';
import path from 'node:path';
import { logger } from '@/lib/logger';
import type { Seat } from '@/lib/council/types';
import type { SeatTranscript } from '@/lib/council/seats/types';

export const LOG_DIR = '_logs';
/** Per stream (stdout, stderr): about 2 MB per log in all. */
export const LOG_STREAM_MAX_CHARS = 1024 * 1024;

/** The log's path relative to the run's outDir, as `CouncilOutput.log` records it. */
export function seatLogRel(seatId: string): string {
  return `${LOG_DIR}/${seatId}.log`;
}

function logPath(runOutDir: string, seatId: string): string {
  return path.join(runOutDir, LOG_DIR, `${seatId}.log`);
}

/** Keep the first quarter and the last three quarters of an over-long text, with a marker between. */
export function capText(text: string, max = LOG_STREAM_MAX_CHARS): string {
  if (text.length <= max) return text;
  const head = Math.floor(max / 4);
  const tail = max - head;
  return `${text.slice(0, head)}\n[... ${text.length - max} characters cut ...]\n${text.slice(-tail)}`;
}

function write(runOutDir: string, seatId: string, text: string, append: boolean): void {
  try {
    const p = logPath(runOutDir, seatId);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    if (append) fs.appendFileSync(p, text, 'utf8');
    else fs.writeFileSync(p, text, 'utf8');
  } catch (e) {
    logger.warn(`council: could not write the transcript of seat ${seatId}`, e);
  }
}

/** Start (truncate) the seat's log with who it is. */
export function startSeatLog(runOutDir: string, seat: Seat, jobKind: string, at: string): void {
  write(runOutDir, seat.id, `# council seat ${seat.id}: ${seat.label} (${seat.cli} ${seat.model}${seat.effort ? ` effort ${seat.effort}` : ''}), ${jobKind} job\n# queued ${at}\n`, false);
}

export function noteSeatLog(runOutDir: string, seatId: string, line: string): void {
  write(runOutDir, seatId, `# ${line}\n`, true);
}

/** Append the CLI's output (capped) and the outcome. */
export function finishSeatLog(runOutDir: string, seatId: string, transcript: SeatTranscript | undefined, outcome: string, at: string): void {
  const parts: string[] = [];
  if (transcript) {
    if (transcript.argv) parts.push(`# argv: ${transcript.argv.join(' ')}`);
    if (transcript.code !== undefined) parts.push(`# exit: ${String(transcript.code)}`);
    parts.push('## stdout', capText(transcript.stdout), '## stderr', capText(transcript.stderr));
  } else {
    parts.push('# (no CLI output: the seat never started a child, or its adapter kept none)');
  }
  parts.push(`# ended ${at}: ${outcome}`);
  write(runOutDir, seatId, `${parts.join('\n')}\n`, true);
}
