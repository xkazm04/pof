'use client';

import { useMemo } from 'react';
import { RULE_KIND, RULES_ROOM } from '@/lib/game-status/ruleRoom';
import type { RuleFinding, RuleResult } from '@/lib/game-status/ruleCheck';
import type { FloorSource } from '@/components/floor/data/floorSource';
import { held } from '@/components/floor/shell/held';
import { useDirectory } from '@/components/floor/l2/directory';
import { useRules, type OpenRulePlace } from './RecordRules';
import s from './Rules.module.css';

const labels = { broken: 'Broken', unknown: 'Not known', holds: 'Holds' };
const order = { broken: 0, unknown: 1, holds: 2 };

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

  function findings(result: RuleResult, state: 'broken' | 'unknown', collection?: string) {
    if (!result[state].length) return null;
    return (
      <section>
        <h2>{labels[state]}</h2>
        <ul>{result[state].map((f: RuleFinding, index) => {
          const key = collection && f.id ? `${collection}.${f.id}` : undefined;
          const room = key ? rooms.get(key) : undefined;
          return <li key={index}>
            {room && key ? <button onClick={() => onOpen(room, 'pipeline', key)}>{f.name ?? f.id}</button> : f.name}
            {f.group && <strong>{f.group}</strong>}
            <p>{f.what}</p>
          </li>;
        })}</ul>
      </section>
    );
  }

  return (
    <section className={s.room} aria-label="Design rules">
      <nav aria-label="Design rules navigation">
        <button onClick={onBack}>{ruleId ? 'Back' : 'Floor Plan'}</button>
      </nav>
      <div aria-live="polite">
        <h1>{selected?.rule.title ?? 'Design rules'}</h1>
        {!read ? <p>Reading design rules…</p> : 'error' in read ? (
          <p>Design rules could not be read. {read.error} <button onClick={retry}>Try again</button></p>
        ) : !list.length ? <p>No design rules have been written yet.</p> : selected ? (
          <>
            <p>{labels[selected.result.state]} · {selected.result.checked} records checked</p>
            {!selected.rule.unreadable && selected.rule.why && <p>{selected.rule.why}</p>}
            <p>Written by {selected.rule.by}</p>
            {findings(selected.result, 'broken', selected.rule.unreadable ? undefined : selected.rule.collection)}
            {findings(selected.result, 'unknown', selected.rule.unreadable ? undefined : selected.rule.collection)}
          </>
        ) : (
          <ul>{list.map(({ rule, result }) => (
            <li key={rule.id}><button onClick={() => onOpen(RULES_ROOM, RULE_KIND, rule.id)}>{rule.title}</button> <span>{labels[result.state]}</span></li>
          ))}</ul>
        )}
      </div>
    </section>
  );
}
