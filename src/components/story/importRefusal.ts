/**
 * Why a story file was not imported, in words a person can act on. The import route (`POST /api/story/graphs`) answers
 * with one line written for a tool; this reads that line into a headline and its reasons. A line it does not know is
 * not a refusal of the file (the server was busy, the network dropped), so it is shown as it is, with Retry.
 */

export interface ImportRefusal {
  headline: string;
  /** What is wrong, one entry per place in the file. */
  reasons: string[];
  /** The file is not at fault: sending it again may work. */
  retry: boolean;
}

const refused = (headline: string, reasons: string[] = []): ImportRefusal => ({ headline, reasons, retry: false });

export const NOT_JSON = refused('This file is not JSON, so it is not a story file.');

/** The two openings of `formatStoryIssues` (`src/lib/story/importer.ts`); what follows is its list of places. */
const OPENINGS: [RegExp, string][] = [
  [/^variables block failed to parse[^.]*\(.*?\)\. /, 'The variables of this story cannot be read, so nothing was imported.'],
  [/^not a valid pof\.storygraph\/1 document\. /, 'This file is not a story in the pof.storygraph/1 format.'],
];

/** `nodes[0].id: message; nodes[1].id: message (+3 more)`: a new entry starts at a place in the file, not at any "; ". */
function places(list: string): string[] {
  const more = / \(\+(\d+) more\)$/.exec(list);
  const rows = (more ? list.slice(0, more.index) : list).split(/; (?=(?:\(document\)|[\w$-]+(?:\[\d+\]|\.[\w$-]+)*): )/);
  return more ? [...rows, `and ${more[1]} more`] : rows;
}

export function readRefusal(message: string): ImportRefusal {
  for (const [opening, headline] of OPENINGS) {
    const hit = opening.exec(message);
    if (hit) return refused(headline, places(message.slice(hit[0].length)));
  }
  if (message.startsWith('request body must be a JSON')) return NOT_JSON;
  if (message.startsWith('declared contentHash')) return refused('This file was changed after it was exported: its contentHash no longer fits its content. Export it again.', [message]);
  if (/^revision \d+ is /.test(message)) return refused('A newer or different version of this story is already stored.', [message]);
  return { headline: `Could not import the story: ${message}`, reasons: [], retry: true };
}
