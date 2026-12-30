/** Server-only status operations and the impact attached to existing write answers. */
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { impact, brokenFor } from '@/lib/game-net/answers';
import { nodeId } from '@/lib/game-net/net';
import { gameNet, lookedAt } from '@/lib/game-net/read';
import { stale } from '@/lib/game-net/stale';
import { writeWork } from '@/lib/game-status/productionWrites';
import { achievementProof, fileReader, partProof } from '@/lib/game-status/proof';
import { appendHistory, byOf, refuse, run, type WriteOpts, type WriteResult } from '@/lib/game-status/writes';
import { RelPath } from '@pof-std/contracts';
import { fileCandidates } from '@/lib/floor/read/proofFile';
import type { RecordAddress } from '@/lib/series/takeOver';

const Node = z.string().trim().min(1).max(400);
const Note = z.string().trim().min(1).max(4000);
const Looked = z.strictObject({ nodes: z.array(Node).min(1).max(200), note: Note.optional(), by: Note.optional() });
const Report = z.strictObject({
  title: z.string().trim().min(1).max(120),
  made: z.array(z.strictObject({ node: Node.optional(), files: z.array(RelPath).max(80).optional(), says: Note })).min(1).max(50),
  task: Note.optional(), by: Note.optional(),
});

function requireNet(gameId: string, opts: Parameters<typeof gameNet>[1]) {
  const view = gameNet(gameId, opts);
  if (!view.ok) return refuse(view.error.error, view.error.status);
  return view.data;
}

export function markLooked(gameId: string, input: unknown, opts: WriteOpts & { owner?: boolean } = {}) {
  const parsed = Looked.safeParse(input);
  if (!parsed.success) return { ok: false as const, status: 400 as const, error: 'looked needs 1 to 200 nodes and optional note and by' };
  const nodes = [...new Set(parsed.data.nodes.map(nodeId))];
  return run(gameId, opts, (db, at) => {
    const { net, aliases } = requireNet(gameId, { db });
    const ids = [...new Set(nodes.map((id) => aliases.get(id) ?? id))];
    const known = new Set(net.nodes.map((n) => n.id));
    const unknown = ids.filter((id) => !known.has(id));
    if (unknown.length) refuse('Unknown node: ' + unknown.join(', '), 404);
    const by = opts.owner ? 'owner' : byOf(parsed.data.by);
    const save = db.prepare(`INSERT INTO gs_looked (game_id, node, at, by, note) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(game_id, node) DO UPDATE SET at = excluded.at, by = excluded.by, note = excluded.note WHERE excluded.at >= gs_looked.at`);
    for (const id of ids) save.run(gameId, id, at, by, parsed.data.note ?? null);
    const historyId = appendHistory(db, gameId, at, { who: by, kind: 'net-looked', what: 'Still true: ' + ids.join(', ') + (parsed.data.note ? '. ' + parsed.data.note : '') });
    return { value: { nodes: ids, at, historyId }, changed: true };
  });
}

export function report(gameId: string, input: unknown, opts: WriteOpts = {}) {
  const parsed = Report.safeParse(input);
  if (!parsed.success) return { ok: false as const, status: 400 as const, error: 'report needs a title and 1 to 50 entries with says, optional node and relative files' };
  const { title, made, task, by } = parsed.data;
  return run(gameId, opts, (db, at) => {
    const view = requireNet(gameId, { db });
    const known = new Set(view.net.nodes.map((n) => n.id));
    const files = new Set(made.flatMap((item) => item.files ?? []));
    const claimed = new Set(made.flatMap((item) => item.node ? [view.aliases.get(nodeId(item.node)) ?? nodeId(item.node)] : []));
    const touched = new Set([...claimed].filter((id) => known.has(id)));
    const fileAssets = new Set([...files].flatMap((path) => view.assetsByPath.get(path) ?? []));
    for (const asset of fileAssets) touched.add(asset);
    for (const edge of view.net.edges) {
      if (edge.how === 'uses-file' && fileAssets.has(edge.to)) touched.add(edge.from);
    }
    for (const [id, { record }] of view.records) {
      const paths = [...record.files?.map((f) => f.path) ?? [], ...Object.values(record.parts ?? {}).flatMap((p) => p.proof ? fileCandidates(p.proof) : []),
        record.image && 'path' in record.image ? record.image.path : undefined];
      if (paths.some((path) => path && files.has(path))) touched.add(id);
    }
    const proof = fileReader(gameId);
    const notProven = [...claimed].filter((id) => !known.has(id)).map((id) => 'Unknown node ' + id);
    for (const path of files) {
      const file = proof.file(path);
      if (!file.ok) notProven.push(path + ' — ' + file.why);
    }
    for (const id of touched) {
      const entry = view.records.get(id);
      if (entry?.record.unreadable) notProven.push(id + ' could not be read');
      if (entry?.record.state === 'done' && !entry.collection.parts.length) notProven.push(id + ' has reported completion without part proof');
      for (const part of entry?.collection.parts ?? []) {
        const claim = entry?.record.parts?.[part.id];
        if (claim?.state !== 'na' && (!claim || !partProof(claim, proof).proven)) notProven.push(id + ' — ' + part.label + ' has no proven completion');
      }
      const achievement = view.snapshot?.production?.achievements?.items.find((a) => 'achievement:' + a.id === id);
      if (achievement && achievement.stages.implemented !== 'na' && !achievementProof(achievement, proof).proven) notProven.push(id + ' has no proven implementation');
      const decision = id.startsWith('decision:') ? view.snapshot?.dimensions[id.slice(9)] : undefined;
      if (decision?.unproven) notProven.push(...decision.unproven.map((why) => id + ' — ' + why));
    }
    const affected = impact([view], [...touched]);
    const review = {
      affects: affected, rulesBroken: brokenFor(view, touched), notProven,
      stale: stale({
        ...view.net,
        edges: view.net.edges.filter(({ from, to }) => touched.has(from) || touched.has(to)),
      }, lookedAt({ db, id: gameId })).stale,
    };
    const note = [
      ...(task ? ['Task: ' + task] : []),
      ...made.map((item) => 'Reported: ' + [item.node, item.says, ...item.files ?? []].filter(Boolean).join(' — ')),
      'Affected: ' + affected.count + ' (' + affected.sure + ' sure)' + (affected.first.length ? ' — ' + affected.first.map((r) => r.name).join(', ') : ''),
      ...review.rulesBroken.flatMap((rule) => rule.broken.map((finding) => 'Rule broken: ' + rule.title + ' — ' + finding.what)),
      ...notProven.map((why) => 'Not proven: ' + why),
      ...review.stale.map((entry) => 'May be out of date: ' + entry.node + ' — ' + entry.because.map((cause) => cause.why).join(', ')),
    ].join('\n\n');
    const work = writeWork(db, gameId, at, { title, by, state: 'done', note: 'Task report: ' + made.length + ' reported entries' });
    db.prepare('INSERT INTO gs_task_reports (game_id, work_id, text) VALUES (?, ?, ?)').run(gameId, work.value.id, note);
    return { value: { ...work.value, ...review }, changed: true };
  });
}

function readImpactNet(gameId: string) {
  try {
    const view = gameNet(gameId);
    return view.ok ? view.data : undefined;
  } catch {
    // Impact is advisory. A failed read must not change the result of the write.
    return undefined;
  }
}

export function writeImpact(gameId: string, op: string, write: () => WriteResult<unknown>): WriteResult<unknown> {
  const before = readImpactNet(gameId);
  const result = write();
  if (!before || !result.ok || !result.data || typeof result.data !== 'object') return result;
  const data = result.data as Record<string, unknown>;
  if (op === 'writeDecision' && data.historyId === undefined ||
      op === 'changeLore' && data.changed !== true ||
      op === 'setRecords' && !data.added && !data.updated ||
      op === 'removeRecords' && !data.removed ||
      op === 'changeRecords' && !(data.changed as unknown[]).length) return result;
  const after = readImpactNet(gameId);
  if (!after) return result;
  let starts: string[];
  if (op === 'writeDecision') {
    starts = [...after.decisionRows].flatMap(([dimension, row]) =>
      !isDeepStrictEqual(row, before.decisionRows.get(dimension)) ? ['decision:' + dimension] : []);
  } else if (op === 'changeLore') {
    const old = new Map(before.net.nodes.filter((n) => n.kind === 'lore').map((n) => [n.id, n]));
    starts = after.net.nodes.filter((n) => n.kind === 'lore' && !isDeepStrictEqual(n, old.get(n.id))).map((n) => n.id);
    const keep = new Set(after.net.nodes.map((n) => n.id));
    starts.push(...[...old.keys()].filter((id) => !keep.has(id)));
  } else if (op === 'changeRecords') {
    starts = (data.changed as { collection: string; id: string }[]).map(({ collection, id }) => 'record:' + collection + '/' + id);
  } else if (op === 'settleDrift') {
    const { collection, id } = data.drift as RecordAddress;
    const node = 'record:' + collection + '/' + id;
    starts = isDeepStrictEqual(before.records.get(node)?.record, after.records.get(node)?.record) ? [] : [node];
  } else {
    starts = [...new Set([...before.records.keys(), ...after.records.keys()])].filter((id) =>
      (op === 'takeOver' || id.startsWith('record:' + data.collection + '/')) &&
      !isDeepStrictEqual(before.records.get(id)?.record, after.records.get(id)?.record));
  }
  const affects = impact([before, after], starts);
  return affects.count ? { ok: true, data: { ...data, affects } } : result;
}
