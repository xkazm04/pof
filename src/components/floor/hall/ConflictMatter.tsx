/**
 * A conflict (prototype `hall.js` `conflict`): two recorded owner answers that disagree, each choice beside the real
 * study that shows it (the other decision's picked and an unpicked Studio variant), Choose 1 / 2, Slide compare.
 * Every word comes from the problem record: its ask (`action.what`), title, choices and what each choice does.
 */
import { coverOf } from './docket';
import { Icon } from './Icon';
import { PickButton, Question, type MatterProps } from './parts';
import { atStr } from './json';
import { WordlessAnswers } from './WordlessAnswers';
import m from './Matters.module.css';
import ui from './ui.module.css';

export function ConflictMatter({ e, d, q, media, pick, jump, compare }: MatterProps) {
  const op = e.op;
  const ask = atStr(op?.action, 'what') ?? op?.title ?? e.name;
  const canCompare = e.choices.filter((c) => coverOf(c.study)).length === 2;
  return (
    <>
      <Question title={ask}
        aside={<>
          {canCompare ? <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => compare(undefined, true)}><Icon name="wipe" size={18} /> Slide compare</button> : null}
          <WordlessAnswers e={e} q={q} pick={pick} after={e.choices.length} />
        </>}
        lede={op?.title !== ask ? op?.title : atStr(op, 'cause')} />
      <div className={m.duel}>
        {e.choices.map((c, i) => {
          const cover = coverOf(c.study);
          const base = c.baseId ? d.byId.get(c.baseId) : undefined;
          const chosen = q.mode === 'pick' && q.pick === c.id;
          return (
            <article key={c.id} className={`${ui.card} ${m.answer} ${chosen ? ui.chosen : ''}`} data-option={c.id} data-role="hall-conflict-answer"
              onClick={() => { if (!window.getSelection()?.toString()) pick(c.id); }}>
              {cover && c.study ? (
                <button type="button" className={ui.photo} aria-label={`Enlarge ${c.title}`} onClick={(ev) => { ev.stopPropagation(); compare(c.id, false); }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- Studio evidence served as a file */}
                  <img src={media(cover.path, 384)} alt={c.study.summary} />
                  <span className={ui.stamp}>{[c.studyOf, c.study.ref, c.study.picked ? ((c.studyPicks ?? 0) > 1 ? `1 of ${c.studyPicks} picked` : 'Picked') : 'Study'].filter(Boolean).join(' · ')}</span>
                  <span className={ui.zoom}><Icon name="expand" size={18} /></span>
                </button>
              ) : null}
              <div className={m.pairtext}>
                <div className={ui.between}>
                  <h3>{c.title}</h3>
                  <PickButton id={c.id} n={i + 1} pressed={chosen} onPick={pick} label={c.title} />
                </div>
                {c.then ? <p>{c.then}</p> : null}
                {base ? (
                  <button type="button" className={`${ui.btn} ${ui.link} ${m.base}`} onClick={(ev) => { ev.stopPropagation(); jump(base.id); }}>
                    <Icon name="link" size={15} /> View {base.name} answer <Icon name="right" size={14} />
                  </button>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
