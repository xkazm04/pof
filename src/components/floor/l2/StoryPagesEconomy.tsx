'use client';

/**
 * An economy item: what it is worth, where it stands between the sources and the sinks of its currency (or, in a game
 * whose economy is a simulator's inputs, how it weighs beside the other flows), the sentence it was read from and the
 * decision that sentence belongs to. A value nobody states says so, never 0. A decision itself has one page, its
 * `dimension` page: an old address leads there.
 */
import { useEffect, type ReactNode } from 'react';
import type { FloorL1, FloorL2Item, JsonValue } from '@/lib/floor/types';
import { ECONOMY_KIND, type EconomyKind } from '@/lib/floor/states';
import { navigate } from '../shell/route';
import type { DeskContext } from './L2Page';
import { findEntry } from './directory';
import { Fold, LinksRow, RecordHead, Section, StateFlag, plain } from './parts';
import type { HeadStatus } from './recordStatus';
import { ROOM_UNREAD, text, upper, useRoom, type Rec } from './StoryPagesShared';
import s from './StoryPages.module.css';
import d from './L2Page.module.css';

type Economy = Extract<FloorL2Item, { kind: 'economy' }>;
type Entry = NonNullable<FloorL1['economy']>[number];
const num = (v: JsonValue | undefined) => (typeof v === 'number' ? v : undefined);

function Card({ ctx, x, here }: { ctx: DeskContext; x: Entry; here: boolean }) {
  const inner = <><b>{x.name}</b><small>{x.value ?? 'Value not stated'}</small></>;
  return here ? <div className={s.card} aria-current="true">{inner}</div> : <button type="button" className={s.card} onClick={() => ctx.open('economy', x.key)}>{inner}</button>;
}

/** Sources, the currency, sinks: only the links the game's own records state. */
function Loop({ ctx, items, rec, purse }: { ctx: DeskContext; items: readonly Entry[]; rec: (x: Entry) => Rec; purse: Entry }) {
  const side = (field: 'into' | 'from') => items.filter((x) => rec(x)[field] === purse.key);
  const column = (title: string, list: readonly Entry[], none: string) => (
    <div className={s.side}><h4 aria-level={3}>{title}</h4>{list.length ? list.map((x) => <Card key={x.key} ctx={ctx} x={x} here={x.key === ctx.page.key} />) : <p className={s.none}>{none}</p>}</div>
  );
  return (
    <div className={s.loop}>
      {column('Earned from', side('into'), 'No source names what pays it.')}
      <i aria-hidden="true" />
      <div className={s.mid}><h4 aria-level={3}>Currency</h4><Card ctx={ctx} x={purse} here={purse.key === ctx.page.key} /></div>
      <i aria-hidden="true" />
      {column('Spent on', side('from'), 'No source names what it buys.')}
    </div>
  );
}

const share = (v: number) => `${+(v * 100).toFixed(1)}%`;

const GROUPS: readonly [string, string][] = [['faucet', 'Brings money in'], ['converter', 'Turns goods into money'], ['sink', 'Takes money out']];

/** Every flow of the simulator at its base amount, in gold, the open one marked. A share of the purse has no bar. */
function Flows({ ctx, room, mine }: { ctx: DeskContext; room: FloorL1; /** The share of the purse this record's own flow takes. */ mine?: number }) {
  const flows = room.rows.flatMap((r) => { const a = num(r.baseAmount as JsonValue), h = num(r.perHour as JsonValue); return a === undefined || h === undefined ? [] : [{ id: r.id, name: r.name, type: String(r.type), v: a * h, part: r.id === ctx.page.key ? mine : num(r.percentOfBalance as JsonValue) }]; });
  const top = Math.max(1, ...flows.map((f) => f.v));
  return (
    <div className={s.bars}>
      {GROUPS.map(([type, title]) => {
        const list = flows.filter((f) => f.type === type).sort((a, b) => b.v - a.v);
        return list.length ? [<h4 key={type} aria-level={3}>{title}</h4>, ...list.map((f) => (
          <button key={f.id} type="button" className={s.bar} aria-current={f.id === ctx.page.key ? 'true' : undefined} onClick={() => { if (f.id !== ctx.page.key) ctx.open('economy', f.id); }}>
            <span>{f.name}</span><i style={{ ['--v' as string]: f.v / top }} /><b>{f.part !== undefined ? `${share(f.part)} of the purse` : f.v ? `${Math.round(f.v).toLocaleString('en-US')} / h` : 'No amount set'}</b>
          </button>
        ))] : null;
      })}
    </div>
  );
}

export function EconomyPage({ ctx, item }: { ctx: DeskContext; item: Economy }) {
  const { room, failed } = useRoom(ctx, item.l1.node);
  const r = item.record as Rec;
  const decision = text(r.decision);
  const moved = item.item === 'decision' ? decision ?? ctx.page.key.replace(/^decision:/, '') : undefined;
  useEffect(() => { if (moved) navigate({ layer: 'item', room: item.l1.node, kind: 'dimension', key: moved }, 'replace'); }, [moved, item.l1.node]);
  if (moved) return <div className={s.sheet}><div className={s.moved} role="status">Opening the decision{'\u2026'}</div></div>;

  const items = room?.economy ?? [];
  const byId = new Map((room?.rows ?? []).map((x) => [x.id, x as Rec]));
  const rec = (x: Entry) => byId.get(x.rowId) ?? {};
  const kind = item.item as EconomyKind;
  const sim = r.type !== undefined;
  const purseId = kind === 'currency' ? ctx.page.key : text(r.into) ?? text(r.from);
  const purse = items.find((x) => x.key === purseId);
  const [amount, perHour, part] = [num(r.baseAmount), num(r.perHour), num(r.percentOfBalance)];
  const times = `${perHour ?? 'an unstated number of'} ${perHour === 1 ? 'time' : 'times'} an hour`;
  const [head, ...rest] = (text(r.value) ?? '').split(' ');
  const state = text(r.state);
  const status: HeadStatus = sim ? { state: 'unknown', why: 'Nothing measures whether this flow is in the running game.' }
    : { state: state ?? 'unknown', why: text(r.why) ?? (state === 'missing' ? 'It is written in the plan. No source shows it in the game yet.' : state === 'partial' ? 'Started. What is still open is not recorded.' : undefined) };
  const dec = decision ? findEntry(ctx.dir, 'dimension', decision) : undefined;
  const rungs = Array.isArray(r.rungs) ? r.rungs.map(String) : [];
  const [note, quote] = [text(r.valueWhy), text(r.quote)?.replace(/[;,]$/, '')];
  const unstated = !note || /^No (staged )?source states a value\.?$/.test(note) ? 'No source states a value yet.' : note;
  const sources = ([['Read from', item.sources.join(' \u00B7 ')], ['Value', text(r.valueSource)], ['Value note', text(r.valueNote)], ['State note', text(r.stateNote)], ['Room', room?.source]] as [string, string | undefined][]).filter((x): x is [string, string] => !!x[1]);
  const meta = [text(r.mode), text(r.category)].filter((x): x is string => !!x).map(upper);

  let worth: ReactNode;
  if (sim && part !== undefined) {
    worth = (
      <>
        <p className={s.figure}>{share(part)}<small>{`of the gold the player holds, ${times}`}</small></p>
        <p className={s.quiet}>It takes a share, so it has no fixed amount and costs an empty purse nothing.</p>
      </>
    );
  } else if (sim && amount !== undefined) {
    worth = (
      <>
        <p className={s.figure}>{amount.toLocaleString('en-US')}<small>{`gold each time, ${times}`}</small></p>
        <p className={s.quiet}>{[num(r.levelScaling) !== undefined ? `Grows by ${text(r.levelScaling)} gold with each level` : '', num(r.minLevel) !== undefined ? `from level ${text(r.minLevel)}` : ''].filter(Boolean).join(', ')}.</p>
      </>
    );
  } else worth = head ? <p className={s.figure}>{head}<small>{rest.join(' ')}</small></p> : <><StateFlag state="unknown" label="Not stated" /><p className={s.quiet}>{unstated}</p></>;

  return (
    <div className={s.sheet}>
      <RecordHead stamp={ECONOMY_KIND[kind]?.word ?? kind} meta={meta} title={item.title} intro={sim ? 'A flow of the economy simulator: an input someone set, not measured play.' : undefined} status={status} dataRole="l2-proof-title" />
      <div className={s.cols}>
        <div tabIndex={0} role="region" aria-label={item.title}>
          {purse ? <Section title="Where it moves"><Loop ctx={ctx} items={items} rec={rec} purse={purse} /></Section> : null}
          {sim && room ? <Section title="Beside the other flows"><Flows ctx={ctx} room={room} mine={part} /><p className={s.quiet}>Gold in an hour: the base amount times how often it happens, before any growth with level.</p></Section> : null}
          {rungs.length ? <Section title="What it is made of" count={rungs.length}><ol className={s.rungs}>{rungs.map((x) => <li key={x}>{upper(x)}</li>)}</ol></Section> : null}
          {quote ? <Section title="As the design says it"><blockquote className={s.quote}><p>{'\u201C'}{quote}{'\u201D'}</p></blockquote></Section> : null}
          {failed ? <p className={s.quiet} role="status">{ROOM_UNREAD}</p> : null}
          {!purse && !sim && !quote && room ? <p className={s.quiet}>No source says where it comes from or what it buys.</p> : null}
        </div>
        <div>
          <Section title="What it is worth">{worth}</Section>
          {dec ? <Section title="Its decision"><LinksRow links={[{ entry: dec, desc: 'The ruling it was read from' }]} onOpen={ctx.open} /></Section> : null}
          {sources.length ? <Fold title="Sources"><dl className={d.props}>{sources.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{plain(v)}</dd></div>)}</dl></Fold> : null}
        </div>
      </div>
    </div>
  );
}
