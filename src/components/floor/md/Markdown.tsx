/**
 * Renders the Floor Plan's Markdown (`markdown.ts`) as React elements: data text only ever becomes text nodes.
 * `Markdown` draws blocks inside `.md`; `MarkdownInline` draws one line (for quotes and labels).
 */
import { Fragment, type ReactNode } from 'react';
import { parseInline, parseMarkdown, type MdBlock, type MdInline } from './parse';
import styles from './Markdown.module.css';

function inline(nodes: MdInline[]): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.t) {
      case 'text': return <Fragment key={i}>{n.v}</Fragment>;
      case 'code': return <code key={i}>{n.v}</code>;
      case 'strong': return <strong key={i}>{inline(n.c)}</strong>;
      case 'em': return <em key={i}>{inline(n.c)}</em>;
      case 'del': return <del key={i}>{inline(n.c)}</del>;
      case 'link': return <a key={i} href={n.href} target="_blank" rel="noopener noreferrer">{inline(n.c)}</a>;
      case 'br': return <br key={i} />;
    }
  });
}

function block(b: MdBlock, i: number): ReactNode {
  switch (b.t) {
    case 'h': {
      const H = (['h4', 'h5', 'h6'] as const)[Math.max(0, Math.min(2, b.level - 4))];
      return <H key={i} className={styles.h}>{inline(b.c)}</H>;
    }
    case 'p': return <p key={i}>{b.lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l)}</Fragment>)}</p>;
    case 'ul': return <ul key={i}>{b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ul>;
    case 'ol': return <ol key={i} start={b.start}>{b.items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ol>;
    case 'quote': return <blockquote key={i}>{b.c.map(block)}</blockquote>;
    case 'hr': return <hr key={i} />;
    case 'table':
      return (
        <div key={i} className={styles.table}>
          <table>
            <thead><tr>{b.head.map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead>
            <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{inline(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
  }
}

export interface MarkdownProps {
  text: string | undefined | null;
  className?: string;
  /** Compact variant for cards (place and sector notes). */
  compact?: boolean;
  /** Style-contract hook (`data-role`). */
  dataRole?: string;
}

/** Block Markdown; nothing when the text is empty. */
export function Markdown({ text, className, compact, dataRole }: MarkdownProps) {
  const blocks = parseMarkdown(text);
  if (!blocks.length) return null;
  return <div className={[styles.md, compact ? styles.compact : '', className ?? ''].filter(Boolean).join(' ')} data-md="" data-role={dataRole}>{blocks.map(block)}</div>;
}

/** One line of inline Markdown (bold, italic, code, links), for verbatim quotes. */
export function MarkdownInline({ text }: { text: string | undefined | null }) {
  return <>{inline(parseInline(text ?? ''))}</>;
}
