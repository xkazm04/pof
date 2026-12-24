'use client';

/**
 * An achievement: its icon (or the brief for one), how it unlocks, its production (graded steps, or the parts its room
 * measures) and the rest of its set. A part nobody measures says so.
 */
import type { FloorL2Item, JsonValue } from '@/lib/floor/types';
import { GamePicture } from './GamePicture';
import type { DeskContext } from './L2Page';
import { Fold, LinksRow, RecordHead, Section, human, plain, type StatItem } from './parts';
import { OpenFileSchema } from '@/lib/floor/model/shared';
import Production from './Production';
import { ProofButton } from './proof/ProofButton';
import { stepsOf, stepsStatus, type ProductionStep } from './recordStatus';
import { ROOM_UNREAD, text, upper, useRoom, type Rec } from './StoryPagesShared';
import s from './StoryPages.module.css';
import d from './L2Page.module.css';

type Achievement = Extract<FloorL2Item, { kind: 'achievement' }>;

export function AchievementPage({ ctx, item }: { ctx: DeskContext; item: Achievement }) {
  const { room, failed } = useRoom(ctx, item.l1.node);
  const r = item.record as Rec;
  const cov = (r.coverage ?? {}) as Record<string, string>;
  const parts = (room?.facets ?? []).filter((f) => f.group !== 'step');
  const name = item.title;
  const brief = text(r.iconBrief), trigger = text(r.trigger), stat = text(r.stat), goal = text(r.goal);
  const yes = (v: JsonValue | undefined, label: string): StatItem[] => (typeof v === 'boolean' ? [{ label, value: v ? 'Yes' : 'No' }] : []);
  const figures = [...yes(r.hidden, 'Hidden until earned'), ...yes(r.missable, 'Can be missed'), ...(goal ? [{ label: 'Goal', value: goal }] : [])];
  const intro = text(r.description) ?? (r.subtitle !== r.category ? text(r.subtitle) : undefined);
  const group = text(r.block) ?? text(r.category);
  const others = (room?.rows ?? []).filter((x) => x.id !== ctx.page.key);

  /** Why a part has its state, in words. */
  const why = (f: { key: string; source: string }): string | undefined => {
    if (f.key === 'difficulty' && (cov[f.key] ?? 'unknown') === 'unknown') return 'No difficulty is recorded, so nothing says whether it is easy or hard.';
    if (f.key === 'conditions' && cov[f.key] === 'done') return 'The game\u2019s own list says what unlocks it.';
    const m = new RegExp(`-> ${cov[f.key]} \\(([^)]+)\\)`).exec(f.source);
    return m ? `${upper(m[1])}.` : undefined;
  };
  // Graded production steps where the game makes achievements in steps, else the parts its room measures.
  const made = stepsOf(r.steps);
  // The file that shows it unlocks stands with the part that says it is built.
  const open = OpenFileSchema.safeParse(r.open).data;
  const steps: ProductionStep[] = made.length ? made : parts.map((f) => ({ name: f.label, state: cov[f.key] ?? 'unknown', reason: (r.detail as Record<string, string> | undefined)?.[f.key] ?? why(f), ...(f.key === 'implemented' ? { open } : {}) }));

  return (
    <div className={s.sheet}>
      <RecordHead stamp="Achievement" meta={group ? [upper(group)] : []} title={name} intro={intro} status={steps.length ? stepsStatus(steps) : undefined} figures={figures} dataRole="l2-proof-title" />
      <div className={s.cols}>
        <div tabIndex={0} role="region" aria-label={item.title}>
          <div className={s.badge}>
            <div className={s.icon}>
              {text(r.image) ? <GamePicture src={ctx.media(String(r.image), { w: 300 })} alt={`${name} icon`} /> : <div className={s.iconVoid}><span>No picture file</span></div>}
            </div>
            <div>
              {trigger ? (
                <Section title="How it unlocks">
                  <p className={s.lead}>{`${human(trigger)}${goal === '1' ? ', once' : goal ? `, ${goal} times` : ''}`}</p>
                  {stat ? <p className={s.quiet}>{`Counted by \u201C${human(stat.replace(/^STAT_/, '').toLowerCase())}\u201D.`}</p> : null}
                </Section>
              ) : intro ? <Section title="How it unlocks"><p className={s.lead}>{intro}</p></Section> : null}
              {brief ? <Section title="What the icon should show"><blockquote className={s.quote}><p>{brief}</p></blockquote></Section> : null}
              {text(r.imageFrom) ? <p className={s.quiet}>{text(r.imageFrom)}</p> : null}
            </div>
          </div>
          <Production ctx={ctx} steps={steps} />
          {made.length ? <ProofButton ctx={ctx} open={open} /> : null}
        </div>
        <div>
          {failed ? <p className={s.quiet} role="status">{ROOM_UNREAD}</p> : null}
          {others.length ? <Section title="The rest of the set" count={others.length}><LinksRow links={others.map((x) => ({ entry: { kind: 'achievement', key: x.id, name: x.name, ...(typeof x.image === 'string' ? { image: ctx.media(x.image, { w: 96 }) } : {}) }, desc: String(x.description ?? x.subtitle ?? '') }))} onOpen={ctx.open} /></Section> : null}
          <Fold title="Sources">
            <dl className={d.props}>
              {[...new Set([...item.sources, ...(room ? [room.source] : [])])].map((x) => <div key={x}><dt>Read from</dt><dd>{plain(x)}</dd></div>)}
              {[['Record', text(r.id)], ['Trigger', trigger], ['Statistic', stat]].map(([k, v]) => (v ? <div key={k}><dt>{k}</dt><dd>{v}</dd></div> : null))}
              {parts.map((f) => <div key={f.key}><dt>{f.label}</dt><dd>{f.source}</dd></div>)}
            </dl>
          </Fold>
        </div>
      </div>
    </div>
  );
}
