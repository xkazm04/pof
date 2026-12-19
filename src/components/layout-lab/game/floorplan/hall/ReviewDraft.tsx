'use client';

/**
 * Review's text column: one draft read like a /decide question. A kicker (its mark and state, area › decision), the
 * question as the headline, then the draft set for scanning through /decide's parser: its first sentence as a lead
 * and the rest as marked bullets (`OptionBullets`: a line that opens with a cue word such as "Risk" or "Needs" gets
 * its tone marker), an inline "(1) … (2) …" enumeration as numbered points. The draft block scrolls inside itself, so
 * a long draft never pushes the controls out of the hall. `ReviewActions` is the row under the text and the gallery:
 * the owner's options (`DecisionControls`, the same posts and keys as the decision sheet: Enter confirms) and where the
 * draft came from as one quiet meta line.
 */
import { FileText } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { Inline } from '@/components/decide/inlineMarkdown';
import { OptionBullets } from '@/components/decide/OptionText';
import { MarkGlyph, PencilGlyph } from '../DecisionMark';
import { DecisionControls } from '../DecisionControls';
import { ClickNoteLine, ProblemPanel } from '../ProblemPanel';
import { AGENT, MARK_LABEL, ago, decisionClick, isYou, type PlanDecision } from '../model';
import { areaLabel } from '../planModel';
import type { GameStatus } from '../useGameStatus';

/** Abbreviations whose full stop does not end a sentence. */
const ABBREV = /(?:^|[\s(])(?:e\.g|i\.e|vs|etc|approx|Dr|Mr|Mrs|Ms|St|No|cf|ca)\.$/i;

/** A one-paragraph text cut into sentences; never inside brackets or quotes, never after an abbreviation or a number. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(' || c === '[') depth++;
    else if ((c === ')' || c === ']') && depth > 0) depth--;
    else if (c === '"') quoted = !quoted;
    else if ((c === '.' || c === '!' || c === '?') && depth === 0 && !quoted && /\s/.test(text[i + 1] ?? '')) {
      const head = text.slice(start, i + 1);
      const next = text.slice(i + 1).trimStart()[0] ?? '';
      if (/[A-Z0-9"“(`*]/.test(next) && !ABBREV.test(head) && !/\d\.$/.test(head)) {
        out.push(head.trim());
        start = i + 1;
      }
    }
  }
  const tail = text.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

/** "Lead: (1) a, (2) b, (3) c" -> the lead and the numbered points; null when the sentence has no such list. */
function enumeration(s: string): { lead: string; items: string[] } | null {
  const first = s.search(/\(1\)\s/);
  if (first < 0 || !/\(2\)\s/.test(s)) return null;
  const lead = s.slice(0, first).replace(/[:,;\s]+$/, '').trim();
  const items = s.slice(first).split(/\s*\(\d{1,2}\)\s+/).map((x) => x.replace(/[,;]\s*$/, '').replace(/,?\s*(?:and|or)$/, '').trim()).filter(Boolean);
  return items.length >= 2 ? { lead, items } : null;
}

/**
 * How a draft is drawn: a lead sentence and the points under it, as `OptionBullets` body lines. Text that already has
 * lines keeps them (the parser reads its headings and lists); one paragraph is cut into sentences.
 */
export function draftParts(text: string): { lead: string; points: string } {
  const t = text.trim();
  if (!t) return { lead: '', points: '' };
  if (/\r?\n/.test(t)) return { lead: '', points: t };
  const lines: string[] = [];
  let lead = '';
  for (const s of sentences(t)) {
    const e = enumeration(s);
    if (e) {
      if (!lead && e.lead) lead = e.lead;
      else if (e.lead) lines.push(e.lead);
      e.items.forEach((x, i) => lines.push(`${i + 1}) ${x}`));
    } else if (!lead && lines.length === 0) lead = s;
    else lines.push(s);
  }
  return { lead, points: lines.join('\n') };
}

function Meta({ d, snap }: { d: PlanDecision; snap: StatusSnapshot }) {
  const p = d.provenance;
  const by = p?.decidedBy ? (isYou(p.decidedBy) ? 'You' : p.decidedBy) : null;
  const ev = p?.evidence;
  const bits = [
    by && `${d.state === 'proposed' ? 'drafted by' : 'decided by'} ${by}`,
    p?.decidedAt && ago(p.decidedAt, snap.asOf),
    d.state === 'locked' ? 'locked' : null,
    ev ? `${ev.passed ? 'passed' : 'failed'}: ${ev.name}` : null,
  ].filter(Boolean);
  return (
    <p className="fp-rv-meta" data-testid="fp-rv-meta">
      {p?.source
        ? <span className="fp-rv-source" data-testid="fp-source" title={p.source}><FileText size={13} aria-hidden />{p.source}</span>
        : <span>no source recorded</span>}
      {bits.map((b) => <span key={b as string}>{b}</span>)}
    </p>
  );
}

/** The owner's options on the draft and where it came from: a row under the text and the gallery. */
export function ReviewActions({ snap, d, act, onConfirmed }: {
  snap: StatusSnapshot; d: PlanDecision; act: GameStatus['act']; onConfirmed: () => void;
}) {
  return (
    <div className="fp-rv-act">
      <DecisionControls dimension={d.id} d={d} act={act} onConfirmed={onConfirmed} hotkeys />
      <ClickNoteLine note={decisionClick(snap, d.id, d.label)} />
      <Meta d={d} snap={snap} />
    </div>
  );
}

export function ReviewDraft({ snap, d, act }: { snap: StatusSnapshot; d: PlanDecision; act: GameStatus['act'] }) {
  const by = d.provenance?.decidedBy;
  const drafted = !d.answer && !!d.proposal;
  const text = d.answer ?? d.proposal ?? '';
  const { lead, points } = draftParts(text);
  const label = d.answer ? (isYou(by) ? 'Your answer' : 'The answer') : drafted ? `${AGENT}’s draft` : 'Answer';
  return (
    <section className="fp-rv-text" aria-labelledby="fp-rv-q">
      <p className="fp-rv-kicker" data-testid="fp-l2-state" data-state={d.state}>
        <MarkGlyph kind={d.mark} size={15} /><b>{MARK_LABEL[d.state]}</b>
        <span className="fp-rv-crumb">{areaLabel(snap, d.area)}<span aria-hidden> › </span><span className="fp-sr">, </span>{d.label}</span>
      </p>
      <h3 id="fp-rv-q" className="fp-rv-q">{d.question || d.label}</h3>
      {d.problems.map((b) => (
        <p key={b.id} className="fp-l2-but">
          <MarkGlyph kind={b.severity === 'blocked' ? 'blocked' : 'attention'} size={14} />
          <span>{b.severity === 'blocked' ? 'Blocked' : 'Needs attention'}: {b.title}</span>
        </p>
      ))}
      <div className="fp-rv-draft" data-drafted={drafted || undefined} data-testid="fp-answer" tabIndex={0} aria-label={label}>
        <span className="fp-rv-draft-label">{label}{drafted && <PencilGlyph size={13} />}</span>
        {!text && <p className="fp-muted">Nothing decided yet.</p>}
        {lead && <p className="fp-rv-lead"><Inline text={lead} /></p>}
        {points && <OptionBullets body={points} className="fp-rv-points" label={`${label}, the points`} />}
        {d.reason && <p className="fp-rv-why"><b>Why</b> <Inline text={d.reason} /></p>}
        {d.problems.map((b) => <ProblemPanel key={b.id} b={b} snap={snap} act={act} />)}
      </div>
    </section>
  );
}
