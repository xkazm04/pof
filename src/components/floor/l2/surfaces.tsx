'use client';

/**
 * The Desk's surface per record kind. The kinds added after the port load on demand (one chunk each), so the plan and
 * the rooms do not pay for pages nobody opened; adding a kind = one folder here, one schema, one read family.
 */
import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import type { FloorL2Item } from '@/lib/floor/types';
import type { DeskContext } from './L2Page';
import DeskSkeleton from './DeskSkeleton';

const AssetPage = dynamic(() => import('./asset'), { loading: () => <DeskSkeleton kind="asset" /> });
const AudioPage = dynamic(() => import('./audio'), { loading: () => <DeskSkeleton kind="audio" /> });
const EnemyPage = dynamic(() => import('./enemy'), { loading: () => <DeskSkeleton kind="enemy" /> });
const EncounterPage = dynamic(() => import('./encounter'), { loading: () => <DeskSkeleton kind="encounter" /> });
const GraphPage = dynamic(() => import('./graph'), { loading: () => <DeskSkeleton kind="graph" /> });
const ItemPage = dynamic(() => import('./item'), { loading: () => <DeskSkeleton kind="item" /> });
const TablePage = dynamic(() => import('./table'), { loading: () => <DeskSkeleton kind="table" /> });
const PipelinePage = dynamic(() => import('./pipeline'), { loading: () => <DeskSkeleton kind="pipeline" /> });
const QuestPage = dynamic(() => import('./quest'), { loading: () => <DeskSkeleton kind="quest" /> });
const BeatPage = dynamic(() => import('./beat'), { loading: () => <DeskSkeleton kind="beat" /> });
const DimensionPage = dynamic(() => import('./dimension'), { loading: () => <DeskSkeleton kind="dimension" /> });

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
