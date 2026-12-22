/** The written design of a sound: the mixes of a score and how loud each part is in them, or the parts of a soundscape. */
import type { CSSProperties } from 'react';
import type { AudioItem, SoundDesign } from '@/lib/floor/model/l2/audio';
import { count } from '../../hall/format';
import { human, plain, Section } from '../parts';
import { dbWords } from './words';
import s from './Audio.module.css';

const share = (v: number): CSSProperties => ({ ['--on' as string]: `${Math.round(v * 100)}%` });
/** The quietest level the gain bars show. */
const FLOOR_DB = -36;

export function Design({ design: d }: { design: SoundDesign }) {
  const mixed = d.layers.length > 0 && d.parts.some((p) => p.on);
  const groups = [...new Set(d.parts.map((p) => p.group ?? 'Parts'))];
  return (
    <>
      {mixed ? (
        <Section title="Parts in each mix" count={`${count(d.parts.length, 'part')}, ${count(d.layers.length, 'mix', 'mixes')}`} dataRole="audio-matrix">
          <table className={s.matrix}>
            <thead><tr><th scope="col">Part</th>{d.layers.map((l) => <th key={l.id} scope="col">{l.name}</th>)}</tr></thead>
            <tbody>
              {d.parts.map((p) => (
                <tr key={p.id}>
                  <th scope="row">{p.name}{p.facts?.length ? <small>{p.facts.join(' \u00b7 ')}</small> : null}{p.note ? <small>{plain(p.note)}</small> : null}</th>
                  {d.layers.map((l) => { const v = p.on?.[l.id]; return <td key={l.id}>{v ? <span className={s.level} style={share(v)}>{Math.round(v * 100)}%</span> : <span className={s.off}>silent</span>}</td>; })}
                </tr>
              ))}
            </tbody>
          </table>
          {d.layers.some((l) => l.note) ? <ul className={s.moves}>{d.layers.map((l) => (l.note ? <li key={l.id}><b>{l.name}</b><span>{plain(l.note)}</span></li> : null))}</ul> : null}
        </Section>
      ) : groups.map((g) => {
        const parts = d.parts.filter((p) => (p.group ?? 'Parts') === g);
        return (
          <Section key={g} title={g} count={parts.length} dataRole="audio-parts">
            <ul className={s.parts}>
              {parts.map((p) => (
                <li key={p.id}>
                  <div><b>{p.name}</b>{p.facts?.length ? <small>{p.facts.join(' \u00b7 ')}</small> : null}</div>
                  <div className={s.gain}>{p.gainDb !== undefined ? <>{dbWords(p.gainDb)}<i style={share(Math.min(1, Math.max(0, 1 - p.gainDb / FLOOR_DB)))} /></> : null}</div>
                  {p.note ? <p>{plain(p.note)}</p> : null}
                </li>
              ))}
            </ul>
          </Section>
        );
      })}
      {d.moves.length ? (
        <Section title="Moves between mixes" count={d.moves.length} dataRole="audio-moves">
          <ul className={s.moves}>
            {d.moves.map((m) => <li key={m.name}><b>{m.from} {'\u2192'} {m.to}</b><span>{[m.bars !== undefined ? `${m.bars} ${m.bars === 1 ? 'bar' : 'bars'}` : undefined, m.seconds !== undefined ? (m.seconds ? `${Number(m.seconds.toFixed(1))} s` : 'at once') : undefined].filter(Boolean).join(' \u00b7 ')}</span></li>)}
          </ul>
        </Section>
      ) : null}
      {d.gaps?.length ? <Section title="Not made yet" count={d.gaps.length} dataRole="audio-gaps"><ul className={s.gaps}>{d.gaps.map((g) => <li key={g}>{plain(g)}</li>)}</ul></Section> : null}
      {d.brief ? <Section title="Brief"><p className={s.quiet}>{plain(d.brief)}</p></Section> : null}
    </>
  );
}

/** The parts of the game's own source that make the sound. */
export function CodeSounds({ code }: { code: NonNullable<AudioItem['code']> }) {
  return (
    <Section title="Built from" count={code.reduce((n, c) => n + c.makes.length, 0)} dataRole="audio-code">
      <div className={s.code}>
        {code.map((c) => (
          <article key={c.path}>
            <h3>{c.name}<small>{c.lines} lines of code</small></h3>
            <dl>{c.makes.map((m) => <div key={m.name}><dt>{human(m.name)}</dt>{m.note ? <dd>{m.note}</dd> : null}</div>)}</dl>
          </article>
        ))}
      </div>
    </Section>
  );
}
