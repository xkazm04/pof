'use client';

/**
 * The route. Room: a segmented bar, one cell per stop (built solid, drafted outlined, failing amber, nothing yet dashed),
 * and "N of M built"; the stop names are its cells' names (screen reader, hover), never squeezed into the tile. Hall: one card per stop (heavy walls when built, dashed when empty) with its
 * picture, then each stop that has sub-steps as a numbered beat line ("Quest 1 · the six beats").
 */
import { BlockTitle } from './BlockTitle';
import { StateGlyph } from './StateGlyph';
import { ViewImage } from './ViewImage';
import { stopWord, type StepsB } from './stepsModel';
import type { Density } from './blockContext';

function Beats({ it }: { it: StepsB['items'][number] }) {
  if (!it.steps) return null;
  return (
    <section className="fp-beats" aria-label={`${it.label}: ${it.steps.length} steps`}>
      <div className="fp-beats-head"><b>{it.label}</b><span className="fp-block-aside">{it.steps.length} steps</span></div>
      <div className="fp-beats-body">
        {it.image && <ViewImage refTo={it.image} alt={`${it.label}: picture`} width={200} height={112} tag={it.state === 'done' ? 'in game' : undefined} />}
        <ol className="fp-beats-line">
          {it.steps.map((s, i) => (
            <li key={`${s.label}-${i}`} data-state={s.state ?? 'info'}>
              <span className="fp-beat-n" aria-hidden="true">{i + 1}</span>
              <span className="fp-beat-label">{s.label}</span>
              {s.state && s.state !== 'done' && s.state !== 'info' && <StateGlyph state={s.state} size={12} />}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function StepsSpine({ b, density }: { b: StepsB; density: Density }) {
  if (density === 'room') {
    const built = b.items.filter((i) => i.state === 'done').length;
    return (
      <div className="fp-spine-rest" data-density="room" data-block="steps" data-shape="spine">
        <ol className="fp-spine" aria-label={b.title ?? 'Route'}>
          {b.items.map((it, i) => (
            <li key={`${it.label}-${i}`} className="fp-spine-stop" data-state={it.state ?? 'info'} title={[it.label, stopWord(it)].filter(Boolean).join(': ')}
              style={{ flexGrow: Math.max(1, Math.min(3, (it.steps?.length ?? 0) / 2)) }}>
              <span className="fp-spine-bar" aria-hidden="true">
                {it.state === 'failing' && <StateGlyph state="failing" size={11} />}
                {it.steps && it.state === 'done' && it.steps.map((s) => <i key={s.label} />)}
              </span>
              <span className="fp-spine-label fp-sr">{it.label}</span>
            </li>
          ))}
        </ol>
        <span className="fp-rest-caption" aria-hidden="true">{built} of {b.items.length} built</span>
      </div>
    );
  }
  return (
    <div className="fp-route-block" data-density="hall" data-block="steps" data-shape="spine">
      <BlockTitle title={b.title} aside={`${b.items.filter((i) => i.state === 'done').length} of ${b.items.length} built`} />
      <ol className="fp-route" aria-label={b.title ?? 'Route'}>
        {b.items.map((it, i) => (
          <li key={`${it.label}-${i}`} className="fp-route-stop" data-state={it.state ?? 'info'}>
            <span className="fp-route-label">{it.label}</span>
            <span className="fp-route-state">
              {it.state && it.state !== 'info' && <StateGlyph state={it.state} size={13} />}{stopWord(it) || 'not recorded'}
            </span>
            {it.image && !it.steps && <ViewImage refTo={it.image} alt={`${it.label}: picture`} width={112} height={64} />}
            {it.steps && <span className="fp-route-ticks" aria-hidden="true">{it.steps.map((s) => <i key={s.label} data-state={s.state ?? 'info'} />)}</span>}
          </li>
        ))}
      </ol>
      {b.items.map((it, i) => <Beats key={`${it.label}-${i}`} it={it} />)}
    </div>
  );
}
