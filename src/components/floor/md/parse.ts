/**
 * The Floor Plan's one Markdown reader (port of the prototype's `md.js`, Q0 C96 / D42). It parses into a small tree
 * that `Markdown.tsx` renders as React elements, so data text is never HTML: every character reaches the page as a
 * text node ("escape first" by construction). Only what the staged notes use is supported: headings, paragraphs
 * with hard breaks, bullet and numbered lists, block quotes, pipe tables, rules; inline code, bold, italic,
 * strikethrough and links (web, mail, in-page and relative targets only; anything else stays text).
 */

export type MdInline =
  | { t: 'text'; v: string }
  | { t: 'code'; v: string }
  | { t: 'strong' | 'em' | 'del'; c: MdInline[] }
  | { t: 'link'; href: string; c: MdInline[] }
  | { t: 'br' };

export type MdBlock =
  | { t: 'h'; level: number; c: MdInline[] }
  | { t: 'p'; lines: MdInline[][] }
  /** `start`: a numbered list that does not begin at 1. */
  | { t: 'ul' | 'ol'; items: MdInline[][]; start?: number }
  | { t: 'quote'; c: MdBlock[] }
  | { t: 'table'; head: MdInline[][]; rows: MdInline[][][] }
  | { t: 'hr' };

/** Link targets the page may follow: web, mail, in-page and relative. `javascript:`, `data:` and the rest stay text. */
export function safeUrl(u: string): boolean {
  return /^(https?:\/\/|mailto:|#|\.{0,2}\/)[^\s]*$/i.test(u) && !/^\s*(javascript|data|vbscript):/i.test(u);
}

interface Rule { re: RegExp; make: (m: RegExpExecArray) => MdInline | null; pre?: (m: RegExpExecArray) => string }

/* Order matters: code first (its content is literal), then links, bold, italic, strike (the prototype's order). */
const RULES: readonly Rule[] = [
  { re: /`([^`\n]+)`/, make: (m) => ({ t: 'code', v: m[1] }) },
  { re: /\[([^\]\n]+)\]\(([^)\s]+)\)/, make: (m) => (safeUrl(m[2]) ? { t: 'link', href: m[2], c: parseInline(m[1]) } : null) },
  { re: /\*\*([^*\n]+?)\*\*/, make: (m) => ({ t: 'strong', c: parseInline(m[1]) }) },
  { re: /(^|[^\w])__([^_\n]+?)__(?!\w)/, pre: (m) => m[1], make: (m) => ({ t: 'strong', c: parseInline(m[2]) }) },
  { re: /(^|[^\w*])\*([^*\s][^*\n]*?)\*(?![\w*])/, pre: (m) => m[1], make: (m) => ({ t: 'em', c: parseInline(m[2]) }) },
  { re: /(^|[^\w])_([^_\s][^_\n]*?)_(?!\w)/, pre: (m) => m[1], make: (m) => ({ t: 'em', c: parseInline(m[2]) }) },
  { re: /~~([^~\n]+)~~/, make: (m) => ({ t: 'del', c: parseInline(m[1]) }) },
];

/** One line of inline Markdown as a tree. The earliest match of any rule wins; ties go to the rule listed first. */
export function parseInline(text: string): MdInline[] {
  const out: MdInline[] = [];
  let rest = String(text ?? '');
  while (rest) {
    let best: { m: RegExpExecArray; rule: Rule; at: number } | null = null;
    for (const rule of RULES) {
      const m = rule.re.exec(rest);
      if (!m) continue;
      const at = m.index + (rule.pre ? rule.pre(m).length : 0);
      if (!best || at < best.at) best = { m, rule, at };
    }
    const node = best ? best.rule.make(best.m) : null;
    if (!best || !node) {
      if (!best) { out.push({ t: 'text', v: rest }); break; }
      // An unsafe link stays text: emit it verbatim and continue after it.
      const end = best.m.index + best.m[0].length;
      out.push({ t: 'text', v: rest.slice(0, end) });
      rest = rest.slice(end);
      continue;
    }
    if (best.at > 0) out.push({ t: 'text', v: rest.slice(0, best.at) });
    out.push(node);
    rest = rest.slice(best.m.index + best.m[0].length);
  }
  return merge(out);
}

function merge(nodes: MdInline[]): MdInline[] {
  const out: MdInline[] = [];
  for (const n of nodes) {
    const last = out[out.length - 1];
    if (n.t === 'text' && last?.t === 'text') out[out.length - 1] = { t: 'text', v: last.v + n.v };
    else if (!(n.t === 'text' && n.v === '')) out.push(n);
  }
  return out;
}

const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isRule = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUM = /^\s*\d+[.)]\s+(.*)$/;
/** The next line that is not blank, from `i`. */
const nextLine = (lines: readonly string[], i: number): number => { let j = i; while (j < lines.length && !lines[j].trim()) j++; return j; };

/** Block Markdown as a tree (headings shift down three levels, as the prototype did: a note never outranks its page). */
export function parseMarkdown(text: string | undefined | null): MdBlock[] {
  if (text == null || text === '') return [];
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const out: MdBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(l);
    if (h) { out.push({ t: 'h', level: Math.min(6, h[1].length + 3), c: parseInline(h[2].replace(/\s+#+\s*$/, '')) }); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push({ t: 'hr' }); i++; continue; }
    if (/^\s*\|/.test(l) && i + 1 < lines.length && isRule(lines[i + 1])) {
      const head = cells(l);
      i += 2;
      const rows: MdInline[][][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { const r = cells(lines[i]); rows.push(head.map((_, j) => parseInline(r[j] ?? ''))); i++; }
      out.push({ t: 'table', head: head.map(parseInline), rows });
      continue;
    }
    if (/^\s*>/.test(l)) {
      const q: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
      out.push({ t: 'quote', c: parseMarkdown(q.join('\n')) });
      continue;
    }
    if (BULLET.test(l) || NUM.test(l)) {
      const re = BULLET.test(l) ? BULLET : NUM;
      const items: string[] = [], start = re === NUM ? parseInt(l, 10) : 1;
      // Blank lines between two items leave them in one list, so its numbers run on.
      for (;;) {
        const at = nextLine(lines, i);
        if (at > i && at < lines.length && re.test(lines[at])) i = at;
        if (i >= lines.length || !(re.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) break;
        const m = re.exec(lines[i]);
        if (m) items.push(m[1]); else items[items.length - 1] += ' ' + lines[i].trim();
        i++;
      }
      out.push({ t: re === BULLET ? 'ul' : 'ol', items: items.map(parseInline), ...(start === 1 ? {} : { start }) });
      continue;
    }
    const p: string[] = [];
    while (
      i < lines.length && lines[i].trim() && !/^(#{1,6})\s/.test(lines[i]) && !/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) && !(/^\s*\|/.test(lines[i]) && isRule(lines[i + 1] ?? ''))
    ) { p.push(lines[i]); i++; }
    out.push({ t: 'p', lines: p.map(parseInline) });
  }
  return out;
}
