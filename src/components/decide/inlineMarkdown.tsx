/**
 * Inline Markdown for variant text, as a pure parser plus a React renderer: **bold** / __bold__, *italic* / _italic_,
 * `code`, [links](https://...) and backslash escapes. Everything else is plain text, and React escapes it: no HTML is
 * ever injected (a `<script>` in a body shows as the literal characters). Only http(s) links become anchors, opened in
 * a new tab; any other target (javascript:, data:, a relative path) keeps just its label as text.
 */
import type { ReactNode } from 'react';

export type InlineNode =
  | { t: 'text'; v: string }
  | { t: 'code'; v: string }
  | { t: 'strong' | 'em'; c: InlineNode[] }
  | { t: 'link'; href: string; c: InlineNode[] };

const SAFE_HREF = /^https?:\/\/[^\s]+$/i;
const LINK = /^\[([^\]\n]+)\]\(([^()\s]+)\)/;
const ESCAPABLE = '\\`*_[]()#';
const WORD = /[\p{L}\p{N}]/u;

/** Where a run opened by `delim` at `from` closes (the delimiter's start), or -1. */
function closeAt(s: string, delim: string, from: number): number {
  const single = delim.length === 1;
  for (let j = s.indexOf(delim, from); j !== -1; j = s.indexOf(delim, j + 1)) {
    if (j === from) continue; // empty run
    if (/\s/.test(s[j - 1])) continue; // a closer is not preceded by a space
    if (single && s[j + 1] === delim) { j++; continue; } // part of a double delimiter
    if (delim[0] === '_' && WORD.test(s[j + delim.length] ?? '')) continue; // snake_case is not emphasis
    return j;
  }
  return -1;
}

export function parseInline(s: string): InlineNode[] {
  const out: InlineNode[] = [];
  let buf = '';
  const flush = () => { if (buf) out.push({ t: 'text', v: buf }); buf = ''; };
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '\\' && ESCAPABLE.includes(s[i + 1] ?? '')) { buf += s[i + 1]; i += 2; continue; }
    if (ch === '`') {
      const j = s.indexOf('`', i + 1);
      if (j > i + 1) { flush(); out.push({ t: 'code', v: s.slice(i + 1, j) }); i = j + 1; continue; }
    }
    if (ch === '[') {
      const m = LINK.exec(s.slice(i));
      if (m) {
        flush();
        const c = parseInline(m[1]);
        if (SAFE_HREF.test(m[2])) out.push({ t: 'link', href: m[2], c }); else out.push(...c);
        i += m[0].length;
        continue;
      }
    }
    if (ch === '*' || ch === '_') {
      const delim = s[i + 1] === ch ? ch + ch : ch;
      const opens = !/\s/.test(s[i + delim.length] ?? ' ') && !(ch === '_' && WORD.test(s[i - 1] ?? ''));
      const j = opens ? closeAt(s, delim, i + delim.length) : -1;
      if (j !== -1) {
        flush();
        out.push({ t: delim.length === 2 ? 'strong' : 'em', c: parseInline(s.slice(i + delim.length, j)) });
        i = j + delim.length;
        continue;
      }
      buf += delim;
      i += delim.length;
      continue;
    }
    buf += ch;
    i++;
  }
  flush();
  return out;
}

/** The text a reader sees, without the Markdown marks (for a title attribute or an aria label). */
export function plainInline(s: string): string {
  const walk = (ns: InlineNode[]): string => ns.map((n) => ('v' in n ? n.v : walk(n.c))).join('');
  return walk(parseInline(s));
}

function renderNodes(ns: InlineNode[]): ReactNode[] {
  return ns.map((n, k) => {
    switch (n.t) {
      case 'text': return n.v;
      case 'code': return <code key={k} className="dc-code">{n.v}</code>;
      case 'strong': return <strong key={k}>{renderNodes(n.c)}</strong>;
      case 'em': return <em key={k}>{renderNodes(n.c)}</em>;
      case 'link': return <a key={k} className="dc-md-link" href={n.href} target="_blank" rel="noopener noreferrer">{renderNodes(n.c)}</a>;
    }
  });
}

/** A line of variant text with its inline Markdown drawn. */
export function Inline({ text }: { text: string }) {
  return <>{renderNodes(parseInline(text))}</>;
}
