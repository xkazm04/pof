/**
 * The Hall's Studio explorations (port of `stage-hall.mjs`, explorations section) over `studio_explorations`,
 * `studio_rounds`, `studio_variants`, `studio_requests` and `council_runs`. Media are the files already in the Studio
 * file area, served by the existing Studio file route (`studioFileUrl`): `path` is relative to the explore root
 * (`<explorationId>/<roundId>/<file>`), `url` the route. Nothing is copied or re-encoded here; a file that is not on
 * disk is counted in `unshown` (never a broken picture), and named with its reason when the option is opened.
 *
 * `studioStatus` follows the page's rules without the browser's seen-rounds memory: answered / deferred (picked or
 * parked), generating (a council run is running), with-agent (a request is pending and no round has come in since it),
 * new-round (a round newer than the last request), else waiting-on-you. A request the agent settled without a round
 * therefore puts the question back with the owner; its note travels as the request's `agentReply`.
 */
import { logDamaged } from '@/lib/game-status/damaged';
import { decisionNow, pickStands } from '@/lib/decision-studio/decisionNow';
import { exploreRoot } from '@/lib/decision-studio/fileArea';
import { pickedIds } from '@/lib/decision-studio/kept';
import { makersRevealed, makerWords } from '@/lib/decision-studio/makers';
import { optionFiles } from '@/lib/decision-studio/optionFiles';
import { jsonOf } from '@/lib/floor/door';
import { compact, trunc } from '@/lib/floor/read/derive';
import { hasTable, marks, type FloorGame } from '@/lib/floor/read/game';
import type { HallDecision, HallExploration } from '@/lib/floor/types';
import { decisionId } from './decisions';

interface ExRow { id: string; game_id: string; dimension: string; question: string; state: string; picked_variant_id: string | null; picked_ids_json?: string | null; owner_note: string | null; created_at: string; updated_at: string; pick_inbox_id?: string | null; opened_by?: string | null }
interface RoundRow { id: string; exploration_id: string; n: number; direction: string; council_run_id: string | null; by: string; blind: number; created_at: string }
interface VariantRow { id: string; round_id: string; position: number; label: string; kind: string; summary: string; body: string | null; files_json: string | null; verdict: string; note: string | null; recommended: number; source_json: string | null }
interface RequestRow { id: string; exploration_id: string; direction: string; kind: string | null; state: string; created_at: string; settled_at: string | null; note: string | null }
interface CouncilRow { origin: string; state: string }

/** The read is taken often: it carries the start of a long text and the first files; `GET studio/option` has the rest. */
const BODY_HELD = 600;
const MEDIA_HELD = 8;
const WIRE_KIND = { picture: 'image', video: 'video-clip', sound: 'audio', model: 'model' } as const;
const DEFER = /^\s*(?:(?:decide|answer|settle|choose|pick)\s+(?:this\s+|it\s+)?later\b|defer(?:red)?\b|not\s+now\b)/i;
const VARIANT_KINDS = new Set(['text', 'image', 'spike']);
const VERDICTS = new Set(['keep', 'drop', 'none']);
const EX_STATES = new Set(['exploring', 'picked', 'parked']);

/** The files of an option; `lost` when the stored list can not be read, which is not an option without files. */
function filesOf(gameId: string, option: string, json: string | null): { files: string[]; lost?: string } {
  const raw = jsonOf(json);
  if (raw.ok && Array.isArray(raw.data)) return { files: raw.data.filter((f): f is string => typeof f === 'string') };
  if (json === null) return { files: [] };
  logDamaged(gameId, 'files of the option', option, json);
  return { files: [], lost: 'The files of this option can not be read. Ask the agent to add them again.' };
}

export interface ExplorationsOut {
  explorations: HallExploration[];
  byDim: Map<string, string[]>;
  questionByDim: Map<string, string>;
  optionsByDim: Map<string, HallDecision['options']>;
  used: Set<string>;
}

export function buildExplorations(game: FloorGame, opts: { exploreDir?: string } = {}): ExplorationsOut {
  const out: ExplorationsOut = { explorations: [], byDim: new Map(), questionByDim: new Map(), optionsByDim: new Map(), used: new Set() };
  const { db } = game;
  if (!hasTable(db, 'studio_explorations') || !hasTable(db, 'studio_rounds') || !hasTable(db, 'studio_variants')) return out;
  const exs = db.prepare('SELECT * FROM studio_explorations WHERE game_id = ? ORDER BY created_at, id').all(game.id) as ExRow[];
  if (!exs.length) return out;
  out.used.add('db:studio');
  const ids = exs.map((e) => e.id);
  const rounds = db.prepare(`SELECT * FROM studio_rounds WHERE exploration_id IN (${marks(ids)}) ORDER BY n`).all(...ids) as RoundRow[];
  const rids = rounds.map((r) => r.id);
  const variants = rids.length ? db.prepare(`SELECT * FROM studio_variants WHERE round_id IN (${marks(rids)}) ORDER BY position`).all(...rids) as VariantRow[] : [];
  const requests = hasTable(db, 'studio_requests') ? db.prepare('SELECT * FROM studio_requests WHERE game_id = ? ORDER BY created_at, rowid').all(game.id) as RequestRow[] : [];
  const councils = hasTable(db, 'council_runs') ? db.prepare("SELECT origin, state FROM council_runs WHERE origin LIKE 'studio:%'").all() as CouncilRow[] : [];
  const root = opts.exploreDir ?? exploreRoot(game.id);

  for (const e of exs) {
    const myRounds = rounds.filter((r) => r.exploration_id === e.id).map((r) => {
      const vs = variants.filter((v) => v.round_id === r.id).map((v) => {
        const { files, lost } = filesOf(game.id, v.id, v.files_json);
        const held = optionFiles({ gameId: game.id, explorationId: e.id, roundId: r.id, kind: v.kind, root }, files);
        const media = held.shown.filter((f) => f.kind !== 'text').slice(0, MEDIA_HELD)
          .map((f) => ({ path: f.path, url: f.url, kind: WIRE_KIND[f.kind as keyof typeof WIRE_KIND], bytes: f.bytes }));
        const text = [lost, v.body].filter(Boolean).join('\n\n');
        return compact({
          id: v.id,
          label: v.label,
          kind: VARIANT_KINDS.has(v.kind) ? v.kind : 'text',
          summary: trunc(v.summary, 4000),
          body: trunc(text || null, BODY_HELD),
          longer: text.length > BODY_HELD || undefined,
          recommended: v.recommended === 1,
          verdict: VERDICTS.has(v.verdict) ? v.verdict : 'none',
          ownerNote: trunc(v.note, 4000),
          picked: pickedIds(e).includes(v.id),
          maker: r.blind !== 1 || makersRevealed(e.state) ? trunc(makerWords(v.source_json, r.by), 400) : undefined,
          files: files.length || undefined,
          media: media.length ? media : undefined,
          entry: held.entry,
          holds: held.shown.length || undefined,
          unshown: held.unshown.length || undefined,
        });
      });
      return compact({ id: r.id, n: r.n, direction: trunc(r.direction, 4000), by: r.by, blind: r.blind === 1, createdAt: r.created_at, councilRunId: r.council_run_id ?? undefined, variants: vs });
    });
    for (const r of myRounds) r.variants ??= [];
    const newest = myRounds.at(-1);
    const mine = requests.filter((q) => q.exploration_id === e.id);
    const latestReq = mine.at(-1);
    const picked = myRounds.flatMap((r) => r.variants).filter((v) => v.picked);
    let studioStatus: string;
    if (e.state === 'picked') studioStatus = picked.length && picked.every((v) => DEFER.test(String(v.summary ?? ''))) ? 'deferred' : 'answered';
    else if (e.state === 'parked') studioStatus = 'deferred';
    else if (councils.some((c) => c.origin === `studio:${e.id}` && c.state === 'running')) studioStatus = 'generating';
    else if (mine.some((q) => q.state === 'pending' && !(newest && newest.createdAt > q.created_at))) studioStatus = 'with-agent';
    else if (newest && latestReq && newest.createdAt > latestReq.created_at) studioStatus = 'new-round';
    else studioStatus = 'waiting-on-you';
    out.explorations.push(compact({
      id: e.id,
      dimension: e.dimension,
      decisionId: decisionId(game.id, e.dimension),
      question: trunc(e.question, 4000) ?? e.dimension,
      state: (EX_STATES.has(e.state) ? e.state : 'exploring') as HallExploration['state'],
      studioStatus,
      pickedVariantId: e.picked_variant_id ?? undefined,
      pickedVariantIds: pickedIds(e).length > 1 ? pickedIds(e) : undefined,
      superseded: e.state === 'picked' && !pickStands(db, game.id, e) ? compact({ answer: trunc(decisionNow(db, game.id, e.dimension).answer, BODY_HELD) }) : undefined,
      openedBy: trunc(e.opened_by, 120),
      ownerNote: trunc(e.owner_note, 4000),
      rounds: myRounds,
      requests: mine.map((q) => compact({
        id: q.id, kind: q.kind ?? undefined, state: q.state, direction: trunc(q.direction, 4000) ?? '', createdAt: q.created_at,
        settledAt: q.settled_at ?? undefined, agentReply: trunc(q.note, 4000),
      })),
      createdAt: e.created_at,
      updatedAt: e.updated_at,
      src: ['db:studio'],
    }) as HallExploration);
    out.explorations.at(-1)!.rounds ??= [];
    out.explorations.at(-1)!.requests ??= [];
    out.byDim.set(e.dimension, [...(out.byDim.get(e.dimension) ?? []), e.id]);
    out.questionByDim.set(e.dimension, e.question);
    if (newest && e.state !== 'parked') {
      out.optionsByDim.set(e.dimension, newest.variants.map((v) => compact({
        label: v.label, summary: String(v.summary ?? v.label), kind: v.kind, recommended: v.recommended || undefined, variantId: v.id,
      })));
    }
  }
  return out;
}
