/**
 * The Economy room of a game that keeps its records in catalogs: where money comes from and where it goes, as the design
 * of each currency states it (the ledgers its step "Balance" wrote). The rows have the shape of the economy an agent
 * writes (`economyRows`), so the ledger and its pages read both. Nothing here is computed: no written ledger, no flows.
 */
import type { FloorL0Area, FloorL1, Row } from '@/lib/floor/types';
import { compact, trunc } from '../derive';
import { perRead, type FloorGame } from '../game';
import { catalogEntities, gameCatalogs, obj } from '../l2/catalog';
import { list, num, prose, recordCtx, text } from '../l2/rules/record';
import { flowName } from '../l2/rules/trade';

const CATALOG = 'currencies', STEP = 'Balance';
export const NO_MONEY = 'Nobody has written yet where money comes from and where it goes';

const gold = (n: number): string => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })} gold`;
const STATED = 'The design states it. Nothing measures it in the running game.';

/** One currency with the flows its design names; nothing when it names none. */
function rowsOf(game: FloorGame, id: string): Row[] {
  const ctx = recordCtx(game, CATALOG, id);
  const b = obj(ctx?.step(STEP)?.balance);
  if (!ctx || !b) return [];
  const name = ctx.entity.name, source = `The design of ${name}, step "${STEP}"`, used = new Set<string>();
  const side = (ecoKind: 'source' | 'sink', ledger: unknown): Row[] => list(ledger).flatMap((l, i) => {
    const line = text(l.line), perHour = num(l.goldPerHour), share = num(l.sharePct);
    if (!line || perHour === undefined) return [];
    let key = `${id}:${ecoKind}:${line.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    if (used.has(key)) key = `${key}-${i + 1}`;
    used.add(key);
    return [compact({
      id: key, name: flowName(line), subtitle: `${ecoKind} \u00B7 ${name.toLowerCase()}`, ecoKind, state: 'unknown', stateNote: STATED,
      value: `${gold(perHour)} an hour${share === undefined ? '' : `, ${share}% of all it ${ecoKind === 'source' ? 'earns' : 'spends'}`}`, valueSource: source,
      mode: name, ...(ecoKind === 'source' ? { into: id } : { from: id }), quote: trunc(prose(ctx, l.intent), 600), source, coverage: {},
    }) as Row];
  });
  const flows = [...side('source', b.faucetLedger), ...side('sink', b.sinkLedger)];
  if (!flows.length) return [];
  const [earned, spent] = [num(b.faucetGoldPerHour), num(b.sinkGoldPerHour)];
  return [compact({
    id, name, subtitle: 'currency', ecoKind: 'currency', state: 'unknown', stateNote: STATED,
    value: earned === undefined || spent === undefined ? undefined : `${gold(earned)} earned and ${gold(spent)} spent in an hour`, valueSource: source, source, coverage: {},
  }) as Row, ...flows];
}

/** Every currency with written flows, each followed by them. */
export const moneyRows = (game: FloorGame): Row[] => perRead(game, 'money-rows', () =>
  (gameCatalogs(game).has(CATALOG) ? catalogEntities(CATALOG).flatMap((e) => rowsOf(game, e.id)) : []));

/** The flows among those rows. */
export const flowRows = (rows: readonly Row[]): Row[] => rows.filter((r) => r.ecoKind === 'source' || r.ecoKind === 'sink');

/** The room, or null when nothing at all is written for it. */
export function economyFlowsCollection(game: FloorGame, area: FloorL0Area | undefined, curves: number | undefined): FloorL1 | null {
  const rows = moneyRows(game), flows = flowRows(rows);
  if (!rows.length && !curves) return null;
  const from = 'the design of each currency';
  return {
    gameId: game.id, node: 'economy', title: area?.label ?? 'Economy / progression', real: true, kindHint: 'info',
    source: 'The money flows in the design of each currency, and the progression curves in the design catalog.',
    rows, facets: [],
    facts: [
      ...(flows.length ? [
        { label: 'money flows', value: flows.length, source: from },
        { label: 'sources', value: flows.filter((r) => r.ecoKind === 'source').length, source: from },
        { label: 'sinks', value: flows.filter((r) => r.ecoKind === 'sink').length, source: from },
      ] : []),
      ...(curves ? [{ label: 'progression curves (catalog)', value: curves, source: 'the design catalog' }] : []),
    ],
    note: flows.length ? 'This is what the design states, not measured play. Nothing records how far each one is built.' : `${NO_MONEY}.`,
  };
}
