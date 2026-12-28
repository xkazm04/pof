/**
 * Prompt composition for every council job. Adapters receive the finished prompt; nothing here
 * spawns anything, so the whole file is unit-testable.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { CouncilBrief, CouncilOutput, OutputKind } from '@/lib/council/types';
import type { SeatJob } from '@/lib/council/seats/types';
import { IMAGE_FILE, QA_DIR, SPIKE_ENTRY } from '@/lib/council/seats/common';
import type { Result } from '@/types/result';

const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;
const INLINE_MAX = 30_000;

export const IMAGE_PREFIX =
  'Use your built-in image_gen tool to make exactly ONE image, wide 16:9 landscape (the widest landscape size you have).';

export function isImagePath(p: string): boolean {
  return IMAGE_EXT.test(p);
}

function inlineFile(p: string): string {
  try {
    const t = fs.readFileSync(p, 'utf8');
    return t.length > INLINE_MAX ? `${t.slice(0, INLINE_MAX)}\n[... truncated at ${INLINE_MAX} characters]` : t;
  } catch (e) {
    return `[could not read ${p}: ${(e as Error).message}]`;
  }
}

/** Refs split into images (attached) and text files (inlined). */
export function splitRefs(refs: readonly string[] = []): { images: string[]; texts: string[] } {
  return { images: refs.filter(isImagePath), texts: refs.filter((r) => !isImagePath(r)) };
}

function textRefsBlock(texts: readonly string[]): string {
  if (texts.length === 0) return '';
  return `\n\n## Context files\n${texts.map((t) => `### ${path.basename(t)}\n\`\`\`\n${inlineFile(t)}\n\`\`\``).join('\n\n')}`;
}

function imageRefsLine(images: readonly string[]): string {
  if (images.length === 0) return '';
  return `\n\nReference images (attached; if you cannot see attachments, read the files): ${images.join(', ')}`;
}

function kindInstruction(kind: OutputKind, schema: unknown): string {
  if (kind === 'image') {
    return `After generating, copy the image file into the current working directory as ${IMAGE_FILE} and print its pixel size. Do nothing else.`;
  }
  if (kind === 'spike') {
    return [
      `Build a runnable spike in the current folder: a self-contained \`${SPIKE_ENTRY}\` (plus any asset files beside it) that opens straight from disk in a browser.`,
      'No network at runtime: no CDN scripts, no remote fonts, no fetches to other hosts. Inline or bundle everything you need.',
      'Work only inside the current folder; do not read or write anywhere else.',
      `Keep every test artifact (browser profiles, screenshots, scratch files) inside a \`${QA_DIR}/\` subfolder; it is never shown to the owner.`,
      'Finish and reply as soon as the page works: QA briefly, the owner judges. Reply with one line saying what the page shows.',
    ].join(' ');
  }
  if (schema !== undefined) {
    return `Answer with JSON only (no prose, no code fence) that satisfies this JSON schema:\n${JSON.stringify(schema, null, 2)}`;
  }
  return 'Answer in plain text.';
}

/** An `attempts` job: the brief as asked. */
export function attemptJob(brief: CouncilBrief): SeatJob {
  const { images, texts } = splitRefs(brief.refs);
  const lead = brief.kind === 'image' ? `${IMAGE_PREFIX} ` : '';
  const prompt = `${lead}${brief.prompt}${textRefsBlock(texts)}${imageRefsLine(images)}\n\n${kindInstruction(brief.kind, brief.schema)}`;
  return { kind: brief.kind, prompt, ...(images.length ? { images } : {}), ...(brief.kind === 'text' && brief.schema !== undefined ? { json: true } : {}) };
}

/** One output another seat made, as a judge or the synthesizer sees it. `files` are absolute. */
export interface SourceItem {
  id: string;
  label: string;
  kind: OutputKind;
  text?: string;
  files?: string[];
}

export function sourceItem(o: CouncilOutput, runOutDir: string): SourceItem {
  return {
    id: o.id,
    label: o.label,
    kind: o.kind,
    ...(o.text !== undefined ? { text: o.text } : {}),
    ...(o.files ? { files: o.files.map((f) => path.join(runOutDir, ...f.split('/'))) } : {}),
  };
}

function describeItem(it: SourceItem): { block: string; images: string[] } {
  const head = `### Output ${it.id} (variant ${it.label})`;
  if (it.kind === 'image') {
    const imgs = (it.files ?? []).filter(isImagePath);
    return { block: `${head}\nImage file(s): ${imgs.join(', ') || '(none)'}${it.text ? `\nThe seat's note: ${it.text}` : ''}`, images: imgs };
  }
  if (it.kind === 'spike') {
    const entry = (it.files ?? []).find((f) => f.endsWith(SPIKE_ENTRY));
    const src = entry ? inlineFile(entry) : '(no index.html)';
    return { block: `${head}\nA web page; its ${SPIKE_ENTRY} source:\n\`\`\`html\n${src}\n\`\`\``, images: [] };
  }
  return { block: `${head}\n${it.text ?? '(empty)'}`, images: [] };
}

export const SCORES_SHAPE = '{"scores": {"<output id>": {"score": <0-10>, "reason": "<one line>"}}}';

/** A `judge` job: score every listed output (never the judge's own; the runner filters). */
export function judgeJob(brief: CouncilBrief, sourceBrief: CouncilBrief, items: readonly SourceItem[]): SeatJob {
  const parts = items.map(describeItem);
  const images = parts.flatMap((p) => p.images);
  const prompt = [
    'You are judging answers other models gave to the same brief. Judge each on its own merits against the brief; do not reward length.',
    `## The original brief (${sourceBrief.kind})\n${sourceBrief.prompt}`,
    brief.prompt.trim() ? `## How to judge\n${brief.prompt}` : '',
    `## The outputs\n${parts.map((p) => p.block).join('\n\n')}`,
    images.length ? 'The image files are attached; if you cannot see attachments, read each file path above.' : '',
    `## Your answer\nJSON only, no prose, no code fence, exactly one entry per output id above and no others:\n${SCORES_SHAPE}`,
  ].filter(Boolean).join('\n\n');
  return { kind: 'judge', prompt, json: true, ...(images.length ? { images } : {}) };
}

/** A `synthesis` job: fuse the picked outputs into one new output of the brief's kind. */
export function synthesisJob(brief: CouncilBrief, sourceBrief: CouncilBrief, items: readonly SourceItem[]): SeatJob {
  const parts = items.map(describeItem);
  const { images: refImages, texts } = splitRefs(brief.refs);
  const images = [...parts.flatMap((p) => p.images), ...refImages];
  const lead = brief.kind === 'image' ? `${IMAGE_PREFIX} ` : '';
  const prompt = [
    `${lead}Make ONE new answer that fuses the best of the picked answers below into something better than each.`,
    `## The original brief\n${sourceBrief.prompt}`,
    `## Direction and the owner's notes\n${brief.prompt}`,
    `## The picked answers\n${parts.map((p) => p.block).join('\n\n')}${textRefsBlock(texts)}`,
    images.length ? 'The image files are attached as references; if you cannot see attachments, read each file path above.' : '',
    kindInstruction(brief.kind, brief.schema),
  ].filter(Boolean).join('\n\n');
  return { kind: brief.kind, prompt, ...(images.length ? { images } : {}), ...(brief.kind === 'text' && brief.schema !== undefined ? { json: true } : {}) };
}

/** Validate a judge's JSON: one `{score 0-10, reason}` per expected id, nothing else. */
export function parseScores(json: unknown, ids: readonly string[]): Result<Record<string, { score: number; reason: string }>, string> {
  const root = json !== null && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>) : undefined;
  const scores = root && root.scores !== null && typeof root.scores === 'object' && !Array.isArray(root.scores)
    ? (root.scores as Record<string, unknown>) : undefined;
  if (!scores) return { ok: false, error: `judge answer is not ${SCORES_SHAPE}` };
  const out: Record<string, { score: number; reason: string }> = {};
  for (const id of ids) {
    const s = scores[id] as Record<string, unknown> | undefined;
    if (!s || typeof s !== 'object') return { ok: false, error: `judge answer has no score for output ${id}` };
    // `Number` reads null, '' and false as 0: a score the judge did not give must not count as the worst one.
    const given = typeof s.score === 'number' || (typeof s.score === 'string' && s.score.trim() !== '');
    const score = given ? Number(s.score) : NaN;
    if (!Number.isFinite(score) || score < 0 || score > 10) return { ok: false, error: `judge score for ${id} is not a number 0-10` };
    out[id] = { score, reason: typeof s.reason === 'string' ? s.reason : '' };
  }
  const extra = Object.keys(scores).filter((k) => !ids.includes(k));
  if (extra.length) return { ok: false, error: `judge scored outputs it was not given: ${extra.join(', ')}` };
  return { ok: true, data: out };
}
