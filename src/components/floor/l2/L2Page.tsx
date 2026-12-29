'use client';

/**
 * L2 item page, the Desk (port of the prototype's `detail.js` + `surface.js` routing, owner pick `floorplan-l2` B/1
 * "Proof Sheet"). The shell renders it for `at = { layer: 'item', room, kind, key }`. It reads one record through
 * `FloorSource`, draws the record navigation (back to the room, kind and Browse, the peers pager, Sources) and hands
 * the record to its surface: the Proof Sheet (character, weapon, ability, spell), the quest map, the map page (zone,
 * arena), the economy and achievement pages, or Graphics.
 *
 * One history model: every move to another record goes through `onOpen` (the shell pushes the URL; a step replaces
 * it), Esc calls `onBack` (one step back) and the button that names the room calls `onRoom`. The Desk keeps no back stack of its own (Q0 S08).
 * `[` and `]` step through the list the reader came from (`pager.ts`); both neighbours are read ahead, so a step is instant.
 *
 * Media facts (frame strips, frame times and audio peaks measured at ingest, by media path) come with the record:
 * the read model's `FloorL2.mediaFacts`. The optional `mediaFacts` prop (added by the L2 package, 2026-12-21) replaces
 * them when a caller has its own; with neither, the players show only what the media item carries.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { FloorSource } from '../data/floorSource';
import { prefetchRecord } from '../data/prefetch';
import type { MediaSize } from '@/lib/floor/routes';
import type { FloorL1, FloorL2 } from '@/lib/floor/types';
import { Tooltip } from '@/components/ui/Tooltip';
import { useFloorKeys } from '../keys';
import { Icon } from '../media/Icon';
import { two } from '../media/format';
import { LORE_ROOM, isLoreKind } from './connections';
import { findEntry, useDirectory, type Directory } from './directory';
import { pagesOf } from './pager';
import type { MediaFactsLookup } from './media';
import DeskDialog from './DeskDialog';
import BrowseDialog from './BrowseDialog';
import DeskSkeleton from './DeskSkeleton';
import { SlowRead } from '../shell/SlowRead';
import { LinkNotes } from './LinkNotes';
import MissingRecord from './MissingRecord';
import SourcesBody from './SourcesDialog';
import { SurfaceBoundary } from '../shared/SurfaceBoundary';
import ProofSheet from './ProofSheet';
import QuestMap from './QuestMap';
import MapPage from './MapPage';
import { AchievementPage, EconomyPage } from './StoryPages';
import GraphicsWall from './GraphicsWall';
import { OpenThoughtLine, TellButton } from './TellAbout';
import { recordTarget } from './recordTarget';
import { surfaceOf } from './surfaces';
import s from './L2Page.module.css';
import { recordTitle } from './recordTitle';
import { NetConnections } from '@/components/floor/net/GameNet';
import { RecordRules } from '@/components/floor/rules/RecordRules';

export interface L2PageProps {
  source: FloorSource;
  gameId: string;
  room: string;
  kind: string;
  itemKey: string;
  onBack: () => void;
  /** The room this record opened from: the button that names it always goes there (without it, `onBack`). */
  onRoom?: () => void;
  /** `replace`: a step to a neighbour, which does not add a stop to Back. */
  onOpen: (room: string, kind: string, key: string, opts?: { replace?: boolean }) => void;
  mediaFacts?: MediaFactsLookup;
}


/** What a surface gets from the Desk. */
export interface DeskContext {
  source: FloorSource;
  gameId: string;
  room: string;
  page: FloorL2;
  dir: Directory | null;
  facts?: MediaFactsLookup;
  /** URL of a media file; `size` = the width it is drawn at, so a thumbnail is not served as the full file. */
  media: (path: string, size?: MediaSize) => string;
  /** Open another record (its own room when the directory knows it). */
  open: (kind: string, key: string) => void;
  dialog: (title: string, body: ReactNode, variant?: 'loupe' | 'browse') => void;
  sources: () => void;
  close: () => void;
}

function isReference(page: FloorL2): boolean {
  const it = page.item as Record<string, unknown>;
  const h = it.header as Record<string, unknown> | undefined;
  return !!(h?.referenceOnly || it.origin === 'diablo1-ingest');
}

type Dialog = { title: string; body: ReactNode; variant?: 'loupe' | 'browse' } | { browse: true };

export default function L2Page({ source, gameId, room, kind, itemKey, onBack, onRoom, onOpen, mediaFacts }: L2PageProps) {
  const want = `${gameId}|${kind}|${itemKey}`;
  const [loaded, setLoaded] = useState<{ want: string; page: FloorL2 | null; error?: string } | null>(null);
  const [collection, setCollection] = useState<{ room: string; data: FloorL1 } | null>(null);
  const [opened, setOpened] = useState<{ want: string; dialog: Dialog } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const desk = useRef<HTMLElement>(null);
  const [listAttempt, setListAttempt] = useState(0);
  const dir = useDirectory(source, gameId, listAttempt);

  useEffect(() => {
    let live = true;
    source.l2(gameId, kind, itemKey).then((r) => {
      if (!live) return;
      if (r.ok) setLoaded({ want, page: r.data });
      else if ('gone' in r && r.gone === true) setLoaded({ want, page: null });
      else {
        // A failed read keeps the last answer while the record's existence is unknown.
        setLoaded((was) => ({ want, page: (was?.want === want ? was.page : null) ?? source.peek?.l2(gameId, kind, itemKey) ?? null, error: r.error }));
      }
      // The control that opened this record may be gone with the last page: keep the keyboard on the Desk.
      if (!document.activeElement || document.activeElement === document.body) desk.current?.focus({ preventScroll: true });
    });
    return () => { live = false; };
  }, [source, gameId, kind, itemKey, want, attempt]);

  useEffect(() => {
    let live = true;
    source.l1(gameId, room).then((r) => { if (live && r.ok && r.data) setCollection({ room, data: r.data }); });
    return () => { live = false; };
  }, [source, gameId, room]);

  // What the session already holds is drawn in the first frame; the read behind it only corrects it.
  const heldPage = loaded?.want === want ? undefined : source.peek?.l2(gameId, kind, itemKey);
  const state = loaded?.want === want ? loaded : heldPage ? { want, page: heldPage, error: undefined } : null;
  // A source without a definitive deletion can still use the directory to identify a missing record.
  const failed = state?.error !== undefined;
  const gone = failed && !!dir && dir.entries.length > 0 && !findEntry(dir, kind, itemKey);
  const page = gone ? null : state?.page ?? null;
  const rows = collection?.room === room ? collection.data : null;
  const backTitle = rows?.title ?? dir?.rooms[room] ?? room;

  // The record's own ingest facts, unless the caller passed a lookup of its own.
  const recordFacts = page?.mediaFacts;
  const facts = useMemo<MediaFactsLookup | undefined>(
    () => mediaFacts ?? (recordFacts ? (p: string) => recordFacts[p] : undefined),
    [mediaFacts, recordFacts],
  );

  // A dialog belongs to the record it was opened on: the browser's Back leads to another record, not under this dialog.
  if (opened && opened.want !== want) setOpened(null);
  const dialog = opened?.want === want ? opened.dialog : null;
  const setDialog = useCallback((d: Dialog) => setOpened({ want, dialog: d }), [want]);
  const close = useCallback(() => setOpened(null), []);
  const open = useCallback((k: string, key: string) => {
    const e = findEntry(dir, k, key);
    onOpen(e?.room ?? (isLoreKind(k) ? LORE_ROOM : room), k, key);
  }, [dir, onOpen, room]);

  const ctx = useMemo<DeskContext | null>(() => {
    if (!page) return null;
    const c: DeskContext = {
      source, gameId, room, page, dir, facts,
      media: (p, size) => source.mediaUrl(gameId, p, size),
      open,
      close,
      dialog: (title, body, variant) => setDialog({ title, body, variant }),
      sources: () => setDialog({ title: `Sources · ${recordTitle(page)}`, body: <SourcesBody ctx={c} page={page} /> }),
    };
    return c;
  }, [page, source, gameId, room, dir, facts, open, close, setDialog]);

  // The address keeps the list the reader came from; both arrive in the browser only.
  const { list: peers, at } = useMemo(() => pagesOf(dir, rows, dir ? window.location.search : '', room, kind, itemKey), [dir, rows, room, kind, itemKey]);
  const before = peers.length > 1 ? peers[(at - 1 + peers.length) % peers.length] : undefined;
  const after = peers.length > 1 ? peers[(at + 1) % peers.length] : undefined;
  // Read the neighbours ahead once this record is on the page.
  const ready = !!page;
  useEffect(() => {
    if (!ready) return;
    for (const p of [after, before]) if (p) prefetchRecord(source, gameId, p.room, p.kind, p.key);
  }, [ready, source, gameId, before, after]);
  // The record as a thought would name it; none on a missing record.
  const target = useMemo(() => (page ? recordTarget(dir, rows, page, room, kind, itemKey) : null), [page, dir, rows, room, kind, itemKey]);
  const toRoom = onRoom ?? onBack;
  const retry = () => { setLoaded(null); setAttempt((n) => n + 1); };
  const step = (d: number) => {
    if (peers.length < 2) return;
    const p = peers[(at + d + peers.length) % peers.length];
    // Stepping turns a page of the same visit: Back still leads to the room, not through every record passed.
    onOpen(p.room, p.kind, p.key, { replace: true });
  };

  useFloorKeys(
    { scopes: dialog ? ['map', 'room', 'item', 'browse' in dialog ? 'find' : 'dialog'] : ['map', 'room', 'item'], surfaces: kind === 'questmap' ? { item: 'questmap' } : {} },
    { 'item.back': onBack, 'item.browse': () => setDialog({ browse: true }), 'item.prev': () => step(-1), 'item.next': () => step(1), 'dialog.close': close },
  );

  let body: ReactNode;
  if (!state || (failed && !page && !dir)) body = <><DeskSkeleton kind={kind} entry={findEntry(dir, kind, itemKey)} /><SlowRead what={want} /></>;
  else if (!page || !ctx) {
    body = (
      <MissingRecord dir={dir} kind={kind} itemKey={itemKey} backTitle={backTitle} error={gone ? undefined : state.error} onBack={toRoom} onOpen={open}
        onBrowse={() => setDialog({ browse: true })} onRetry={retry} />
    );
  }
  else {
    switch (page.item.kind) {
      case 'questmap': body = <QuestMap ctx={ctx} item={page.item} key={page.key} />; break;
      case 'zone': body = <MapPage ctx={ctx} item={page.item} key={page.key} />; break;
      case 'economy': body = <EconomyPage ctx={ctx} item={page.item} />; break;
      case 'achievement': body = <AchievementPage ctx={ctx} item={page.item} />; break;
      case 'graphics': body = <GraphicsWall ctx={ctx} item={page.item} />; break;
      case 'character': case 'weapon': case 'ability': case 'spell': body = <ProofSheet ctx={ctx} item={page.item} key={page.key} />; break;
      default: body = surfaceOf(ctx, page.item, page.key);
    }
    body = <SurfaceBoundary of={page} what="This record" name={recordTitle(page)} backTitle={backTitle} onBack={toRoom} onRetry={retry}>{body}</SurfaceBoundary>;
  }

  return (
    <section ref={desk} className={s.desk} data-testid="floor-l2" data-kind={kind} data-key={itemKey} aria-label="Record detail" tabIndex={-1}>
      {/* `[` and `]` change the page and leave the focus where it is: this says which record it is now. */}
      <p className={s.srOnly} role="status" data-role="l2-now">{page && dir ? `${recordTitle(page)}${peers.length > 1 && at >= 0 ? `, ${at + 1} of ${peers.length}` : ''}` : ''}</p>
      <nav className={s.crumbline} aria-label="Record navigation">
        <button type="button" className={s.plain} onClick={toRoom} data-back=""><Icon name="back" size={17} /><span>{backTitle}</span></button>
        <i />
        <button type="button" className={s.plain} onClick={() => setDialog({ browse: true })}><Icon name="grid" size={15} /> Browse <Icon name="more" size={14} /></button>
        {page && isReference(page) ? <strong className={s.warning}>Diablo I reference · Do not ship</strong> : null}
        <div className={s.spacer} />
        <TellButton gameId={gameId} target={target} />
        {peers.length > 1 ? (
          <div className={s.pager}>
            <Tooltip content={before ? `Previous: ${before.name}` : undefined}><button type="button" onClick={() => step(-1)} aria-label="Previous record" aria-keyshortcuts="["><kbd>[</kbd><Icon name="left" /></button></Tooltip>
            <Tooltip content={`In the order ${backTitle} lists them`}><button type="button" onClick={() => setDialog({ browse: true })} aria-label={`Record ${at + 1} of ${peers.length} in the list, browse records`}>{two(at + 1)} / {two(peers.length)}</button></Tooltip>
            <Tooltip content={after ? `Next: ${after.name}` : undefined}><button type="button" onClick={() => step(1)} aria-label="Next record" aria-keyshortcuts="]"><Icon name="right" /><kbd>]</kbd></button></Tooltip>
          </div>
        ) : null}
        <Tooltip content="Sources and record details">
        <button type="button" className={s.plain} onClick={() => ctx?.sources()} aria-label="Sources and record details" disabled={!ctx}>
          <Icon name="file" size={16} /> <span>Sources</span>
        </button>
        </Tooltip>
      </nav>
      <OpenThoughtLine source={source} gameId={gameId} target={target} />
      {body}
      {page?.item.kind === 'pipeline' && page.item.own && <RecordRules source={source} gameId={gameId} {...page.item.own} onOpen={onOpen} />}
      {source.netNode && page?.item.kind === 'pipeline' && page.item.own && <NetConnections readNode={source.netNode} key={want} gameId={gameId} id={'record:' + page.item.own.collection + '/' + page.item.own.id} brief />}
      {source.netNode && page?.item.kind === 'quest' && <NetConnections readNode={source.netNode} key={want} gameId={gameId} id={'quest:' + itemKey} />}
      {source.netNode && page?.item.kind === 'dimension' && <NetConnections readNode={source.netNode} key={want} gameId={gameId} id={'decision:' + itemKey} />}
      {page && ctx ? <LinkNotes ctx={ctx} item={page.item} /> : null}
      {dialog && 'browse' in dialog
        ? <BrowseDialog dir={dir} kind={kind} current={itemKey} onClose={close} onPick={(e) => { close(); onOpen(e.room, e.kind, e.key); }} onRetry={() => setListAttempt((n) => n + 1)} />
        : dialog ? <DeskDialog title={dialog.title} variant={dialog.variant} onClose={close}><SurfaceBoundary of={dialog} what="This window" name={dialog.title} backTitle="the record" onBack={close} noRetry>{dialog.body}</SurfaceBoundary></DeskDialog> : null}
    </section>
  );
}
