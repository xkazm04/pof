/**
 * Generate takes for a queue line (UI and headless share this). Generation is NOT gated — it only adds
 * `pending` takes for the owner to judge; verdicts are (see `gate.ts`).
 */
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { createDesignedVoice, DEFAULT_SPEECH_MODEL, SPEECH_MODELS, synthesizeSpeech } from '@/lib/audio-gen/providers/elevenlabs-speech';
import type { SpeechRequest, SpeechResult } from '@/lib/audio-gen/types';
import { announceVoice } from '@/lib/voice/announce';
import { getLine, getVoice, insertTake, listVoices, setProviderVoiceId } from '@/lib/voice/voice-db';
import { withProfile } from '@/lib/voice/takeProfile';
import { measureAudio, writeVoiceFile, type AudioMeasure } from '@/lib/voice/storage';
import type { TakeRow, TakeSettings, VoiceRow } from '@/lib/voice/types';

export const MAX_TAKES_PER_CALL = 5;

export interface TakeDeps {
  synth: (req: SpeechRequest) => Promise<SpeechResult>;
  createVoice: (name: string, description: string, generatedVoiceId: string) => Promise<string>;
  measure: (abs: string) => Promise<AudioMeasure>;
  now: () => number;
}
const DEFAULT_DEPS: TakeDeps = { synth: synthesizeSpeech, createVoice: createDesignedVoice, measure: measureAudio, now: Date.now };

export interface TakeRequest {
  gameId: string;
  questId: string;
  lineId: string;
  n: number;
  direction: string;
  /** A specific voice row; default = the speaker's cast voice, else its newest candidate. */
  voiceId?: string;
  settings?: Partial<TakeSettings>;
}

export function defaultSettings(over: Partial<TakeSettings> = {}): TakeSettings {
  const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const model = typeof over.model === 'string' && (SPEECH_MODELS as readonly string[]).includes(over.model) ? over.model : DEFAULT_SPEECH_MODEL;
  return {
    model,
    stability: clamp(over.stability, 0, 1, 0.5),
    similarityBoost: clamp(over.similarityBoost, 0, 1, 0.75),
    style: clamp(over.style, 0, 1, 0),
    speed: clamp(over.speed, 0.7, 1.2, 1),
  };
}

/** The voice a take for `speaker` uses: explicit, else cast, else the newest candidate. */
export function pickVoice(db: Database.Database, gameId: string, speaker: string, voiceId?: string): VoiceRow | null {
  if (voiceId) {
    const v = getVoice(db, voiceId);
    return v && v.gameId === gameId && v.characterId === speaker ? v : null;
  }
  const mine = listVoices(db, gameId).filter((v) => v.characterId === speaker);
  return mine.find((v) => v.status === 'cast') ?? mine.sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
}

/** Voices being saved at the provider now, by voice id: a second generate waits for the first instead of paying for a copy. */
const saving = new Map<string, Promise<string>>();

function ensureProviderVoice(db: Database.Database, v: VoiceRow, deps: TakeDeps): Promise<string> {
  const known = getVoice(db, v.id)?.providerVoiceId;
  if (known) return Promise.resolve(known);
  const running = saving.get(v.id) ?? saveProviderVoice(db, v, deps).finally(() => saving.delete(v.id));
  saving.set(v.id, running);
  return running;
}

async function saveProviderVoice(db: Database.Database, v: VoiceRow, deps: TakeDeps): Promise<string> {
  const gen = v.previews.find((p) => p.generatedVoiceId)?.generatedVoiceId;
  if (!gen) throw new Error(`voice ${v.id} has neither a provider voice id nor a design preview`);
  const id = await deps.createVoice(`gtai ${v.characterId} ${v.name}`.slice(0, 60), v.designPrompt ?? v.characterId, gen);
  setProviderVoiceId(db, v.id, id, deps.now());
  return id;
}

/** `stopped`: fewer takes than asked for were made, and why. The ones made are paid for and stored, so they are returned. */
export type TakesResult = { ok: true; data: TakeRow[]; stopped?: string } | { ok: false; error: string };

/** Lines whose takes are being made now. Takes are stored only as their paid calls answer, so this is what refuses a
 *  second request in between. On `globalThis`: one set per server process, also across the dev server's module copies. */
const generating = ((globalThis as typeof globalThis & { __pofTakesInFlight?: Set<string> }).__pofTakesInFlight ??= new Set<string>());

/** What a second generate for a line is told (the route answers it 409). */
export const takesBusy = (lineId: string): string =>
  `Takes for ${lineId} are already being generated; nothing was sent to the provider. Wait for them, then ask again.`;

export async function generateTakes(db: Database.Database, req: TakeRequest, deps: TakeDeps = DEFAULT_DEPS): Promise<TakesResult> {
  const key = `${req.gameId}/${req.questId}/${req.lineId}`;
  if (generating.has(key)) return { ok: false, error: takesBusy(req.lineId) };
  generating.add(key);
  try {
    return await makeTakes(db, req, deps);
  } finally {
    generating.delete(key);
  }
}

async function makeTakes(db: Database.Database, req: TakeRequest, deps: TakeDeps): Promise<TakesResult> {
  const line = getLine(db, req.gameId, req.questId, req.lineId);
  if (!line || !line.present) return { ok: false, error: `no line ${req.questId}/${req.lineId} in the queue` };
  const n = Math.floor(req.n);
  if (!(n >= 1 && n <= MAX_TAKES_PER_CALL)) return { ok: false, error: `n must be 1-${MAX_TAKES_PER_CALL}` };
  const voice = pickVoice(db, req.gameId, line.speaker, req.voiceId);
  if (!voice) return { ok: false, error: `no voice for ${line.speaker}: design one or add a stock candidate first` };
  // Falling back to the default recipe here would spend money on takes the owner did not ask for.
  if (voice.takeProfile && !(SPEECH_MODELS as readonly string[]).includes(voice.takeProfile.model)) {
    return { ok: false, error: `the take profile of ${voice.name} can not be read; nothing was sent to the provider. Save the profile again on the Cast tab, then ask again` };
  }
  // The voice's take profile is the default recipe; an explicit value overrides it and is recorded on the take.
  const settings = defaultSettings(withProfile(voice.takeProfile, req.settings));
  const direction = req.direction.trim();
  const out: TakeRow[] = [];
  try {
    const providerVoiceId = await ensureProviderVoice(db, voice, deps);
    for (let i = 0; i < n; i++) {
      const r = await deps.synth({ providerVoiceId, text: line.text, direction, settings });
      const id = randomUUID();
      const file = writeVoiceFile(`${req.gameId}/takes/${line.questId}/${line.lineId}/${id}.${r.format}`, r.bytes);
      const m = await deps.measure(file);
      const take: TakeRow = {
        id, gameId: req.gameId, questId: line.questId, lineId: line.lineId, voiceId: voice.id, providerVoiceId,
        textHash: line.textHash, direction, sentText: r.sentText, settings, file, durationMs: m.durationMs,
        loudnessLufs: m.loudnessLufs, maxSilenceMs: m.maxSilenceMs, readbackText: null, readbackWer: null, chars: r.chars, verdict: 'pending', verdictNote: null, verdictAt: null, createdAt: deps.now() + i,
      };
      insertTake(db, take);
      out.push(take);
    }
    announceVoice(db, req.gameId);
    return { ok: true, data: out };
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    if (out.length) announceVoice(db, req.gameId);
    return out.length ? { ok: true, data: out, stopped: `${out.length} of ${n} takes made, then: ${why}` } : { ok: false, error: why };
  }
}
