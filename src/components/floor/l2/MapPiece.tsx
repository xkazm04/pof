'use client';

/**
 * The measured map piece of a zone or arena (prototype `atlas.js` `mapPanel`, `piece`, `surveyOnly`, `chip`,
 * `legendKeys`): the survey capture (rendered from above, no combat) as the base layer when one exists, else the plan
 * drawn from the data, saying so; markers in source coordinates, the start-distance line for arenas, the play-area
 * bounds over a capture, distances and a scale bar. A district part without a capture and without the city grid in
 * its read model says there is no layout to draw, rather than inventing one.
 */
import type { SurveyItem } from '@pof-std/contracts';
import type { JsonValue } from '@/lib/floor/types';
import { Icon } from '../media/Icon';
import { two } from '../media/format';
import type { DeskContext } from './L2Page';
import { Fields, Fold, Heading, Note, human } from './parts';
import { MARKER_WORDS, SURVEY_WORDS, marks, metres, num, planner, scaleLength, type Mark, type Pt } from './mapGeometry';
import s from './MapPage.module.css';
import d from './L2Page.module.css';

type R = Record<string, JsonValue>;

function ScaleBar({ W }: { W: number }) {
  const L = scaleLength(W);
  return <div className={s.scale} style={{ ['--len' as string]: `${Math.min(100, (L / W) * 100)}%` }} aria-label={`Scale bar ${metres(L)}`}><i /><span>{metres(L)}</span></div>;
}

function markText(m: Mark, bossName: string | undefined, disc: boolean): string {
  if (disc) return m.id;
  switch (m.kind) {
    case 'spawn': return human(m.id.replace(/[_-]?start$/i, '')) || 'Start';
    case 'boss': return bossName ?? 'Boss';
    case 'payphone': return 'Payphone';
    case 'body': return '';
    case 'add': return '+';
    default: return m.size ? two(m.i + 1) : '\u25B0';
  }
}

function Piece({ ctx, item, sv, showMarks, lit, bossName }: { ctx: DeskContext; item: R; sv: SurveyItem | null; showMarks: boolean; lit: number | null; bossName?: string }) {
  const map = item.map as R;
  const P = planner(map);
  let W = P.w, H = P.h, bx = 0, by = 0;
  if (sv) { W = sv.widthM; H = sv.heightM; [bx, by] = P.at([sv.boundsM[0], sv.boundsM[1]]); }
  const pct = (p: Pt): Pt => { const [x, y] = P.at(p); return [((x - bx) / W) * 100, ((y - by) / H) * 100]; };
  const ms = marks(map);
  const boss = ms.find((m) => m.kind === 'boss'), start = ms.find((m) => m.kind === 'spawn');
  const gap = P.arena && boss && start ? { a: pct(boss.at), b: pct(start.at), dist: Math.hypot(boss.at[0] - start.at[0], boss.at[1] - start.at[1]) } : null;
  const title = String((item.l1 as R).name ?? '');
  return (
    <div className={[s.topo, P.disc && !sv ? s.disc : '', sv ? s.surveyed : '', !showMarks ? s.hideMarks : ''].join(' ')} style={{ ['--ar' as string]: W / H, ['--stepX' as string]: `${500 / W}%`, ['--stepY' as string]: `${500 / H}%` }}>
      <div className={s.topoIn}>
        {/* A survey capture is a game render served as-is; next/image would re-encode it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {sv ? <img className={s.surveyImg} src={ctx.media(sv.file)} alt={`Survey capture of ${title}: the game rendered from above, no combat`} draggable={false} /> : null}
        {sv ? <div className={s.bounds} style={{ left: `${(-bx / W) * 100}%`, top: `${(-by / H) * 100}%`, width: `${(P.w / W) * 100}%`, height: `${(P.h / H) * 100}%` }}><span>Play area · {num(P.w)} × {num(P.h)} m</span></div> : null}
        <span className={[s.distance, s.across].join(' ')}>{num(W)} m</span>
        <span className={[s.distance, s.down].join(' ')}>{num(H)} m</span>
        {gap ? (
          <>
            <svg className={s.gap} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1={gap.a[0]} y1={gap.a[1]} x2={gap.b[0]} y2={gap.b[1]} /></svg>
            <span className={s.gapLabel} style={{ left: `${(gap.a[0] + gap.b[0]) / 2}%`, top: `${(gap.a[1] + gap.b[1]) / 2}%` }} title="Straight-line distance between the two start points, computed from them.">{metres(gap.dist)} apart</span>
          </>
        ) : null}
        {ms.map((m) => {
          const [x, y] = pct(m.at);
          const name = m.label ?? human(m.id);
          const text = markText(m, bossName, P.disc);
          const big = m.kind === 'boss' || m.kind === 'spawn' || m.kind === 'payphone';
          return (
            <button
              key={m.i}
              type="button"
              className={[s.marker, s[`mk-${m.kind}`] ?? '', lit === m.i ? s.lit : ''].join(' ')}
              style={{ left: `${x}%`, top: `${y}%`, ...(m.size ? { width: `${(m.size[0] / W) * 100}%`, height: `${(m.size[1] / H) * 100}%` } : {}) }}
              aria-label={name}
              title={`${MARKER_WORDS[m.kind] ? `${MARKER_WORDS[m.kind]} · ` : ''}${name} · ${m.at.join(', ')} m${m.size ? ` · ${m.size.join(' × ')} m` : ''}`}
              onClick={() => ctx.dialog(name, <><Fields value={m.raw} /><Note>{typeof map.origin === 'string' ? map.origin : null}</Note><Note>{typeof map.source === 'string' ? map.source : null}</Note></>)}
            >
              {big ? <><i /><b>{text}</b></> : text}
            </button>
          );
        })}
      </div>
      <ScaleBar W={W} />
    </div>
  );
}

function SurveyOnly({ ctx, item, sv }: { ctx: DeskContext; item: R; sv: SurveyItem }) {
  const title = String((item.l1 as R).name ?? '');
  return (
    <div className={[s.topo, s.surveyed].join(' ')} style={{ ['--ar' as string]: sv.widthM / sv.heightM }}>
      <div className={s.topoIn}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={s.surveyImg} src={ctx.media(sv.file)} alt={`Survey capture of ${title}: the game rendered from above, no combat`} draggable={false} />
        <span className={[s.distance, s.across].join(' ')}>{metres(sv.widthM)}</span>
        <span className={[s.distance, s.down].join(' ')}>{metres(sv.heightM)}</span>
      </div>
      <ScaleBar W={sv.widthM} />
    </div>
  );
}

const KEY_WORD: Readonly<Record<string, string>> = { rects: 'Yard plan', points: 'Arena plan', sectors: 'Clearing' };

export default function MapPiece({ ctx, item, sv, showMarks, setShowMarks, lit, bossName }: {
  ctx: DeskContext; item: R; sv: SurveyItem | null; showMarks: boolean; setShowMarks: (v: boolean) => void; lit: number | null; bossName?: string;
}) {
  const map = item.map as R;
  const kind = String(map.kind);
  const hi = Array.isArray(map.highlight) ? map.highlight.map(String) : [];
  const drawable = kind === 'points' || kind === 'rects' || kind === 'sectors';
  const ms = drawable ? marks(map) : [];
  const legendKinds = [...new Set(ms.map((m) => (m.kind === 'van' ? 'sedan' : m.kind)))];
  const key = drawable ? KEY_WORD[kind] : hi.length ? `${hi.map((z) => human(z)).join(' + ')} zone` : kind === 'graph' ? 'World graph' : 'Map';
  const why = [SURVEY_WORDS.says, sv?.scene, sv?.capturedAt && `Captured ${sv.capturedAt}`, sv?.pxPerM && `${num(sv.pxPerM)} px per metre`].filter(Boolean).join(' · ');
  let body;
  if (drawable) body = <Piece ctx={ctx} item={item} sv={sv} showMarks={showMarks} lit={lit} bossName={bossName} />;
  else if (sv) body = <SurveyOnly ctx={ctx} item={item} sv={sv} />;
  else body = (
    <div className={s.noChart}>
      <Heading>No spatial layout</Heading>
      <Note>{kind === 'graph' ? 'No layout inside this zone in any source; its place in the world graph is not in this record.' : typeof map.note === 'string' ? map.note : 'The city grid this part sits in is not in this record, and no survey capture exists yet.'}</Note>
    </div>
  );
  return (
    <div className={s.mapPanel} data-role="l2-map-piece">
      <div className={s.chartMain}>
        {sv ? (
          <div className={[s.chip, s.shot].join(' ')} title={why}>
            <Icon name="photo" size={14} /><span><b>{SURVEY_WORDS.label}</b> · from above, no combat{sv.capturedAt ? ` · ${String(sv.capturedAt).slice(0, 10)}` : ''}</span>
            {drawable ? <button type="button" className={d.textBtn} aria-pressed={showMarks} onClick={() => setShowMarks(!showMarks)}>Markers</button> : null}
          </div>
        ) : drawable ? (
          <div className={s.chip} title={SURVEY_WORDS.noneWhy}><Icon name="layers" size={14} /><span><b>Drawn from data</b> · {SURVEY_WORDS.none}</span></div>
        ) : null}
        {body}
      </div>
      <footer>
        <b>{key}</b>{' '}
        <span className={s.keys}>
          {drawable ? legendKinds.map((k) => <span key={k} className={s.key}><i className={[s.sw, s[`sw-${k}`] ?? ''].join(' ')} aria-hidden="true" />{MARKER_WORDS[k] ?? human(k)}</span>)
            : null}
        </span>
        {drawable ? (
          <button type="button" className={d.textBtn} onClick={() => ctx.dialog('Layout index · metres', (
            <>
              <Note>{typeof map.origin === 'string' ? map.origin : typeof map.source === 'string' ? map.source : null}</Note>
              {ms.map((m) => <Fold key={m.i} title={`${two(m.i + 1)} · ${m.label ?? human(m.id)}   (${m.at.join(', ')})`}><Fields value={m.raw} /></Fold>)}
            </>
          ))}>Index <Icon name="list" size={15} /></button>
        ) : null}
      </footer>
    </div>
  );
}
