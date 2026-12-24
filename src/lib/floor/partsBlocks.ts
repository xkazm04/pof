/**
 * The parts of a production sheet: a titled block, and one row or card of a block. `blockMarks` is the one list both
 * the page (which marks its elements with it) and the server (which checks an ask against it) read. Pure.
 */
import type { Block } from '@/lib/floor/model/l2/pipelineBlocks';
import { keyed, type Keyed, type MarkType } from './partKeys';

export interface BlockRow { key: string; detail: string }
export interface BlockRows { type: MarkType; rows: BlockRow[] }

const NAME_COLUMN = /^(name|title|label)$/i;

/** The rows or cards of a block that can be pointed at; a drawing or a text has none. */
export function rowsOf(b: Block): BlockRows {
  const row = (rows: BlockRow[]): BlockRows => ({ type: 'row', rows });
  switch (b.t) {
    case 'facts': return row(b.rows.map((x) => ({ key: x.label, detail: `${x.label}: ${x.text}` })));
    case 'figures': return row(b.items.map((x) => ({ key: x.label, detail: `${x.label}: ${x.value}${x.unit ? ` ${x.unit}` : ''}` })));
    case 'table': {
      const named = Math.max(0, b.columns.findIndex((c) => NAME_COLUMN.test(c)));
      return row(b.rows.map((r) => ({ key: r[named] || r.find(Boolean) || '', detail: b.columns.map((c, i) => `${c}: ${r[i] ?? ''}`).join('; ') })));
    }
    case 'list': return row(b.items.map((x) => ({ key: x, detail: x })));
    case 'checks': return row(b.items.map((x) => ({ key: x.text, detail: x.said ? `${x.text} (${x.said})` : x.text })));
    case 'swatches': return row(b.items.map((x) => ({ key: x.name, detail: `${x.name}, colour ${x.rgb.join(' ')}` })));
    case 'files': return row(b.items.map((x) => ({ key: x.path, detail: `The file ${x.path}` })));
    case 'meters': return row(b.items.map((x) => ({ key: x.label, detail: `${x.label}: ${x.value}${x.unit ? ` ${x.unit}` : ''}` })));
    case 'cards': return {
      type: 'card', rows: b.items.map((x) => ({ key: x.name, detail: [x.name, x.tag, x.text, ...(x.facts ?? []).map((f) => `${f.label}: ${f.text}`)].filter(Boolean).join('; ') })),
    };
    default: return row([]);
  }
}

/** Each block's name in the address, within the record itself (`overview`) or one step of it. */
export const blockAreas = (blocks: readonly Block[], scope: string): Keyed[] => keyed(scope, blocks.map((b) => b.title ?? b.t));

export interface BlockMarks {
  /** On the block's title; a block without one is not pointed at whole. */
  block?: string;
  /** One per row, in the block's order. */
  rows: string[];
}

export function blockMarks(b: Block, area: Keyed): BlockMarks {
  const { type, rows } = rowsOf(b);
  return { ...(b.title ? { block: `block:${area.id}` } : {}), rows: keyed(area.id, rows.map((r) => r.key)).map((k) => `${type}:${k.id}`) };
}
