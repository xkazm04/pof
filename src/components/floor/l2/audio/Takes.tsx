'use client';

/** The sound files of a record: a tile per file (its measured shape, length and level) under the cue it belongs to. */
import type { AudioItem, ScriptLine, Take } from '@/lib/floor/model/l2/audio';
import { fitPeaks } from '../../media/format';
import { Glyph } from '../../media/Glyph';
import { dbWords, groupTakes, groupWords, lengthWords, measureWords } from './words';
import { fileSize } from '../media';
import s from './Audio.module.css';

/** A sound's shape: bars mirrored around the middle, from measured peaks only. */
export function Shape({ peaks }: { peaks?: number[] }) {
  const bars = fitPeaks(peaks ?? [], 48);
  return (
    <svg viewBox={`0 0 ${Math.max(1, bars.length) * 3} 40`} preserveAspectRatio="none" aria-hidden="true">
      {bars.length ? bars.map((v, i) => { const h = Math.max(1.5, v * 0.4); return <rect key={i} x={i * 3} y={20 - h / 2} width={2} height={h} />; }) : <rect x={0} y={19} width={3} height={2} />}
    </svg>
  );
}

export function TakeTiles({ item, current, onPlay }: { item: AudioItem; current?: string; onPlay: (t: Take) => void }) {
  return (
    <>
      {groupTakes(item.takes).map((g) => {
        const cue = item.cues?.find((c) => c.name === g.name);
        return (
          <section key={g.name} className={s.cue} data-role="audio-cue">
            <header><h2>{g.name}</h2><span>{groupWords(g.takes.length, cue)}</span></header>
            <ul className={s.tiles}>
              {g.takes.map((t) => {
                const facts = [lengthWords(t.durationS), t.levelDb !== undefined ? dbWords(t.levelDb) : undefined].filter(Boolean).join(' \u00b7 ') || measureWords(t) || fileSize(t.bytes);
                return (
                <li key={t.id}>
                  <button type="button" className={s.tile} aria-pressed={t.id === current} aria-label={`Play ${t.name}, ${facts}`} onClick={() => onPlay(t)}>
                    <Shape peaks={t.peaks} />
                    <b>{t.name}</b>
                    <small>{facts}</small>
                  </button>
                </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}

/** The written lines, beat by beat; a recorded line plays when pressed. */
export function Script({ lines, takes, current, onPlay, unsure, voicePage }: { lines: readonly ScriptLine[]; takes: readonly Take[]; current?: string; onPlay: (t: Take) => void; unsure?: boolean; voicePage?: string }) {
  const beats: { name?: string; lines: ScriptLine[] }[] = [];
  for (const l of lines) {
    const last = beats[beats.length - 1];
    if (last && last.name === l.beat) last.lines.push(l);
    else beats.push({ name: l.beat, lines: [l] });
  }
  return (
    <>
      {beats.map((b, i) => (
        <section key={i} className={s.beat} data-role="audio-beat">
          {b.name ? <h2>{b.name}</h2> : null}
          <ol className={s.lines}>
            {b.lines.map((l) => {
              const t = takes.find((x) => x.id === l.take);
              // Where some lines play, one that does not says why; with none at all the page has said it once.
              const silent = t || !takes.length ? undefined : l.voice && l.voice !== 'none' ? 'No file to play' : !l.voice && unsure ? 'Not known whether it is recorded' : 'Not recorded';
              const words = <><b>{l.speaker}</b><span>{l.text}</span><small>{[t ? lengthWords(t.durationS) ?? measureWords(t) : silent, l.draft ? 'Draft text' : undefined, t?.temp ? 'Temporary voice' : undefined].filter(Boolean).join(' \u00b7 ')}</small></>;
              return (
                <li key={l.id}>
                  {t ? <button type="button" className={s.line} aria-pressed={t.id === current} onClick={() => onPlay(t)}><i aria-hidden="true"><Glyph name="play" /></i>{words}</button>
                    : <div className={s.line}><i data-none="" aria-hidden="true" />{words}</div>}
                  {l.voiceNote ? <p className={s.quiet} data-role="audio-voice">{l.voiceNote}{l.voiceFix && voicePage ? <> <a href={voicePage}>Open the Voice page</a></> : null}</p> : null}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </>
  );
}
