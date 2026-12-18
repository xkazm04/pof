'use client';

/**
 * What the agent needs from the owner to estimate or fill a room: each question with what its answer unlocks. In an
 * open room the hall's side column leads with it (`onOpen` opens the linked decision to answer it there, and the
 * decision's state is said beside it); anywhere else it draws as a plain list. Never drawn in a room at rest.
 */
import { ArrowRight } from 'lucide-react';
import type { DecisionView, ViewBlock } from '@pof-std/contracts';
import { MARK_LABEL } from '../model';

export type AsksB = Extract<ViewBlock, { type: 'asks' }>;

export function AsksBlock({ b, decisions, onOpen }: {
  b: AsksB; decisions?: Record<string, DecisionView>; onOpen?: (dimension: string) => void;
}) {
  return (
    <section className="fp-asks" data-block="asks" data-testid="fp-asks" aria-label={b.title ?? 'What Claude Code needs from you'}>
      <h4 className="fp-side-h">{b.title ?? 'What Claude Code needs from you'}</h4>
      <ol>
        {b.items.map((it) => {
          const d = it.dimension ? decisions?.[it.dimension] : undefined;
          const body = (
            <>
              <span className="fp-ask-q">{it.question}</span>
              <span className="fp-ask-u"><b>Unlocks</b> {it.unlocks}</span>
              {d && <span className="fp-ask-d">{d.label} · {MARK_LABEL[d.state]}</span>}
            </>
          );
          return (
            <li key={it.question}>
              {d && onOpen && it.dimension ? (
                <button type="button" className="fp-ask focus-ring" onClick={() => onOpen(it.dimension as string)}
                  aria-label={`${it.question} Unlocks ${it.unlocks}. Open ${d.label} to answer.`}>
                  <span className="fp-ask-body">{body}</span><ArrowRight size={15} aria-hidden className="fp-ask-go" />
                </button>
              ) : <div className="fp-ask"><span className="fp-ask-body">{body}</span></div>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
