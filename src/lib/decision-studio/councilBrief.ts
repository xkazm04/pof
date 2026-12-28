/**
 * Server-only: what every seat of a Studio council is told. A seat sees nothing else (no folder, no chat, no page), so
 * the brief carries the game's facts, what is already settled, the owner's reactions so far with the text of what they
 * kept, and their direction. Only what is recorded is said, each part bounded: a long record must not bury the question.
 */
import type Database from 'better-sqlite3';
import { DEFAULT_DIMENSIONS } from '@pof-std/contracts/dimensionSet';
import type { OutputKind } from '@/lib/council/types';
import { parseRuling } from '@/lib/floor/model/l2/dimensionRuling';
import { isSettled, type DecisionState } from '@/lib/floor/states';
import { wireDimension } from '@/lib/game-status/proof';
import { decisionNow } from './decisionNow';
import type { Exploration } from './types';

/** One settled decision's answer, all of them together, and one kept option's text (at most `KEPT_BODIES` of them). */
const ANSWER_MAX = 400;
const SETTLED_MAX = 12_000;
const KEPT_BODY_MAX = 3000;
const KEPT_BODIES = 4;

const ORDER = new Map(DEFAULT_DIMENSIONS.dimensions.map((d, i) => [d.id, { ...d, i }]));
const nameOf = (id: string) => ORDER.get(id)?.label ?? id;
const areaOf = (id: string) => id.split('.')[0];
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** An answer as a reader needs it: the ruling and the owner's note, without where in the Studio it was picked. */
function answerWords(raw: string, max: number): string {
  const r = parseRuling(raw);
  return cut(`${r.text}${r.note ? ` (the owner added: ${r.note})` : ''}`.replace(/\s+/g, ' '), max);
}

const has = (db: Database.Database, table: string) =>
  db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) !== undefined;

function gameFacts(db: Database.Database, gameId: string): string[] {
  const m = has(db, 'gs_meta')
    ? db.prepare('SELECT pitch, genre, engine, phase FROM gs_meta WHERE game_id = ?').get(gameId) as Record<'pitch' | 'genre' | 'engine' | 'phase', string | null> | undefined
    : undefined;
  const line = (word: string, v: string | null | undefined) => (v?.trim() ? [`- ${word}: ${cut(v.trim().replace(/\s+/g, ' '), ANSWER_MAX)}`] : []);
  const facts = [...line('Pitch', m?.pitch), ...line('Genre', m?.genre), ...line('Engine', m?.engine), ...line('Phase', m?.phase)];
  return facts.length ? ['', 'The game:', ...facts] : [];
}

/** The other settled decisions, those of the same area first; what does not fit is counted. */
function settledDecisions(db: Database.Database, gameId: string, dimension: string): string[] {
  if (!has(db, 'gs_decisions')) return [];
  const own = wireDimension(dimension);
  const rows = (db.prepare("SELECT dimension, state, answer FROM gs_decisions WHERE game_id = ? AND answer IS NOT NULL AND answer <> ''").all(gameId) as { dimension: string; state: string; answer: string }[])
    .map((r) => ({ ...r, id: wireDimension(r.dimension) }))
    .filter((r) => r.id !== own && r.state !== 'na' && isSettled(r.state as DecisionState))
    .sort((a, b) => Number(areaOf(b.id) === areaOf(own)) - Number(areaOf(a.id) === areaOf(own))
      || (ORDER.get(a.id)?.i ?? ORDER.size) - (ORDER.get(b.id)?.i ?? ORDER.size) || (a.id < b.id ? -1 : 1));
  const lines: string[] = [];
  let used = 0;
  for (const r of rows) {
    const line = `- ${nameOf(r.id)}: ${answerWords(r.answer, ANSWER_MAX)}`;
    if (used + line.length > SETTLED_MAX) break;
    used += line.length;
    lines.push(line);
  }
  if (!lines.length) return [];
  if (rows.length > lines.length) lines.push(`- and ${rows.length - lines.length} more that are not listed here`);
  return ['', 'What is already settled for this game. Build on it; if your answer needs one of these to change, say which and why:', ...lines];
}

/** The rounds so far, and the whole text of the newest options the owner kept: a summary line alone can not be built on. */
function reactions(ex: Exploration): string[] {
  if (!ex.rounds.length) return [];
  const lines = ['', 'Earlier rounds and the owner\'s reactions ([keep] = they want this, [drop] = they do not):'];
  for (const r of ex.rounds) {
    lines.push(`Round ${r.n} (asked: ${r.direction})`);
    for (const v of r.variants) {
      lines.push(`- ${v.label}${v.verdict !== 'none' ? ` [${v.verdict}]` : ''}: ${v.summary}${v.note ? ` - owner's note: ${v.note}` : ''}`);
    }
  }
  const kept = ex.rounds.flatMap((r) => r.variants.filter((v) => v.verdict === 'keep' && v.body).map((v) => ({ n: r.n, v }))).slice(-KEPT_BODIES);
  for (const { n, v } of kept) lines.push('', `Round ${n} ${v.label}, which the owner kept. Its text:`, cut(v.body ?? '', KEPT_BODY_MAX));
  return lines;
}

/** `ex` as it stands now: with the marks and the note that were sent together with this ask. */
export function councilPrompt(db: Database.Database, ex: Exploration, direction: string, kind: OutputKind): string {
  const now = decisionNow(db, ex.gameId, ex.dimension);
  const name = nameOf(wireDimension(ex.dimension));
  const lines = [
    `You are proposing one variant for a design decision of the game "${ex.gameId}".`,
    `Decision ${name === ex.dimension ? name : `"${name}" (${ex.dimension})`}: ${ex.question}`,
    ...(now.settled && now.answer ? [`The recorded answer today, which the owner is looking at again: ${answerWords(now.answer, KEPT_BODY_MAX)}`] : []),
    ...gameFacts(db, ex.gameId),
    ...settledDecisions(db, ex.gameId, ex.dimension),
    ...reactions(ex),
  ];
  if (ex.ownerNote) lines.push('', `The owner's note on this decision: ${ex.ownerNote}`);
  lines.push('', `The owner's direction for this round: ${direction}`, '');
  if (kind === 'text') lines.push('Answer in plain text. The FIRST line is a one-line answer to the decision, a plain sentence without any formatting; then the trade-offs and rationale.');
  else if (kind === 'image') lines.push('Produce one image that shows your answer to the decision.');
  else lines.push('Produce a self-contained runnable page (index.html plus local assets, no network) that lets the owner try your answer.');
  return lines.join('\n');
}
