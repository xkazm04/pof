'use client';

import { useState, useCallback, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Send, Loader2,
  Volume2, Zap, X,
} from 'lucide-react';
import {
  ACCENT_EMERALD, STATUS_ERROR,
  withOpacity, OPACITY_10, OPACITY_20, OPACITY_30, OPACITY_50,
} from '@/lib/chart-colors';
import { useAudioEventCatalogStore } from '@/components/modules/content/audio/audioEventCatalogStore';
import type {
  EventCategory, AudioEvent, AudioEventCatalogConfig,
} from '@/lib/legacy-types/audio-event-catalog/types';
import {
  ACCENT, CATEGORY_CONFIG, CATEGORIES, DEFAULT_EVENTS,
} from '@/lib/legacy-types/audio-event-catalog/constants';
import { CategoryGroup } from './CategoryGroup';
import { EventEditor } from './EventEditor';
import { EventSoundCoverage } from './EventSoundCoverage';
import { useAudioSetLibrary } from '@/components/modules/content/audio/AudioPropertyPanel/useAudioSetLibrary';
import {
  suggestEventSounds, eventSoundCoverage, eventSoundStatus, eventSoundBindings,
  type EventSoundSuggestions,
} from '@/lib/audio-event-sound';

export type {
  EventCategory, SpatialMode, PriorityLevel, AudioEvent, AudioEventCatalogConfig,
} from '@/lib/legacy-types/audio-event-catalog/types';

/**
 * Why a row would put a blank or doubled binding in the generated manager. A
 * trigger is "a named gameplay hook": blank is unbound, two rows on one hook
 * ask the generator to bind it twice. Keyed by event id; duplicates flag every
 * row sharing the trigger.
 */
function eventProblems(events: readonly AudioEvent[]): Map<string, string> {
  const byTrigger = new Map<string, number>();
  for (const e of events) {
    const t = e.trigger.trim();
    if (t) byTrigger.set(t, (byTrigger.get(t) ?? 0) + 1);
  }
  const out = new Map<string, string>();
  for (const e of events) {
    const t = e.trigger.trim();
    if (!e.name.trim()) out.set(e.id, 'Give this event a name.');
    else if (!t) out.set(e.id, 'Give this event a trigger.');
    else if ((byTrigger.get(t) ?? 0) > 1) out.set(e.id, `Trigger "${t}" is used by more than one event; give each event its own.`);
  }
  return out;
}

const NO_SUGGESTIONS: EventSoundSuggestions = { suggested: {}, ambiguous: {} };

// -- Props --

interface AudioEventCatalogProps {
  /** Active audio scene id — the catalog is scoped per scene. */
  sceneId: string;
  onGenerate: (config: AudioEventCatalogConfig) => void;
  isGenerating: boolean;
}

// -- Component --

export function AudioEventCatalog({ sceneId, onGenerate, isGenerating }: AudioEventCatalogProps) {
  // Seed from the persisted, per-scene store. AudioView mounts tab panels
  // conditionally (local-only state was wiped on every Painter ↔ Catalog tab
  // switch) and remounts this component per scene (keyed on sceneId), so each
  // scene owns an independent catalog that also survives reloads.
  const [events, setEvents] = useState<AudioEvent[]>(
    () => useAudioEventCatalogStore.getState().getEvents(sceneId) ?? structuredClone(DEFAULT_EVENTS),
  );
  const [filterCategory, setFilterCategory] = useState<EventCategory | 'all'>('all');
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  /** The event whose tied suggestions the user asked to pick from. */
  const [pickFor, setPickFor] = useState<string | null>(null);
  /** The most recently deleted row, kept so Undo can put it back. */
  const [lastDeleted, setLastDeleted] = useState<{ event: AudioEvent; index: number } | null>(null);

  // The generated-audio library — two GETs, no writes, nothing generated or
  // played. `null` while loading or unreadable, so coverage reads UNKNOWN.
  const library = useAudioSetLibrary(true);
  const libOptions = library.isLoading || library.error ? null : library.options;

  // Write-through: every edit lands in this scene's slot in the persisted store
  // immediately, so unmount (tab switch) and reload both keep the curated
  // catalog — without leaking into any other scene's catalog.
  useEffect(() => {
    useAudioEventCatalogStore.getState().setEvents(sceneId, events);
  }, [sceneId, events]);

  // -- Derived --

  const filteredEvents = useMemo(() => {
    if (filterCategory === 'all') return events;
    return events.filter((e) => e.category === filterCategory);
  }, [events, filterCategory]);

  const eventsByCategory = useMemo(() => {
    const map = new Map<EventCategory, AudioEvent[]>();
    for (const cat of CATEGORIES) map.set(cat, []);
    for (const evt of filteredEvents) {
      map.get(evt.category)!.push(evt);
    }
    return map;
  }, [filteredEvents]);

  const stats = useMemo(() => ({
    total: events.length,
    byCat: Object.fromEntries(CATEGORIES.map((c) => [c, events.filter((e) => e.category === c).length])) as Record<EventCategory, number>,
    spatial3d: events.filter((e) => e.spatial === '3d').length,
    spatial2d: events.filter((e) => e.spatial === '2d').length,
  }), [events]);

  const problems = useMemo(() => eventProblems(events), [events]);
  const firstProblemName = useMemo(() => {
    const bad = events.find((e) => problems.has(e.id));
    return bad ? (bad.name.trim() || 'Unnamed event') : null;
  }, [events, problems]);

  // -- CRUD --

  const addEvent = useCallback((category: EventCategory) => {
    // Not `Date.now()`: two adds in one millisecond shared an id (duplicate key,
    // and an edit/delete aimed at one row hit both).
    const id = `evt-${crypto.randomUUID()}`;
    const newEvt: AudioEvent = {
      id,
      name: 'New Event',
      category,
      trigger: 'OnCustomEvent',
      priority: 'normal',
      spatial: category === 'ui' || category === 'music' ? '2d' : '3d',
      concurrency: 1,
      cooldownMs: 0,
      tags: [],
    };
    setEvents((prev) => [...prev, newEvt]);
    setEditingEventId(id);
  }, []);

  const deleteEvent = useCallback((id: string) => {
    const index = events.findIndex((e) => e.id === id);
    if (index >= 0) setLastDeleted({ event: events[index], index });
    setEvents((prev) => prev.filter((e) => e.id !== id));
    if (editingEventId === id) setEditingEventId(null);
  }, [editingEventId, events]);

  // Delete is one click on a hover-revealed X beside the row target, so it is
  // recoverable: Undo re-inserts the exact row (id, tags, bound sound set) at
  // its old position.
  const undoDelete = useCallback(() => {
    if (!lastDeleted) return;
    const { event, index } = lastDeleted;
    setEvents((prev) => {
      if (prev.some((e) => e.id === event.id)) return prev;
      const next = [...prev];
      next.splice(Math.min(index, next.length), 0, event);
      return next;
    });
    setLastDeleted(null);
  }, [lastDeleted]);

  const updateEvent = useCallback((id: string, patch: Partial<AudioEvent>) => {
    setEvents((prev) => prev.map((e) => e.id === id ? { ...e, ...patch } : e));
  }, []);

  const editingEvent = useMemo(
    () => editingEventId ? events.find((e) => e.id === editingEventId) ?? null : null,
    [editingEventId, events],
  );

  const selectEvent = useCallback((id: string) => { setPickFor(null); setEditingEventId(id); }, []);

  // -- Library sound binding --

  const suggestions = useMemo(
    () => (libOptions ? suggestEventSounds(events, libOptions) : NO_SUGGESTIONS),
    [events, libOptions],
  );
  const coverage = useMemo(() => eventSoundCoverage(events, libOptions), [events, libOptions]);
  const soundStatus = useMemo(
    () => Object.fromEntries(events.map((e) => [e.id, eventSoundStatus(e, libOptions)])),
    [events, libOptions],
  );
  const soundLibrary = useMemo(
    () => ({ options: libOptions, isLoading: library.isLoading, error: library.error }),
    [libOptions, library.isLoading, library.error],
  );

  const applySuggestions = useCallback(() => {
    setEvents((prev) => prev.map((e) => {
      const setId = suggestions.suggested[e.id];
      return setId && !e.assetSetId ? { ...e, assetSetId: setId } : e;
    }));
  }, [suggestions]);

  const pickAmbiguous = useCallback((id: string) => { setPickFor(id); setEditingEventId(id); }, []);

  // Bindings ride along only when the library was read: an unreadable library
  // yields today's prompt, never "every event has no sound".
  const config: AudioEventCatalogConfig = useMemo(
    () => (libOptions ? { events, bindings: eventSoundBindings(events, libOptions) } : { events }),
    [events, libOptions],
  );

  return (
    <div className="p-6 space-y-6 overflow-y-auto bg-surface-deep rounded-2xl border border-border relative w-full h-full">
      <div className="relative z-10 space-y-6">
        {/* Header & Stats */}
        <div className="flex items-start justify-between border-b border-border pb-4">
          <div>
            <h3 className="text-base font-semibold text-text flex items-center gap-2">
              <Zap className="w-4 h-4" style={{ color: ACCENT }} aria-hidden="true" />
              Audio Events
            </h3>
            <p className="text-sm text-text-muted mt-1">
              Define triggers, routing, and playback rules
            </p>
          </div>
          <div className="flex items-center gap-3 text-sm text-text-muted">
            <span className="flex items-center gap-1.5 bg-surface px-2.5 py-1.5 rounded-lg border border-border">
              Total <span className="text-text font-semibold">{stats.total}</span>
            </span>
            <span
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border"
              style={{ color: ACCENT_EMERALD, backgroundColor: withOpacity(ACCENT_EMERALD, OPACITY_10), borderColor: withOpacity(ACCENT_EMERALD, OPACITY_20) }}
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              3D sound <span className="font-semibold">{stats.spatial3d}</span>
            </span>
            <span
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border"
              style={{ color: ACCENT, backgroundColor: withOpacity(ACCENT, OPACITY_10), borderColor: withOpacity(ACCENT, OPACITY_20) }}
            >
              2D sound <span className="font-semibold">{stats.spatial2d}</span>
            </span>
          </div>
        </div>

        <EventSoundCoverage
          coverage={coverage}
          suggestions={suggestions}
          events={events}
          options={libOptions}
          isLoading={library.isLoading}
          error={library.error}
          retry={library.retry}
          onApply={applySuggestions}
          onPick={pickAmbiguous}
        />

        {/* Filter bar */}
        <div
          role="group"
          aria-label="Filter events by category"
          className="flex items-center gap-2 flex-wrap bg-surface p-1.5 rounded-xl border border-border backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => setFilterCategory('all')}
            aria-pressed={filterCategory === 'all'}
            className="px-4 py-2 rounded-lg text-sm font-semibold transition-all border focus-ring"
            style={filterCategory === 'all'
              ? { color: ACCENT, backgroundColor: withOpacity(ACCENT, OPACITY_20), borderColor: withOpacity(ACCENT, OPACITY_50) }
              : { borderColor: 'transparent' }}
          >
            <span className={filterCategory === 'all' ? '' : 'text-text-muted'}>All ({stats.total})</span>
          </button>
          <div className="w-px h-6 bg-border mx-2" aria-hidden="true" />
          {CATEGORIES.map((cat) => {
            const cfg = CATEGORY_CONFIG[cat];
            const Icon = cfg.icon;
            const active = filterCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                aria-pressed={active}
                aria-label={`${cfg.label} — ${stats.byCat[cat]} events`}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-all border focus-ring ${active ? '' : 'border-transparent text-text-muted hover:bg-surface-hover hover:text-text'
                  }`}
                style={
                  active ? {
                    color: cfg.color,
                    borderColor: withOpacity(cfg.color, OPACITY_30),
                    backgroundColor: withOpacity(cfg.color, OPACITY_10),
                  } : {}
                }
              >
                <Icon className="w-3.5 h-3.5" style={active ? {} : { color: 'currentColor' }} aria-hidden="true" />
                {cfg.label} ({stats.byCat[cat]})
              </button>
            );
          })}
        </div>

        {lastDeleted && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 px-4 py-2 rounded-lg border border-border bg-surface text-sm text-text"
          >
            <span>Deleted event &ldquo;{lastDeleted.event.name}&rdquo;.</span>
            <span className="flex items-center gap-2">
              <button
                type="button"
                onClick={undoDelete}
                className="px-3 py-1 rounded-md font-semibold border border-border hover:bg-surface-hover focus-ring"
                style={{ color: ACCENT }}
              >
                Undo
              </button>
              <button
                type="button"
                onClick={() => setLastDeleted(null)}
                aria-label="Dismiss undo"
                className="px-2 py-1 rounded-md text-text-muted hover:text-text focus-ring"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </span>
          </div>
        )}

        {/* Category groups */}
        <div className="space-y-6">
          {CATEGORIES.map((cat) => {
            const catEvents = eventsByCategory.get(cat);
            if (!catEvents || catEvents.length === 0) {
              if (filterCategory !== 'all' && filterCategory !== cat) return null;
              // Show empty state with add button
              if (filterCategory === cat || filterCategory === 'all') {
                return (
                  <CategoryGroup
                    key={cat}
                    category={cat}
                    events={[]}
                    editingEventId={editingEventId}
                    onSelect={selectEvent}
                    onDelete={deleteEvent}
                    onAdd={() => addEvent(cat)}
                  />
                );
              }
              return null;
            }
            return (
              <CategoryGroup
                key={cat}
                category={cat}
                events={catEvents}
                editingEventId={editingEventId}
                onSelect={selectEvent}
                onDelete={deleteEvent}
                onAdd={() => addEvent(cat)}
                soundStatus={soundStatus}
              />
            );
          })}
        </div>

        {/* Editor panel */}
        <AnimatePresence>
          {editingEvent && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="mt-6 border-t border-border pt-6"
            >
              <EventEditor
                event={editingEvent}
                onUpdate={(patch) => updateEvent(editingEvent.id, patch)}
                onClose={() => setEditingEventId(null)}
                problem={problems.get(editingEvent.id)}
                soundLibrary={soundLibrary}
                soundOnlyIds={pickFor === editingEvent.id && !editingEvent.assetSetId
                  ? suggestions.ambiguous[editingEvent.id]
                  : undefined}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Generate */}
        <div className="pt-6 space-y-2">
          <button
            type="button"
            onClick={() => onGenerate(config)}
            disabled={isGenerating || events.length === 0 || problems.size > 0}
            aria-busy={isGenerating}
            aria-describedby={events.length === 0 || problems.size > 0 ? 'audio-events-generate-hint' : undefined}
            className="relative w-full overflow-hidden flex items-center justify-center gap-2 px-6 py-4 rounded-xl text-sm font-semibold transition-all disabled:opacity-50 group focus-ring"
            style={{
              backgroundColor: withOpacity(ACCENT, OPACITY_10),
              color: ACCENT,
              border: `1px solid ${withOpacity(ACCENT, OPACITY_50)}`,
            }}
          >
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent opacity-50" aria-hidden="true" />
            <div className="absolute top-0 -left-[100%] w-1/2 h-full bg-gradient-to-r from-transparent via-white/10 to-transparent skew-x-12 group-hover:left-[200%] transition-transform duration-1000 ease-out pointer-events-none" aria-hidden="true" />

            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Generating Audio Manager…
              </>
            ) : (
              <>
                <Send className="w-4 h-4 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
                Generate Audio Manager
              </>
            )}
          </button>
          {/* A disabled button with no explanation reads as a broken control. */}
          {events.length === 0 && (
            <p id="audio-events-generate-hint" className="text-xs text-text-muted text-center">
              Add at least one event before generating the audio manager.
            </p>
          )}
          {events.length > 0 && problems.size > 0 && (
            <p id="audio-events-generate-hint" className="text-xs text-center" style={{ color: STATUS_ERROR }}>
              {problems.size} {problems.size === 1 ? 'event needs' : 'events need'} fixing before generating
              (first: {firstProblemName}). {problems.get(events.find((e) => problems.has(e.id))!.id)}
            </p>
          )}
        </div>

        {/* Status for assistive tech — counts change as events are added/removed. */}
        <p aria-live="polite" className="sr-only">
          {stats.total} audio {stats.total === 1 ? 'event' : 'events'} defined
          {filterCategory === 'all' ? '' : `, showing ${CATEGORY_CONFIG[filterCategory].label} only`}.
        </p>
      </div>
    </div>
  );
}
