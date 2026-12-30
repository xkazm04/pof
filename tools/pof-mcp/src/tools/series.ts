import { gameIdArg, obj, optStr, qs, readOnly, reqStr, STR, type ToolDef } from './shared.js';

export const SERIES_WRITE_OPS = ['setSeries', 'setCanon', 'proposeCanon', 'removeCanon', 'carry', 'setSeriesRules'] as const;
const CARRY_STATES = ['kept', 'changed', 'left out', 'against', 'not said', 'not expected'] as const;
const SERIES_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;

export function seriesIdArg(args: Record<string, unknown>, key: 'series' | 'seriesId'): string {
  const id = reqStr(args, key);
  if (!SERIES_ID.test(id)) throw new Error('"' + key + '" must be a lowercase series id using letters, digits and dashes');
  return id;
}

interface SeriesList {
  series: { id: string; parts: { game: string }[] }[];
}

export const SERIES_READ_TOOL: ToolDef = {
  name: 'poof_series_get',
  annotations: readOnly('Poof series: read'),
  description: 'List series, read one series with its parts and carry counts, read a page of canon filtered by part or stand state, or read pending drift in carried-over records. With game, discover its series and read the canon for that part.',
  inputSchema: obj({
    series: STR, game: STR, part: STR,
    state: { type: 'string', enum: [...CARRY_STATES] },
    offset: { type: 'integer', minimum: 0, description: 'Use 0 for the first page of canon across the series, then pass nextOffset.' },
    drift: { type: 'boolean', description: 'Read pending record drift for the series.' },
  }),
  example: { args: {}, note: 'List the series known to Poof.' },
  handler: async (args, pof) => {
    const game = args.game === undefined ? undefined : gameIdArg(args, 'game');
    const part = optStr(args, 'part');
    if (part !== undefined) gameIdArg({ game: part }, 'game');
    const state = optStr(args, 'state');
    if (state !== undefined && !CARRY_STATES.some((item) => item === state)) throw new Error('Unknown carry state: ' + state);
    const offset = typeof args.offset === 'number' ? args.offset : undefined;
    let id = args.series === undefined ? undefined : seriesIdArg(args, 'series');
    if (!id && game) {
      const listing = await pof.get('/api/series') as SeriesList;
      const match = listing.series.find((item) => item.parts.some((p) => p.game === game));
      if (!match) throw new Error('"' + game + '" is in no series');
      id = seriesIdArg({ series: match.id }, 'series');
    }
    const canon = game !== undefined || part !== undefined || state !== undefined || offset !== undefined;
    if (!id) {
      if (canon || args.drift === true) throw new Error('Give series or game to read canon or drift');
      return pof.get('/api/series');
    }
    const path = '/api/series/' + id;
    if (args.drift === true) return pof.get(path + '/drift');
    if (canon) return pof.get(path + '/canon' + qs({ part: part ?? game, state, offset }));
    return pof.get(path);
  },
};

export const SERIES_GUIDE = `# Series and what carries over

A series joins registered games in story order. Read with poof_series_get. Start with { series } for its parts and counts, { series, offset: 0 } for the whole canon in pages, or { game, state: "not said" } for work still open in your part. Follow nextOffset to finish the canon. A side story receives canon and contributes only what was agreed. An alternate telling has no expected stands.

## A first canon from a finished game

Read the finished game's lore, decisions and quests. Draft one verifiable sentence per entry: { id, kind, says, about, since, until?, weight, from: { game, node }, quote }. List the names it concerns in about, the starting game in since, and the final game in until if it ends. An event with player choices may include outcomes and stands. Record which outcome later parts take, or use stands: "all" if they must honour every one.

Use poof_status_write with { op: "proposeCanon", seriesId, entries } to ask the owner to confirm a draft. Use { op: "setCanon", seriesId, entries } for agreed entries. The owner reviews proposals on the series page. A conflict over fixed canon belongs in the owner's Hall.

## Starting a new part

Read each "not said" entry and give it a stand when you have checked the part. Use { op: "carry", seriesId, stands } with { entry, game, state, node?, why?, says?, outcomes?, gives? }. Say "kept" only for what you actually saw in this part and name the node that proves it. Explain every change or omission. In a side story, set gives: true only when the change or omission should carry forward. For stands: "all", give how this part honours each outcome. Read any inherited rules. Record an agreed departure with { op: "departRule", gameId, rule, reason }.

## Reusing records

Use { op: "takeOver", gameId, from: { game, collection, ids }, collection?, as?, why? }. Give all: true in place of ids to take a whole collection. Poof resets the work to todo and keeps the source address. Inspect omitted links and prove the work in this part.

Read pending changes with poof_series_get { series, drift: true }. Resolve a field with { op: "settleDrift", gameId, collection, id, field, sourceAt, action }. Use action "take" to take the source value or "keep" with why to keep your own. Use sourceAt from that read and reread after a conflict.
`;
