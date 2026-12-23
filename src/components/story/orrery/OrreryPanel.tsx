'use client';
/**
 * The right-hand inspector — Inspect / Audit — and the host of the nested line-detail layer.
 *
 * The owner's directive for this surface was explicit: **"Keeping right side panel for metadata as
 * is."** So it is a port, not a redesign: the winner's two tabs, its section order, its empty
 * states and its wording, expressed through the `data-role` hooks the theme layer styles. The only
 * thing added is the fourth level the owner asked for, and it opens INSIDE this panel's body
 * (`panel/InspectBody.tsx` places it) rather than over the wheel.
 *
 * ── Three props the stub did not have, and why they are optional ────────────────────────────────
 * `focus`, `onOpenDetail` and `help` are optional so the existing composition keeps compiling while
 * `OrreryView` (another package) is written:
 *
 *   `focus`         the winner inspects the re-rooted node when nothing is selected. Without it the
 *                   panel falls back to the document overview, which is honest but less useful.
 *   `onOpenDetail`  who owns the open detail layer. Given, the parent owns it (the wheel can open
 *                   the same layer by clicking a line on the rim); omitted, this panel owns it, so
 *                   a line click in the script list works today instead of waiting for a wiring.
 *   `help`          the help card's state, shared with the topbar's `?` button. Omitted, the panel
 *                   owns it and starts shown, exactly as the winner does.
 *
 * In every case the controlled value wins when it is supplied; there is never a second authority.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { onePaneNow } from '@/components/floor/hall/onePane';
import { AuditBody } from '@/components/story/orrery/panel/AuditBody';
import { HelpCard } from '@/components/story/orrery/panel/HelpCard';
import { InspectBody } from '@/components/story/orrery/panel/InspectBody';
import { OverviewBody } from '@/components/story/orrery/panel/OverviewBody';
import { buildLineDetail } from '@/lib/story/orrery';
import type { LineDetail, NodeIx, OrreryModel } from '@/lib/story/orrery';

type Tab = 'inspect' | 'audit';
const TABS: readonly Tab[] = ['inspect', 'audit'];

export interface OrreryPanelProps {
  model: OrreryModel;
  selected: NodeIx;
  detail: LineDetail | null;
  tab: 'inspect' | 'audit';
  onTab: (t: 'inspect' | 'audit') => void;
  onSelect: (i: NodeIx) => void;
  onCloseDetail: () => void;
  /** The node the wheel is re-rooted on; inspected when nothing is selected. */
  focus?: NodeIx;
  /** Supplied: the parent owns the detail layer. Omitted: this panel owns it. */
  onOpenDetail?: (detail: LineDetail) => void;
  help?: boolean;
  onHelp?: (open: boolean) => void;
  /** On a phone the panel is a bar under the map until it is opened over it. A wider window always shows it. */
  open?: boolean;
  onOpen?: (open: boolean) => void;
}

export function OrreryPanel({
  model,
  selected,
  detail,
  tab,
  onTab,
  onSelect,
  onCloseDetail,
  focus,
  onOpenDetail,
  help,
  onHelp,
  open = false,
  onOpen,
}: OrreryPanelProps) {
  const bodyId = useId();
  const body = useRef<HTMLDivElement | null>(null);
  const openBtn = useRef<HTMLButtonElement | null>(null);
  const [ownDetail, setOwnDetail] = useState<LineDetail | null>(null);
  const [ownHelp, setOwnHelp] = useState(true);

  const openDetail = detail ?? ownDetail;
  const helpOpen = help ?? ownHelp;
  // `model.root` is the DISPLAY root, which is not `R.length - 1` on a document with a single
  // top-level node: there the virtual record is unused. One authority, read from the model.
  const root = model.root;

  // Which node the Inspect tab is about. The winner shows the overview at the root, and the
  // re-rooted node once you have dived into one.
  const shown = model.R[selected] !== undefined && selected >= 0 ? selected : focus != null && focus !== root ? focus : -1;

  const select = (i: NodeIx) => {
    // Walking away from the line closes the layer that explained it: the detail belongs to one line.
    setOwnDetail(null);
    onSelect(i);
  };

  const openLine = (i: NodeIx) => {
    onSelect(i);
    const built = buildLineDetail(model, i);
    if (!built) return;
    if (onOpenDetail) onOpenDetail(built);
    else setOwnDetail(built);
  };

  const closeDetail = () => {
    setOwnDetail(null);
    onCloseDetail();
  };

  const dismissHelp = () => {
    if (onHelp) onHelp(false);
    else setOwnHelp(false);
    // The card held the focus and is about to go: hand it to the panel, not to the page.
    body.current?.focus({ preventScroll: true });
  };

  // The map the record covers held the focus (Enter on a line): it goes to the record, not to the page.
  useEffect(() => {
    const at = document.activeElement;
    if (open && onePaneNow() && at?.closest('[data-role=orrery-stage], [data-role=orrery-overlay]')) body.current?.focus({ preventScroll: true });
  }, [open]);

  const tabId = (t: Tab) => `${bodyId}-${t}`;

  // The tablist pattern: one Tab stop, arrows and Home/End move the focus and the tab together.
  const onTabKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const at = TABS.indexOf(tab);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : (at + step + TABS.length) % TABS.length;
    if (step === 0 && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    document.getElementById(tabId(TABS[next]))?.focus();
    onTab(TABS[next]);
  };

  const fromAudit = (i: NodeIx) => {
    onTab('inspect');
    select(i);
  };

  return (
    <aside
      data-role="orrery-panel"
      aria-label="Inspector"
      onKeyDown={(e) => {
        // Escape climbs one ring back out of the detail layer, wherever focus sits inside the
        // panel. It must not reach the stage's own Escape (which climbs the wheel).
        if (e.key === 'Escape' && openDetail) {
          e.stopPropagation();
          closeDetail();
        } else if (e.key === 'Escape' && open && onePaneNow()) {
          e.stopPropagation();
          openBtn.current?.focus();
          onOpen?.(false);
        }
      }}
    >
      <div data-role="orrery-panelbar">
      <div data-role="orrery-tabs" role="tablist" aria-label="Inspector tabs">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={tabId(t)}
            aria-selected={tab === t}
            aria-controls={bodyId}
            tabIndex={tab === t ? 0 : -1}
            data-role={tab === t ? 'orrery-tab-active' : 'orrery-tab-idle'}
            onClick={() => onTab(t)}
            onKeyDown={onTabKey}
          >
            {t === 'inspect' ? 'Inspect' : (
              <>
                Audit <span data-role="orrery-tabcount">{model.auditTotal}</span>
              </>
            )}
          </button>
        ))}
      </div>
      <button
        ref={openBtn}
        type="button"
        data-role="orrery-recordbtn"
        aria-expanded={open}
        aria-controls={bodyId}
        aria-label={open ? 'Close the inspector' : 'Open the inspector'}
        onClick={() => onOpen?.(!open)}
      >
        {open ? 'Close' : 'Open'}
      </button>
      </div>
      <div data-role="orrery-panelbody" id={bodyId} role="tabpanel" aria-labelledby={tabId(tab)} tabIndex={-1} ref={body}>
        {helpOpen ? <HelpCard onDismissHelp={dismissHelp} /> : null}
        {tab === 'audit' ? (
          <AuditBody model={model} onActivate={fromAudit} />
        ) : shown >= 0 ? (
          <InspectBody
            model={model}
            i={shown}
            detail={openDetail}
            onSelect={select}
            onOpenLine={openLine}
            onCloseDetail={closeDetail}
          />
        ) : (
          <OverviewBody model={model} onSelect={select} />
        )}
      </div>
    </aside>
  );
}
