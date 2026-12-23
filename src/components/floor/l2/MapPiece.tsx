'use client';

/**
 * The map of a zone or arena on the map stage: what the picture under it is (a survey capture rendered from above, or
 * a plan drawn from the data, said in the chip), its markers in source coordinates, and the layers that can be hidden.
 */
import { useState } from 'react';
import type { SurveyItem } from '@pof-std/contracts';
import type { JsonValue } from '@/lib/floor/types';
import { Noted } from '@/components/ui/Noted';
import { Tooltip } from '@/components/ui/Tooltip';
import { Icon } from '../media/Icon';
import { two } from '../media/format';
import type { DeskContext } from './L2Page';
import { Fields, Fold, Note, human } from './parts';
import { MARKER_WORDS, SURVEY_WORDS, metres, num, type Mark } from './mapGeometry';
import type { Scene } from './MapPieceScene';
import MapPieceStage from './MapPieceStage';
import s from './MapPage.module.css';
import d from './L2Page.module.css';

type R = Record<string, JsonValue>;

function markText(m: Mark, bossName: string | undefined, disc: boolean): string {
  if (disc) return m.label ?? m.id;
  switch (m.kind) {
    case 'spawn': return human(m.id.replace(/[_-]?start$/i, '')) || 'Start';
    case 'boss': return bossName ?? 'Boss';
    case 'payphone': return 'Payphone';
    case 'body': return '';
    case 'add': return '+';
    default: return m.size ? two(m.i + 1) : '\u25B0';
  }
}

export default function MapPiece({ ctx, item, scene, sv, lit, bossName }: {
  ctx: DeskContext; item: R; scene: Scene; sv: SurveyItem | null; lit: number | null; bossName?: string;
}) {
  const [showMarks, setShowMarks] = useState(true);
  const [showShots, setShowShots] = useState(true);
  const map = item.map as R;
  const name = String((item.l1 as R).name ?? '');
  const other = (item.describes as R | undefined)?.name;
  const own = scene.shots.filter((x) => !x.base);
  const legend = [...new Set(scene.marks.map((m) => (m.kind === 'van' ? 'sedan' : m.kind)))];
  const day = sv?.capturedAt ? String(sv.capturedAt).slice(0, 10) : '';
  const about = (m: Mark) => ctx.dialog(m.label ?? human(m.id), <><Fields value={m.raw} skip={['id', 'label', 'kind']} /><Note>{typeof map.origin === 'string' ? map.origin : null}</Note></>);
  const chip = own.length && sv ? <span><b>{SURVEY_WORDS.label}</b>{` from above, no combat${day ? `, ${day}` : ''}`}</span>
    : scene.shots.length ? <span><b>City survey</b> from above. This place has no capture of its own yet.</span>
      : scene.kind === 'world' ? <span><b>World map</b>. Pick a zone to open it.</span>
        : typeof other === 'string' ? <span><b>{`${other}\u2019s layout`}</b>, drawn from data. It is filed under this zone.</span>
          : <Noted note={SURVEY_WORDS.noneWhy}><span><b>Drawn from data</b>. {SURVEY_WORDS.none}.</span></Noted>;
  return (
    <div className={s.mapPanel} data-role="l2-map-piece">
      <MapPieceStage
        ctx={ctx} scene={scene} name={name} showShots={showShots} chip={chip}
        marks={showMarks && scene.marks.length ? (at, k, reach) => (
          <>
            {scene.gap ? <Noted note="Straight-line distance between the two start points, computed from them."><span className={s.gapLabel} style={at([(scene.gap.a[0] + scene.gap.b[0]) / 2, (scene.gap.a[1] + scene.gap.b[1]) / 2])}>{metres(scene.gap.dist)} apart</span></Noted> : null}
            {scene.marks.map((m) => {
              const big = m.kind === 'boss' || m.kind === 'spawn' || m.kind === 'payphone';
              const words = m.label ?? human(m.id);
              const text = markText(m, bossName, !!scene.disc);
              const [w, h] = m.size ? [m.size[0] * k, m.size[1] * k] : [0, 0];
              return (
                <Tooltip key={m.i} content={`${MARKER_WORDS[m.kind] ? `${MARKER_WORDS[m.kind]}: ` : ''}${words}${m.size ? `, ${m.size.map(num).join(' \u00D7 ')} m` : ''}`}>
                <button
                  type="button" className={[s.marker, s[`mk-${m.kind}`] ?? '', scene.shots.length ? s.onShot : '', lit === m.i ? s.lit : ''].join(' ')}
                  style={{ ...at(m.pos), ...(m.size ? { width: Math.max(4, w), height: Math.max(4, h) } : {}) }}
                  aria-label={`${MARKER_WORDS[m.kind] ?? human(m.kind)}: ${words}`}
                  onClick={() => about(m)} onFocus={reach(m.pos)}
                >
                  {big ? <><i /><b>{text}</b></> : m.size && (w < 20 || h < 14) ? '' : text}
                </button>
                </Tooltip>
              );
            })}
          </>
        ) : undefined}
      />
      <footer>
        {scene.note ? <span>{scene.note}</span> : null}
        {scene.unplaced ? <span>{`Not on the map: ${scene.unplaced.join(', ')}. No source says where ${scene.unplaced.length === 1 ? 'it is' : 'they are'}.`}</span> : null}
        {legend.length && !scene.disc ? <span className={s.keys}>{legend.map((k) => <span key={k} className={s.key}><i className={[s.sw, s[`sw-${k}`] ?? ''].join(' ')} aria-hidden="true" />{MARKER_WORDS[k] ?? human(k)}</span>)}</span> : null}
        {scene.kind === 'city' && !scene.note ? <span>{scene.pieces.length ? 'Framed places have their own page.' : scene.areas.length ? 'Dashed lines divide the city\u2019s zones.' : ''}</span> : null}
        {scene.kind === 'capture' ? <span>{`${metres(scene.all[2] - scene.all[0])} \u00D7 ${metres(scene.all[3] - scene.all[1])} on the ground`}</span> : null}
        <span className={s.layers}>
          {scene.shots.length && (scene.areas.length || scene.marks.length) ? <button type="button" className={d.action} aria-pressed={showShots} onClick={() => setShowShots(!showShots)}><Icon name="photo" size={14} /> Survey</button> : null}
          {scene.marks.length ? <button type="button" className={d.action} aria-pressed={showMarks} onClick={() => setShowMarks(!showMarks)}><Icon name="layers" size={14} /> Markers</button> : null}
          {scene.marks.length && !scene.disc ? (
            <button type="button" className={d.action} onClick={() => ctx.dialog('Everything placed here', (
              <>{scene.marks.map((m) => <Fold key={m.i} title={`${two(m.i + 1)} \u00B7 ${m.label ?? human(m.id)}`}><Fields value={m.raw} skip={['id', 'label']} /></Fold>)}</>
            ))}><Icon name="list" size={15} /> List</button>
          ) : null}
        </span>
      </footer>
    </div>
  );
}
