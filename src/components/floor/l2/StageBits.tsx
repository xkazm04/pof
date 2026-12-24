/** Stage contents shared by the Proof Sheet, its tabs and its dialogs (prototype `detail.js` `unavailable`, `lore`). */
import type { Stage } from '@/lib/floor/types';
import { MarkdownInline } from '@/components/floor/md/Markdown';
import { checklistOf, loreFacet, spokenLine, type Check } from './facets';
import type { DeskContext } from './L2Page';
import { ProofButton } from './proof/ProofButton';
import { Note, StateFlag, plain, stateLook } from './parts';
import d from './L2Page.module.css';
import s from './StageBits.module.css';

const FALLBACK: Readonly<Record<string, string>> = {
  missing: 'Not made yet.', unknown: 'Nothing measures this stage.', 'n/a': 'Does not apply to this record.',
  partial: 'Started. Nothing to show yet.', done: 'Recorded as done, with no picture, clip or recording attached.',
};
export const gapReason = (t: Stage): string => plain(t.note ?? t.text ?? FALLBACK[t.state] ?? 'Nothing recorded.');

/** A stage with nothing to show: its state and why. */
export function Unavailable({ t }: { t: Stage }) {
  return <div className={d.noStage} data-nostage=""><StateFlag state={t.state} /><Note>{gapReason(t)}</Note></div>;
}

/** Written lore as short labelled entries (a raw facet key is never the text). */
export function LoreBullets({ t }: { t: Stage }) {
  if (!t.bullets?.length && !t.text && !t.note) return <Unavailable t={t} />;
  return (
    <>
      {t.bullets?.map((b, i) => {
        const f = loreFacet(b.text);
        return (
          <div key={i} className={s.facet} data-plain={!f.label || undefined}>
            {f.label ? <h4 aria-level={3}>{f.label}</h4> : null}
            <p><MarkdownInline text={plain(f.text)} /></p>
          </div>
        );
      })}
      {t.text ? <Note>{t.text}</Note> : null}
      {t.note ? <p className={s.aside}>{plain(t.note)}</p> : null}
    </>
  );
}

/** A facet's checklist: what is done, started and missing, each with its state glyph and word for screen readers. */
export function Checklist({ checks, notes, ctx }: { checks: readonly Check[]; notes?: boolean; ctx?: DeskContext }) {
  return (
    <ul className={s.checks}>
      {checks.map((c, i) => {
        const { key, look } = stateLook(c.state);
        return (
          <li key={i} data-s={key}>
            <i aria-hidden="true">{look.glyph}</i>
            <span>{plain(c.label)}<span className={s.word}>, {look.word}</span>{notes && c.note && !/^none\.?$/i.test(c.note) ? <small>{plain(c.note)}</small> : null}{ctx && c.open ? <><br /><ProofButton ctx={ctx} open={c.open} /></> : null}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Written lines nobody has recorded yet. */
export function Lines({ t }: { t: Stage }) {
  return (
    <>
      {t.bullets?.map((b, i) => {
        const l = spokenLine(b.text);
        return <blockquote key={i} className={s.line}>{l.cue ? <b>{l.cue}</b> : null}{'\u201C'}{plain(l.text)}{'\u201D'}</blockquote>;
      })}
    </>
  );
}

/** The text of a stage without media: its checklist, its written lines, or its reason. */
export function StageText({ t, notes, ctx }: { t: Stage; notes?: boolean; ctx?: DeskContext }) {
  const checks = checklistOf(t);
  if (checks.length) return <>{t.note ? <p className={s.aside}>{plain(t.note)}</p> : null}<Checklist checks={checks} notes={notes} ctx={ctx} /></>;
  if (t.bullets?.length) return <>{t.note ? <p className={s.aside}>{plain(t.note)}</p> : null}<Lines t={t} /></>;
  return <p className={s.reason}>{gapReason(t)}</p>;
}
