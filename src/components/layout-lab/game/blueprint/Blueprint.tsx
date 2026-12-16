'use client';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { CircleHelp, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/layout-lab/ui/Button';
import { IconButton } from '@/components/layout-lab/ui/IconButton';
import { useHotkey } from '@/hooks/useHotkey';
import { useActiveGameStore } from '@/stores/activeGameStore';
// The Blueprint reads the built-in games' production + cast records (`/api/games/blueprint`), keyed pof | gtai.
import type { BuiltInGameId as GameId } from '@/lib/games/types';
import type { Selection } from '@/lib/games/blueprint/production';
import { openRoom, useSheetAddress, openSheet, sheetHref, type SheetAddress } from '../voice/voiceRoomParam';
import { KEYMAP } from './keys';
import { Overview } from './Overview';
import { Compare, Guide, EvidenceReader } from './Evidence';
import { StudioSearch } from './StudioSearch';
import { useRecords } from './useRecords';
import './surface.css';

const Cast = lazy(() => import('./Cast').then(module => ({ default: module.Cast })));
const chords = (action: string) => KEYMAP.filter(b => b.mode === 'studio' && b.action === action).map(b => b.key);

type Layer = 'guide' | 'compare' | 'search' | Selection;

interface SurfaceProps {
  game: GameId;
  tab: 'overview' | 'cast';
  address: SheetAddress;
  operations: ReactNode;
  records: ReturnType<typeof useRecords>;
  open: (address: SheetAddress) => void;
  up: () => void;
  changeGame: (game: GameId) => void;
}

function Notice({ name, read }: { name: string; read: { error: string | null; refresh: () => void } }) {
  return <div className="notice" role="status">{read.error ? <>
    {name} unavailable · {read.error} <Button onClick={read.refresh}>Retry</Button></> : 'Reading ' + name + '…'}</div>;
}

export function Surface({ game, tab, address, operations, records, open, up, changeGame }: SurfaceProps) {
  const { production, cast, onSaved } = records;
  const [layers, setLayers] = useState<Layer[]>([]);
  const layer = layers.at(-1);
  const close = () => setLayers(previous => previous.slice(0, -1));
  const push = (next: Layer) => setLayers(previous => [...previous, next]);
  function inspect(next: Selection) {
    setLayers(previous => [...previous.filter(l => l !== 'search'), next]);
  }
  function character(target: GameId, id: string) {
    setLayers([]);
    if (target !== game) changeGame(target);
    open({ character: id, sheet: 'lore' });
  }
  useHotkey(chords('search'), () => push('search'), { id: 'studio-search', allowInInput: false });
  useHotkey(chords('help'), () => push('guide'), { id: 'studio-guide' });
  useHotkey(chords('up'), up, { id: 'studio-up', enabled: tab === 'cast' && !layer });

  const tools = <div className="launcher">
    <Button onClick={() => push('search')}><Search size={16}/>Search studio</Button>
    <IconButton ariaLabel="Studio guide" onClick={() => push('guide')}><CircleHelp size={18}/></IconButton>
    <IconButton ariaLabel="Refresh records" onClick={() => { cast.refresh(); production.refresh(); }}><RefreshCw size={16}/></IconButton>
  </div>;
  const surface = tab === 'overview'
    ? production.data && <Overview project={production.data[game]} unknown={production.data.unknown} cast={cast.data}
      inspect={inspect} open={() => open({})} compare={() => push('compare')} tools={tools} operations={operations}/>
    : cast.data && <Suspense fallback={<p role="status">Opening sheets…</p>}>
      <Cast data={cast.data} game={game} address={address} open={open} href={sheetHref} tools={tools} onSaved={onSaved}
        evidence={(catalog, entity) => inspect(entity ? { game, lens: 'entities', catalog, entity } : { game, lens: 'pipelines', catalog })}/>
    </Suspense>;
  return <div className="bp" data-testid="blueprint" data-game={game}>
    {!production.data && (tab === 'overview' || production.error) && <Notice name="Production" read={production}/>}
    {!cast.data && (tab === 'cast' || cast.error) && <Notice name="Cast" read={cast}/>}
    {surface}
    {layer === 'guide' && <Guide close={close}/>}
    {layers.includes('compare') && production.data && <Compare production={production.data} inspect={inspect} close={close}/>}
    {layer === 'search' && <StudioSearch production={production.data} cast={cast.data} character={character} inspect={inspect} close={close}/>}
    {production.data && layers.map((entry, i) => typeof entry === 'object' && production.data &&
      <EvidenceReader key={i} production={production.data} selection={entry} visible={entry === layer}
        inspect={inspect} replace={next => setLayers(previous => [...previous.slice(0, -1), next])}
        close={close} cast={cast.data} character={character}/>)}
  </div>;
}

export function Blueprint({ game, tab, operations }: Pick<SurfaceProps, 'game' | 'tab' | 'operations'>) {
  const address = useSheetAddress();
  const records = useRecords();
  const changeGame = useActiveGameStore(s => s.setGame);
  const up = () => {
    if (address.character && address.group) openSheet({ group: address.group });
    else if (address.character || address.group) openSheet({});
    else openRoom(null);
  };
  return <Surface key={game} game={game} tab={tab} address={address} operations={operations}
    records={records} open={openSheet} up={up} changeGame={changeGame}/>;
}
