export const RULES_ROOM = 'design-rules';
export const RULE_KIND = 'rule';

export function rulesUrl(gameId: string, query: Record<string, string> = {}) {
  const search = new URLSearchParams(query).toString();
  return `/api/games/${encodeURIComponent(gameId)}/rules${search ? `?${search}` : ''}`;
}
