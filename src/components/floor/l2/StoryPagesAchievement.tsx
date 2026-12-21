'use client';

/**
 * An achievement: its icon (or the brief for one), how it unlocks, how far each part of it is with the reason in
 * words, the production steps where the game has them, and the rest of its set. A part nobody measures says so.
 */
import type { ReactNode } from 'react';
import type { FloorL2Item, JsonValue } from '@/lib/floor/types';
import type { DeskContext } from './L2Page';
import { two } from '../media/format';
import { Fold, LinksRow, RecordHead, Section, StateFlag, StateLine, human, plain, type StatItem } from './parts';
import { text, upper, useRoom, type Rec } from './StoryPagesShared';
import s from './StoryPages.module.css';
import d from './L2Page.module.css';

type Achievement = Extract<FloorL2Item, { kind: 'achievement' }>;

/** A step's check in words: the review score and what it waits for, without class names and commands. */
function stepWords(detail: string | undefined): string | undefined {
  if (!detail) return undefined;
  return upper(detail.split('; ').map((p) => (/^check waiting: \w+ not found in UE Source/.test(p) ? 'its code is not in the Unreal project yet' : p)).filter((p) => !/^\w+ not( found.*|)\u2026?$/.test(p)).join('; ')
    .replace(/ (\u2014|-) generate\/commit.*?re-check/g, ''));
}

/** A figure of the set in plain words; bookkeeping of the catalog itself is left out. */
const FACTS: Readonly<Record<string, string | null>> = { entities: 'Achievements in the set', 'pipeline steps': 'Production steps for each', 'steps ready (R4+), catalog level': 'Steps ready, whole set' };
const factWord = (label: string) => (/^origin /.test(label) ? null : FACTS[label] ?? upper(label.replace(/ \([^)]*\.[^)]*\)/, '')));

export function AchievementPage({ ctx, item }: { ctx: DeskContext; item: Achievement }) {
  const room = useRoom(ctx, item.l1.node);
  const r = item.record as Rec;
  const cov = (r.coverage ?? {}) as Record<string, string>;
  const detail = (r.detail ?? {}) as Record<string, string>;
  const parts = (room?.facets ?? []).filter((f) => f.group !== 'step');
  const steps = (room?.facets ?? []).filter((f) => f.group === 'step');
  const name = item.title;
  const brief = text(r.iconBrief), trigger = text(r.trigger), stat = text(r.stat), goal = text(r.goal);
  const yes = (v: JsonValue | undefined, label: string): StatItem[] => (typeof v === 'boolean' ? [{ label, value: v ? 'Yes' : 'No' }] : []);
  const figures = [...yes(r.hidden, 'Hidden until earned'), ...yes(r.missable, 'Can be missed'), ...(goal ? [{ label: 'Goal', value: goal }] : [])];
  const intro = text(r.description) ?? (r.subtitle !== r.category ? text(r.subtitle) : undefined);
  const group = text(r.block) ?? text(r.category);
  const others = (room?.rows ?? []).filter((x) => x.id !== ctx.page.key);

  /** Why a part has its state, in words. */
  const why = (f: { key: string; source: string; derivedFrom?: string[] }): ReactNode => {
    if (f.key === 'difficulty' && (cov[f.key] ?? 'unknown') === 'unknown') return <p>No difficulty is recorded, so nothing says whether it is easy or hard.</p>;
    if (f.derivedFrom?.length) return f.derivedFrom.map((n) => { const said = stepWords(detail[`step:${n}`]); return <p key={n}>{f.derivedFrom!.length > 1 ? <b>{n}: </b> : null}{said ?? 'No check is recorded.'}</p>; });
    const m = new RegExp(`-> ${cov[f.key]} \\(([^)]+)\\)`).exec(f.source);
    if (f.key === 'conditions' && cov[f.key] === 'done') return <p>The game{'\u2019'}s own list says what unlocks it.</p>;
    return m ? <p>{upper(m[1])}.</p> : null;
  };

  return (
    <div className={s.sheet}>
      <RecordHead stamp="Achievement" meta={group ? [upper(group)] : []} title={name} intro={intro} figures={figures} dataRole="l2-proof-title" />
      <div className={s.cols}>
        <div tabIndex={0} role="region" aria-label={item.title}>
          <div className={s.badge}>
            <div className={s.icon}>
              {/* The game's own icon file, shown as it is; next/image would re-encode it. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {text(r.image) ? <img src={ctx.media(String(r.image), { w: 300 })} alt={`${name} icon`} /> : <div className={s.iconVoid}><span>No picture file</span></div>}
            </div>
            <div>
              {trigger ? (
                <Section title="How it unlocks">
                  <p className={s.lead}>{`${human(trigger)}${goal ? `, ${goal} times` : ''}`}</p>
                  {stat ? <p className={s.quiet}>{`Counted by \u201C${human(stat.replace(/^STAT_/, '').toLowerCase())}\u201D.`}</p> : null}
                </Section>
              ) : intro ? <Section title="How it unlocks"><p className={s.lead}>{intro}</p></Section> : null}
              {brief ? <Section title="What the icon should show"><blockquote className={s.quote}><p>{brief}</p></blockquote></Section> : null}
              {text(r.imageFrom) ? <p className={s.quiet}>{text(r.imageFrom)}</p> : null}
            </div>
          </div>
          {parts.length ? (
            <Section title="How far it is">
              <div className={s.checks}>
                {parts.map((f, i) => (
                  <article key={f.key} className={s.check}>
                    <h4 role="heading" aria-level={3}><span>{two(i + 1)}</span>{f.label}</h4>
                    <StateFlag state={cov[f.key] ?? 'unknown'} />
                    {why(f)}
                  </article>
                ))}
              </div>
            </Section>
          ) : null}
          {steps.length ? <Section title="Production steps" count={steps.length}><div className={s.steps}>{steps.map((f) => <div key={f.key}><StateLine state={cov[f.key] ?? 'unknown'} name={f.label.replace(/^step:/, '')}>{stepWords(detail[f.key])}</StateLine></div>)}</div></Section> : null}
        </div>
        <div>
          {others.length ? <Section title="The rest of the set" count={others.length}><LinksRow links={others.map((x) => ({ entry: { kind: 'achievement', key: x.id, name: x.name, ...(typeof x.image === 'string' ? { image: ctx.media(x.image, { w: 96 }) } : {}) }, desc: String(x.description ?? x.subtitle ?? '') }))} onOpen={ctx.open} /></Section> : null}
          {room?.facts?.length ? <Section title="In numbers"><dl className={d.props}>{room.facts.map((f) => { const w = factWord(f.label); return w ? <div key={f.label}><dt>{w}</dt><dd>{f.value === undefined ? 'Not stated' : String(f.value)}</dd></div> : null; })}</dl></Section> : null}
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
