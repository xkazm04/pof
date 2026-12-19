/**
 * An option's text, set for scanning: the headline with its lead-in as a bold kicker, and the body's lines as bullets
 * whose cue word ("Risk", "Cheapest") becomes the marker's word. The marker's shape (+ / - / square) is drawn by CSS
 * from `data-tone`, so the text a reader or a test sees is the line itself; the word carries the meaning as well.
 * Inline Markdown is drawn everywhere (`inlineMarkdown.tsx`); a bold-only or `#` line is a small subheading, not a
 * bullet, and a blank line opens a new group.
 */
import { bodyLines, limitLines, LONG, splitKicker, type BodyLine } from './optionLines';
import { Inline } from './inlineMarkdown';

export function OptionHeadline({ summary, className, as: Tag = 'h3' }: { summary: string; className: string; as?: 'h3' | 'p' }) {
  const { kicker, rest } = splitKicker(summary);
  return (
    <Tag className={className} data-kicker={kicker ? 'true' : undefined} data-long={!kicker && rest.length > LONG ? 'true' : undefined}>
      {kicker ? (
        <>
          <span className="dc-kicker"><Inline text={kicker} /></span><span className="dc-sr">: </span>
          <span className="dc-headline-rest"><Inline text={rest} /></span>
        </>
      ) : <span className="dc-kicker"><Inline text={rest} /></span>}
    </Tag>
  );
}

/** `limit` keeps the first n bullets (a board card shows two; Focus shows them all); headings do not count. */
export function OptionBullets({ body, className, label, limit }: { body: string; className: string; label: string; limit?: number }) {
  const lines = limitLines(bodyLines(body), limit);
  if (!lines.length) return null;
  return (
    <ul className={`dc-bullets ${className}`} aria-label={label}>
      {lines.map((b, i) => b.kind === 'heading'
        ? <li key={i} className="dc-md-head" data-kind="heading" data-gap={b.gap || undefined}><Inline text={b.text} /></li>
        : (
          <li key={i} data-tone={b.tone} data-kind={b.kind} data-gap={b.gap || undefined}>
            {b.ordinal && <span className="dc-ordinal">{b.ordinal} </span>}
            {b.cue && <b className="dc-cue">{b.cue}</b>}
            {b.cue && b.label && <span className="dc-sr">:</span>}
            <Inline text={b.cue && b.label ? ` ${b.text}` : b.text} />
          </li>
        ))}
    </ul>
  );
}

/** A run of lines as blocks: consecutive list items as one list, every other line its own paragraph. */
function groups(lines: BodyLine[]): BodyLine[][] {
  const out: BodyLine[][] = [];
  for (const l of lines) {
    const last = out[out.length - 1];
    const ordered = (x: BodyLine) => !!x.ordinal;
    if (l.kind === 'item' && !l.gap && last?.[0].kind === 'item' && ordered(last[0]) === ordered(l)) last.push(l);
    else out.push([l]);
  }
  return out;
}

/** Body text as prose (no tone markers): subheadings, paragraphs and lists, for the image / spike / text-media views. */
export function BodyBlocks({ body, className, label, tabbable }: { body: string; className: string; label?: string; tabbable?: boolean }) {
  return (
    <div className={`dc-md ${className}`} tabIndex={tabbable ? 0 : undefined} aria-label={label}>
      {groups(bodyLines(body)).map((g, i) => {
        const [first] = g;
        const gap = first.gap || undefined;
        if (first.kind !== 'item') return <p key={i} className={first.kind === 'heading' ? 'dc-md-head' : undefined} data-gap={gap}><Inline text={first.src} /></p>;
        const items = g.map((l, k) => <li key={k}><Inline text={l.src} /></li>);
        return first.ordinal ? <ol key={i} data-gap={gap}>{items}</ol> : <ul key={i} data-gap={gap}>{items}</ul>;
      })}
    </div>
  );
}
