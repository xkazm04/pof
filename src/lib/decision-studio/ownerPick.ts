/**
 * Server-only: what a pick was, for the agent. The pick's inbox item holds one sentence; this joins it (by
 * `studio_explorations.pick_inbox_id`) to the exploration, the option, the owner's notes and the option's files, so
 * the agent can open what was picked.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileInsideDir, roundDir } from './fileArea';
import { pickedIds } from './kept';
import { getStudioDb, type ExplorationRow } from './studioDb';

/** One file of an option. A variant's files live in its round folder, which is Poof's, never the game's. */
export interface VariantFile { path: string; folder: 'Poof'; gone?: boolean }

export function variantFiles(gameId: string, explorationId: string, roundId: string, files: readonly string[]): VariantFile[] {
  const dir = roundDir(gameId, explorationId, roundId);
  return files.map((f) => {
    const abs = path.join(dir, ...f.split('/'));
    return { path: abs, folder: 'Poof' as const, ...(fs.existsSync(abs) && fileInsideDir(dir, f) ? {} : { gone: true }) };
  });
}

/** One of several kept options: what it is, the owner's note on it and its files. */
export interface KeptOption { round: number; variantId: string; label: string; summary: string; body?: string; note?: string; files: VariantFile[] }

/** A kept set has its first option in `round` .. `files` too, so an older reader still reads a real pick. */
export interface PickDetail {
  explorationId: string;
  dimension: string;
  question: string;
  round: number;
  variantId: string;
  label: string;
  summary: string;
  body?: string;
  /** The owner's note on the picked option. */
  note?: string;
  /** Their latest note on the question (a note sent with the pick is one). */
  ownerNote?: string;
  /** Set when several options were kept: all of them, the first included, in order of round and label. */
  kept?: KeptOption[];
  /** Every other option they marked or wrote on. */
  others: { round: number; label: string; verdict: string; note?: string }[];
  files: VariantFile[];
}

type Row = { id: string; round_id: string; n: number; label: string; summary: string; body: string | null; note: string | null; verdict: string; files_json: string | null };

function listOf(json: string | null): string[] {
  try {
    const v: unknown = json ? JSON.parse(json) : [];
    return Array.isArray(v) ? v.filter((f): f is string => typeof f === 'string') : [];
  } catch {
    return [];
  }
}

/** The pick a click item stands for, or undefined for any other click. */
export function pickDetail(gameId: string, inboxId: string): PickDetail | undefined {
  const db = getStudioDb();
  const e = db.prepare('SELECT * FROM studio_explorations WHERE game_id = ? AND pick_inbox_id = ?').get(gameId, inboxId) as ExplorationRow | undefined;
  if (!e) return undefined;
  const rows = db.prepare(`SELECT v.id, v.round_id, r.n, v.label, v.summary, v.body, v.note, v.verdict, v.files_json
    FROM studio_variants v JOIN studio_rounds r ON r.id = v.round_id WHERE r.exploration_id = ? ORDER BY r.n, v.position`).all(e.id) as Row[];
  const p = rows.find((v) => v.id === e.picked_variant_id);
  if (!p) return undefined;
  const ids = new Set(pickedIds(e));
  const option = (v: Row): KeptOption => ({
    round: v.n, variantId: v.id, label: v.label, summary: v.summary, ...(v.body ? { body: v.body } : {}), ...(v.note ? { note: v.note } : {}),
    files: variantFiles(gameId, e.id, v.round_id, listOf(v.files_json)),
  });
  return {
    explorationId: e.id, dimension: e.dimension, question: e.question, round: p.n, variantId: p.id, label: p.label, summary: p.summary,
    ...(p.body ? { body: p.body } : {}), ...(p.note ? { note: p.note } : {}), ...(e.owner_note ? { ownerNote: e.owner_note } : {}),
    ...(ids.size > 1 ? { kept: rows.filter((v) => ids.has(v.id)).map(option) } : {}),
    others: rows.filter((v) => !ids.has(v.id) && (v.verdict !== 'none' || v.note))
      .map((v) => ({ round: v.n, label: v.label, verdict: v.verdict, ...(v.note ? { note: v.note } : {}) })),
    files: variantFiles(gameId, e.id, p.round_id, listOf(p.files_json)),
  };
}
