'use client';

/**
 * The card registry: ONE renderer per `StudioView`. The type is total over the closed vocabulary
 * (`{ [V in StudioView]: CardRenderer<V> }`), so a view added to `STUDIO_VIEWS` without a card fails the typecheck.
 *
 * | view         | renders                                                    |
 * |--------------|------------------------------------------------------------|
 * | ask          | the Decisions room's `DecisionCard` for that ask (gated)   |
 * | art-round    | `ArtRoom`, opened on the round                             |
 * | night-page   | `NightRoom`, opened on the night (+ lane)                  |
 * | lanes        | `GameHomeLanes`                                            |
 * | build-health | `GameHomeBuildHealth` (optional lane)                      |
 * | decisions    | `DecisionsRoom`                                            |
 * | where        | `CockpitWhere` over `GET /api/games/<id>/where`            |
 * | entity-step  | read-only `ViewPanel` over the stored artifact             |
 * | story-map    | `GtaiCampaignMap` at a fixed height (GTAI only)            |
 * | combat-lab   | `CombatLabRoom`                                            |
 * | voice-cast   | link card into the Voice room's casting page (GTAI only)   |
 * | doc          | `MarkdownProse` over the worktree file                     |
 * | code         | `CodeViewer` over the worktree file                        |
 * | diff         | plain unified-diff block over `file?diff=1`                |
 * | sim-chart    | an honest "not wired yet" card                             |
 * | navigate     | link card (the owner clicks; never auto-navigation)        |
 */
import type { ReactElement } from 'react';
import type { StudioCard, StudioView } from '@/lib/studio/studioTypes';
import type { CardProps, CardRegistry, CardRenderer } from './cardTypes';
import { AskCard } from './askCard';
import { ArtRoundCard, BuildHealthCard, CombatLabCard, DecisionsCard, LanesCard, NightPageCard, StoryMapCard, WhereCard } from './roomCards';
import { EntityStepCard } from './entityStepCard';
import { CodeCard, DiffCard, DocCard } from './fileCards';
import { NavigateCard, SimChartCard, VoiceCastCard } from './linkCards';

export const CARD_REGISTRY: CardRegistry = {
  ask: AskCard,
  'art-round': ArtRoundCard,
  'night-page': NightPageCard,
  lanes: LanesCard,
  'build-health': BuildHealthCard,
  decisions: DecisionsCard,
  where: WhereCard,
  'entity-step': EntityStepCard,
  'story-map': StoryMapCard,
  'combat-lab': CombatLabCard,
  'voice-cast': VoiceCastCard,
  doc: DocCard,
  code: CodeCard,
  diff: DiffCard,
  'sim-chart': SimChartCard,
  navigate: NavigateCard,
};

/** Render one card's body (the view and its params travel together on the card, validated by the server's door). */
export function renderCardBody(card: StudioCard, ctx: Omit<CardProps<StudioView>, 'params'>): ReactElement {
  const Body = CARD_REGISTRY[card.view] as CardRenderer<StudioView>;
  return <Body {...ctx} params={card.params} />;
}
