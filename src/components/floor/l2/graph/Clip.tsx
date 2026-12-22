'use client';

/** The clip a state graph row starts from, drawn to scale: its blend-in, its marks, and its family on one scale. */
import type { GraphClip, GraphLesson } from '@/lib/floor/model/l2/graph';
import { Icon } from '../../media/Icon';
import { human } from '../parts';
import c from './clip.module.css';

const secs = (n: number) => `${Math.round(n * 100) / 100} s`;

/** Frame numbers for the ruler: a round step that leaves at most ten. */
export function rulerOf(frames: number): number[] {
  const step = [5, 10, 15, 30, 60, 120].find((x) => frames / x <= 10) ?? 300;
  const out: number[] = [];
  for (let f = 0; f < frames - step * 0.45; f += step) out.push(f);
  return [...out, frames];
}

/** The clip itself on a frame ruler. */
export function ClipStrip({ clip }: { clip: GraphClip }) {
  const at = (frame: number) => `${(frame / clip.frames) * 100}%`;
  return (
    <section className={c.card} data-role="graph-strip">
      <h2>The clip, frame by frame</h2>
      <p>{clip.frames} frames at {clip.fps} a second. {clip.rootMotion ? 'The animation itself moves the character.' : 'It plays in place; the game moves the character.'} The first {secs(clip.blendInS)} mix with whatever played before.</p>
      <div className={c.strip}>
        <div className={c.film}>
          <div className={c.blend} style={{ width: `${Math.min(100, (clip.blendInS / clip.seconds) * 100)}%` }} />
          <div className={c.ticks}>{Array.from({ length: Math.floor((clip.frames - 1) / 5) }, (_, i) => <i key={i} style={{ left: at((i + 1) * 5) }} />)}</div>
          {clip.marks?.map((m) => <div key={m.frame} className={c.mark} style={{ left: at(m.frame) }} />)}
        </div>
        <div className={c.scale} aria-hidden="true">{rulerOf(clip.frames).map((f) => <span key={f} style={{ left: at(f) }}>{f === clip.frames ? `${f} \u00b7 ${secs(clip.seconds)}` : f}</span>)}</div>
      </div>
      {clip.marks?.length ? <ul className={c.marks}>{clip.marks.map((m) => <li key={m.frame}><b>Frame {m.frame}, {m.label.toLowerCase()}</b>{m.text ? `: ${m.text}` : ''}</li>)}</ul> : null}
    </section>
  );
}

/** Where this clip stands in its family by length; clips of one length share one place. */
function placeOf(clip: GraphClip, itemKey: string): string {
  const me = clip.peers.find((p) => p.key === itemKey)?.seconds ?? clip.seconds;
  const shorter = clip.peers.filter((p) => p.seconds < me).length;
  const same = clip.peers.filter((p) => p.seconds === me && p.key !== itemKey).length;
  const longer = clip.peers.some((p) => p.seconds > me);
  if (!shorter && !longer) return `All ${clip.peers.length} are equally long.`;
  const at = !shorter ? 'the shortest' : !longer ? 'the longest' : `number ${shorter + 1} from the shortest`;
  return `This one is ${at}${same ? `, with ${same} other${same === 1 ? '' : 's'} of the same length` : ''}.`;
}

export function ClipStage({ clip, itemKey, onOpen }: { clip: GraphClip; itemKey: string; onOpen: (key: string) => void }) {
  const longest = Math.max(...clip.peers.map((p) => p.seconds));
  const place = placeOf(clip, itemKey);
  return (
    <div className={c.clip} data-testid="graph-clip">
      <ClipStrip clip={clip} />
      {clip.peers.length > 1 ? (
        <section className={c.card}>
          <h2>Beside the other {human(clip.category).toLowerCase()} clips</h2>
          <p>All {clip.peers.length} on one time scale. {place}</p>
          <div className={c.legend}>
            <span><i data-k="blend" />Blend-in</span>
            {clip.peers.some((p) => p.rootMotion) ? <span><i data-k="move" />Moves the character</span> : null}
            {clip.peers.some((p) => !p.rootMotion) ? <span><i data-k="still" />Plays in place</span> : null}
          </div>
          <div className={c.peers} data-few={clip.peers.length <= 10 || undefined}>
            {clip.peers.map((p) => (
              <button key={p.key} type="button" className={c.peer} disabled={p.key === itemKey} aria-current={p.key === itemKey || undefined} onClick={() => onOpen(p.key)}>
                <span>{p.name}</span>
                <span className={c.bar} data-moves={p.rootMotion || undefined} style={{ width: `${(p.seconds / longest) * 100}%` }}><i style={{ width: `${(p.blendInS / p.seconds) * 100}%` }} /></span>
                <em>{secs(p.seconds)}</em>
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

/** Trigger, lock and endings of a lesson, over the diagram of its steps. */
export function LessonBar({ lesson }: { lesson: GraphLesson }) {
  return (
    <div className={c.lesson} data-role="graph-lesson">
      <section>
        <h2>1. It starts when</h2>
        <p>{lesson.trigger ?? 'Nobody has written what starts it.'}</p>
        {lesson.triggerWhen?.length ? <small>{lesson.triggerWhen.map((t, i) => (i ? t.charAt(0).toLowerCase() + t.slice(1) : t)).join(', ')}</small> : null}
      </section>
      <span aria-hidden="true"><Icon name="open" size={18} /></span>
      <section>
        <h2>2. Controls while it runs</h2>
        <ul>
          <li><b>Off:</b> {lesson.locked?.join(', ') ?? 'not written'}</li>
          <li><b>Still on:</b> {lesson.allowed?.join(', ') ?? 'not written'}</li>
        </ul>
      </section>
      <span aria-hidden="true"><Icon name="open" size={18} /></span>
      <section>
        <h2>3. Steps below, and it ends as</h2>
        {lesson.outcomes?.length ? <p>{lesson.outcomes.map((o) => o.name).join(', ')}</p> : <p>No ending is written.</p>}
        {lesson.unlock ? <small>All controls come back on: {lesson.unlock}</small> : null}
      </section>
    </div>
  );
}
