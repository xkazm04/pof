/**
 * Server-only: who made an option. A blind round keeps its makers until the owner has picked or set the question aside:
 * until then nothing that leaves the server carries them.
 */
import { jsonOf } from '@/lib/floor/door';

/** True once a blind round may say who made what. */
export const makersRevealed = (explorationState: string): boolean => explorationState !== 'exploring';

/** The line under an option: the stored agent or model and effort, the owner's own words, or that nobody recorded it. */
export function makerWords(sourceJson: string | null, roundBy: string): string {
  if (roundBy === 'owner') return 'Your own answer';
  const raw = jsonOf(sourceJson);
  const s = (raw.ok && raw.data && typeof raw.data === 'object' ? raw.data : {}) as { seat?: unknown; model?: unknown; effort?: unknown };
  const word = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const seat = word(s.seat), model = word(s.model), effort = word(s.effort);
  const who = seat && model && seat !== model ? `${seat} (${model})` : seat || model;
  return who ? `Made by ${who}${effort ? `, ${effort} effort` : ''}` : 'Maker not recorded';
}
