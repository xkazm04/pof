/** An enemy's attacks on one clock (warning, strike, wait), and the damage the enemy takes. Seconds and multipliers are the record's own. */
import type { EnemyAttack, EnemyItem } from '@/lib/floor/model/l2/enemy';
import { arcPath } from './geometry';
import s from './enemy.module.css';

const sec = (v: number) => `${Number(v.toFixed(2))} s`;
export const totalOf = (a: EnemyAttack) => a.tellS + a.activeS + a.cooldownS;

export function AttackCard({ a, scale, playerHp }: { a: EnemyAttack; scale: number; playerHp?: number }) {
  const w = (v: number) => ({ width: `${(v / scale) * 100}%` });
  const lock = Math.min(a.lockS ?? 0, a.tellS);
  const strike = a.activeS ? (a.rounds && a.rounds > 1 ? `${a.rounds} rounds in ${sec(a.activeS)}` : sec(a.activeS)) : 'One instant';
  const notes = [
    lock ? `The aim locks for the last ${sec(lock)} of the warning: move then and it misses.` : '',
    a.open ? `${a.open.label}: open for ${sec(a.open.s)}.` : '',
    a.damage?.note ?? '',
    ...(a.notes ?? []),
  ].filter(Boolean);
  return (
    <article className={s.attack}>
      <header>
        <div><h3>{a.name}</h3><small>{a.role} {'\u00B7'} reaches {a.reachM} m</small></div>
        {a.damage ? <div className={s.hit}>{a.damage.value}<i>{a.damage.unit}{playerHp ? ` of ${playerHp}` : ''}</i></div> : <div className={s.hit}><i>No damage itself</i></div>}
      </header>
      {a.short ? <p className={s.offNote}><span aria-hidden="true">!</span>{a.short}</p> : null}
      {a.off ? <p className={s.offNote}><span aria-hidden="true">{'\u25CB'}</span>{a.off}</p> : null}
      <div className={s.clock} data-off={a.off ? '' : undefined} role="img" aria-label={`Warning ${sec(a.tellS)}, strike ${strike}, then ${sec(a.cooldownS)} before the next attack`}>
        <span className={s.tell} style={w(a.tellS - lock)} />
        {lock ? <span className={s.lock} style={w(lock)} /> : null}
        <span className={s.strike} style={w(a.activeS)} />
        <span className={s.wait} style={w(a.cooldownS)} />
      </div>
      <dl className={s.legend}>
        <div><i className={s.tell} aria-hidden="true" /><dt>Warning</dt><dd>{sec(a.tellS)}</dd></div>
        <div><i className={s.strike} aria-hidden="true" /><dt>Strike</dt><dd>{strike}</dd></div>
        <div><i aria-hidden="true" /><dt>Until the next</dt><dd>{sec(a.cooldownS)}</dd></div>
      </dl>
      {notes.length ? <ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
    </article>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
/** How far a multiplier stands from "unchanged", in doublings; none at all (immune) has no such distance and fills its side. */
const away = (mult: number) => (mult > 0 ? Math.abs(Math.log2(mult)) : undefined);

/** Armour seen from above (front up), and each damage type as a bar left (resists) or right (weak) of unchanged. */
export function Defence({ d }: { d: NonNullable<EnemyItem['defence']> }) {
  const reach = Math.max(...d.types.map((t) => away(t.mult) ?? 0), 1);
  const through = d.types.filter((t) => t.ignoresPlate).map((t) => t.type);
  return (
    <div>
      {d.front !== undefined || d.rear !== undefined ? (
        <div className={s.plate}>
          <svg viewBox="0 0 104 104" aria-hidden="true">
            <circle className={s.ring} cx="52" cy="52" r="26" />
            <path className={s.nose} d="M52 18l7 12H45z" />
            {d.front !== undefined ? <path className={s.arc} d={arcPath(52, 52, 42, -(d.arcDeg ?? 120) / 2, (d.arcDeg ?? 120) / 2)} /> : null}
            {d.rear !== undefined ? <path className={s.rear} d={arcPath(52, 52, 42, 135, 225)} /> : null}
          </svg>
          <div>
            {d.front !== undefined ? <p><b>From the front:</b> takes {pct(d.front)} of the damage{d.arcDeg !== undefined ? `, across ${d.arcDeg}\u00B0` : ''}.</p> : null}
            {d.rear !== undefined ? <p><b>From behind:</b> takes {pct(d.rear)} of the damage.</p> : null}
            {d.rear === undefined ? <p>From the side or behind, a hit counts in full.</p> : null}
          </div>
        </div>
      ) : null}
      {d.types.length ? (
        <div className={s.takes}>
          {d.types.map((t) => {
            const dir = t.mult > 1 ? 'weak' : t.mult < 1 ? 'hard' : 'same';
            return (
              <div key={t.type} data-dir={dir}>
                <b>{t.type}</b>
                <span className={s.scale} aria-hidden="true"><i style={{ width: `${((away(t.mult) ?? reach) / reach) * 50}%` }} /></span>
                <em>{t.mult}{'\u00D7'} {dir === 'weak' ? 'weak' : dir === 'same' ? '' : t.mult > 0 ? 'resists' : 'immune'}</em>
              </div>
            );
          })}
        </div>
      ) : null}
      {through.length ? <p className={s.through}>{through.join(' and ')} also {through.length > 1 ? 'ignore' : 'ignores'} the front armour.</p> : null}
    </div>
  );
}
