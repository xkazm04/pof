'use client';

/**
 * The Desk surface of a `beat` record: the act or quest it belongs to as a rail with this beat selected, what happens
 * and what is said, and where it stands. A beat whose source holds only a title and a note says so.
 */
import type { DeskContext } from '../L2Page';
import { LinksRow, RecordHead, ScrollBox, Section, StateFlag } from '../parts';
import { connections } from '../connections';
import { ProofButton } from '../proof/ProofButton';
import { OnStoryMap } from '../../story/OnStoryMap';
import d from '../L2Page.module.css';
import { asRec } from '../parts';
import { CastList, SceneBody, StoryRail, Twins } from '../quest/story';
import s from '../quest/story.module.css';
import type { BeatItem, StoryStep } from '@/lib/floor/model/l2/beat';

const kindWord = { questmap: 'act', quest: 'quest' } as const;

export default function BeatPage({ ctx, item }: { ctx: DeskContext; item: BeatItem }) {
  const p = item.parent;
  const places = connections(ctx.dir, asRec(item), ctx.page.key).filter((l) => l.entry.kind === 'zone');
  const marked = p.kind === 'questmap' || item.twins.length > 0;
  const status = { state: item.state, why: marked ? `As marked in the act plan.${item.state === 'partial' && !item.evidence ? ' It does not say what is still open.' : ''}${item.why ? ` ${item.why}` : ''}` : 'No beat of the act plan names it, so nothing says how far it is.' };
  const people = item.cast.length ? <Section title={item.scene ? 'Who speaks' : 'Named in it'} count={item.cast.length}><CastList ctx={ctx} cast={item.cast} /></Section> : null;
  const where = places.length ? <Section title="Places"><LinksRow links={places} onOpen={ctx.open} /></Section> : null;
  const about = p.summary ? <Section title={`About the ${kindWord[p.kind]}`}><p>{p.summary}</p></Section> : null;
  const rail = (
    <StoryRail heading={p.word} name={p.title} note={item.steps.length === 1 ? 'Its only beat' : `${item.steps.length} beats, in the order they are written`} steps={item.steps} current={ctx.page.key}
      onHeading={() => ctx.open(p.kind, p.key)} onStep={(k) => k !== ctx.page.key && ctx.open('beat', k)} />
  );
  const at = item.steps.findIndex((x) => x.key === ctx.page.key);
  const beside = (title: string, x: StoryStep | undefined) => (x ? (
    <Section title={title}>
      <button type="button" className={s.nextTo} onClick={() => ctx.open('beat', x.key)}><b>{x.title}</b><StateFlag state={x.state} />{x.note ? <span>{x.note}</span> : null}</button>
    </Section>
  ) : null);
  const head = <RecordHead stamp={`Beat ${item.position} of ${item.steps.length}`} meta={[p.title]} title={item.title} status={status}><ProofButton ctx={ctx} open={item.open} />
    <OnStoryMap source={ctx.source} gameId={ctx.gameId} pages={[{ kind: 'beat', key: ctx.page.key }, { kind: p.kind, key: p.key }]} className={d.textBtn} /></RecordHead>;
  if (!item.scene) {
    return (
      <div className={s.page} data-role="l2-beat">
        {head}
        <div className={[s.columns, s.thin].join(' ')}>
          {rail}
          <ScrollBox name="The scene">
            <div className={s.thinMain}>
              {item.evidence ? <p className={s.verdict}>{item.evidence}</p> : null}
              <p className={s.gaps}>{item.gaps.join(' ')}</p>
              {people || where || about ? <div className={s.pair}>{people}{where}{about}</div> : null}
              {item.steps.length > 1 ? <div className={s.pair}>{beside('Before it', item.steps[at - 1])}{beside('After it', item.steps[at + 1])}</div> : null}
            </div>
          </ScrollBox>
        </div>
      </div>
    );
  }
  return (
    <div className={s.page} data-role="l2-beat">
      {head}
      <div className={s.columns}>
        {rail}
        <ScrollBox name="The scene"><div className={s.main}><SceneBody ctx={ctx} scene={item.scene} /></div></ScrollBox>
        <ScrollBox name="Production and cast">
          <div className={s.side}>
            {item.evidence ? <Section title="What the plan notes"><p>{item.evidence}</p></Section> : null}
            {item.gaps.length ? <p className={s.gaps}>{item.gaps.join(' ')}</p> : null}
            {item.twins.length ? <Section title={p.kind === 'quest' ? 'In the act plan' : 'Played in the quest'}><Twins ctx={ctx} twins={item.twins} /></Section> : null}
            {people}{where}{about}
          </div>
        </ScrollBox>
      </div>
    </div>
  );
}
