'use client';

import { useMemo } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { RULE_KIND, RULES_ROOM, rulesUrl } from '@/lib/game-status/ruleRoom';
import type { rulesRead } from '@/lib/game-status/rules';
import type { FloorSource } from '@/components/floor/data/floorSource';
import { useFloorRead } from '@/components/floor/shared/useFloorRead';
import { RuleState } from './RuleState';
import s from '@/components/floor/shared/Page.module.css';

export type OpenRulePlace = (room: string, kind: string, key: string) => void;
type RulesRead = NonNullable<ReturnType<typeof rulesRead>>;
const peek = () => undefined;

export function useRules(source: FloorSource, gameId: string, query: string) {
  const load = useMemo(() => (_source: FloorSource, game: string) =>
    tryApiFetch<RulesRead>(rulesUrl(game, Object.fromEntries(new URLSearchParams(query))), { cache: 'no-store' }), [query]);
  return useFloorRead(source, gameId, load, peek);
}

export function RecordRules({ source, gameId, collection, id, onOpen }: {
  source: FloorSource; gameId: string; collection: string; id: string; onOpen: OpenRulePlace;
}) {
  const query = new URLSearchParams({ collection, record: id }).toString();
  return <RecordRuleRead key={query} source={source} gameId={gameId} query={query} onOpen={onOpen} />;
}

function RecordRuleRead({ source, gameId, query, onOpen }: {
  source: FloorSource; gameId: string; query: string; onOpen: OpenRulePlace;
}) {
  const { read, retry } = useRules(source, gameId, query);
  const broken = read && 'data' in read ? read.data.rules.filter((_, i) => read.data.results[i].broken.length) : [];
  return (
    <section className={s.record} data-broken={broken.length ? '' : undefined} aria-label="Design rules for this record" aria-live="polite">
      {!read ? <p>Checking design rules…</p> : 'error' in read ? (
        <p>Design rules could not be read. <button type="button" className={s.again} onClick={retry}>Try again</button></p>
      ) : broken.length ? (
        <><h2><RuleState state="broken" />{broken.length === 1 ? 'Breaks a design rule' : `Breaks ${broken.length} design rules`}</h2><ul>{broken.map((rule) => (
          <li key={rule.id}><button type="button" className={s.again} onClick={() => onOpen(RULES_ROOM, RULE_KIND, rule.id)}>
            {rule.title}{'series' in rule && (rule.departure ? ' (series rule, departure recorded)' : ' (series rule)')}
          </button></li>
        ))}</ul></>
      ) : <p>No design rules are known to be broken by this record.</p>}
    </section>
  );
}
