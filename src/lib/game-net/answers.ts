import { affects } from '@/lib/game-net/affects';
import { briefParts, canonBrief, label, matchBrief, renderBrief, settled, type BriefPart } from '@/lib/game-net/brief';
import type Database from 'better-sqlite3';
import type { NetRead } from '@/lib/game-net/read';
import { stale } from '@/lib/game-net/stale';

export function impact(reads: NetRead[], ids: string[]) {
  const rows = new Map<string, { node: string; steps: number; sure: boolean }>();
  const names = new Map<string, string>();
  for (const { net } of reads) {
    for (const n of net.nodes) names.set(n.id, n.name);
    for (const row of affects(net, ids, { most: net.nodes.length }).affected) {
      const old = rows.get(row.node);
      if (!old || row.steps < old.steps || (row.steps === old.steps && row.sure && !old.sure)) rows.set(row.node, row);
    }
  }
  const found = [...rows.values()].sort((a, b) => a.steps - b.steps);
  return { count: found.length, sure: found.filter((r) => r.sure).length, first: found.slice(0, 8).map((r) => ({ id: r.node, name: names.get(r.node)! })) };
}

export function brokenFor(read: NetRead, selected: ReadonlySet<string>) {
  const findings = new Map(read.rules.map((rule) => [rule.id, rule]));
  return read.results.flatMap((result) => {
    const rule = findings.get(result.rule);
    if (!rule || rule.unreadable || !result.broken.length) return [];
    const chosen = (id?: string) => id !== undefined && selected.has('record:' + rule.collection + '/' + id);
    const broken = selected.has('rule:' + rule.id) ? result.broken
      : result.broken.filter((finding) => chosen(finding.id) || finding.records?.some((r) => chosen(r.id)));
    return broken.length ? [{ rule: rule.id, title: rule.title, broken }] : [];
  });
}

export function taskBrief(gameId: string, read: NetRead, looked: Record<string, string>, task: string, about: string[], budget: number, db?: Database.Database) {
  const base = '/api/games/' + encodeURIComponent(gameId);
  const { net, rules, snapshot } = read;
  const match = matchBrief(net, task, about);
  const selected = new Set(match.nodes.map((n) => n.id));
  const parts: BriefPart[] = [];
  if (match.matched === 'none') {
    parts.push({ part: 'Game', items: [
      snapshot?.meta.pitch ?? 'No pitch recorded.',
      snapshot?.meta.phase ? 'Phase: ' + snapshot.meta.phase : 'No phase recorded.',
    ], ask: base + '/status' });
    parts.push({ part: 'Settled decisions', items: net.nodes.filter((n) => n.kind === 'decision' && settled(n)).map(label), ask: base + '/status' });
    const next = snapshot?.dominant?.dimension;
    parts.push({ part: 'What is next', items: [snapshot?.blockers[0]?.title ?? (next ? snapshot?.dimensions[next]?.question : undefined) ?? 'Nothing is recorded as next.'], ask: base + '/status' });
  } else {
    const details = briefParts(net, match.nodes, stale(net, looked).stale, base);
    const canon = db && canonBrief(db, gameId, match.nodes, read.aliases);
    const ruleIds = new Set(net.edges.filter((e) => selected.has(e.from) && e.how === 'governed-by').map((e) => e.to));
    for (const node of match.nodes) if (node.kind === 'rule') ruleIds.add(node.id);
    const broken = new Map(brokenFor(read, selected).map((r) => [r.rule, r.broken]));
    const brokenRules = new Set(read.results.filter((r) => r.state === 'broken').map((r) => r.rule));
    const departures = new Map(read.results.flatMap((result) =>
      result.departure && ruleIds.has('rule:' + result.rule) ? [[result.rule, result.departure] as const] : []));
    const relevant = rules.filter((r) => !r.unreadable).filter((r) => r.weight === 'must' && ruleIds.has('rule:' + r.id) && !departures.has(r.id))
      .sort((a, b) => Number(brokenRules.has(b.id)) - Number(brokenRules.has(a.id)));
    parts.push(
      { part: 'What it is about', items: match.nodes.map(label).concat(match.unknown.map((id) => 'Unknown node ' + id)), ask: details.outgoing.ask },
      { part: 'Required rules', items: relevant.map((r) => {
        const scope = 'series' in r ? `[Series rule from ${r.series}] ` : '';
        return scope + r.title + '. ' + JSON.stringify(r.must) + '. ' + (broken.get(r.id)?.map((f) => f.what).join('. ') ?? r.why ?? '');
      }), ask: base + '/rules' },
      { part: 'Departed rules', items: rules.flatMap((rule) => {
        const departure = departures.get(rule.id);
        return departure ? [`${rule.title}. Departure recorded by ${departure.by}: ${departure.reason}`] : [];
      }), ask: base + '/rules?state=departed' },
      ...(canon ? [canon] : []),
      details.decisions, details.incoming, details.outgoing, details.stale, details.problems,
      { part: 'How to prove each part', items: match.nodes.flatMap((n) => {
        const entry = read.records.get(n.id);
        return entry?.collection.parts.map((p) => {
          const part = entry.record.parts?.[p.id];
          return n.name + ' — ' + p.label + '. ' + (p.about ? p.about + '. ' : '') +
            (part ? 'Reported ' + part.state + '. ' + (part.note ?? '') + ' ' : '') +
            'Name a readable proof file.' + (part?.proof ? ' Reported proof: ' + part.proof : '');
        }) ?? [];
      }), ask: base + '/records' }, details.lore,
    );
  }
  return { gameId, matched: match.matched, ...renderBrief(parts, budget) };
}
