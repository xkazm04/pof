'use client';

/**
 * Progress toward a scope on ONE track: built solid ink, designed-but-unbuilt hatched, the estimated rest outlined, an
 * estimate's uncertain range dotted, and a dashed end unless the total is firm. Each part differs by pattern, never by
 * hue alone. With `parts` (acts, worlds) the track is cut into a segment per part, as wide as its estimate, so the owner
 * sees WHERE the built share sits. Room: the share large, the track, then what is designed and how the scope moved
 * (`was`). Hall: the same, a key, and a row per part with its own track and numbers.
 */
import { BlockTitle } from './BlockTitle';
import type { Density } from './blockContext';
import {
  builtWords, driftWords, estimateWords, fmtN, partSpans, partWords, pctWords, progressSentence, trackOf, type ProgressB,
} from './scopeWords';
import { fmtDay } from '../planModel';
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

/** The track cut into its parts: each segment as wide as the part's estimate, filled by its own built and designed. */
function PartsTrack({ b, tall }: { b: ProgressB; tall?: boolean }) {
  const spans = partSpans(b);
  return (
    <div className="fp-track fp-parts" data-tall={tall || undefined} data-firm={b.firm || undefined} role="img"
      aria-label={`${progressSentence(b)}. ${spans.map((s) => partWords(s.part, b.unit, b.verb)).join('; ')}`}>
      {spans.map((s) => (
        <span key={s.part.label} className="fp-part" style={{ width: `${s.width}%` }} title={partWords(s.part, b.unit, b.verb)}>
          {s.built > 0 && <i data-part="built" style={{ width: `${s.built}%` }} />}
          {s.designed > 0 && <i data-part="designed" style={{ width: `${s.designed}%` }} />}
        </span>
      ))}
    </div>
  );
}

export function ProgressBlock({ b, density }: { b: ProgressB; density: Density }) {
  const pct = pctWords(b.built, b.estimate);
  const drift = driftWords(b, b.wasOn ? fmtDay(b.wasOn, false) : undefined);
  const parts = (b.parts?.length ?? 0) > 1;
  if (density === 'room') {
    const was = b.was !== undefined && b.was !== b.estimate ? `scope ${b.estimate > b.was ? '▲' : '▼'} from ~${fmtN(b.was)}` : '';
    const second = [b.designed !== undefined ? `${fmtN(b.designed)} designed` : '', was].filter(Boolean).join(' · ') || b.label || '';
    return (
      <div className="fp-progress-rest" data-density="room" data-block="progress">
        <span className="fp-progress-cap" aria-hidden="true"><b>{pct}</b> {builtWords(b)}</span>
        {parts ? <PartsTrack b={b} /> : <TrackBar b={b} />}
        {second && <span className="fp-rest-caption" aria-hidden="true" title={second}>{second}</span>}
      </div>
    );
  }
  const t = trackOf(b);
  const designed = b.designed ?? b.built;
  const undesigned = Math.max(0, b.estimate - designed);
  const verb = b.verb ?? 'built';
  return (
    <div className="fp-progress" data-density="hall" data-block="progress">
      <BlockTitle title={b.title} aside={b.label} />
      <p className="fp-progress-head"><b>{pct}</b><span className="fp-progress-of">{builtWords(b)}</span>
        {drift && <span className="fp-progress-drift" data-dir={b.was !== undefined && b.estimate > b.was ? 'up' : 'down'}>{drift}</span>}</p>
      {parts ? <PartsTrack b={b} tall /> : <TrackBar b={b} tall />}
      <ul className="fp-progress-key" aria-label="What the track shows">
        <li><i data-part="built" aria-hidden="true" />{verb[0].toUpperCase() + verb.slice(1)}<span>{fmtN(b.built)} {b.unit}</span></li>
        {b.designed !== undefined && (
          <li><i data-part="designed" aria-hidden="true" />Designed, not {verb}<span>{fmtN(designed - b.built)} {b.unit}</span></li>
        )}
        {!t.over && (
          <li><i data-part="remaining" aria-hidden="true" />{b.designed !== undefined ? 'Not designed yet' : `Not ${verb} yet`}
            <span>{b.firm ? '' : '~'}{fmtN(b.designed !== undefined ? undesigned : b.estimate - b.built)} {b.unit}</span></li>
        )}
        <li><i data-part="end" data-firm={b.firm || undefined} aria-hidden="true" />{b.firm ? 'Total (firm)' : 'Total (estimate)'}
          <span>{estimateWords(b)} {b.unit}</span></li>
      </ul>
      {parts && (
        <table className="fp-parts-table">
          <thead><tr><th scope="col">Part</th><th scope="col"><span className="fp-sr">Track</span></th>
            <th scope="col">{verb[0].toUpperCase() + verb.slice(1)}</th><th scope="col">Designed</th><th scope="col">Estimate</th></tr></thead>
          <tbody>
            {partSpans(b).map((s) => (
              <tr key={s.part.label} data-complete={s.part.built >= s.part.estimate || undefined}>
                <th scope="row">{s.part.label}</th>
                <td className="fp-parts-bar"><span className="fp-track" aria-hidden="true">
                  {s.built > 0 && <i data-part="built" style={{ width: `${s.built}%` }} />}
                  {s.designed > 0 && <i data-part="designed" style={{ width: `${s.designed}%` }} />}
                </span></td>
                <td>{fmtN(s.part.built)}</td>
                <td>{s.part.designed !== undefined ? fmtN(s.part.designed) : '-'}</td>
                <td>~{fmtN(s.part.estimate)} {b.unit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {t.over && <p className="fp-progress-over">Past the estimate: the scope grew. Re-estimate the total.</p>}
    </div>
  );
}
