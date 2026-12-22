/**
 * Where the connected records of a page would stand, when the list they are looked up in could not be read: said in a
 * sentence, because a page without links reads as a record connected to nothing.
 */
import type { Directory } from './directory';
import { Section } from './parts';

export function LinksUnread({ dir }: { dir: Directory | null }) {
  return dir?.failed ? <Section title="Connected"><p role="status">The connected records could not be listed just now. Browse reads the list again.</p></Section> : null;
}
