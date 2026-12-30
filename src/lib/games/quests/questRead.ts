/**
 * SERVER-ONLY (fs). Reads one quest into a `ContractSnapshot` — the derivation every quest
 * step's check reads. Nothing here grades; it measures what is on disk and runs the wire contract's
 * `assessQuest` (WP1) through the pass's shared context (`questPass.ts`). `root` is the repo root (`resolveGamesRoot()`; tests
 * point `POF_GAMES_ROOT` at a temp dir).
 *
 * The package is the copy `questCopies.ts` shows. Read beside it (all under Poof's `games/gtai/quests/<id>/`): `verdicts/lines.judge.json`,
 * `art/<characterId>*` (a file, or a non-empty folder).
 */
import fs from 'fs';
import path from 'path';
import type { LineJudgeReport, QuestPackage } from '@/lib/games/gtai-quest/types';
import { readShownQuest } from '@/lib/games/quests/questCopies';
import { readJsonOnce } from '@/lib/games/quests/fileCache';
import { decodeLaneJson } from '@/lib/games/laneJson';
import { questPass, type QuestPass } from '@/lib/games/quests/questPass';
import { declaredRunId, parseLineJudge } from '@/lib/games/quests/questParse';
import { readCouncilFacts } from '@/lib/games/quests/questReadCouncil';
import {
  CONTRACT_SNAPSHOT_SCHEMA, questDirRel,
  type ContractSnapshot, type GuardsFacts, type JudgeFacts, type PackageFacts, type PlanFacts,
} from '@/lib/games/quests/questSnapshot';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const str = (v: unknown) => (typeof v === 'string' ? v : '');

function readJsonFile(file: string): { present: boolean; value: unknown; error?: string } {
  if (!fs.existsSync(file)) return { present: false, value: null };
  try {
    const read = readJsonOnce(file, 'lane', decodeLaneJson);
    return read.ok ? { present: true, value: read.value } : { present: true, value: null, error: `unreadable JSON: ${read.error}` };
  } catch (e) {
    return { present: true, value: null, error: `unreadable JSON: ${errText(e)}` };
  }
}

/** Entries of a DIRECTORY, `[]` when the path is absent or not a directory (a plain file named `art`). */
function dirEntries(dir: string): fs.Dirent[] {
  return fs.existsSync(dir) && fs.statSync(dir).isDirectory() ? fs.readdirSync(dir, { withFileTypes: true }) : [];
}

function planFacts(raw: unknown, parsed: QuestPackage | null, error?: string): PlanFacts {
  const r = (raw ?? {}) as Record<string, unknown>;
  const prov = (r.provenance ?? {}) as Record<string, unknown>;
  const list = <T>(v: unknown, f: (x: Record<string, unknown>) => T): T[] =>
    Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').map((x) => f(x as Record<string, unknown>)) : [];
  return {
    parsed: !!parsed,
    ...(error ? { error } : {}),
    title: str(r.title), act: str(r.act), status: str(r.status),
    logline: str(r.logline), goal: str(r.goal), whyNotFiller: str(r.whyNotFiller), ownerNotes: str(prov.ownerNotes),
    beats: list(r.beats, (b) => ({ id: str(b.id), title: str(b.title), summary: str(b.summary) })),
    autosavePoints: list(r.autosavePoints, (a) => ({ id: str(a.id), beat: str(a.beat), at: str(a.at), why: str(a.why) })),
    characters: list(r.characters, (c) => ({ id: str(c.id), name: str(c.name), status: str(c.status), role: str(c.role) })),
  };
}

function judgeFacts(root: string, questId: string): { facts: JudgeFacts; report: LineJudgeReport | null } {
  const rel = `${questDirRel(questId)}/verdicts/lines.judge.json`;
  const read = readJsonFile(path.join(root, rel));
  if (!read.present) return { facts: { present: false, path: rel }, report: null };
  if (read.error) return { facts: { present: true, path: rel, error: read.error }, report: null };
  const parsed = parseLineJudge(read.value);
  if (!parsed.ok) return { facts: { present: true, path: rel, error: parsed.error }, report: null };
  const j = parsed.data;
  return {
    facts: { present: true, path: rel, judgeSeat: j.judgeSeat, authorSeat: j.authorSeat, judgedLines: j.lines.length, judgedAt: j.judgedAt },
    report: j,
  };
}

function guardsFacts(pass: QuestPass, pkg: QuestPackage | null, judge: { facts: JudgeFacts; report: LineJudgeReport | null }): GuardsFacts {
  if (!pkg) return { verdict: null, overrides: [], judge: judge.facts };
  try {
    const verdict = pass.assess(pkg, judge.report);
    return { verdict, overrides: pkg.overrides, judge: judge.facts };
  } catch (e) {
    return { verdict: null, overrides: pkg.overrides, judge: judge.facts, error: `assessQuest threw: ${errText(e)}` };
  }
}

/** `<questDir>/art/` entries for one character: `<id>` exactly or `<id>` + `.`/`-`/`_`; a folder counts when non-empty. */
function artFor(root: string, questId: string, characterId: string): string[] {
  const rel = `${questDirRel(questId)}/art`;
  const dir = path.join(root, rel);
  if (!characterId) return [];
  return dirEntries(dir)
    .filter((d) => d.name === characterId || (d.name.startsWith(characterId) && '.-_'.includes(d.name[characterId.length])))
    .filter((d) => d.isFile() || (d.isDirectory() && dirEntries(path.join(dir, d.name)).length > 0))
    .map((d) => `${rel}/${d.name}`)
    .sort();
}

function packageFacts(root: string, pkg: QuestPackage | null): PackageFacts {
  if (!pkg) return { parsed: false, newCharacters: [], lines: { total: 0, reserved: 0, recorded: 0, unreserved: [] } };
  const lines = pkg.lines as unknown as readonly (Record<string, unknown> & { id: string })[];
  // Reserved: `null` until recorded, then the path of the voice file (`types.ts`).
  const reserved = lines.filter((l) => 'audio' in l && (l.audio === null || typeof l.audio === 'object' || (typeof l.audio === 'string' && l.audio !== '')));
  return {
    parsed: true,
    newCharacters: pkg.characters.filter((c) => c.status === 'new').map((c) => ({ id: c.id, name: c.name, art: artFor(root, pkg.id, c.id) })),
    lines: {
      total: lines.length,
      reserved: reserved.length,
      recorded: reserved.filter((l) => l.audio !== null).length,
      unreserved: lines.filter((l) => !reserved.includes(l)).map((l) => l.id),
    },
  };
}

/** Measure one quest: the shown copy (`questCopies`) with the art and judge report of Poof's folder. Never
 *  throws for a malformed package: why it does not read is part of the snapshot. */
export function readQuestSnapshot(root: string, questId: string, now: Date = new Date(), pass: QuestPass = questPass(root)): ContractSnapshot {
  const shown = readShownQuest(root, questId, pass.gameRoot);
  const { pkg, raw } = shown;
  const rawSources = (raw as { provenance?: { sources?: unknown } } | null)?.provenance?.sources;
  const sources = Array.isArray(rawSources)
    ? rawSources.map((s) => str((s as { pathId?: unknown } | null)?.pathId)).filter(Boolean)
    : [];
  const judge = judgeFacts(root, questId);
  if (judge.report && pkg && shown.origin.from === 'game') {
    const changed = linesUnlike(pkg, shown.poofRaw);
    if (changed.size) {
      judge.facts.otherWords = changed.size;
      judge.report = { ...judge.report, lines: judge.report.lines.filter((line) => !changed.has(line.lineId)) };
    }
  }
  return {
    schema: CONTRACT_SNAPSHOT_SCHEMA,
    source: 'quest-folder',
    questId,
    questDir: questDirRel(questId),
    derivedAt: now.toISOString(),
    origin: shown.origin,
    council: readCouncilFacts(root, sources, declaredRunId(raw)),
    plan: planFacts(raw, pkg, shown.error),
    guards: guardsFacts(pass, pkg, judge),
    package: packageFacts(root, pkg),
  };
}

/** Lines whose words cannot be matched to Poof's working copy, the copy the judge reads. */
function linesUnlike(pkg: QuestPackage, poofRaw: unknown): Set<string> {
  const lines = (poofRaw as { lines?: unknown } | null)?.lines;
  const working = new Map((Array.isArray(lines) ? lines : []).map((l: { id?: unknown; text?: unknown } | null) => [l?.id, l?.text]));
  return new Set(pkg.lines.filter((line) => working.get(line.id) !== line.text).map((line) => line.id));
}
