/** The waves on one clock, the attacks inside them, the threat they add up to and what changes from run to run. */
import type { Arena, Budget, Strike } from '@/lib/floor/model/l2/encounter';
import { arrivals, clockLength, growth } from './geometry';
import s from './encounter.module.css';

const n1 = (v: number) => Number(v.toFixed(1));
const whole = (v: number) => Math.round(v).toLocaleString('en-US');

export function Waves({ arena: a, canOpen, onOpen }: { arena: Arena; canOpen: (kind: string, key: string) => boolean; onOpen: (kind: string, key: string) => void }) {
  const T = clockLength(a), at = (v: number) => `${(v / (T + 0.6)) * 100}%`;
  // What the damage figures assume, in the text: a worst case must not read as something that was measured.
  const worst = [
    a.waves.some((w) => w.hurtPerS !== undefined) ? 'At worst means every enemy of the wave is in reach and hits without a pause, after armour.' : '',
    a.playerLife && a.waves.some((w) => w.deadlyAfterS !== undefined) ? `It kills a player with ${a.playerLife} life who avoids nothing.` : '',
  ].filter(Boolean).join(' ');
  return (
    <>
      {a.waves.map((w, i) => {
        const g = growth(a, w, i), steady = a.hazards.find((h) => h.radii)?.radii?.[i];
        const name = `${w.enemy}${w.count > 1 ? 's' : ''}`;
        return (
          <article key={w.n} className={s.wave}>
            <header>
              <h3>Wave {w.n}: {w.count} {w.ref && canOpen(w.ref.kind, w.ref.key) ? <button type="button" className={s.who} onClick={() => w.ref && onOpen(w.ref.kind, w.ref.key)}>{name}</button> : name}</h3>
              {w.makeup ? <small>{w.makeup}</small> : null}
            </header>
            <div className={s.clock}>
              <span>Arrive</span>
              <div className={s.lane} role="img" aria-label={`They arrive at ${arrivals(w).map((t) => `${n1(t)} s`).join(', ')}`}>{arrivals(w).map((t, j) => <i key={j} data-lead={w.leads && j === 0 ? '' : undefined} style={{ left: at(t) }} />)}</div>
              {steady ? (
                <>
                  <span>Fire</span>
                  <div className={s.lane} role="img" aria-label={g ? `The fire grows to ${g.radius} m, full after ${g.full} s at the latest` : `The fire stays at ${steady} m`}>
                    {g ? <><b className={s.hold2} style={{ left: 0, width: at(g.to) }} /><b className={s.grow} style={{ left: at(g.to), width: at(g.full - g.to) }} /></> : <b className={s.steady} />}
                  </div>
                </>
              ) : null}
              <div className={s.ticks} aria-hidden="true">{[0, 5, 10, 15, 20, 30, 45, 60].filter((t) => t <= T).map((t) => <span key={t} style={{ left: at(t) }}>{t} s</span>)}</div>
            </div>
            {g ? <p className={s.say}>The fire holds at {g.before} m for {[...new Set([g.from, g.to].map((t) => n1(t - (w.delayS ?? 0))))].join(' to ')} s after they arrive, then grows to {g.radius} m.</p> : null}
            <dl className={s.facts}>
              {w.life !== undefined ? <div><dt>Life in all</dt><dd>{whole(w.life)}{w.lifeTo ? `\u2013${whole(w.lifeTo)}` : ''}</dd></div> : null}
              {w.hurtPerS !== undefined ? <div><dt>Hurts, at worst</dt><dd>{n1(w.hurtPerS)}<i>per s</i></dd></div> : null}
              {w.deadlyAfterS !== undefined ? <div><dt>Kills in</dt><dd>{n1(w.deadlyAfterS)}<i>s</i></dd></div> : null}
              {w.floorTaken !== undefined ? <div><dt>Floor on fire</dt><dd>{Math.round(w.floorTaken * 100)}<i>%</i></dd></div> : null}
            </dl>
            {i < a.waves.length - 1 ? <p className={s.then}>{a.waitsForKills ? 'When every enemy is dead' : 'Then'}{a.waves[i + 1].delayS ? `, ${a.waves[i + 1].delayS} s of calm` : ''}</p> : null}
          </article>
        );
      })}
      {worst ? <p className={s.say}>{worst}</p> : null}
    </>
  );
}

export function Strikes({ list }: { list: readonly Strike[] }) {
  const T = Math.max(...list.map((x) => x.tellS + x.activeS + x.recoverS));
  const w = (v: number) => ({ width: `${(v / T) * 100}%` });
  return (
    <div>
      {list.map((x) => (
        <div key={x.name} className={s.strike}>
          <b>{x.name}</b><em>{x.damage} damage</em>
          <div className={s.bar} role="img" aria-label={`Warning ${x.tellS} s, strike ${x.activeS} s, recovery ${x.recoverS} s`}><span className={s.tell} style={w(x.tellS)} /><span className={s.hit} style={w(x.activeS)} /><span className={s.rest} style={w(x.recoverS)} /></div>
          <p>{x.tellS} s warning, {x.recoverS} s open after it{x.share !== undefined ? `. ${Math.round(x.share * 100)}% of its attacks` : ''}</p>
        </div>
      ))}
      <div className={s.key}><span><i className={s.tell} />Warning</span><span><i className={s.hit} />Strike</span><span><i className={s.rest} />Open to a hit</span></div>
    </div>
  );
}

/** What the draws do outside the band, in either direction. */
const outside = (below: boolean, above: boolean): string => (below ? ` The softest draw falls below the band${above ? ' and the hardest goes above it' : ''}.` : above ? ' The hardest draw goes above the band.' : '');

/** The threat score as its parts, against the band the design allows. */
export function Threat({ b }: { b: Budget }) {
  const top = Math.max(b.high, b.hardest ?? 0, b.score) * 1.06, at = (v: number) => `${(v / top) * 100}%`;
  const inside = b.score >= b.low && b.score <= b.high;
  return (
    <div>
      <div className={s.score}>{b.score}<small>{inside ? 'threat points, inside' : b.score < b.low ? 'threat points, below' : 'threat points, above'} the {b.low} to {b.high} it may cost</small></div>
      <div className={s.meter} role="img" aria-label={`Threat ${b.score}, allowed ${b.low} to ${b.high}`}>
        <div className={s.band} style={{ left: at(b.low), width: at(b.high - b.low) }}><em>allowed</em></div>
        <div className={s.stack}>{b.parts.map((p, i) => <span key={p.label} data-part={i} style={{ width: at(p.value) }} />)}</div>
      </div>
      <dl className={s.parts}>{b.parts.map((p, i) => <div key={p.label}><i data-part={i} aria-hidden="true" /><dt>{p.label}</dt><dd>{p.value}</dd></div>)}</dl>
      <ul className={s.list}>
        {b.softest !== undefined && b.hardest !== undefined ? <li>From {b.softest} to {b.hardest}, by what the leader draws.{outside(b.softest < b.low, b.hardest > b.high)}</li> : null}
        {b.basis ? <li>{b.basis}</li> : null}
      </ul>
    </div>
  );
}
