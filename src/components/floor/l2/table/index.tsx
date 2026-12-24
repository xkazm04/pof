'use client';

/** The Desk surface of a `table` record: a rules record, drawn by the sheet of its type inside the shared frame. */
import type { TableItem } from '@/lib/floor/model/l2/table';
import { partsOfPage } from '@/lib/floor/parts';
import { PartArea } from '../PartArea';
import type { DeskContext } from '../L2Page';
import type { StatItem } from '../parts';
import Affix from './Affix';
import { fmt } from './common/Bars';
import { RulesFrame } from './common/Frame';
import Currency from './Currency';
import Faction from './Faction';
import Loot from './Loot';
import Recipe from './Recipe';
import Status from './Status';
import Vendor from './Vendor';

interface Head { stamp: string; meta: (string | undefined)[]; intro?: string; figures?: StatItem[]; links: string }

function headOf(item: TableItem): Head {
  const x = item.sheet;
  switch (x.type) {
    case 'affix': {
      // A total over tiers one of which has no weight would be short, so none is given.
      const weights = x.tiers.every((t) => t.weight !== undefined) ? x.tiers.reduce((a, t) => a + (t.weight ?? 0), 0) : 0;
      const max = Math.max(...x.tiers.map((t) => t.max ?? 0));
      const u = x.unit === '%' ? '%' : '';
      const curse = item.title.endsWith('(curse)');
      const sign = x.unit === '\u00d7' ? '\u00d7' : x.lowers ? '\u2212' : '+';
      return {
        stamp: x.side === 'prefix' ? 'Prefix' : 'Suffix', meta: ['Affix', curse ? 'works against the player' : undefined],
        intro: x.flag ? 'An effect that is either on or off, so its tiers have no numbers to roll.' : `${x.side === 'prefix' ? 'Goes before' : 'Goes after'} the item\u2019s name and ${x.lowers ? 'lowers' : curse ? 'raises' : 'changes'} ${x.stat.toLowerCase()}.${x.tiers.length ? ' Higher tiers open on higher-level items.' : ''}`,
        figures: [...(x.tiers.length ? [{ label: x.tiers.length === 1 ? 'Tier' : 'Tiers', value: x.tiers.length }] : []), ...(max > 0 ? [{ label: curse ? 'Worst roll' : 'Best roll', value: `${sign}${fmt(max)}${u}` }] : []), ...(weights ? [{ label: 'Total weight', value: fmt(weights) }] : [])], links: 'Connected',
      };
    }
    case 'loot': return {
      stamp: 'Loot table', meta: [x.rank], intro: `What ${x.enemy} leaves behind when it dies.`, links: 'Connected',
      figures: [...(x.base.dropChance !== undefined ? [{ label: x.sources || x.drops ? 'Drop chance, catalog row' : 'Drop chance', value: `${fmt(x.base.dropChance)}%` }] : []), ...(x.base.bonusGold !== undefined ? [{ label: 'Bonus gold', value: fmt(x.base.bonusGold) }] : [])],
    };
    case 'recipe': return { stamp: 'Recipe', meta: [item.subtitle?.split(' \u00b7 ')[1]], intro: item.description?.split(/(?<=\.)\s/)[0], links: 'Connected', figures: [...(x.gold !== undefined ? [{ label: 'Gold', value: fmt(x.gold) }] : []), ...(x.inputs.length ? [{ label: 'Ingredients', value: x.inputs.length }] : [])] };
    case 'currency': return { stamp: 'Currency', meta: [], intro: item.description, links: 'Connected', figures: x.flow ? [{ label: 'In, per hour', value: fmt(x.flow.inTotal) }, { label: 'Out, per hour', value: fmt(x.flow.outTotal) }] : [] };
    case 'vendor': return { stamp: 'Vendor', meta: [], intro: item.description, links: 'Connected', figures: x.stock.length ? [{ label: 'Goods', value: x.stock.length }, ...(x.stock.every((r) => r.list !== undefined) ? [{ label: 'Dearest, gold', value: fmt(Math.max(...x.stock.map((r) => r.list ?? 0))) }] : [])] : [] };
    case 'faction': return { stamp: 'Faction', meta: [], intro: item.description, links: 'Connected', figures: [...(x.ladder.length ? [{ label: 'Ranks', value: x.ladder.length }] : []), ...(x.moves.length ? [{ label: 'Acts that count', value: x.moves.length }] : [])] };
    case 'status': return {
      stamp: 'Status effect', meta: [x.family], intro: item.description, links: 'Connected',
      figures: [...(x.duration !== undefined ? [{ label: 'Seconds', value: fmt(x.duration) }] : []), ...(x.tick ? [{ label: 'Total damage', value: fmt(x.tick.total) }] : [])],
    };
  }
}

const NOUN: Readonly<Record<TableItem['sheet']['type'], string>> = { affix: 'affix', loot: 'loot table', recipe: 'recipe', currency: 'currency', vendor: 'vendor', faction: 'faction', status: 'effect' };

export default function TablePage({ ctx, item }: { ctx: DeskContext; item: TableItem }) {
  const h = headOf(item);
  const x = item.sheet;
  const shown = x.type === 'loot' ? x.drops : x.type === 'vendor' ? x.stock : x.type === 'faction' ? x.members : x.type === 'recipe' ? [...(x.output ? [x.output] : []), ...x.inputs.flatMap((i) => i.options ?? [])] : undefined;
  return (
    <RulesFrame ctx={ctx} item={item} noun={NOUN[x.type]} stamp={h.stamp} meta={h.meta} intro={h.intro} figures={h.figures} linksTitle={h.links} shown={shown} openWide>
      <PartArea gameId={ctx.gameId} parts={partsOfPage(item)}>
      {x.type === 'affix' ? <Affix x={x} /> : x.type === 'loot' ? <Loot x={x} me={ctx.page.key} onOpen={ctx.open} /> : x.type === 'recipe' ? <Recipe x={x} onOpen={ctx.open} />
        : x.type === 'currency' ? <Currency x={x} /> : x.type === 'vendor' ? <Vendor x={x} onOpen={ctx.open} /> : x.type === 'faction' ? <Faction x={x} onOpen={ctx.open} /> : <Status x={x} name={item.title} />}
      </PartArea>
    </RulesFrame>
  );
}
