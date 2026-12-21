'use client';

/** The `item` page (everything in the item catalog but weapons): tooltip, place among its peers, slots, price, production. */
import type { ItemItem } from '@/lib/floor/model/l2/item';
import type { DeskContext } from '../L2Page';
import type { StatItem } from '../parts';
import { RulesFrame } from '../table/common/Frame';
import c from '../table/common/Rules.module.css';
import { AffixSlots, Worth } from './Build';
import s from './Item.module.css';
import { Peers } from './Peers';
import { Tooltip } from './Tooltip';

export default function ItemPage({ ctx, item }: { ctx: DeskContext; item: ItemItem }) {
  const figures: StatItem[] = [
    ...(item.itemLevel !== undefined ? [{ label: item.origin ? 'Drops from level' : 'Item level', value: item.itemLevel }] : []),
    ...(item.requiredLevel !== undefined ? [{ label: 'Needs level', value: item.requiredLevel }] : []),
    ...(item.economy?.value !== undefined ? [{ label: 'Gold', value: item.economy.value }] : []),
  ];
  const gear = item.type === 'Armor' || item.type === 'Accessory';
  // A written tier table needs the full width; a sentence sits beside the tooltip.
  const wide = !!item.affixes?.families.length;
  const slots = (gear && !item.origin) || item.affixes ? <AffixSlots item={item} /> : null;
  return (
    <RulesFrame ctx={ctx} item={item} noun="item" stamp={item.slot} meta={[item.rarity, item.type === 'Armor' ? 'Armour' : item.type]} intro={item.description} figures={figures} linksTitle="Where it turns up" openWide>
      <div className={s.top}>
        <Tooltip t={item.tooltip} />
        <div className={c.stackWide}>
          <Peers item={item} me={ctx.page.key} onOpen={ctx.open} />
          {wide ? null : slots}
          <Worth item={item} />
        </div>
      </div>
      {wide ? slots : null}
    </RulesFrame>
  );
}
