'use client';

/**
 * L0, the whole plan (the tested Floor Plan): the game's areas as two rows of rooms with the spotlight between them,
 * the title block at the side (readiness with its nouns, launch, clicks waiting for the agent), the key to the marks,
 * and the ranked problems below. Few words: the drawing carries the page.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { MarkGlyph } from './DecisionMark';
import { PlanRoom } from './PlanRoom';
import { ProblemList } from './ProblemList';
import { ReadyBlock } from './ReadyBlock';
import { Spotlight } from './Spotlight';
import { KEY_ORDER, MARK_LABEL, daysUntil, decisionClick, planAreas, planDecisions, type MarkKind } from './model';
import type { GameStatus } from './useGameStatus';

function Key({ counts }: { counts: Map<MarkKind, number> }) {
  return (
    <ul className="fp-key" aria-label="Key" data-testid="fp-key">
      {KEY_ORDER.filter((k) => (counts.get(k) ?? 0) > 0).map((k) => (
        <li key={k}><MarkGlyph kind={k} size={20} />{MARK_LABEL[k]}<span className="fp-mono fp-muted">{counts.get(k)}</span></li>
      ))}
    </ul>
  );
}

function TitleBlock({ snap, title, live }: { snap: StatusSnapshot; title: string; live: boolean }) {
  const launch = daysUntil(snap.meta.launchAt, snap.asOf);
  const facts = [snap.meta.genre, snap.meta.engine, snap.meta.phase].filter(Boolean).join(' · ');
  const waiting = snap.inbox.pending;
  return (
    <aside className="fp-titleblock" aria-label="Title block" data-testid="fp-titleblock">
      <div className="fp-tb-cell">
        <span className="fp-tb-name">{title}</span>
        {facts && <span className="fp-mono fp-muted">{facts}</span>}
      </div>
      <div className="fp-tb-cell"><ReadyBlock r={snap.readiness} /></div>
      {launch !== null && (
        <div className="fp-tb-cell fp-tb-launch">
          <b>{Math.abs(launch)}</b> {launch >= 0 ? 'days to launch' : 'days since launch'}
        </div>
      )}
      <div className="fp-tb-cell" data-testid="fp-inbox">
        {waiting > 0
          ? <span><b>{waiting}</b> {waiting === 1 ? 'click waits' : 'clicks wait'} for Claude Code: it applies them on your next message</span>
          : <span className="fp-muted">No clicks waiting for Claude Code</span>}
      </div>
      <div className="fp-tb-cell fp-tb-live" data-live={live || undefined} role="status">
        <span className="fp-live-dot" aria-hidden="true" />{live ? 'Live' : 'Reconnecting to live updates…'}
      </div>
    </aside>
  );
}

export function FloorPlanView({ snap, title, live, act, onOpen, onOnlyProblems }: {
  snap: StatusSnapshot; title: string; live: boolean; act: GameStatus['act'];
  onOpen: (dimension: string) => void; onOnlyProblems: () => void;
}) {
  const decisions = planDecisions(snap);
  const areas = planAreas(snap, decisions);
  const half = Math.ceil(areas.length / 2);
  const pending = new Set(decisions.filter((d) => decisionClick(snap, d.id, d.label)?.state === 'pending').map((d) => d.id));
  const counts = new Map<MarkKind, number>();
  for (const d of decisions) counts.set(d.mark, (counts.get(d.mark) ?? 0) + 1);
  return (
    <div className="fp-l0" data-testid="fp-plan">
      <div className="fp-sheet">
        <section className="fp-plan" aria-label={`${title} floor plan: ${areas.length} rooms, ${decisions.length} decisions`}>
          <div className="fp-rooms" data-row="top">
            {areas.slice(0, half).map((a) => <PlanRoom key={a.id} area={a} row="top" onOpen={onOpen} pending={pending} />)}
          </div>
          <Spotlight snap={snap} act={act} onOpen={onOpen} />
          <div className="fp-rooms" data-row="bottom">
            {areas.slice(half).map((a) => <PlanRoom key={a.id} area={a} row="bottom" onOpen={onOpen} pending={pending} />)}
          </div>
        </section>
        <TitleBlock snap={snap} title={title} live={live} />
      </div>
      <Key counts={counts} />
      <ProblemList snap={snap} onOpen={onOpen} onOnlyProblems={onOnlyProblems} />
    </div>
  );
}
