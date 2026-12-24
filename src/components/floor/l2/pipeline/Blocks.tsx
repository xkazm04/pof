'use client';

/** One block of a production record by its shape, and the runs they are laid out in. */
import type { ReactNode } from 'react';
import type { Block } from '@/lib/floor/model/l2/pipelineBlocks';
import type { DeskContext } from '../L2Page';
import { blockAreas, blockMarks, type BlockMarks } from '@/lib/floor/partsBlocks';
import { StateFlag, StatStrip, plain } from '../parts';
import { StatMarks } from '../PartArea';
import { Show } from '../show';
import { Compass, Gauge, IconSheet, Meters, Timeline } from './Charts';
import { Files } from './Files';
import { colour, runs } from './layout';
import s from './pipeline.module.css';

const Prose = ({ text }: { text: string }) => <>{plain(text).split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}</>;

/** A state wears the shared mark; a word without a state is a fact about the thing (a filled or an open dot), never progress. */
const Mark = ({ x }: { x: { state?: string; word?: string; off?: boolean } }) => (x.state ? <StateFlag state={x.state} /> : x.word ? <span className={s.fact} data-off={x.off || undefined}>{x.word}</span> : null);

/** `part` marks each row or card with its name in the address (`lib/floor/partsBlocks`). */
function body(ctx: DeskContext, b: Block, part: readonly string[]): ReactNode {
  switch (b.t) {
    case 'prose': return <div className={s.prose} data-lead={b.lead || undefined} data-split={(b.wide && b.text.length > 700) || undefined}><Prose text={b.text} /></div>;
    case 'figures': return (
      <StatMarks labels={b.items.map((x) => x.label)} marks={part}>
        <StatStrip items={b.items.map((x) => ({ label: x.label, value: typeof x.value === 'number' ? x.value.toLocaleString('en-US', { maximumFractionDigits: 4 }) : x.value, unit: x.unit }))} />
      </StatMarks>
    );
    case 'facts': return <dl className={s.facts}>{b.rows.map((x, i) => <div key={`${x.label}${i}`} data-part={part[i]}><dt>{x.label}</dt><dd>{plain(x.text)}</dd></div>)}</dl>;
    case 'table': return (
      <table className={s.table}>
        <thead><tr>{b.columns.map((x, i) => <th key={`${x}${i}`} scope="col">{x}</th>)}</tr></thead>
        <tbody>{b.rows.map((r, i) => <tr key={i} data-part={part[i]}>{r.map((x, j) => <td key={j} data-long={/\S{22}/.test(x) || undefined}>{plain(x)}</td>)}</tr>)}</tbody>
      </table>
    );
    case 'list': {
      const items = b.items.map((x, i) => <li key={`${i}${x}`} data-part={part[i]}>{plain(x)}</li>), short = b.items.every((x) => x.length <= 44) || undefined;
      return b.ordered ? <ol className={s.list}>{items}</ol> : <ul className={s.list} data-short={short}>{items}</ul>;
    }
    case 'checks': return <ul className={s.checks}>{b.items.map((x, i) => <li key={`${i}${x.text}`} data-part={part[i]}><b>{plain(x.text)}</b><Mark x={x} />{x.said ? <p>{plain(x.said)}</p> : null}</li>)}</ul>;
    case 'swatches': return <ul className={s.swatches} data-one={b.items.length === 1 || undefined}>{b.items.map((x, i) => <li key={x.name} data-part={part[i]}><span className={s.chip} style={{ background: colour(x.rgb) }} aria-hidden="true" /><div><b>{x.name}</b>{x.text}</div></li>)}</ul>;
    case 'show': return <Show key={b.items[0].path} ctx={ctx} items={b.items} />;
    case 'files': return <Files ctx={ctx} items={b.items} part={part} />;
    case 'cards': {
      const cards = b.items.map((x, i) => (
        <li key={`${i}${x.name}`} className={s.card} data-part={part[i]}>
          {b.ordered || x.tag || x.word || x.state ? <header>{b.ordered || x.tag ? <em>{b.ordered ? `${i + 1}` : ''}{b.ordered && x.tag ? ' \u00B7 ' : ''}{x.tag}</em> : null}<Mark x={x} /></header> : null}
          <h4>{plain(x.name)}</h4>
          {x.text ? <p>{plain(x.text)}</p> : null}
          {x.facts?.length ? <dl>{x.facts.map((f, j) => <div key={`${f.label}${j}`}><dt>{f.label}</dt><dd>{plain(f.text)}</dd></div>)}</dl> : null}
          {x.more ? <p className={s.more}>and {x.more} more {x.more === 1 ? 'field' : 'fields'}</p> : null}
        </li>
      ));
      const row = b.items.length % 3 === 0 && b.items.length < 7 ? 3 : b.items.length === 5 ? 5 : undefined;
      return b.ordered ? <ol className={s.cards} data-row={row}>{cards}</ol> : <ul className={s.cards} data-row={row}>{cards}</ul>;
    }
    case 'timeline': return <Timeline b={b} />;
    case 'meters': return <Meters b={b} part={part} />;
    case 'gauge': return <Gauge b={b} />;
    case 'compass': return <Compass b={b} />;
    case 'sheet': return <IconSheet b={b} />;
  }
}

/** `scope`: the step shown, or `overview`; without it nothing here can be pointed at (the steps to come). */
export function Blocks({ ctx, blocks, scope }: { ctx: DeskContext; blocks: readonly Block[]; scope?: string }) {
  const areas = scope === undefined ? [] : blockAreas(blocks, scope);
  const found = new Map<Block, BlockMarks>(areas.map((area, i) => [blocks[i], blockMarks(blocks[i], area)]));
  return (
    <div className={s.blocks}>
      {runs(blocks).map((run, i) => (
        <div key={i} className={s.run} data-n={Math.min(run.length, 3)}>
          {run.map((b, j) => (
            <section key={j} className={s.block} data-block={b.t}>
              {b.title ? <h3 data-part={found.get(b)?.block}>{b.title}</h3> : null}
              {body(ctx, b, found.get(b)?.rows ?? [])}
              {'more' in b && b.more ? <p className={s.more}>and {b.more} more{b.t === 'figures' || b.t === 'facts' ? ` ${b.more === 1 ? 'field' : 'fields'}` : ''}</p> : null}
              {b.note ? <p className={s.note}>{plain(b.note)}</p> : null}
            </section>
          ))}
        </div>
      ))}
    </div>
  );
}
