'use client';

/**
 * Orrery — the composed story-map surface.
 *
 * This is the seam between the three packages: `OrreryChrome` (topbar, breadcrumbs, honesty
 * badges, legend, tools, search), `OrreryStage` (the wheel) and `OrreryPanel` (the inspector and
 * the nested detail layer). It owns the application state they share and nothing else; every piece
 * of geometry lives behind the stage's camera, and every derived fact lives in the model.
 *
 * Ported from the winning prototype of the `storymap` design contest (variant A/3, "Orrery"),
 * chosen by the owner for its compactness and the smoothness of its navigation.
 *
 * **`blueprint` is the product theme.** The owner reviewed both against the real fixtures and kept
 * the house surface. The `orrery` palette is retained only as the REGRESSION REFERENCE the style
 * contract measures against (`scripts/orrery-contract.mjs`): it is the one rendering whose computed
 * styles can still be compared to the contest winner's, which is how we know a later edit has not
 * quietly undone the design. It is not offered as a product choice.
 */

import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';

import { OrreryChrome } from './OrreryChrome';
import { OrreryPanel } from './OrreryPanel';
import { OrreryStage, type OrreryStageControls } from './OrreryStage';
import { sharedLevel } from './render/derive';
import './themes/orrery.css';
import './themes/blueprint.css';
import './themes/phone.css';

import { buildOrreryModel, type LineDetail, type NodeIx, type OrreryModel } from '@/lib/story/orrery';
import { buildMergedModel, withLeads } from '@/lib/story/orrery/walk';
import type { MergedEvidence } from '@/lib/story/evidence';
import type { StoryFinding, StoryGraph } from '@/lib/story/types';

export type OrreryTheme = 'orrery' | 'blueprint';

export interface OrreryLayerToggles {
  impact: boolean;
  paths: boolean;
  influence: boolean;
  flags: boolean;
}

export interface OrreryDataset {
  key: string;
  label: string;
  graph: StoryGraph;
  /** Where the graph is stored, when it is (`/api/story/graphs`): what the Walk control needs. */
  project?: string;
  graphId?: string;
  /** The stored canonical hash: the `currentHash` merged evidence is read against. */
  hash?: string;
}

/** What an `extra` overlay (the Walk control) is told about the surface it floats over. */
export interface OrreryExtraContext {
  model: OrreryModel;
  datasetKey: string;
  selected: NodeIx;
  lens: string | null;
  onLens: (lens: string | null) => void;
}

export interface OrreryViewProps {
  datasets: OrreryDataset[];
  /** Every story the picker offers, when `datasets` holds only the ones already read. */
  options?: { key: string; label: string }[];
  /** Which dataset to show. Uncontrolled when omitted. */
  activeKey?: string;
  onActiveKeyChange?: (key: string) => void;
  theme?: OrreryTheme;
  className?: string;
  /**
   * Evidence override for the ACTIVE dataset: imported + sampled, merged (`mergeEvidence`). When
   * given, the lens reads it instead of the document's own `evidence`.
   */
  evidence?: MergedEvidence | null;
  /** Walker LEADS for the active dataset: an Audit group of their own, never in the total. */
  leads?: readonly StoryFinding[] | null;
  /** An overlay control floated over the wheel (the Walk control). */
  renderExtra?: (ctx: OrreryExtraContext) => ReactNode;
}

const DEFAULT_LAYERS: OrreryLayerToggles = {
  impact: true,
  paths: true,
  influence: true,
  flags: true,
};

export function OrreryView({
  datasets,
  options,
  activeKey,
  onActiveKeyChange,
  theme = 'blueprint',
  className,
  evidence,
  leads,
  renderExtra,
}: OrreryViewProps) {
  const [ownKey, setOwnKey] = useState(() => datasets[0]?.key ?? '');
  const key = activeKey ?? ownKey;

  const [focus, setFocus] = useState<NodeIx>(-1);
  const [selected, setSelected] = useState<NodeIx>(-1);
  const [detail, setDetail] = useState<LineDetail | null>(null);
  const [tab, setTab] = useState<'inspect' | 'audit'>('inspect');
  const [lens, setLens] = useState<string | null>(null);
  const [show, setShow] = useState<OrreryLayerToggles>(DEFAULT_LAYERS);
  const [help, setHelp] = useState(false);
  /** Whether the record covers the map on a phone (`themes/phone.css`); a wider window shows both. */
  const [record, setRecord] = useState(false);

  // The camera lives in the stage, so the chrome's zoom and fit buttons are wired through the
  // handshake the stage offers rather than by a second copy of the transform. Without this the
  // buttons render disabled, which is honest but useless.
  const controls = useRef<OrreryStageControls | null>(null);

  const dataset = useMemo(
    () => datasets.find((d) => d.key === key) ?? datasets[0],
    [datasets, key],
  );

  // The model is a pure function of the document, so it is memoised on the document alone. It is
  // the single authority for every derived fact on this surface; nothing below recomputes one.
  // An evidence override (a finished walk) rebuilds it over the merged evidence; leads add one
  // Audit group of their own.
  const model = useMemo(() => {
    if (!dataset) return null;
    const base = evidence
      ? buildMergedModel(dataset.graph, dataset.key, evidence)
      : buildOrreryModel(dataset.graph, dataset.key, { currentHash: dataset.hash });
    return leads ? withLeads(base, leads) : base;
  }, [dataset, evidence, leads]);

  const chooseDataset = useCallback(
    (next: string) => {
      // A new document invalidates every index, so the whole selection resets with it.
      setFocus(-1);
      setSelected(-1);
      setDetail(null);
      setTab('inspect');
      setLens(null);
      if (onActiveKeyChange) onActiveKeyChange(next);
      else setOwnKey(next);
    },
    [onActiveKeyChange],
  );

  const handleSelect = useCallback(
    (i: NodeIx) => {
      setSelected(i);
      // Selecting anything else leaves the detail ring; the panel reopens it on request.
      setDetail(null);
      // A search result or a panel row can name a node outside the current centre: climb to the level
      // that holds both, so the wheel marks it and the breadcrumbs stay true.
      if (model && i >= 0) setFocus((f) => sharedLevel(model, f >= 0 ? f : model.root, i));
    },
    [model],
  );

  const handleFocus = useCallback((i: NodeIx) => {
    setFocus(i);
  }, []);

  const handleToggle = useCallback((k: keyof OrreryLayerToggles) => {
    setShow((prev) => ({ ...prev, [k]: !prev[k] }));
  }, []);

  const handleOpenDetail = useCallback((d: LineDetail) => {
    setDetail(d);
    setSelected(d.i);
    setRecord(true);
  }, []);

  const handleTab = useCallback((t: 'inspect' | 'audit') => {
    setTab(t);
    setRecord(true);
  }, []);

  // The guide is read in the panel, so asking for it shows the panel, and it goes when the panel does.
  const handleHelp = useCallback((open: boolean) => {
    setHelp(open);
    if (open) setRecord(true);
  }, []);

  const handleRecord = useCallback((open: boolean) => {
    setRecord(open);
    if (!open) setHelp(false);
  }, []);

  const handleCloseDetail = useCallback(() => {
    setDetail(null);
  }, []);

  const handleControls = useCallback((c: OrreryStageControls | null) => {
    controls.current = c;
  }, []);

  const handleZoom = useCallback((factor: number) => {
    if (factor > 1) controls.current?.zoomIn();
    else controls.current?.zoomOut();
  }, []);

  const handleFit = useCallback(() => {
    controls.current?.fit();
  }, []);

  // Climbing out past the root leaves the detail ring too — the line it described is no longer
  // anywhere on screen.
  const handleUp = useCallback(() => {
    setDetail(null);
  }, []);

  const datasetOptions = useMemo(
    () => options ?? datasets.map((d) => ({ key: d.key, label: d.label })),
    [options, datasets],
  );

  if (!dataset || !model) return null;

  // Until the user dives, the wheel is re-rooted on the whole story. Carrying -1 through to the
  // children left the breadcrumbs with nothing to draw, so neither crumb role rendered at all.
  const effectiveFocus = focus >= 0 ? focus : model.root;

  return (
    <div className={className} data-orrery-theme={theme} data-role="orrery-root" data-record={record ? 'open' : 'closed'}>
      <OrreryChrome
        model={model}
        focus={effectiveFocus}
        datasets={datasetOptions}
        activeDataset={dataset.key}
        onDataset={chooseDataset}
        lens={lens}
        onLens={setLens}
        show={show}
        onToggle={handleToggle}
        onFocus={handleFocus}
        onSelect={handleSelect}
        selected={selected}
        help={help}
        onHelp={handleHelp}
        onZoom={handleZoom}
        onFit={handleFit}
        extra={renderExtra?.({ model, datasetKey: dataset.key, selected, lens, onLens: setLens })}
      />
      <div data-role="orrery-main">
        <OrreryStage
          model={model}
          focus={effectiveFocus}
          selected={selected}
          lens={lens}
          show={show}
          onFocus={handleFocus}
          onSelect={handleSelect}
          onOpenDetail={handleOpenDetail}
          onControls={handleControls}
          onUp={handleUp}
        />
        <OrreryPanel
          model={model}
          selected={selected}
          detail={detail}
          tab={tab}
          onTab={handleTab}
          onSelect={handleSelect}
          onCloseDetail={handleCloseDetail}
          focus={effectiveFocus}
          onOpenDetail={handleOpenDetail}
          help={help}
          onHelp={handleHelp}
          open={record}
          onOpen={handleRecord}
        />
      </div>
    </div>
  );
}
