'use client';

/**
 * Progress toward a scope on ONE track: built solid ink, designed-but-unbuilt hatched, the estimated rest outlined, an
 * estimate's uncertain range dotted, and a dashed end unless the total is firm. Each part differs by pattern, never by
 * hue alone. Room: the track and "9 of ~274 min built · 3%", then what is designed. Hall: a taller track and a key that
 * names each part with its amount.
 */
import { BlockTitle } from './BlockTitle';
import type { Density } from './blockContext';
import {
  builtWords, designedWords, estimateWords, fmtN, pctWords, progressSentence, trackOf, type ProgressB,
} from './scopeWords';
import './floorplan-scope.css';

function TrackBar({ b, tall }: { b: ProgressB; tall?: boolean }) {
  const t = trackOf(b);
  const sentence = progressSentence(b);
  return (
    <div className="fp-track" data-tall={tall || undefined} data-firm={b.firm || undefined} data-over={t.over || undefined}
      role="img" aria-label={sentence} title={sentence}>
      {t.built > 0 && <i data-part="built" style={{ width: `${t.built}%` }} />}
      {t.designed > 0 && <i data-part="designed" style={{ width: `${t.designed}%` }} />}
      {t.remaining > 0 && <i data-part="remaining" style={{ width: `${t.remaining}%` }} />}
      {t.range > 0 && <i data-part="range" style={{ width: `${t.range}%` }} />}
    </div>
  );
}

export function ProgressBlock({ b, density }: { b: ProgressB; density: Density }) {
  const pct = pctWords(b.built, b.estimate);
  if (density === 'room') {
    const second = designedWords(b) || b.label || '';
    return (
      <div className="fp-progress-rest" data-density="room" data-block="progress">
        <TrackBar b={b} />
        <span className="fp-progress-cap" aria-hidden="true"><b>{builtWords(b)}</b> · {pct}</span>
        {second && <span className="fp-rest-caption" aria-hidden="true" title={second}>{second}</span>}
      </div>
    );
  }
  const t = trackOf(b);
  const designed = b.designed ?? b.built;
  const undesigned = Math.max(0, b.estimate - designed);
  return (
    <div className="fp-progress" data-density="hall" data-block="progress">
      <BlockTitle title={b.title} aside={b.label} />
      <p className="fp-progress-head"><b>{builtWords(b)}</b><span>{pct}</span></p>
      <TrackBar b={b} tall />
      <ul className="fp-progress-key" aria-label="What the track shows">
        <li><i data-part="built" aria-hidden="true" />Built<span>{fmtN(b.built)} {b.unit}</span></li>
        {b.designed !== undefined && (
          <li><i data-part="designed" aria-hidden="true" />Designed, not built<span>{fmtN(designed - b.built)} {b.unit}</span></li>
        )}
        {!t.over && (
          <li><i data-part="remaining" aria-hidden="true" />{b.designed !== undefined ? 'Not designed yet' : 'Not built yet'}
            <span>{b.firm ? '' : '~'}{fmtN(b.designed !== undefined ? undesigned : b.estimate - b.built)} {b.unit}</span></li>
        )}
        <li><i data-part="end" data-firm={b.firm || undefined} aria-hidden="true" />{b.firm ? 'Total (firm)' : 'Total (estimate)'}
          <span>{estimateWords(b)} {b.unit}</span></li>
      </ul>
      {t.over && <p className="fp-progress-over">Past the estimate: the scope grew. Re-estimate the total.</p>}
    </div>
  );
}
