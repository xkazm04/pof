'use client';

/**
 * The Desk's surface per record kind. The kinds added after the port load on demand (one chunk each), so the plan and
 * the rooms do not pay for pages nobody opened; adding a kind = one folder here, one schema, one read family.
 */
import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import type { FloorL2Item } from '@/lib/floor/types';
import type { DeskContext } from './L2Page';
import s from './L2Page.module.css';

const loading = () => <p className={s.loading} role="status">{'Opening the record\u2026'}</p>;

const AssetPage = dynamic(() => import('./asset'), { loading });
const AudioPage = dynamic(() => import('./audio'), { loading });
const EnemyPage = dynamic(() => import('./enemy'), { loading });
const EncounterPage = dynamic(() => import('./encounter'), { loading });
const GraphPage = dynamic(() => import('./graph'), { loading });
const ItemPage = dynamic(() => import('./item'), { loading });
const TablePage = dynamic(() => import('./table'), { loading });
const PipelinePage = dynamic(() => import('./pipeline'), { loading });
const QuestPage = dynamic(() => import('./quest'), { loading });
const BeatPage = dynamic(() => import('./beat'), { loading });
const DimensionPage = dynamic(() => import('./dimension'), { loading });

export function surfaceOf(ctx: DeskContext, item: FloorL2Item, key: string): ReactNode {
  switch (item.kind) {
    case 'asset': return <AssetPage ctx={ctx} item={item} key={key} />;
    case 'audio': return <AudioPage ctx={ctx} item={item} key={key} />;
    case 'enemy': return <EnemyPage ctx={ctx} item={item} key={key} />;
    case 'encounter': return <EncounterPage ctx={ctx} item={item} key={key} />;
    case 'graph': return <GraphPage ctx={ctx} item={item} key={key} />;
    case 'item': return <ItemPage ctx={ctx} item={item} key={key} />;
    case 'table': return <TablePage ctx={ctx} item={item} key={key} />;
    case 'pipeline': return <PipelinePage ctx={ctx} item={item} key={key} />;
    case 'quest': return <QuestPage ctx={ctx} item={item} key={key} />;
    case 'beat': return <BeatPage ctx={ctx} item={item} key={key} />;
    case 'dimension': return <DimensionPage ctx={ctx} item={item} key={key} />;
    default: return null;
  }
}
