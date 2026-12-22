/** A chain of weapon strikes: the strikes in order, its figures beside every other chain, and its own weapon's chains. */
import type { Combo } from '@/lib/floor/model/l2/encounter';
import { count } from '../../hall/format';
import { Section } from '../parts';
import { Figures } from '../enemy/Figures';
import { Panel } from './Panel';
import { ticks } from './geometry';
import s from './encounter.module.css';

export function Chain({ c }: { c: Combo }) {
  return (
    <>
      <ol className={s.chain}>{c.strikes.map((x, i) => <li key={i}><span aria-hidden="true">{i + 1}</span><div><b>{x}</b>{i === c.strikes.length - 1 && c.strikes.length > 1 ? <small>Last strike</small> : null}</div></li>)}</ol>
      <Section title="What stands out"><ul className={s.found}>{c.findings.map((f) => <li key={f.text} data-ok={f.ok || undefined}><i aria-hidden="true">{f.ok ? '\u2022' : '!'}</i>{f.text}</li>)}</ul></Section>
      <p className={s.say}>Only the order is written. When each strike lands, and how much each one does, is still to be decided.</p>
    </>
  );
}

const W = 340, H = 200, L = 34, B = 26;

/** Length against damage per second, every chain a dot. */
function Field({ c, id, name }: { c: Combo; id: string; name: string }) {
  const xs = ticks(Math.min(...c.field.map((f) => f.seconds)), Math.max(...c.field.map((f) => f.seconds)));
  const ys = ticks(Math.min(...c.field.map((f) => f.damagePerS)), Math.max(...c.field.map((f) => f.damagePerS)));
  const X = (v: number) => L + 13 + ((v - xs[0]) / (xs[xs.length - 1] - xs[0])) * (W - L - 27), Y = (v: number) => H - B - ((v - ys[0]) / (ys[ys.length - 1] - ys[0])) * (H - B - 12);
  const x = X(c.seconds), y = Y(c.damagePerS);
  return (
    <svg className={s.plot} viewBox={`0 0 ${W} ${H + 14}`} role="img" aria-label={`${name}: ${c.seconds} seconds, ${c.damagePerS} damage per second, among ${count(c.field.length, 'chain')}`}>
      {ys.map((t) => <g key={t}><path className={s.axis} d={`M${L} ${Y(t)}H${W - 6}`} /><text x={L - 6} y={Y(t) + 4} textAnchor="end">{t}</text></g>)}
      {xs.map((t) => <text key={t} x={X(t)} y={H - 8} textAnchor="middle">{t} s</text>)}
      <text x={W - 6} y={H + 10} textAnchor="end">longer {'\u2192'}</text><text x={L} y={H + 10}>{'\u2191'} more damage per second</text>
      {c.field.filter((f) => f.id !== id).map((f) => <circle key={f.id} className={f.weapon === c.weapon ? s.kin : undefined} cx={X(f.seconds)} cy={Y(f.damagePerS)} r={5}><title>{f.name}, {f.weapon}: {f.seconds} s, {f.damagePerS}</title></circle>)}
      <circle className={s.me} cx={x} cy={y} r={8.5} />
      <text className={s.name} x={x > W * 0.62 ? x - 13 : x + 13} y={y < 24 ? y + 18 : y - 8} textAnchor={x > W * 0.62 ? 'end' : 'start'}>{name}</text>
    </svg>
  );
}

/** Each weapon by the middle one of its chains, so one strong chain does not speak for the weapon. */
export function Weapons({ c }: { c: Combo }) {
  const by = [...new Set(c.field.map((f) => f.weapon))].map((weapon) => {
    const v = c.field.filter((f) => f.weapon === weapon).map((f) => f.damagePerS).sort((a, b) => a - b), m = v.length >> 1;
    return { weapon, n: v.length, mid: Number((v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2).toFixed(1)) };
  }).sort((a, b) => b.mid - a.mid);
  const top = by[0]?.mid || 1;
  return (
    <dl className={s.weapons}>
      {by.map((x) => <div key={x.weapon} data-me={x.weapon === c.weapon ? '' : undefined}><dt>{x.weapon}</dt><u aria-hidden="true"><i style={{ width: `${(x.mid / top) * 100}%` }} /></u><dd>{x.mid}</dd></div>)}
    </dl>
  );
}

export function Compare({ c, id, name }: { c: Combo; id: string; name: string }) {
  return (
    <Panel title="Against the others" meta={count(c.field.length - 1, 'other chain')} more="More figures">
      <div>
        <Field c={c} id={id} name={name} />
        <div className={s.key}><span><i style={{ background: 'var(--pop)' }} />This chain</span><span><i style={{ background: 'var(--accent-3)' }} />{c.weapon}</span><span><i style={{ border: '1.5px solid var(--ink-3)' }} />Other weapons</span></div>
      </div>
      <Figures id={id} name={name} figures={c.figures} one="chain" many="chains" />
    </Panel>
  );
}

export function SameWeapon({ c, id, onOpen }: { c: Combo; id: string; onOpen: (kind: string, key: string) => void }) {
  const kin = c.field.filter((f) => f.weapon === c.weapon).sort((a, b) => b.damagePerS - a.damagePerS);
  const top = Math.max(...c.field.map((f) => f.damagePerS)) || 1;
  return (
    <ul className={s.kin}>
      {kin.map((f) => {
        const body = <><b>{f.name}</b><em>{f.damagePerS}</em><span>{f.strikes === 1 ? '1 strike' : `${f.strikes} strikes`} in {f.seconds} s</span><span>per second</span><u aria-hidden="true"><i style={{ width: `${(f.damagePerS / top) * 100}%` }} /></u></>;
        return <li key={f.id}>{f.id === id ? <div data-me="" aria-current="true">{body}</div> : <button type="button" onClick={() => onOpen('encounter', f.id)}>{body}</button>}</li>;
      })}
    </ul>
  );
}
