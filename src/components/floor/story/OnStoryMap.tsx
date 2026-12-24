'use client';

/**
 * "On the Story map", on a record's own page: the map with that quest chosen. Which quest a page is, the story itself
 * says (`page` of a quest); without one there is no link, unless the page is a map of its own (`orMap`).
 */
import type { FloorSource } from '../data/floorSource';
import { PlaceLink } from '../shared/PlaceLink';
import { storyAt } from './place';
import { useStory } from './StoryRoom';

export interface PageRef { kind: string; key: string }

interface Props {
  source: FloorSource; gameId: string;
  /** The page itself, then the pages it belongs to. */
  pages: readonly PageRef[]; orMap?: boolean; className?: string;
}

/** A source that can not tell the story (a page drawn over part of one) has no way to the map. */
export function OnStoryMap(p: Props) {
  return typeof p.source.story === 'function' ? <Found {...p} /> : null;
}

function Found({ source, gameId, pages, orMap, className }: Props) {
  const { read } = useStory(source, gameId);
  const quests = read && 'story' in read ? read.story?.quests : undefined;
  if (!quests?.length) return null;
  const q = pages.map((p) => quests.find((x) => x.page?.kind === p.kind && x.page.key === p.key)).find((x) => x !== undefined);
  if (!q && !orMap) return null;
  return <PlaceLink className={className} data-role="on-story-map" at={storyAt(q?.id ?? null)}>On the Story map</PlaceLink>;
}
