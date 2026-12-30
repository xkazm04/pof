/** Server-only. The graph and its supporting facts share one dependency-tracked read. */
import { floorGame, perRead, type FloorGame } from '@/lib/floor/read/game';
import { createKeepNamed } from '@/lib/floor/read/keep';
import { ownAt, linkTarget, rowAt } from '@/lib/floor/read/linkTargets';
import { ownKey, ownRecords, ownRooms } from '@/lib/floor/read/ownRecords';
import { assetFiles, ASSET_ROOM } from '@/lib/floor/read/assetFiles';
import { storedLore } from '@/lib/floor/read/sources';
import { buildStory } from '@/lib/floor/read/story';
import { floorHref, type FloorAt } from '@/lib/floor/url';
import { LORE_ENTRIES, LORE_ROOM } from '@/lib/floor/loreEntry';
import { eachLoreLink, LORE_SECTIONS } from '@/lib/game-status/loreChecks';
import { leaves } from '@/lib/game-status/recordSearch';
import { checkListedRules, listRules } from '@/lib/game-status/rules';
import { ruleSelector } from '@/lib/game-status/ruleCheck';
import { fileCandidates } from '@/lib/floor/read/proofFile';
import { wireDimension } from '@/lib/game-status/proof';
import type { DecisionRow, ProblemRow } from '@/lib/game-status/statusDb';
import type { FloorGameOpts } from '@/lib/floor/read/game';
import { buildNet, sentences, type EdgeHow, type NetEdge, type NetNode, type NodeKind } from '@/lib/game-net/net';

const nodeText = (...parts: (string | null | undefined)[]) => sentences(parts.filter(Boolean).join(' ')).slice(0, 2).join(' ').trim();
const page = (room: string, kind: string, key: string): FloorAt => ({ layer: 'item', room, kind, key });
const asText = (value: unknown) => typeof value === 'string' ? value : undefined;

function* recordProse(data: unknown) {
  for (const [, words, isText] of leaves('data', data)) if (isText) yield words;
}

export function readNet(game: FloorGame) {
  return perRead(game, 'game-net', () => {
    const nodes: NetNode[] = [], edges: NetEdge[] = [];
    const doors = new Map<string, string>();
    const targets = new Map<string, string>();
    const add = (kind: NodeKind, key: string, name: string, text: string, extra: Partial<NetNode> = {}, at?: FloorAt) => {
      const id = kind + ':' + key;
      nodes.push({ ...extra, id, kind, name, text });
      if (at) doors.set(id, floorHref({ gameId: game.id, at }));
      return id;
    };
    const edge = (from: string, to: string, how: EdgeHow, why: string) => edges.push({ from, to, how, why });
    const collections = ownRooms(game).map(({ collection, room }) => ({
      ...collection, room, records: ownRecords(game, collection.id),
    }));
    const byCollection = new Map(collections.map((c) => [c.id, c]));
    const records = new Map(collections.flatMap((c) => c.records.map((r) => ['record:' + c.id + '/' + r.id, { record: r, collection: c }] as const)));
    const byPage = new Map<string, string>();
    const prose = new Map<string, Iterable<string>>();
    for (const [id, { record: r, collection: c }] of records) {
      const key = ownKey(c.id, r.id);
      add('record', c.id + '/' + r.id, r.name, nodeText(r.summary, ...Object.values(r.parts ?? {}).map((p) => p.note)), { at: r.updatedAt, state: r.state, unreadable: r.unreadable }, page(c.room, 'pipeline', key));
      if (r.data) prose.set(id, recordProse(r.data));
      targets.set(ownAt(c.id, r.id), id);
      byPage.set(key, id);
    }
    const assetsByPath = new Map<string, string[]>();
    const assetsById = new Map<string, string>();
    for (const asset of assetFiles(game)) {
      const { row } = asset;
      const id = 'asset:' + row.id;
      if (!assetsById.has(row.id)) {
        add('asset', row.id, row.name, nodeText(row.category), { state: row.stage ?? undefined, at: row.file_at ?? undefined }, page(ASSET_ROOM, 'pipeline', ownKey(ASSET_ROOM, asset.id)));
        assetsById.set(row.id, id);
      }
      const path = asset.path.replaceAll('\\', '/');
      if (!assetsByPath.has(path)) assetsByPath.set(path, []);
      assetsByPath.get(path)!.push(id);
      targets.set(rowAt(ASSET_ROOM, asset.id), id);
    }

    const snapshot = game.snapshot;
    const decisions = game.db.prepare('SELECT * FROM gs_decisions WHERE game_id = ? ORDER BY updated_at, dimension').all(game.id) as DecisionRow[];
    const decisionRows = new Map(decisions.map((r) => [wireDimension(r.dimension), r]));
    for (const [key, decision] of Object.entries(snapshot?.dimensions ?? {})) {
      add('decision', key, decision.label, nodeText(decision.answer ?? decision.proposal, decision.reason ?? decision.question),
        { at: decisionRows.get(key)?.updated_at, state: decision.state }, page(decision.area, 'dimension', key));
    }
    for (const r of game.db.prepare('SELECT * FROM gs_problems WHERE game_id = ? ORDER BY id').all(game.id) as ProblemRow[]) {
      const id = add('problem', r.id, r.title, nodeText(r.detail, r.cause), { at: r.fixed_at ?? r.opened_at, state: r.status }, { layer: 'hall', item: { kind: 'operation', id: game.id + ':problem:' + r.id } });
      edge(id, 'decision:' + wireDimension(r.dimension), 'decided-by', 'Problem in this decision’s dimension');
    }

    const rules = listRules(game.db, game.id);
    const results = checkListedRules(rules, { collections });
    const ruleStates = new Map(results.map((r) => [r.rule, r.state]));
    for (const rule of rules) {
      const departure = 'departure' in rule ? rule.departure : undefined;
      const id = add('rule', rule.id, rule.title, departure?.reason ?? (rule.unreadable ? '' : nodeText(rule.why)),
        { at: rule.updatedAt, state: ruleStates.get(rule.id) ?? 'unknown', unreadable: rule.unreadable }, page('design-rules', 'rule', rule.id));
      if (rule.unreadable) continue;
      if (rule.from && !('series' in rule)) edge(id, 'decision:' + wireDimension(rule.from), 'decided-by', 'Rule derived from this decision');
      const selected = ruleSelector(rule.where);
      for (const r of byCollection.get(rule.collection)?.records ?? []) {
        if (!r.unreadable && selected(r)) edge('record:' + rule.collection + '/' + r.id, id, 'governed-by',
          departure ? `Departed from ${rule.title}` : rule.title);
      }
    }

    const entryTimes = new Map((game.db.prepare('SELECT node, at FROM gs_net_times WHERE game_id = ?').all(game.id) as { node: string; at: string }[]).map((r) => [r.node, r.at]));
    const doc = storedLore(game);
    const loreAliases = new Map<string, Set<string>>();
    if (doc) {

      for (const section of LORE_SECTIONS) {
        const kind = Object.entries(LORE_ENTRIES).find(([, v]) => v.section === section)![0];
        for (const row of doc.lore[section]) {
          const name = 'name' in row ? row.name : 'label' in row ? row.label : row.title;
          const prose = 'facets' in row ? Object.values(row.facets).map((f) => f.excerpt ?? f.note) : [];
          const key = section + '/' + row.id;
          const id = add('lore', key, name, nodeText('excerpt' in row ? row.excerpt : undefined, 'note' in row ? row.note : undefined, ...prose),
            { at: entryTimes.get('lore:' + key) ?? doc.at, state: 'state' in row ? row.state : undefined }, page(LORE_ROOM, kind, row.id));
          for (const alias of new Set([row.id.toLowerCase(), name.toLowerCase()])) {
            if (!loreAliases.has(alias)) loreAliases.set(alias, new Set());
            loreAliases.get(alias)!.add(id);
          }
        }
      }
      eachLoreLink(doc.lore, (section, id, field, to, refs) => {
        for (const ref of refs) if (ref) edge('lore:' + section + '/' + id, 'lore:' + to + '/' + ref, 'told-in', 'Names it in ' + field);
      });
    }
    const told = (from: string, key: string, name: string) => {
      for (const id of new Set([...loreAliases.get(key.toLowerCase()) ?? [], ...loreAliases.get(name.toLowerCase()) ?? []])) {
        edge(from, id, 'told-in', 'Same id or name in the Codex');
      }
    };

    const production = snapshot?.production;
    const story = buildStory(game, true);
    const acts = new Map<string, string>();
    for (const act of [...production?.acts ?? [], ...story?.acts.filter((item) => !production?.acts.some((a) => a.id === item.id || a.label === item.title)) ?? []]) {
      const name = 'label' in act ? act.label : act.title;
      const id = add('act', act.id, name, nodeText('summary' in act ? act.summary : undefined), { at: entryTimes.get('act:' + act.id) }, page('acts', 'questmap', 'act:' + act.id));
      acts.set(act.id, id);
      acts.set(name, id);
      targets.set(rowAt('acts', 'act:' + act.id), id);
      told(id, act.id, name);
    }
    for (const character of production?.characters ?? []) {
      const id = add('character', character.id, character.name, nodeText(character.role), { at: entryTimes.get('character:' + character.id) }, page('characters', 'character', character.id));
      targets.set(rowAt('characters', character.id), id);
      for (const act of character.acts) edge(id, acts.get(act) ?? 'act:' + act, 'belongs-to', 'Appears in this act');
      told(id, character.id, character.name);
    }
    const quests = new Map<string, string>();
    const aliases = new Map<string, string>();
    for (const q of story?.quests ?? []) {
      if (q.kind !== 'quest') continue;
      const record = q.page?.kind === 'pipeline' ? byPage.get(q.page.key) : undefined;
      const id = record ?? add('quest', q.id, q.title, nodeText(q.summary), { state: q.state, at: q.id.startsWith('story:') ? story?.imported?.updatedAt : undefined },
        q.page ? page(q.page.room, q.page.kind, q.page.key) : page('story-map', 'quest', q.id));
      quests.set(q.id, id);
      aliases.set('quest:' + q.id, id);
      if (q.page?.kind === 'quest') aliases.set('quest:' + q.page.key, id);
      aliases.set('quest:' + q.id.replace(/^quest:/, ''), id);
      targets.set(rowAt('quests', q.id.startsWith('quest:') ? q.id : 'quest:' + q.id), id);
      const act = q.act ?? (record ? asText(records.get(record)?.record.data?.act) : undefined);
      if (act) edge(id, acts.get(act) ?? 'act:' + act, 'belongs-to', 'Quest takes place in this act');
      told(id, q.id.replace(/^quest:/, ''), q.title);
    }
    const namedTrigger = new Map<string, string | null>();
    const nameTrigger = (name: string, id: string) => {
      const current = namedTrigger.get(name);
      namedTrigger.set(name, current === undefined || current === id ? id : null);
    };
    for (const [id, { record }] of records) {
      nameTrigger(record.id, id);
      nameTrigger(record.name, id);
    }
    for (const q of story?.quests ?? []) {
      const id = quests.get(q.id);
      if (id) nameTrigger(q.title, id);
    }
    for (const item of production?.achievements?.items ?? []) {
      const id = add('achievement', item.id, item.name, nodeText(item.description), { at: entryTimes.get('achievement:' + item.id), state: item.stages.implemented }, page('achievements', 'achievement', item.id));
      targets.set(rowAt('achievements', item.id), id);
      if (item.trigger) {
        const record = 'record:' + item.trigger;
        const to = quests.get(item.trigger) ?? aliases.get('quest:' + item.trigger) ?? (records.has(record) ? record : namedTrigger.get(item.trigger));
        edge(id, to ?? 'trigger:' + item.trigger, 'belongs-to', 'Achievement names this trigger');
      }
    }
    for (const [id, { record: r }] of records) {
      if (r.unreadable) continue;
      for (const l of r.links ?? []) {
        const target = linkTarget(game, l);
        const to = target && targets.get(target.at);
        if (target && !to) {
          const key = l.collection + '/' + target.key;
          const fallback = 'record:' + key;
          if (!doors.has(fallback)) add('record', key, l.id, '', {}, page(l.collection, target.kind, target.key));
          edge(id, fallback, 'links', l.why ?? 'Links to this record');
        } else {
          edge(id, to ?? 'record:' + l.collection + '/' + l.id, 'links', l.why ?? 'Links to this record');
        }
      }
      const image = r.image;
      const refs = [...r.files?.map((f) => f.path) ?? [], ...(image && 'path' in image ? [image.path] : []),
        ...Object.values(r.parts ?? {}).flatMap((p) => p.proof ? fileCandidates(p.proof) : [])];
      for (const ref of refs) for (const asset of assetsByPath.get(ref.replaceAll('\\', '/')) ?? []) edge(id, asset, 'uses-file', 'Names this file');
      if (image && 'asset' in image) edge(id, 'asset:' + image.asset, 'uses-file', 'Uses this image');
    }
    return { title: game.def.title, net: buildNet(nodes, edges, prose), records, rules, results, doors, snapshot, aliases, decisionRows, assetsByPath };
  });
}
export type NetRead = ReturnType<typeof readNet>;

const keep = createKeepNamed<ReturnType<typeof loadNet>>(8);
function loadNet(gameId: string, opts?: FloorGameOpts) {
  const game = floorGame(gameId, { ...opts, net: true });
  return game.ok ? { ok: true as const, data: readNet(game.data) } : game;
}
export function gameNet(gameId: string, opts?: FloorGameOpts) {
  return opts ? loadNet(gameId, opts) : keep(gameId, () => loadNet(gameId));
}

export function lookedAt(game: Pick<FloorGame, 'db' | 'id'>) {
  const rows = game.db.prepare('SELECT node, at FROM gs_looked WHERE game_id = ?').all(game.id) as { node: string; at: string }[];
  return Object.fromEntries(rows.map((r) => [r.node, r.at]));
}
