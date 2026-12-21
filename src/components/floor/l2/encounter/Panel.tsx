/**
 * The framed sheet shared by the encounter, enemy and pipeline pages: `Sheet` is the page body under the headline,
 * `Panel` one column of it with a band head. A panel scrolls inside and says when more is below; `fixed` hands the
 * whole body to a drawing that sizes itself.
 */
import type { CSSProperties, ReactNode } from 'react';
import { ScrollBox } from '../parts';
import s from './Panel.module.css';

/** A long note split for the headline: whole sentences up to about two lines, and what is left for the page itself. */
export function splitIntro(text: string | undefined, max = 165): { intro?: string; rest?: string } {
  if (!text || text.length <= max) return { intro: text };
  const sentences = text.split(/(?<=[.!?])\s+/);
  let intro = sentences[0], i = 1;
  while (i < sentences.length && intro.length + sentences[i].length + 1 <= max) intro += ` ${sentences[i++]}`;
  return { intro, rest: sentences.slice(i).join(' ') || undefined };
}

export function Page({ children, dataRole }: { children: ReactNode; dataRole: string }) {
  return <div className={s.page} data-role={dataRole}>{children}</div>;
}

export function Sheet({ columns, children }: { columns: string; children: ReactNode }) {
  const style: CSSProperties = { gridTemplateColumns: columns };
  return <div className={s.frame} style={style}>{children}</div>;
}

export function Panel({ title, meta, more = 'More', fixed, dataRole, children }: {
  title: string; meta?: ReactNode; more?: string; fixed?: boolean; dataRole?: string; children: ReactNode;
}) {
  return (
    <section className={s.panel} data-role={dataRole} aria-label={title}>
      <div className={s.band}><h2>{title}</h2>{meta ? <span>{meta}</span> : null}</div>
      <div className={s.body}>
        {fixed ? <div className={s.plain}>{children}</div> : <div className={s.scroll}><ScrollBox label={more}><div className={s.pad}>{children}</div></ScrollBox></div>}
      </div>
    </section>
  );
}
