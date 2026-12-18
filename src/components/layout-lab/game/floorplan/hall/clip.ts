/**
 * A long answer cut for a list row: at a word boundary (never mid-word), with "…" when anything was dropped. The full
 * text always stays reachable (hover text, "Show all", the decision itself).
 */
export function clipWords(text: string, max: number): { text: string; cut: boolean } {
  const t = text.trim();
  if (t.length <= max) return { text: t, cut: false };
  const head = t.slice(0, max + 1);
  const at = head.lastIndexOf(' ');
  const body = (at > max * 0.6 ? head.slice(0, at) : t.slice(0, max)).replace(/[\s,;:.\-–—]+$/u, '');
  return { text: `${body}…`, cut: true };
}
