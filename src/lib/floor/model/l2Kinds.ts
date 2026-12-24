/** The kinds of record page, apart from their schemas (`./l2`): every page of Poof reads addresses, and an address needs only the names. */
export const L2_KINDS = ['questmap', 'character', 'zone', 'weapon', 'ability', 'spell', 'economy', 'achievement', 'graphics',
  'asset', 'audio', 'enemy', 'encounter', 'graph', 'item', 'table', 'pipeline', 'quest', 'beat', 'dimension'] as const;
export type L2Kind = (typeof L2_KINDS)[number];
