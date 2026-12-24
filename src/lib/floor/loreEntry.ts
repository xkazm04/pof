/**
 * One entry of a game's lore as a thing an agent is asked about (client-safe, pure): its key, its word, and the rule
 * for each kind of hole. The copied request (`components/floor/lore/ask.ts`) and a thought's brief
 * (`lib/dispatch/loreBrief.ts`) read the same rules.
 */

/** The room the lore is read in. */
export const LORE_ROOM = 'codex';

/** Each type of an entry: the word the owner reads, and the list of the lore document that holds it. */
export const LORE_ENTRIES = {
  cast: { word: 'Character', section: 'characters' },
  place: { word: 'Place', section: 'places' },
  faction: { word: 'Faction', section: 'factions' },
  thread: { word: 'Thread', section: 'threads' },
  event: { word: 'Event', section: 'timeline' },
  hole: { word: 'Hole', section: 'gaps' },
} as const;
export type LoreEntryType = keyof typeof LORE_ENTRIES;

/** `<type>:<id>`; ids are unique only within a type. */
export function parseLoreKey(key: string): { type: LoreEntryType; id: string } | null {
  const colon = key.indexOf(':');
  const type = key.slice(0, colon), id = key.slice(colon + 1);
  return colon > 0 && id && Object.hasOwn(LORE_ENTRIES, type) ? { type: type as LoreEntryType, id } : null;
}

/** "Hole: Act 1 has no boss". A key that is no lore key leaves the name as it is. */
export function loreTitle(key: string, name: string): string {
  const at = parseLoreKey(key);
  return at ? `${LORE_ENTRIES[at.type].word}: ${name}` : name;
}

/** Holes only the owner can close: a decision nobody made, a draft nobody approved. */
export const OWNER_HOLES: ReadonlySet<string> = new Set(['open-decision', 'unapproved']);

/**
 * What an agent is to do about a hole of this kind. `owner` is how the reader of the rule is told who that is ("me" in
 * a request the owner pastes, "the owner" in a brief), `can` the same person as the one who approves.
 */
export function holeRule(kind: string, owner: 'me' | 'the owner'): string {
  const can = owner === 'me' ? 'I' : owner;
  switch (kind) {
    case 'open-decision': return `Lay out the options with what each one changes, and ask ${owner} to decide. Do not decide it yourself.`;
    case 'conflict': return `Show ${owner} the two statements side by side and propose which one to keep.`;
    case 'stale': return 'Propose the correction to the document that is out of date.';
    case 'unapproved': return `Show ${owner} each one with what it changes, so ${can} can approve or send it back.`;
    case 'unmeasured': return 'Propose the document or the template slot that should carry it, and draft the first entries.';
    case 'measured-missing': return `Draft it in the document it belongs to, as a proposal ${can} can approve.`;
    default: return `Draft it in the story document it belongs to, as a proposal ${can} can approve.`;
  }
}
