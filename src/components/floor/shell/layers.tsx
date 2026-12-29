'use client';

/**
 * The layers of the Floor Plan and Find, each in a file of its own that loads when it is needed: the page starts with the
 * plan and the place its address names, not with all of them.
 *
 * `loadLayer(name)` fetches one ahead: the shell for the place in the address, `data/prefetch` when the pointer nears a
 * control, `loadRest` for the others once the first place stands and the browser has nothing to do. A layer whose code is
 * here renders at once. One that waits does it by itself and not through `next/dynamic`: React keeps the placeholder of a
 * `Suspense` on the page for 0.3 s, also when the code came after 50 ms.
 */
import { memo, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { STALE_ROOM } from '@/lib/game-net/place';
import { inStudies } from '@/lib/studies/list';
import { RULES_ROOM } from '@/lib/game-status/ruleRoom';
import { COMBAT_ROOM } from '@/lib/floor/combat/room';
import { STORY_ROOM } from '@/lib/floor/story/room';
import type { FloorAt } from '@/lib/floor/url';
import { LayerFailed, LayerSkeleton } from './Boot';

interface Loaded<P extends object> { Layer: (props: P) => ReactNode; load: () => Promise<ComponentType<P>> }

function onDemand<P extends object>(get: () => Promise<ComponentType<P>>, waiting: ReactNode, failed: ReactNode = <LayerFailed />): Loaded<P> {
  let here: ComponentType<P> | null = null, coming: Promise<ComponentType<P>> | null = null;
  const load = () => (coming ??= get().then((c) => (here = c), (e: unknown) => {
    // The next one to need it asks again.
    coming = null;
    throw e;
  }));
  function Layer(props: P) {
    const [Here, setHere] = useState(() => here);
    const [broken, setBroken] = useState(false);
    useEffect(() => {
      if (Here) return;
      let gone = false;
      load().then((c) => { if (!gone) setHere(() => c); }, () => { if (!gone) setBroken(true); });
      return () => { gone = true; };
    }, [Here]);
    if (Here) return <Here {...props} />;
    return broken ? failed : waiting;
  }
  return { Layer, load };
}

const room = onDemand(() => import('../rooms/RoomPage').then((m) => m.default), <LayerSkeleton layer="room" word="Opening the room&#8230;" />);
const lore = onDemand(() => import('../lore/LoreBoard').then((m) => m.default), <LayerSkeleton layer="room" word="Opening the story&#8230;" />);
const story = onDemand(() => import('../story/StoryLayer').then((m) => m.StoryLayer), <LayerSkeleton layer="room" word="Opening the Story map&#8230;" />);
const combat = onDemand(() => import('../combat/CombatLayer').then((m) => m.CombatLayer), <LayerSkeleton layer="room" word="Opening the Combat lab&#8230;" />);
const stale = onDemand(() => import('../net/StaleRoom').then((m) => m.StaleRoom), <LayerSkeleton layer="room" word="Opening what may be out of date&#8230;" />);
const rules = onDemand(() => import('../rules/RulesLayer').then((m) => m.RulesLayer), <LayerSkeleton layer="room" word="Opening Design rules&#8230;" />);
const studies = onDemand(() => import('@/components/studies/StudiesRoom').then((m) => m.StudiesRoom), <LayerSkeleton layer="room" word="Opening the studies&#8230;" />);
const item = onDemand(() => import('../l2/L2Page').then((m) => m.default), <LayerSkeleton layer="item" word="Opening the record&#8230;" />);
const hall = onDemand(() => import('../hall/HallApp').then((m) => m.default), <LayerSkeleton layer="hall" word="Opening the Hall&#8230;" />);
// Find lies over the page: the shell closes it and says so when it can not load.
const find = onDemand(() => import('../find/FindDialog').then((m) => m.FindDialog), null, null);

// The shell draws these through `./parts`, which memoises them and puts each behind its boundary. The other two have theirs inside.
export const RoomSurface = room.Layer, LoreSurface = lore.Layer, RecordSurface = item.Layer, HallSurface = hall.Layer, FindSurface = find.Layer;
export const StoryLayer = memo(story.Layer), CombatLayer = memo(combat.Layer);

export const RulesLayer = memo(rules.Layer);

export const StaleLayer = memo(stale.Layer);

export const StudiesLayer = memo(studies.Layer);

const LAYERS = { stale, studies, rules, room, lore, story, combat, item, hall, find };
export type LayerName = keyof typeof LAYERS;

/** Fetch a layer's code ahead of its use; `false` when it could not be loaded (the layer itself asks again, and says so). */
export const loadLayer = (name: LayerName): Promise<boolean> => (LAYERS[name].load() as Promise<unknown>).then(() => true, () => false);

const LORE_ROOM = 'codex';
const OWN: Readonly<Record<string, LayerName>> = { [STALE_ROOM]: 'stale', [RULES_ROOM]: 'rules', [LORE_ROOM]: 'lore', [STORY_ROOM]: 'story', [COMBAT_ROOM]: 'combat' };
/** What draws a room: three have a layer of their own. */
export const layerOf = (room: string): LayerName => OWN[room] ?? (inStudies(room) ? 'studies' : 'room');

/** The code the place an address names is drawn with. */
export function loadPlace(at: FloorAt): void {
  if (at.layer === 'plan') return;
  if (at.layer === 'hall') void loadLayer('hall');
  // Which records of the lore room are pages is known only from its data: both.
  else if (at.room === LORE_ROOM) { void loadLayer('lore'); if (at.layer === 'item') void loadLayer('item'); }
  else void loadLayer(at.layer === 'item' && !OWN[at.room] ? 'item' : layerOf(at.room));
}

/** Every other layer, one after the other, while the browser is idle. Returns how to stop. */
function loadRest(): () => void {
  let stopped = false;
  const idle = typeof requestIdleCallback === 'function' ? requestIdleCallback : (cb: () => void) => setTimeout(cb, 0);
  const next = (names: LayerName[]) => { if (names.length) idle(() => { if (!stopped) void loadLayer(names[0]).then(() => next(names.slice(1))); }); };
  // Find first: what is typed before its field is there would be lost.
  next(['find', 'hall', 'room', 'item', 'lore', 'story', 'combat', 'rules']);
  return () => { stopped = true; };
}

/** The code of the place comes beside its data, the other layers' once this one stands. */
export function useLayerCode(at: FloorAt, stands: boolean): void {
  useEffect(() => loadPlace(at), [at]);
  useEffect(() => (stands ? loadRest() : undefined), [stands]);
}
