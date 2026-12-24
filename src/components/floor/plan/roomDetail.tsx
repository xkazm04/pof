/** Draws a room at the Detail zoom from its fitted spec (`detailFit.ts`): exact lines, no symbol, the content first. */
import r from './Room.module.css';
import d from './Detail.module.css';
import { Meter } from './bars';
import { GameImg, type PictureUrl } from './pictures';
import { ActBars, Lines, NoteView, SideMark } from './roomPlan';
import { wholeShared } from '@/lib/floor/sharedNote';
import { DETAIL, readable, type DetailSpec, type Section } from './detailFit';
import type { StepRow } from './detailRows';
import type { RoomSummary } from './summary';

const stepProgress = (parts: StepRow['parts']) => {
  const n = (k: StepRow['parts'][number]['k']) => parts.find((p) => p.k === k)?.n ?? 0;
  return { done: n('done'), reported: n('reported'), partial: n('progress'), todo: n('todo'), unknown: n('unknown'), words: ['done', 'partial', 'missing'] as const };
};

const Head = ({ title, aside }: { title: string; aside: string }) => (title ? <span className={d.h}><span>{title}</span>{aside && <em>{aside}</em>}</span> : null);

function SectionView({ s, x, img }: { s: RoomSummary; x: Section; img: PictureUrl }) {
  if (x.kind === 'words') return <span className={d.words}>{x.paras.map((p, i) => <span key={i}><Lines t={p} /></span>)}</span>;
  if (x.kind === 'acts') return <><Head title={x.title} aside={x.aside} /><span style={{ height: x.h, display: 'block' }}><ActBars s={s} labels={x.labels} counts={!!x.labels} /></span></>;
  if (x.kind === 'split') {
    return (
      <>
        <Head title={x.title} aside={x.aside} />
        <span className={d.split}>{x.rows.map((q) => <span key={q.k} style={{ gridTemplateColumns: `${x.keyW}px minmax(0, 1fr) auto` }}><span>{q.k}</span><i><u style={{ width: `${q.pct.toFixed(1)}%` }} /></i><b>{q.n}</b></span>)}</span>
      </>
    );
  }
  if (x.kind === 'pics') {
    return (
      <>
        <Head title={x.title} aside={x.aside} />
        <span className={d.pics} style={{ gridTemplateColumns: `repeat(${x.cols}, ${x.size}px)`, gridAutoRows: x.size }}>
          {x.list.slice(0, x.show).map((im, i) => (
            <span key={`${im.path}-${i}`}>
              <GameImg src={img(im.path, x.size)} alt={readable(im.name)} vacantClass={r.vacant} />
              {x.caps[i] && <span className={d.cap}><Lines t={x.caps[i] ?? []} /></span>}
            </span>
          ))}
          {x.more > 0 && <span className={d.more}>+{x.more}</span>}
        </span>
      </>
    );
  }
  if (x.kind === 'steps') {
    return (
      <>
        <Head title={x.title} aside={x.aside} />
        <span className={d.steps}>
          {x.rows.map((q, i) => (
            <span key={i} className={d.step} data-below={q.below || undefined}>
              <span className={d.k}><span><Lines t={q.lines} /></span></span>
              <em>{q.words}</em>
              <span className={d.stepBar} aria-hidden="true"><Meter r={{ progress: stepProgress(q.parts) }} /></span>
            </span>
          ))}
        </span>
        {x.more && <span className={d.moreRows}>{x.more}</span>}
      </>
    );
  }
  return (
    <>
      <Head title={x.title} aside={x.aside} />
      <span className={d.cols}>
        {x.columns.map((rows, c) => (
          <span key={c} className={d.rows}>
            {rows.map((q, i) => (
              <span key={i}>
                <span className={d.k}><span><Lines t={q.lines} /></span></span>
                <em data-s={q.tone}>{q.v}</em>
              </span>
            ))}
          </span>
        ))}
      </span>
      {x.more && <span className={d.moreRows}>{x.more}</span>}
    </>
  );
}

export function DetailContent({ s, spec, wing, img }: { s: RoomSummary; wing: string; spec: DetailSpec; img: PictureUrl }) {
  const beside = spec.sections.length === 2 && spec.sections[0].w !== spec.sections[1].w;
  return (
    <>
      <span className={d.wing}>{wing}{wholeShared(s.shared) && <SideMark kind="shared" at="line" />}</span>
      <span className={d.head}>
        <span className={r.name} data-role="l0-room-name" style={{ fontSize: spec.name.px, lineHeight: `${spec.name.lh}px` }}><Lines t={spec.name.lines} /></span>
        {spec.fig && <span className={r.fig} style={{ height: DETAIL.num + 2 }}><b style={{ fontSize: DETAIL.num }}>{spec.fig.num}</b>{spec.fig.unit && <em>{spec.fig.unit}</em>}</span>}
      </span>
      {spec.notes.map((n, i) => <NoteView key={`${n.kind}${i}`} n={n} glyph={s.honest.glyph} />)}
      <span className={d.body} data-beside={beside || undefined} data-role="l0-room-detail">
        {spec.sections.map((x, i) => <span key={i} className={d.sec} style={beside ? { width: x.w } : undefined}><SectionView s={s} x={x.s} img={img} /></span>)}
      </span>
      {spec.bar && <span className={r.bar}><Meter r={s} /></span>}
    </>
  );
}
