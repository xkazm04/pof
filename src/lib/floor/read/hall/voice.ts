/**
 * The Hall's voice casting (port of `stage-hall.mjs`, voice section) over `voice_voices`, `voice_cast_rounds`,
 * `voice_cast_candidates`, `voice_lines` and `voice_takes`, for every id in `game.dataIds` (a registered game and the
 * built-in bound to the same folder share one voice store under the built-in's id).
 *
 * One entry per character that has a casting round or a line a quest still has. State: `picked` when the voice store has
 * a cast voice for the character (`voice_voices.status`, the row the Characters room reads: a voice can be cast outside a
 * round, and a later cast replaces an earlier one, whose round keeps its verdict and reads `replaced` here); `temp` when
 * the character's lines have recorded takes but no voice is cast (a stock voice stands in); else `open`. A take belongs
 * to a line of ITS quest (`voiceTakes`). A TEMP cast that only the game repo records (no take in Poof) is not visible here and reads `open`.
 *
 * Audio: a candidate's preview is served by the existing voice audio route (`/voice/audio?voiceId=&as=game`), because
 * the files live in Poof's voice store, not under the game root; `path` carries that route URL. Peaks come only from a
 * registered media asset (`gs_assets.media_json.peaks`) naming the voice id; never computed here or in the browser.
 *
 * `request` is the owner's standing request for voices (it lists a character with no round or line too); `store` is
 * the id whose voice doors take this character's writes, absent when this game's voices cannot be written.
 */
import { jsonOf, looseObject } from '@/lib/floor/door';
import { compact, trunc } from '@/lib/floor/read/derive';
import { hasTable, marks, type FloorGame } from '@/lib/floor/read/game';
import { takeKey, voiceLines, voiceTakes, type VoiceLineRow } from '@/lib/floor/read/sources';
import type { HallVoice } from '@/lib/floor/types';
import { VOICE_GAMES } from '@/lib/voice/conn';
import { standingRequests } from '@/lib/voice/castingDb';

interface VoiceRow { id: string; gameId: string; characterId: string; name: string; designPrompt: string | null; previews: string; status: string }
interface RoundRow { id: string; gameId: string; characterId: string; roundNo: number; status: string; brief: string; sampleText: string; ownerNote: string | null; createdAt: number; closedAt: number | null }
interface CandRow { voiceId: string; roundId: string; label: string; verdict: string; note: string | null; parentVoiceId: string | null }

const VERDICTS = new Set(['cast', 'iterate', 'decline']);
const iso = (ms: number | null) => (ms === null ? undefined : new Date(ms).toISOString());
const titleCase = (id: string) => id.replace(/[-_]+/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());

function previewSeconds(json: string): number | undefined {
  const raw = jsonOf(json);
  const list = raw.ok ? raw.data : undefined;
  if (!Array.isArray(list) || !list.length) return undefined;
  const first = list[0] as { durationMs?: unknown };
  return typeof first.durationMs === 'number' ? Math.round(first.durationMs / 100) / 10 : undefined;
}

/** Registered audio peaks per voice id: an asset whose media facts are audio and whose id/path names the voice id. */
function peaksByVoice(game: FloorGame, voiceIds: ReadonlySet<string>): Map<string, number[]> {
  const out = new Map<string, number[]>();
  if (!voiceIds.size || !hasTable(game.db, 'gs_assets')) return out;
  const cols = new Set((game.db.prepare('PRAGMA table_info(gs_assets)').all() as { name: string }[]).map((c) => c.name));
  if (!cols.has('media_json')) return out;
  const rows = game.db.prepare('SELECT id, path, media_json FROM gs_assets WHERE game_id = ? AND media_json IS NOT NULL').all(game.id) as { id: string; path: string | null; media_json: string }[];
  for (const r of rows) {
    const m = looseObject(r.media_json);
    if (m?.type !== 'audio' || !Array.isArray(m.peaks)) continue;
    const forId = (m.for as { id?: unknown } | undefined)?.id;
    const hay = `${r.id} ${r.path ?? ''} ${typeof forId === 'string' ? forId : ''}`;
    for (const v of voiceIds) if (hay.includes(v) && !out.has(v)) out.set(v, m.peaks.filter((x): x is number => typeof x === 'number'));
  }
  return out;
}

export function buildVoice(game: FloorGame): { voice: HallVoice[]; used: Set<string> } {
  const used = new Set<string>();
  const { db } = game;
  if (!hasTable(db, 'voice_cast_rounds') || !hasTable(db, 'voice_voices')) return { voice: [], used };
  const ids = game.dataIds;
  const rounds = db.prepare(`SELECT * FROM voice_cast_rounds WHERE gameId IN (${marks(ids)}) ORDER BY characterId, roundNo`).all(...ids) as RoundRow[];
  const voices = db.prepare(`SELECT * FROM voice_voices WHERE gameId IN (${marks(ids)})`).all(...ids) as VoiceRow[];
  const rids = rounds.map((r) => r.id);
  const cands = rids.length && hasTable(db, 'voice_cast_candidates')
    ? db.prepare(`SELECT * FROM voice_cast_candidates WHERE roundId IN (${marks(rids)})`).all(...rids) as CandRow[] : [];
  const lines = voiceLines(game);
  const takes = voiceTakes(game);
  const takesOf = (l: VoiceLineRow) => takes.get(takeKey(l.questId, l.lineId))?.n ?? 0;
  const requests = hasTable(db, 'voice_cast_requests') ? standingRequests(db, ids) : new Map<string, never>();
  const store = ids.find((id) => VOICE_GAMES.includes(id));
  const chars = new Set([...rounds.map((r) => r.characterId), ...lines.map((l) => l.speaker), ...[...requests.keys()].map((k) => k.slice(k.indexOf('/') + 1))]);
  if (!chars.size) return { voice: [], used };
  used.add('db:voice');
  const peaks = peaksByVoice(game, new Set(cands.map((c) => c.voiceId)));
  if (peaks.size) used.add('db:gs_assets');
  const roster = new Map((game.snapshot?.production?.characters ?? []).map((c) => [c.id, c]));
  const voiceById = new Map(voices.map((v) => [v.id, v]));
  const castOf = new Map(voices.filter((v) => v.status === 'cast').map((v) => [v.characterId, v]));

  const voice = [...chars].sort().map((cid): HallVoice => {
    const castVoice = castOf.get(cid);
    const myRounds = rounds.filter((r) => r.characterId === cid).map((r) => ({
      n: r.roundNo,
      status: r.status,
      // The casting door serves only these ids, under the round's own game (it may differ from the Hall's).
      gameId: r.gameId,
      writable: VOICE_GAMES.includes(r.gameId),
      ...compact({ id: r.id, brief: trunc(r.brief, 4000), sampleText: trunc(r.sampleText, 4000), ownerNote: trunc(r.ownerNote, 4000), createdAt: iso(r.createdAt), closedAt: iso(r.closedAt) }),
      candidates: cands.filter((c) => c.roundId === r.id).map((c) => {
        const v = voiceById.get(c.voiceId);
        const url = `/api/games/${encodeURIComponent(r.gameId)}/voice/audio?voiceId=${encodeURIComponent(c.voiceId)}&as=game`;
        const seconds = v ? previewSeconds(v.previews) : undefined;
        const p = peaks.get(c.voiceId);
        return compact({
          voiceId: c.voiceId,
          label: c.label,
          verdict: c.verdict === 'cast' && c.voiceId !== castVoice?.id ? 'replaced' : VERDICTS.has(c.verdict) ? c.verdict : undefined,
          note: trunc(c.note, 4000),
          description: trunc(v?.designPrompt, 4000),
          name: trunc(v?.name, 600),
          parentVoiceId: c.parentVoiceId ?? undefined,
          audio: v ? compact({ path: url, url, route: 'voice-audio', seconds, peaks: p }) : undefined,
        });
      }),
    }));
    const myLines = lines.filter((l) => l.speaker === cid);
    const recorded = myLines.filter((l) => takesOf(l) > 0);
    const state: HallVoice['state'] = castVoice ? 'picked' : recorded.length ? 'temp' : 'open';
    const asked = ids.map((id) => requests.get(`${id}/${cid}`)).find(Boolean);
    const c = roster.get(cid);
    const name = c?.name ?? titleCase(cid);
    return compact({
      id: `${game.id}:voice:${cid}`,
      characterId: cid,
      name,
      role: trunc(c?.role, 4000),
      question: `Which voice is ${name}?`,
      questionBasis: 'Poof stores casting rounds, not a question text',
      state,
      store,
      request: asked ? compact({ direction: trunc(asked.direction, 4000), askedAt: iso(asked.askedAt) }) : undefined,
      cast: castVoice ? compact({ voiceId: castVoice.id, label: cands.find((x) => x.voiceId === castVoice.id)?.label ?? trunc(castVoice.name, 600) }) : undefined,
      lines: myLines.map((l) => compact({ lineId: l.lineId, quest: l.questId, beat: trunc(l.beatTitle, 600), class: l.lineClass, text: trunc(l.text, 4000), takes: takesOf(l) })),
      l1: c ? { node: 'characters', id: c.id } : undefined,
      rounds: myRounds,
      src: ['db:voice'],
    }) as HallVoice;
  });
  for (const v of voice) v.rounds ??= [];
  return { voice, used };
}
