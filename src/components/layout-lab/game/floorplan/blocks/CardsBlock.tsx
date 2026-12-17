'use client';

/**
 * People, providers, tools: a card each. Hall: a portrait card (the game's own picture with its tag) or, for a
 * `missing` card, a dashed "No portrait yet" slot that is itself the content; then name, role and up to four lines.
 * Room: compact chips (a small portrait when there is one).
 */
import { UserRound } from 'lucide-react';
import type { ViewBlock } from '@pof-std/contracts';
import { BlockTitle } from './BlockTitle';
import { StateGlyph } from './StateGlyph';
import { ViewImage } from './ViewImage';
import type { Density } from './blockContext';

type B = Extract<ViewBlock, { type: 'cards' }>;
type Card = B['items'][number];

function Portrait({ c }: { c: Card }) {
  if (c.image) return <ViewImage refTo={c.image} alt={`${c.name}${c.role ? `, ${c.role}` : ''}: portrait`} width={150} height={120} tag={c.tag} />;
  if (c.state === 'missing') {
    return (
      <span className="fp-card-missing" data-testid="fp-no-portrait">
        <UserRound size={26} strokeWidth={1.4} aria-hidden />No portrait yet
      </span>
    );
  }
  return null;
}

export function CardsBlock({ b, density }: { b: B; density: Density }) {
  if (density === 'room') {
    return (
      <ul className="fp-card-chips" data-density="room" data-block="cards" aria-label={b.title ?? 'Cards'}>
        {b.items.slice(0, 4).map((c, i) => (
          <li key={`${c.name}-${i}`} className="fp-card-chip" data-state={c.state ?? 'info'}>
            {c.image && <ViewImage refTo={c.image} alt={`${c.name}: picture`} width={22} height={22} />}
            {c.state && c.state !== 'info' && !c.image && <StateGlyph state={c.state} size={13} />}
            <b>{c.name}</b>{c.role && <span>{c.role}</span>}
          </li>
        ))}
      </ul>
    );
  }
  const missing = b.items.filter((c) => c.state === 'missing').length;
  const pictured = b.items.filter((c) => c.image).length;
  return (
    <div className="fp-cards-block" data-density="hall" data-block="cards">
      <BlockTitle title={b.title} aside={pictured || missing ? `${pictured} of ${b.items.length} with a picture` : undefined} />
      <ul className="fp-cards" aria-label={b.title ?? 'Cards'}>
        {b.items.map((c, i) => (
          <li key={`${c.name}-${i}`} className="fp-card" data-state={c.state ?? 'info'} data-portrait={!!(c.image || c.state === 'missing') || undefined}>
            <Portrait c={c} />
            <div className="fp-card-body">
              <b className="fp-card-name">{c.name}</b>
              {c.role && <span className="fp-card-role">{c.role}</span>}
              {c.lines && (
                <ul className="fp-card-lines">{c.lines.map((l) => <li key={l}>{l}</li>)}</ul>
              )}
              {!c.image && c.tag && <span className="fp-img-tag" data-inline>{c.tag}</span>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
