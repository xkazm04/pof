/** Stage contents shared by the Proof Sheet, its tabs and its dialogs (prototype `detail.js` `unavailable`, `lore`). */
import type { Stage } from '@/lib/floor/types';
import { MarkdownInline } from '@/components/floor/md/Markdown';
import { Note, StateFlag, plain } from './parts';
import d from './L2Page.module.css';

/** A stage with nothing to show: its state and why. */
export function Unavailable({ t }: { t: Stage }) {
  const fallback: Record<string, string> = {
    missing: 'No output for this stage.', unknown: 'No source measures this stage.', 'n/a': 'This stage does not apply.',
    partial: 'Partial evidence only.', done: 'Recorded as done. No media attached.',
  };
  return <div className={d.noStage} data-nostage=""><StateFlag state={t.state} /><Note>{t.note ?? t.text ?? fallback[t.state] ?? null}</Note></div>;
}

export function LoreBullets({ t }: { t: Stage }) {
  if (!t.bullets?.length && !t.text && !t.note) return <Unavailable t={t} />;
  return (
    <>
      {t.bullets?.map((b, i) => <p key={i} className={d.bullet} title={b.source}><MarkdownInline text={plain(b.text)} /></p>)}
      <Note>{t.text}</Note>
      <Note>{t.note}</Note>
    </>
  );
}

