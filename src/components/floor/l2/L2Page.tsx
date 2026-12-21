'use client';

/**
 * L2 item page, the Desk (port of the prototype's `detail.js` + `surface.js` routing, owner pick `floorplan-l2` B/1
 * "Proof Sheet"). The shell renders it for `at = { layer: 'item', room, kind, key }`. It reads one record through
 * `FloorSource`, draws the record navigation (back to the room, kind and Browse, the peers pager, Sources) and hands
 * the record to its surface: the Proof Sheet (character, weapon, ability, spell), the quest map, the map page (zone,
 * arena), the economy and achievement pages, or Graphics.
 *
 * One history model: every move to another record goes through `onOpen` (the shell pushes the URL), and Esc / the
 * back button call `onBack` (the shell returns to the room). The Desk keeps no back stack of its own (Q0 S08).
 *
 * Media facts (frame strips, frame times and audio peaks measured at ingest, by media path) come with the record:
 * the read model's `FloorL2.mediaFacts`. The optional `mediaFacts` prop (added by the L2 package, 2026-12-21) replaces
 * them when a caller has its own; with neither, the players show only what the media item carries.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { FloorSource } from '../data/floorSource';
import type { FloorL2, JsonValue } from '@/lib/floor/types';
import { useFloorKeys } from '../keys';
import { Icon } from '../media/Icon';
import { two } from '../media/format';
import { findEntry, peersOf, useDirectory, type Directory } from './directory';
import type { MediaFactsLookup } from './media';
import DeskDialog from './DeskDialog';
import BrowseDialog from './BrowseDialog';
import { Fields, Fold, Heading, Note } from './parts';
import { KIND_LABEL } from './labels';
import ProofSheet from './ProofSheet';
import QuestMap from './QuestMap';
import MapPage from './MapPage';
import { AchievementPage, EconomyPage } from './StoryPages';
import GraphicsWall from './GraphicsWall';
import { surfaceOf } from './surfaces';
import s from './L2Page.module.css';

export interface L2PageProps {
  source: FloorSource;
  gameId: string;
  room: string;
  kind: string;
  itemKey: string;
  onBack: () => void;
  onOpen: (room: string, kind: string, key: string) => void;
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
  media: (path: string) => string;
  /** Open another record (its own room when the directory knows it). */
  open: (kind: string, key: string) => void;
  dialog: (title: string, body: ReactNode, variant?: 'loupe' | 'browse') => void;
  sources: () => void;
  close: () => void;
}

export function recordTitle(page: FloorL2): string {
  const it = page.item;
  if ('title' in it && typeof it.title === 'string') return it.title;
  if ('l1' in it && it.l1 && typeof it.l1 === 'object' && 'name' in it.l1 && it.l1.name) return String(it.l1.name);
  return it.kind === 'graphics' ? 'Graphics' : page.key;
}

function isReference(page: FloorL2): boolean {
  const it = page.item as Record<string, unknown>;
  const h = it.header as Record<string, unknown> | undefined;
  return !!(h?.referenceOnly || it.origin === 'diablo1-ingest');
}

type Dialog = { title: string; body: ReactNode; variant?: 'loupe' | 'browse' } | { browse: true };

export default function L2Page({ source, gameId, room, kind, itemKey, onBack, onOpen, mediaFacts }: L2PageProps) {
  const want = `${gameId}|${kind}|${itemKey}`;
  const [loaded, setLoaded] = useState<{ want: string; page: FloorL2 | null; error?: string } | null>(null);
  const [roomTitle, setRoomTitle] = useState<{ room: string; title: string } | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const dir = useDirectory(source, gameId);

  useEffect(() => {
    let live = true;
    source.l2(gameId, kind, itemKey).then((r) => {
      if (live) setLoaded(r.ok ? { want, page: r.data } : { want, page: null, error: r.error });
    });
    return () => { live = false; };
  }, [source, gameId, kind, itemKey, want]);

  useEffect(() => {
    let live = true;
    source.l1(gameId, room).then((r) => { if (live && r.ok && r.data) setRoomTitle({ room, title: r.data.title }); });
    return () => { live = false; };
  }, [source, gameId, room]);

  const state = loaded?.want === want ? loaded : null;
  const page = state?.page ?? null;
  const backTitle = roomTitle?.room === room ? roomTitle.title : dir?.rooms[room] ?? room;

  // The record's own ingest facts, unless the caller passed a lookup of its own.
  const recordFacts = page?.mediaFacts;
  const facts = useMemo<MediaFactsLookup | undefined>(
    () => mediaFacts ?? (recordFacts ? (p: string) => recordFacts[p] : undefined),
    [mediaFacts, recordFacts],
  );

  const close = useCallback(() => setDialog(null), []);
  const open = useCallback((k: string, key: string) => {
    const e = findEntry(dir, k, key);
    onOpen(e?.room ?? room, k, key);
  }, [dir, onOpen, room]);

  const ctx = useMemo<DeskContext | null>(() => page && ({
    source, gameId, room, page, dir, facts,
    media: (p: string) => source.mediaUrl(gameId, p),
    open,
    close,
    dialog: (title, body, variant) => setDialog({ title, body, variant }),
    sources: () => setDialog({ title: `Sources · ${recordTitle(page)}`, body: <SourcesBody page={page} gameId={gameId} /> }),
  }), [page, source, gameId, room, dir, facts, open, close]);

  const peers = peersOf(dir, room, kind, itemKey);
  const at = peers.findIndex((p) => p.key === itemKey);
  const step = (d: number) => {
    if (peers.length < 2) return;
    const p = peers[(at + d + peers.length) % peers.length];
    onOpen(p.room, p.kind, p.key);
  };

  useFloorKeys(
    { scopes: dialog ? ['map', 'room', 'item', 'dialog'] : ['map', 'room', 'item'], surfaces: kind === 'questmap' ? { item: 'questmap' } : {} },
    { 'item.back': onBack, 'item.browse': () => setDialog({ browse: true }), 'dialog.close': close },
  );

  const isArena = kind === 'zone' && /arena/i.test(page?.item.kind === 'zone' ? page.item.l1.node : room);
  const kindLabel = isArena ? 'Arena' : KIND_LABEL[kind] ?? kind;

  let body: ReactNode;
  if (!state) body = <p className={s.loading} role="status">Opening the record…</p>;
  else if (!page || !ctx) body = <p className={s.loading} role="status">{state.error ? `The record could not be read: ${state.error}` : 'No record of this kind and key in the game\u2019s data.'}</p>;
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
  }

  return (
    <section className={s.desk} data-testid="floor-l2" data-kind={kind} data-key={itemKey} aria-label="Record detail" tabIndex={-1}>
      <nav className={s.crumbline} aria-label="Record navigation">
        <button type="button" className={s.plain} onClick={onBack} data-back=""><Icon name="back" size={17} /><span>{backTitle}</span></button>
        <i />
        <button type="button" className={s.plain} onClick={() => setDialog({ browse: true })}><Icon name="grid" size={15} /> {kindLabel} <Icon name="more" size={14} /></button>
        {page && isReference(page) ? <strong className={s.warning}>Diablo I reference · Do not ship</strong> : null}
        <div className={s.spacer} />
        {peers.length > 1 ? (
          <div className={s.pager}>
            <button type="button" onClick={() => step(-1)} aria-label="Previous record"><Icon name="left" /></button>
            <button type="button" onClick={() => setDialog({ browse: true })} aria-label="Browse records">{two(at + 1)} / {two(peers.length)}</button>
            <button type="button" onClick={() => step(1)} aria-label="Next record"><Icon name="right" /></button>
          </div>
        ) : null}
        <button type="button" className={s.plain} onClick={() => ctx?.sources()} title="Sources and record details" aria-label="Sources and record details" disabled={!ctx}>
          <Icon name="file" size={16} /> <span>Sources</span>
        </button>
      </nav>
      {body}
      {dialog && 'browse' in dialog
        ? <BrowseDialog dir={dir} gameId={gameId} kind={kind} onClose={close} onPick={(e) => { close(); onOpen(e.room, e.kind, e.key); }} />
        : dialog ? <DeskDialog title={dialog.title} variant={dialog.variant} onClose={close}>{dialog.body}</DeskDialog> : null}
    </section>
  );
}

function SourcesBody({ page, gameId }: { page: FloorL2; gameId: string }) {
  const it = page.item as Record<string, unknown>;
  const entries = it.kind === 'graphics'
    ? Object.entries({ current: (it.current as Record<string, unknown> | undefined)?.source, artStyle: it.artStyle, settings: it.settings, alternatives: it.alternatives })
    : Object.entries(it).filter(([k]) => !['kind', 'coverageL1'].includes(k));
  return (
    <>
      <Heading>Production record</Heading>
      <Note>{`${gameId} / ${recordTitle(page)}`}</Note>
      {entries.filter(([, v]) => v !== undefined).map(([k, v]) => (
        <Fold key={k} title={k.charAt(0).toUpperCase() + k.slice(1).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()} open={k === 'sources' || k === 'header'}>
          <Fields value={v as JsonValue} />
        </Fold>
      ))}
    </>
  );
}
