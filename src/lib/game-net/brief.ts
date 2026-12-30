import { affects } from '@/lib/game-net/affects';
import { mentions, nodeId, order, sentences, words, type GameNet, type NetNode } from '@/lib/game-net/net';
import type { Stale } from '@/lib/game-net/stale';
import type Database from 'better-sqlite3';
import { seriesRuleBreaks } from '@/lib/game-status/rules';
import { carryOf } from '@/lib/series/carry';
import { listCanon, listStands, seriesForGame } from '@/lib/series/seriesDb';

export interface BriefPart { part: string; items: string[]; ask: string }
export interface BriefLeft { part: string; count: number; ask: string }

export function canonBrief(db: Database.Database, gameId: string, selected: readonly NetNode[]): BriefPart | undefined {
  const series = seriesForGame(db, gameId);
  const index = series?.parts.findIndex(({ game }) => game === gameId) ?? -1;
  if (!series || index < 0 || series.parts[index].place === 'other' || !selected.length) return undefined;
  const key = (name: string) => name.trim().normalize('NFC').toLowerCase();
  const names = new Set(selected.flatMap((node) => [key(node.id), key(node.name)]));
  const nodes = new Set(selected.map(({ id }) => id));
  const stands = listStands(db, series.id);
  const linked = new Set(stands.filter((stand) => stand.game === gameId && stand.node && nodes.has(nodeId(stand.node)))
    .map(({ entry }) => entry));
  const canon = listCanon(db, series.id).filter((entry) => linked.has(entry.id) || entry.about.some((name) =>
    names.has(key(name)) || names.has(key(nodeId(name)))));
  if (!canon.length) return undefined;
  const relevantIds = new Set(canon.map(({ id }) => id));
  const changing = new Map<string, Set<string>>();
  for (const stand of stands) {
    if (stand.state !== 'changed' || !relevantIds.has(stand.entry)) continue;
    const entries = changing.get(stand.game) ?? new Set<string>();
    entries.add(stand.entry);
    changing.set(stand.game, entries);
  }
  const broken = new Map<string, Map<string, string>>();
  const held = carryOf(series, canon, stands, {
    // Missing proof affects a kept stand only. This brief needs the inherited wording.
    nodeThere: () => true,
    broken: (game, entry) => {
      if (!changing.get(game)?.has(entry)) return undefined;
      if (!broken.has(game)) broken.set(game, seriesRuleBreaks(db, game));
      return broken.get(game)?.get(entry);
    },
  })[index];
  const wording = new Map(held.entries.map(({ entry, says }) => [entry, says]));
  const items = ['fixed', 'open'].flatMap((weight) => canon.filter((entry) => entry.weight === weight && wording.has(entry.id))
    .map((entry) => {
      const outcomes = entry.outcomes?.filter(({ id }) => entry.stands === 'all' || entry.stands === id) ?? [];
      return [`[${entry.weight}] ${wording.get(entry.id)}`, ...outcomes.map(({ says }) => says)].join(' ');
    }));
  return { part: 'Series canon', items, ask: `/api/series/${encodeURIComponent(series.id)}/canon?part=${encodeURIComponent(gameId)}` };
}

/** Free text can include paths pasted by a reporter. Only relative references are carried into a brief. */
export function briefText(text: string): string {
  const absolute = /[\\/]\.\.(?=[\\/]|$)|file:\/\/|\b[A-Za-z]:[\\/]|(?<![\p{L}\p{N}_.\/\\-])(?:\\|\/|~[\\/]|\.\.[\\/])/iu;
  return sentences(text).map((sentence) => absolute.test(sentence) ? '[Path omitted.]' : sentence.trim()).join(' ');
}

export const settled = (node: NetNode) => ['confirmed', 'locked', 'evidenced', 'na'].includes(node.state ?? '');
export function matchBrief(net: GameNet, task: string, about: readonly string[]) {
  const explicit = new Set(about.map(nodeId));
  const named = about.length ? net.nodes.filter((n) => explicit.has(n.id)) : mentions(net.nodes, true)(task);
  if (named.length || about.length) return { matched: 'named' as const, nodes: named, unknown: [...explicit].filter((id) => !named.some((n) => n.id === id)) };
  const query = new Set(words(task).filter((word) => word.length >= 3 && !['the', 'and', 'for', 'with', 'this', 'what'].includes(word)));
  const scored = net.nodes.map((node) => ({ node, score: [...new Set(words(node.name + ' ' + node.text))].filter((word) => query.has(word)).length }));
  const best = Math.max(0, ...scored.map((r) => r.score));
  return { matched: best ? 'words' as const : 'none' as const, nodes: best ? scored.filter((r) => r.score === best).map((r) => r.node) : [], unknown: [] };
}

export function briefParts(net: GameNet, selected: NetNode[], stale: Stale[], base: string) {
  const ids = new Set(selected.map((node) => node.id));
  const nodes = new Map(net.nodes.map((node) => [node.id, node]));
  const outgoing = net.edges.filter((edge) => ids.has(edge.from));
  const of = selected.map((node) => 'of=' + encodeURIComponent(node.id)).join('&');
  const ask = base + '/net/affects?' + of;
  const dependencies = new Set(outgoing.map((edge) => edge.to));
  const ruleIds = new Set(outgoing.filter((edge) => edge.how === 'governed-by').map((edge) => edge.to));
  for (const edge of net.edges) if (ruleIds.has(edge.from) && edge.how === 'decided-by') dependencies.add(edge.to);
  const dimensions = new Set([...dependencies, ...ids].filter((id) => id.startsWith('decision:')));
  const impacted = affects(net, [...ids], { most: net.nodes.length }).affected;
  const describe = (id: string) => {
    const n = nodes.get(id);
    return n ? label(n) : id;
  };
  return {
    decisions: { part: 'Settled decisions', items: [...dimensions].sort(order).flatMap((id) => {
      const n = nodes.get(id);
      return n && settled(n) ? [label(n)] : [];
    }), ask: base + '/status' },
    incoming: { part: 'What stands on them', items: impacted.map((r) => describe(r.node) + ' — ' + r.way[0].why + (r.sure ? '' : ' (name hint)')), ask },
    outgoing: { part: 'What they stand on', items: outgoing.map((r) => describe(r.to) + ' — ' + r.why + (r.how === 'speaks-of' ? ' (name hint)' : '')), ask: base + '/net/node?' + selected.map((node) => 'id=' + encodeURIComponent(node.id)).join('&') },
    stale: { part: 'What may be out of date', items: stale.filter((r) => ids.has(r.node)).map((r) => describe(r.node) + ' — ' + r.because.map((cause) => describe(cause.node) + ' changed: ' + cause.why).join('. ')), ask: base + '/net/stale' },
    problems: { part: 'Open problems', items: net.edges.filter((r) => r.how === 'decided-by' && dimensions.has(r.to) && nodes.get(r.from)?.state === 'open' && r.from.startsWith('problem:')).map((r) => describe(r.from)), ask: base + '/status' },
    lore: { part: 'Lore', items: [...new Set(outgoing.filter((r) => r.how === 'told-in' && r.to.startsWith('lore:')).map((r) => describe(r.to)))], ask: base + '/floor/lore' },
  };
}

export function label(node: NetNode) {
  return node.name + ' (' + node.id + ')' + (node.state ? ' — ' + (['record', 'quest', 'achievement', 'asset'].includes(node.kind) ? 'reported ' : '') + node.state : node.kind === 'record' && node.text ? ' — reported' : '') +
    (node.unreadable ? '. Could not be read.' : '') + (node.text ? '. ' + node.text : '');
}

export function renderBrief(parts: BriefPart[], tokens: number) {
  const budget = tokens * 4;
  const prepared = parts.filter((p) => p.items.length).map((p) => ({ ...p, items: p.items.map(briefText) }));
  const left: BriefLeft[] = [];
  let text = '';
  const remainder = (p: BriefPart, count: number, compact: boolean) => count
    ? '\n- ' + count + ' more. ' + (compact ? 'Call in left under ' + p.part + '.' : 'GET ' + p.ask)
    : '';
  const reserveFor = (p: BriefPart, compact: boolean) => '\n\n## ' + p.part + remainder(p, p.items.length, compact);
  const compact = prepared.map((p) => reserveFor(p, false)).join('').length > budget;
  const suffix = prepared.map((p) => reserveFor(p, compact));
  for (const [index, section] of prepared.entries()) {
    const heading = '\n\n## ' + section.part;
    const reserve = suffix.slice(index + 1).join('').length;
    let used = 0, body = '';
    for (const item of section.items) {
      const remaining = section.items.length - used - 1;
      const available = budget - text.length - heading.length - body.length - reserve;
      const line = '\n- ' + item;
      if (line.length + remainder(section, remaining, compact).length > available) {
        const cap = available - remainder(section, remaining + 1, compact).length - 3;
        let short = '';
        for (const chunk of sentences(item)) {
          const next = short ? short + ' ' + chunk : chunk;
          if (next.length > cap) break;
          short = next;
        }
        if (short) body += '\n- ' + short;
        break;
      }
      body += line;
      used++;
    }
    const count = section.items.length - used;
    if (count) left.push({ part: section.part, count, ask: section.ask });
    text += heading + body + remainder(section, count, compact);
  }
  text = text.trim();
  return { text, tokens: Math.ceil(text.length / 4), left };
}
