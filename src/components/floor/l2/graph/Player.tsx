'use client';

/**
 * A conversation played one step at a time: say a line, pick an answer, choose which case holds where the game checks a
 * rule, and see the outcome with what it changes. The diagram marks where the talk stands (`onMove`).
 */
import { useEffect, useRef } from 'react';
import type { GraphDoc, GraphEdge } from '@/lib/floor/model/l2/graph';
import { Fold, plain } from '../parts';
import { shortBody } from './scene';
import { Facts } from './Reading';
import s from './graph.module.css';
import d from '../L2Page.module.css';

/** The ways taken so far, by link id. */
export type Trail = readonly string[];

/** A way by its id, also one that leads to a line nobody wrote. */
const wayOf = (doc: GraphDoc, id: string | undefined): GraphEdge | undefined => [...doc.edges, ...(doc.missing ?? [])].find((e) => e.id === id);

export function standing(doc: GraphDoc, trail: Trail): string | undefined {
  const last = wayOf(doc, trail[trail.length - 1]);
  return last?.to ?? doc.entry ?? doc.nodes[0]?.id;
}

export default function Player({ doc, trail, onTrail }: { doc: GraphDoc; trail: Trail; onTrail: (t: Trail) => void }) {
  const at = standing(doc, trail);
  const node = doc.nodes.find((n) => n.id === at);
  const end = useRef<HTMLDivElement>(null);
  /** A way was picked here: its button is gone, so the keyboard goes to what can be pressed next. */
  const moved = useRef(false);
  const go = (t: Trail) => { moved.current = true; onTrail(t); };
  useEffect(() => { if (trail.length && typeof end.current?.scrollIntoView === 'function') end.current.scrollIntoView({ block: 'nearest' }); }, [trail]);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    end.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [trail]);
  const ways = [...doc.edges, ...(doc.missing ?? [])].filter((e) => e.from === at && e.kind !== 'influence');
  const taken = trail.map((id) => wayOf(doc, id)).filter((e): e is GraphEdge => !!e);
  const path = [doc.nodes.find((n) => n.id === (doc.entry ?? doc.nodes[0]?.id)), ...taken.map((e) => doc.nodes.find((n) => n.id === e.to))];
  const effects = node?.facts?.filter((f) => f.label === 'What it changes') ?? [];
  const choice = ways.some((e) => e.kind === 'choice');
  return (
    <div className={s.talk} data-testid="graph-player">
      <div role="log" aria-label="The conversation so far" style={{ display: 'contents' }}>
      {path.map((n, i) => {
        if (!n) return null;
        const rule = i ? taken[i - 1] : undefined;
        return (
          <div key={`${n.id}${i}`} style={{ display: 'contents' }}>
            {rule?.label && rule.kind !== 'choice' ? <p className={s.ruled}>{rule.label}</p> : null}
            <div className={s.said} data-player={n.player || undefined} data-end={n.role === 'end' || undefined} data-last={i === path.length - 1 || undefined}>
              <b>{n.speaker ?? (n.role === 'end' ? 'How it ends' : '')}</b>
              <p>{n.speaker ? n.title : <strong>{n.title}</strong>}</p>
              {!n.speaker && n.body ? <p>{shortBody(n.body) ?? plain(n.body)}</p> : null}
            </div>
          </div>
        );
      })}
      </div>
      <div className={s.answers} ref={end}>
        {!node ? <p role="status">{trail.length ? `This answer leads to a ${doc.words.node} that is not written.` : `No ${doc.words.node} is written here.`}</p> : null}
        {node && !ways.length && node.role !== 'end' ? <p role="status">Nothing is written after this line yet.</p> : null}
        {ways.length > 1 ? <p>{choice ? 'You answer' : 'The game checks. Pick the case to follow:'}</p> : null}
        {ways.map((e) => {
          const to = doc.nodes.find((n) => n.id === e.to);
          const single = ways.length === 1;
          return (
            <button key={e.id} type="button" className={s.answer} onClick={() => go([...trail, e.id])}>
              <b>{single && e.kind !== 'choice' ? 'Continue' : to?.player ? (to.title.startsWith('(') ? to.title : `\u201C${to.title}\u201D`) : e.label ?? to?.title ?? `An answer to a missing ${doc.words.node}`}</b>
              {e.kind === 'choice' && e.condition && !/^Always selectable$/.test(e.condition) ? <span>{e.condition}</span> : null}
            </button>
          );
        })}
        {trail.length ? (
          <div className={d.btnLine}>
            <button type="button" className={d.action} onClick={() => go(trail.slice(0, -1))}>Step back</button>
            <button type="button" className={d.action} onClick={() => go([])}>Start again</button>
          </div>
        ) : null}
        {!ways.length && effects.length ? <Fold title="What it changes"><Facts facts={effects} /></Fold> : null}
      </div>
    </div>
  );
}
