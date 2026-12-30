'use client';

import { useMemo, useState } from 'react';
import { RULE_KIND, RULES_ROOM } from '@/lib/game-status/ruleRoom';
import type { RuleFinding, RuleResult } from '@/lib/game-status/ruleCheck';
import type { FloorSource } from '@/components/floor/data/floorSource';
import { held } from '@/components/floor/shell/held';
import { useDirectory } from '@/components/floor/l2/directory';
import { Icon } from '@/components/floor/media/Icon';
import { useRules, type OpenRulePlace } from './RecordRules';
import { labels, RuleState } from './RuleState';
import s from '@/components/floor/shared/Page.module.css';

const order = { broken: 0, unknown: 1, holds: 2, departed: 3 };
/** So many records of one finding are named; a group can hold all of them. */
const SHOWN = 12;
const STATES = ['broken', 'unknown', 'holds', 'departed'] as const;

interface Props {
  source: FloorSource;
  gameId: string;
  ruleId?: string;
  onBack: () => void;
  onOpen: OpenRulePlace;
}

export const RulesLayer = held('Design rules', function RulesLayer(props: Props) {
  return <RuleRead key={props.ruleId ?? ''} {...props} />;
});

function RuleRead({ source, gameId, ruleId, onBack, onOpen }: Props) {
  const { read, retry } = useRules(source, gameId, ruleId ? new URLSearchParams({ rule: ruleId }).toString() : '');
  const [directoryAttempt, setDirectoryAttempt] = useState(0);
  const dir = useDirectory(source, gameId, directoryAttempt);
  const rooms = useMemo(() => new Map(dir?.entries.filter((e) => e.kind === 'pipeline').map((e) => [e.key, e.room])), [dir]);
  const data = read && 'data' in read ? read.data : undefined;
  const list = data?.rules.map((rule, i) => ({ rule, result: data.results[i] }))
    .sort((a, b) => order[a.result.state] - order[b.result.state]) ?? [];
  const selected = ruleId ? list[0] : undefined;
  const hasRecordLinks = selected && [...selected.result.broken, ...selected.result.unknown]
    .some((f) => f.id || f.records?.length);

  const counts = { broken: 0, unknown: 0, holds: 0, departed: 0 };
  for (const { result } of list) counts[result.state] += 1;

  function findings(result: RuleResult, state: 'broken' | 'unknown', collection?: string) {
    if (!result[state].length) return null;
    return (
      <section className={s.found} data-s={state}>
        <h2>{state === 'broken' ? 'What breaks it' : 'What is not known'}<span>{result[state].length}</span></h2>
        <ul>{result[state].map((f: RuleFinding, index) => {
          const listed = f.records ?? (f.id ? [{ id: f.id, name: f.name ?? f.id }] : []);
          const doors = listed.map(({ id, name }) => ({ id, name, key: `${collection}.${id}`, room: collection ? rooms.get(`${collection}.${id}`) : undefined }));
          const one = !f.group && doors.length === 1 && doors[0].room;
          return <li key={index} data-door={one ? '' : undefined}>
            <div>
              {f.group ? <b>{f.group}</b> : !doors.length && <b>The whole collection</b>}
              {doors.length > 0 && <p className={s.named}>{doors.slice(0, SHOWN).map(({ id, name, key, room }) => (
                room ? <button key={id} type="button" className={one ? s.door : s.again} onClick={() => onOpen(room, 'pipeline', key)}>{name}</button> : <b key={id}>{name}</b>
              ))}{doors.length > SHOWN && <span>and {doors.length - SHOWN} more</span>}</p>}
            </div>
            <p>{f.what}</p>
            {one ? <Icon name="open" size={15} /> : null}
          </li>;
        })}</ul>
      </section>
    );
  }

  return (
    <section className={s.room} aria-label="Design rules">
      <nav aria-label="Design rules navigation">
        <button type="button" className={s.back} onClick={onBack}><Icon name="back" size={15} />{ruleId ? 'Back' : 'Floor Plan'}</button>
      </nav>
      <div className={s.page} aria-live="polite">
        <header className={s.mast} data-one={ruleId ? '' : undefined}>
          <div>
            <p className={s.eye}><i aria-hidden="true" />{ruleId ? 'Design rule' : 'Checked over every record'}</p>
            <h1>{selected?.rule.title ?? 'Design rules'}</h1>
            {selected ? !selected.rule.unreadable && selected.rule.why && <p className={s.lead}>{selected.rule.why}</p>
              : <p className={s.lead}>What has to stay true in this game, however large it grows.</p>}
          </div>
          {!ruleId && list.length > 0 && (
            <dl className={s.sums}>{STATES.filter((state) => state !== 'departed' || counts.departed).map((state) => (
              <div key={state} data-s={state} data-none={counts[state] ? undefined : ''}><dt>{labels[state]}</dt><dd>{counts[state]}</dd></div>
            ))}</dl>
          )}
        </header>
        {!read ? <p className={s.say} role="status">Reading design rules…</p> : 'error' in read ? (
          <p className={s.say} role="alert">Design rules could not be read. {read.error} <button type="button" className={s.again} onClick={retry}>Try again</button></p>
        ) : !list.length ? (
          <div className={s.say}>
            <p><b>No design rules have been written yet.</b></p>
            <p>An agent writes them from what you decide: no character without a home, no chapter with more than three new enemies, no word the game never says. From then on Poof checks every record against them.</p>
          </div>
        ) : selected ? (
          <>
            <div className={s.facts}>
              <RuleState state={selected.result.state} />
              <span>{selected.result.checked === 1 ? '1 record checked' : `${selected.result.checked} records checked`}</span>
              <span>Written by {selected.rule.by}</span>
              {'series' in selected.rule && <span>Series rule from {selected.rule.series}</span>}
            </div>
            {'series' in selected.rule && selected.rule.departure && <p className={s.say}>
              Departure recorded by {selected.rule.departure.by}. {selected.rule.departure.reason}
            </p>}
            {hasRecordLinks && (!dir ? <p role="status">Reading the ways to these records…</p> : dir.failed && (
              <p className={s.say} role="alert">Record links could not be read. {dir.failed} <button type="button" className={s.again} onClick={() => setDirectoryAttempt((n) => n + 1)}>Retry record links</button></p>
            ))}
            {findings(selected.result, 'broken', selected.rule.unreadable ? undefined : selected.rule.collection)}
            {findings(selected.result, 'unknown', selected.rule.unreadable ? undefined : selected.rule.collection)}
            {selected.result.state === 'holds' && <p className={s.say}>Every record it speaks of keeps to it.</p>}
          </>
        ) : (
          <ul className={s.list}>{list.map(({ rule, result }) => (
            <li key={rule.id} data-door="">
              <RuleState state={result.state} />
              <div>
                <button type="button" className={s.door} onClick={() => onOpen(RULES_ROOM, RULE_KIND, rule.id)}>{rule.title}</button>
                {'series' in rule && <p>Series rule{rule.departure && ' · Departure recorded'}</p>}
                <p>{firstWords(result) ?? (rule.unreadable ? undefined : rule.why)}</p>
              </div>
              <Icon name="open" size={15} />
            </li>
          ))}</ul>
        )}
      </div>
    </section>
  );
}

/** The first thing that is wrong with a rule, and how many more there are. */
function firstWords(result: RuleResult): string | undefined {
  if (result.state === 'holds') return undefined;
  if (result.state === 'departed') return result.departure?.reason;
  const found = result[result.state], one = found[0];
  if (!one) return undefined;
  const who = one.name ?? one.group;
  return `${who ? `${who}: ` : ''}${one.what}${found.length > 1 ? ` · and ${found.length - 1} more` : ''}`;
}
