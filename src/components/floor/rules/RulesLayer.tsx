'use client';

import { useMemo } from 'react';
import { RULE_KIND, RULES_ROOM } from '@/lib/game-status/ruleRoom';
import type { RuleFinding, RuleResult } from '@/lib/game-status/ruleCheck';
import type { FloorSource } from '@/components/floor/data/floorSource';
import { held } from '@/components/floor/shell/held';
import { useDirectory } from '@/components/floor/l2/directory';
import { Icon } from '@/components/floor/media/Icon';
import { useRules, type OpenRulePlace } from './RecordRules';
import { labels, RuleState } from './RuleState';
import s from './Rules.module.css';

const order = { broken: 0, unknown: 1, holds: 2 };
const STATES = ['broken', 'unknown', 'holds'] as const;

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
  const dir = useDirectory(source, gameId);
  const rooms = useMemo(() => new Map(dir?.entries.filter((e) => e.kind === 'pipeline').map((e) => [e.key, e.room])), [dir]);
  const data = read && 'data' in read ? read.data : undefined;
  const list = data?.rules.map((rule, i) => ({ rule, result: data.results[i] }))
    .sort((a, b) => order[a.result.state] - order[b.result.state]) ?? [];
  const selected = ruleId ? list[0] : undefined;

  const counts = { broken: 0, unknown: 0, holds: 0 };
  for (const { result } of list) counts[result.state] += 1;

  function findings(result: RuleResult, state: 'broken' | 'unknown', collection?: string) {
    if (!result[state].length) return null;
    return (
      <section className={s.found} data-s={state}>
        <h2>{state === 'broken' ? 'What breaks it' : 'What is not known'}<span>{result[state].length}</span></h2>
        <ul>{result[state].map((f: RuleFinding, index) => {
          const key = collection && f.id ? `${collection}.${f.id}` : undefined;
          const room = key ? rooms.get(key) : undefined;
          return <li key={index} data-door={room ? '' : undefined}>
            {room && key ? <button type="button" className={s.door} onClick={() => onOpen(room, 'pipeline', key)}>{f.name ?? f.id}</button> : <b>{f.name ?? f.group ?? 'The whole collection'}</b>}
            <p>{f.what}</p>
            {room ? <Icon name="open" size={15} /> : null}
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
            <dl className={s.sums}>{STATES.map((state) => (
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
            </div>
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
  const found = result[result.state], one = found[0];
  if (!one) return undefined;
  const who = one.name ?? one.group;
  return `${who ? `${who}: ` : ''}${one.what}${found.length > 1 ? ` · and ${found.length - 1} more` : ''}`;
}
