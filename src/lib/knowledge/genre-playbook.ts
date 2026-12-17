/**
 * Genre playbook rules for new-game prompts.
 *
 * The rules are distilled from `docs/knowledge/genres/*.md` (mined from fresh GitHub game repos) by
 * `scripts/genre-intel/gen-rules.mjs` into a static module, so the reader works in client and server bundles.
 * `buildProjectContextHeader` calls `formatGenrePlaybook` when `opts.genre` is set; it returns '' for an
 * omitted or unknown genre, so callers can inject unconditionally.
 */
import { GENRE_PLAYBOOKS, type GenrePlaybookEntry } from './genre-playbook.generated';

export type { GenrePlaybookEntry };

export const GENRE_IDS: readonly string[] = GENRE_PLAYBOOKS.map((g) => g.id);

export function getGenrePlaybook(genre: string | undefined): GenrePlaybookEntry | undefined {
  if (!genre) return undefined;
  return GENRE_PLAYBOOKS.find((g) => g.id === genre);
}

/** Render a genre's rules as a `## Genre Playbook` markdown block ('' when the genre is omitted or unknown). */
export function formatGenrePlaybook(genre: string | undefined): string {
  const entry = getGenrePlaybook(genre);
  if (!entry || entry.rules.length === 0) return '';
  return `## Genre Playbook: ${entry.name}\n${entry.rules.map((r) => `- ${r}`).join('\n')}`;
}
