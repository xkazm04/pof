/**
 * An option's text, set for scanning: the headline with its lead-in as a bold kicker, and the body's lines as bullets
 * whose cue word ("Risk", "Cheapest") becomes the marker's word. The marker's shape (+ / - / square) is drawn by CSS
 * from `data-tone`, so the text a reader or a test sees is the line itself; the word carries the meaning as well.
 */
import { bodyBullets, LONG, splitKicker } from './optionLines';

export function OptionHeadline({ summary, className, as: Tag = 'h3' }: { summary: string; className: string; as?: 'h3' | 'p' }) {
  const { kicker, rest } = splitKicker(summary);
  return (
    <Tag className={className} data-kicker={kicker ? 'true' : undefined} data-long={!kicker && rest.length > LONG ? 'true' : undefined}>
      {kicker ? (
        <>
          <span className="dc-kicker">{kicker}</span><span className="dc-sr">: </span>
          <span className="dc-headline-rest">{rest}</span>
        </>
      ) : <span className="dc-kicker">{rest}</span>}
    </Tag>
  );
}

/** `limit` keeps the first n bullets (a board card shows two; Focus shows them all). */
export function OptionBullets({ body, className, label, limit }: { body: string; className: string; label: string; limit?: number }) {
  const all = bodyBullets(body);
  const bullets = limit === undefined ? all : all.slice(0, limit);
  if (!bullets.length) return null;
  return (
    <ul className={`dc-bullets ${className}`} aria-label={label}>
      {bullets.map((b, i) => (
        <li key={i} data-tone={b.tone}>
          {b.cue && <b className="dc-cue">{b.cue}</b>}
          {b.cue && b.label && <span className="dc-sr">:</span>}
          {b.cue && b.label ? ` ${b.text}` : b.text}
        </li>
      ))}
    </ul>
  );
}
