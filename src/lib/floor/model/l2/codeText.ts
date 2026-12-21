/**
 * Paths, commands, variables and data names inside a sentence somebody wrote. The decision page keeps the owner's exact
 * words, so there they stay in place and are set as code (`codeParts`); a row or a summary leaves them out and says so
 * with an ellipsis (`withoutCode`), because the page behind it has the full sentence. Pure.
 */
const EXT = '(?:mjs|cjs|js|jsx|ts|tsx|json|jsonl|md|py|gd|tscn|tres|godot|cpp|h|cs|uasset|umap|log|png|jpg|webp|ico|exe|ps1|sh|ya?ml|toml|ini|txt|csv|sqlite|db)';
const RULES: readonly string[] = [
  String.raw`https?:\/\/[^\s,;)]+`,
  String.raw`"?\$[A-Z][A-Z0-9_]+"?`,
  String.raw`[A-Za-z]:[\\/][^\s,;)]*`,
  String.raw`(?:res|file):\/\/[^\s,;)]+`,
  // a command: `node tools/x.mjs --flag`
  String.raw`\b(?:node|npm|npx|python|git)(?: run)? [\w./-]+\.(?:mjs|js|ts|py)\b(?: --[\w-]+(?:=[^\s,;)]*)?)*`,
  String.raw`(?<![\w-])--[a-z][\w-]*(?:=[^\s,;)]*)?`,
  // a data contract and its version
  String.raw`\b[a-z]+(?:\.[a-z][\w-]*)+\/\d+\b`,
  // a path: placeholders, a leading ~, a known folder, or a file at its end
  String.raw`~\/[^\s,;)]+`,
  String.raw`(?:[\w.*-]+\/)*(?:[\w.*-]*<[\w-]+>[\w.*-]*)(?:\/[\w.*<>-]*)*`,
  String.raw`(?:[\w.-]+\/)+[\w.*-]+\.${EXT}\b(?::\d+(?:-\d+)?)?`,
  String.raw`(?<![\w/])(?:build|docs|project|tools|src|assets|scripts|steam|evidence|addons|art_src)\/(?:[\w.*-]+\/?)*`,
  String.raw`\b[\w-]+(?:\.[\w-]+)*\.${EXT}\b(?::\d+(?:-\d+)?)?`,
  // a data name, a commit
  String.raw`\b[A-Za-z0-9]+(?:_[A-Za-z0-9]+)+\b`,
  String.raw`\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{8,40}\b`,
];
const CODE = new RegExp(RULES.join('|'), 'g');

export interface TextPart { text: string; code: boolean }

/** The text in order, cut into words and code; joined again it is the same text, character for character. */
export function codeParts(text: string): TextPart[] {
  const out: TextPart[] = [];
  let at = 0;
  for (const m of text.matchAll(CODE)) {
    // A full stop, quote or slash that closes the sentence is not part of the name.
    const hit = m[0].replace(/[.,:'\u2019]+$/, '');
    if (!hit) continue;
    if (m.index > at) out.push({ text: text.slice(at, m.index), code: false });
    out.push({ text: hit, code: true });
    at = m.index + hit.length;
  }
  if (at < text.length) out.push({ text: text.slice(at), code: false });
  return out;
}

export const hasCode = (text: string): boolean => codeParts(text).some((p) => p.code);

const MORE = '\u2026';
/** Sentences, and the clauses a semicolon parts, each with the mark that ends it. */
const CLAUSE = /[^.;!?]*(?:[.;!?](?!\s|$)[^.;!?]*)*(?:[.;!?]+(?=\s|$)|$)\s*/g;

/** A lower-case data name reads as its words: `play_pass`. */
const NAME = /^[a-z]+(?:_[a-z]+)+$/;
const spoken = (text: string): string => codeParts(text).map((p) => (p.code && NAME.test(p.text) ? p.text.replaceAll('_', ' ') : p.text)).join('');

/**
 * The text without what only a tool reads (a plain data name reads as its words): a bracket that holds code goes, then
 * any clause that still does. A clause left out carries an ellipsis. Undefined when its
 * opening clause goes: what follows would hang in the air.
 */
export function withoutCode(text: string): string | undefined {
  const said = spoken(text);
  if (!hasCode(said)) return said;
  const open = said.replace(/\s*\([^()]*\)/g, (b) => (hasCode(b) ? '' : b));
  const kept = (open.match(CLAUSE) ?? []).filter(Boolean).map((c) => (hasCode(c) ? MORE : c.trim()));
  // Without its opening clause the rest has no subject ("it refuses ...").
  if (kept[0] === MORE) return undefined;
  const out = kept.filter((c, i) => c !== MORE || kept[i - 1] !== MORE).join(' ').replace(/;(?= \u2026|$)/g, '').trim();
  return out || undefined;
}

/** What a row says of a written ruling; one made of commands alone is named as such, never as unwritten. */
export const rowWords = (text: string): string => withoutCode(text) ?? 'Written as commands and file names. Open it to read them.';
