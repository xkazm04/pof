/**
 * Server-only: the `dimension` pages, one design decision of a game with a status snapshot. The index lists every
 * decision; the ones a room shows as a card carry that room (row id = the decision's id, one entry per room, one page).
 * A decision no room shows still has a page: other decisions link to it.
 *
 * The page reads what the Hall reads (`../hall/decisions`, `../hall/explorations`), so the two cannot disagree on a
 * state, an answer or an option; this file adds what the Hall keeps elsewhere: every stored check (`gs_evidence`),
 * the problems with their history (`gs_problems`), the rooms and the economy items the ruling reaches.
 */
import { ProblemActionSchema, type StatusSnapshot } from '@pof-std/contracts';
import { parseJsonWith } from '@/lib/floor/door';
import { rowWords, withoutCode } from '@/lib/floor/model/l2/codeText';
import { originWords, parseRuling, plainIds } from '@/lib/floor/model/l2/dimensionRuling';
import type { DimensionItem, DimensionRef } from '@/lib/floor/model/l2/dimension';
import { isSettled, type DecisionState } from '@/lib/floor/states';
import type { HallDecision } from '@/lib/floor/types';
import type { EvidenceRow, ProblemRow } from '@/lib/game-status/statusDb';
import { wireDimension } from '@/lib/game-status/snapshot';
import { fileReader, ofAnotherAnswer, standingAnswer } from '@/lib/game-status/proof';
import { compact, trunc } from '../derive';
import { hasTable, type FloorGame } from '../game';
import { realDirsOf } from '../once';
import { areasFor, buildDecisions, decisionId } from '../hall/decisions';
import { buildExplorations } from '../hall/explorations';
import { derivedAreas } from '../l0';
import { applyStructure, storedStructure } from '../l0/structure';
import { buildL1 } from '../l1';
import { moneyRows } from '../l1/moneyFlows';
import { MODEL_DECISIONS } from '../l1/spend';
import { DECISION_ROOMS } from '../l1/snapshot';
import { ownChecks } from '../ownChecks';
import { openOf } from '../proof/open';
import { asItem, type L2Entry } from './entry';
import type { L2Family, L2IndexEntry } from './family';
import { isStaleCheck, wordingChangedAt } from '@/lib/floor/provenance';

const KIND = 'dimension';

/** The rooms that draw decision cards, with the decision prefixes each shows (the L1 dispatch, `../l1/index`). */
function cardRooms(game: FloorGame, snap: StatusSnapshot): [string, readonly string[]][] {
  const taken = new Set(snap.production?.inventory.map((i) => i.id) ?? []);
  const rooms = Object.entries(DECISION_ROOMS).filter(([room]) => !(room === 'economy' && moneyRows(game).length));
  if (snap.production?.metrics.length || ownChecks(game).length) rooms.push(['tech', ['tech']]);
  rooms.push(['llm-cost', MODEL_DECISIONS]);
  return rooms.filter(([room]) => !taken.has(room));
}

const shownBy = (rooms: readonly [string, readonly string[]][], id: string): string[] =>
  rooms.filter(([, prefixes]) => prefixes.some((p) => id === p || id.startsWith(`${p}.`))).map(([room]) => room);

function index(game: FloorGame): L2IndexEntry[] {
  const snap = game.snapshot;
  if (!snap) return [];
  const rooms = cardRooms(game, snap);
  return Object.keys(snap.dimensions).flatMap((id): L2IndexEntry[] => {
    const at = shownBy(rooms, id);
    return at.length ? at.map((node) => ({ kind: KIND, key: id, from: { node, id } })) : [{ kind: KIND, key: id }];
  });
}

/** Stored lines on one decision, renamed ids included, newest first. */
function linesOn<T extends { dimension: string }>(game: FloorGame, table: 'gs_evidence' | 'gs_problems', id: string, at: (r: T) => string): T[] {
  if (!hasTable(game.db, table)) return [];
  return (game.db.prepare(`SELECT * FROM ${table} WHERE game_id = ? ORDER BY rowid DESC`).all(game.id) as T[])
    .filter((r) => wireDimension(r.dimension) === id)
    .sort((a, b) => at(b).localeCompare(at(a)));
}

function problemsOf(game: FloorGame, id: string): DimensionItem['problems'] {
  return linesOn<ProblemRow>(game, 'gs_problems', id, (p) => p.opened_at)
    .sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open'))
    .map((p) => {
      const parsed = parseJsonWith(ProblemActionSchema, p.action_json);
      const a = parsed.ok ? parsed.data : undefined;
      const lost = p.action_json && !a ? 'The choices of this problem can not be read. Ask the agent to open it again with its choices.' : undefined;
      return compact({
        id: p.id, title: trunc(p.title, 4000) ?? p.id, detail: trunc(p.detail, 4000), severity: p.severity, open: p.status === 'open',
        openedAt: p.opened_at, fixedAt: p.fixed_at ?? undefined, next: trunc(a?.what ?? lost, 4000), who: trunc(a?.who),
        needsYou: a?.needsHuman === true, choices: (a?.choices ?? []).map((c) => compact({ label: c.label, then: trunc(c.then, 4000) })),
      });
    });
}

function roundsOf(game: FloorGame, id: string): DimensionItem['rounds'] {
  return buildExplorations(game).explorations.filter((e) => e.dimension === id).flatMap((e) => e.rounds.map((r) => compact({
    n: r.n, at: r.createdAt, direction: trunc(r.direction, 4000), exploration: { id: e.id, question: e.question },
    makersHidden: r.variants.every((v) => !v.maker) && r.blind ? true : undefined,
    options: r.variants.map((v) => {
      const image = v.media?.find((m) => m.kind === 'image');
      const url = image && 'url' in image && typeof image.url === 'string' ? image.url : undefined;
      return compact({ label: v.label, summary: v.summary ?? v.label, picked: v.picked && !e.superseded, pickedEarlier: v.picked && e.superseded ? true : undefined, recommended: v.recommended, kept: v.verdict === 'keep', note: v.ownerNote, maker: typeof v.maker === 'string' ? v.maker : undefined, image: url });
    }),
  })));
}

/** A line whose own words are all file names; the problem itself is listed beside the history. */
const BARE: Readonly<Record<string, string>> = { Fixed: 'A problem was solved', 'Problem found': 'A problem was found' };

/**
 * One line of the decision's history: "Proposed: Pitch" on the pitch's own page is "Proposed"; a check's name and run
 * stand with the checks; what only a tool reads stays out (the stored line is untouched).
 */
export function historyWords(what: string, label: string): string {
  const check = /^Evidence (passed|failed)\b/.exec(what);
  if (check) return `A check ${check[1]}`;
  const said = what.endsWith(`: ${label}`) ? what.slice(0, -label.length - 2) : what;
  const kind = said.split(':')[0];
  return withoutCode(said) ?? BARE[kind] ?? kind;
}

/** The recorded answer or the agent's draft, taken apart; a draft beside an answer is named as such. */
function rulingOf(d: HallDecision) {
  const parsed = d.answer ? parseRuling(d.answer) : d.proposal ? parseRuling(d.proposal) : undefined;
  return {
    basis: d.answer ? 'answer' as const : d.proposal ? 'draft' as const : 'none' as const,
    ruling: parsed?.text, ownerNote: parsed?.note, pick: parsed?.pick,
    newerDraft: d.answer && d.proposal && d.proposal !== d.answer ? parseRuling(d.proposal).text : undefined,
  };
}

function page(game: FloorGame, id: string): L2Entry | null {
  const snap = game.snapshot;
  if (!snap?.dimensions[id]) return null;
  const none = new Map<string, never>();
  const all = buildDecisions(game, { explorationsByDim: none, studioQuestionByDim: none, optionsByDim: none }).decisions;
  const d = all.find((x) => x.dimension === id);
  if (!d) return null;
  const rooms = cardRooms(game, snap);
  const ref = (x: HallDecision): DimensionRef => {
    const words = x.answer ?? x.proposal;
    return compact({ id: x.dimension, label: x.label, state: x.state, settled: isSettled(x.state as DecisionState), rooms: shownBy(rooms, x.dimension), text: words ? rowWords(parseRuling(words).text) : undefined });
  };
  const refs = (ids: readonly string[]) => ids.flatMap((k) => all.filter((x) => x.dimension === k).map(ref));
  const areas = applyStructure(derivedAreas(game), storedStructure(game)).areas;
  const shows = shownBy(rooms, id).filter((r) => areas.some((a) => a.id === r));
  const reaches = (areasFor(id, new Set(areas.map((a) => a.id))) ?? []).filter((r) => !shows.includes(r));
  const items = (buildL1(game, 'economy')?.economy ?? []).filter((e) => e.kind !== 'decision' && e.decision === id);
  const problems = problemsOf(game, id);
  // A problem's id inside free text ("chose X on p-goal-vs-price") reads as its title.
  const words = (t: string) => problems.reduce((s, p) => s.replaceAll(p.id, `\u201C${p.title}\u201D`), plainIds(t));
  const source = typeof d.source === 'string' ? d.source : undefined;
  const changedAt = wordingChangedAt(d.history);
  const file = fileReader(game.id, { gameRoot: game.root, realDirs: realDirsOf(game) }), seen = new Set<string>();
  const checks = linesOn<EvidenceRow>(game, 'gs_evidence', id, (e) => e.at).map((e) => {
    const at = e.checked ?? e.at, newest = !seen.has(e.name);
    seen.add(e.name);
    return compact({ name: trunc(e.name, 4000) ?? 'Check', passed: e.passed === 1, at, ref: trunc(e.run_ref, 4000), open: openOf(game, e.run_ref), stale: isStaleCheck(at, changedAt) || ofAnotherAnswer(e, standingAnswer(snap.dimensions[id])) || undefined, content: newest ? file.content(e) : undefined });
  });
  const item = asItem(`${KIND}/${id}`, compact({
    kind: KIND, l1: { node: shows[0] ?? reaches[0] ?? 'vision', id, name: d.label }, title: d.label, dimension: id,
    area: d.area, areaLabel: d.areaLabel, question: d.question, who: typeof d.whoMeaning === 'string' ? d.whoMeaning : d.who,
    state: d.state, settled: d.settled, ...rulingOf(d), reason: d.reason ? words(d.reason) : undefined,
    decidedBy: d.answeredBy, decidedAt: d.answeredAt, updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : undefined, changedAt, origin: originWords(source),
    unproven: d.unproven,
    hallId: decisionId(game.id, id),
    checks, problems,
    rounds: roundsOf(game, id),
    history: [...d.history].reverse().map((h) => compact({ at: h.at, who: h.who, kind: h.kind, what: historyWords(words(h.what ?? h.kind), d.label), to: typeof h.to === 'string' ? withoutCode(parseRuling(h.to).text) : undefined })),
    rooms: [...shows, ...reaches].map((r) => ({ id: r, label: areas.find((a) => a.id === r)?.label ?? r, shows: shows.includes(r) })),
    items: items.map((e) => compact({ key: e.key, name: e.name, kind: e.kind, value: e.value })),
    dependsOn: refs(d.dependsOn), unblocks: refs(d.unblocks), neighbours: all.filter((x) => x.area === d.area && x !== d).map(ref),
    sources: [`Decision ${id} (${d.stateBasis})`, ...(source ? [source] : []), ...new Set(checks.flatMap((c) => (c.ref ? [`Check: ${c.ref}`] : [])))],
  }));
  return { kind: KIND, key: id, item };
}

export const dimensionFamily: L2Family = {
  kinds: [KIND],
  index: (ctx) => index(ctx.game),
  page: (ctx, _kind, key) => page(ctx.game, key),
};
