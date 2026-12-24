/**
 * The Casting page's read model and the casting MEMORY.
 *  - `castingView`: the character (bible title + the sections a voice is designed from), its art, every round.
 *  - `writeCastingLog`: `games/gtai/voice/casting/<character>.md`, regenerated from the rounds on every change
 *    (a new round, a verdict, a close, a cast), so the record of what led to a cast is never a memory exercise.
 *    The distilled, reusable lessons live beside it in `CASTING.md` (written by people / Claude, not by this).
 * Art: `games/gtai/voice/casting/art.json` maps a character to images under `games/gtai/` (served by
 * `.../voice/casting/art` only when the map lists them).
 */
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { readBible } from '@/lib/voice/design';
import { listVoiceChanges, listVoices } from '@/lib/voice/voice-db';
import { roundViews, standingRequest, standingRequests, type RoundView } from '@/lib/voice/castingDb';
import type { VoiceChange, VoiceRow } from '@/lib/voice/types';

export interface CastingArt { file: string; label: string }
import { CASTING_GROUPS, type CastRequest, type CastingCharacter, type CastingGroup } from '@/lib/voice/castingTypes';
export { CASTING_GROUPS, type CastingCharacter, type CastingGroup };

/** The bible's `- id:` line minus the id and `name:` segments: "protagonist · line unit L9-04, …". */
export function bibleRole(bible: string | null): string {
  const line = bible ? /^- id:.*$/m.exec(bible)?.[0] : undefined;
  if (!line) return '';
  return line.split('·').slice(1).map((s) => s.trim()).filter((s) => !/^name/i.test(s)).join(' · ').replace(/\*\*/g, '');
}

export function groupOf(id: string, role: string): CastingGroup {
  if (id === 'rivet' || /protagonist/i.test(role)) return 'Lead';
  if (/\b(soul|ghost)\b/i.test(role)) return 'Souls';
  if (/\b(boss|antagonist)\b/i.test(role)) return 'Bosses';
  return 'Cast';
}

export interface CastingView {
  characterId: string;
  title: string;
  role: string;
  /** The bible sections a voice is designed from (want, rhythm, profanity, under pressure), as written. */
  bibleExcerpt: string | null;
  art: Array<{ n: number; label: string }>;
  rounds: RoundView[];
  cast: VoiceRow | null;
  /** The owner's standing request for voices, if any. */
  request?: CastRequest | null;
  /** Who was cast and which take profile was set before, newest first. */
  changes: VoiceChange[];
  /** The character's voices by id. */
  voiceNames: Record<string, string>;
  characters: CastingCharacter[];
}

const IMAGE = /\.(png|jpe?g|webp)$/i;
export const castingDir = (root: string) => path.join(root, 'games', 'gtai', 'voice', 'casting');

export function readArtMap(root: string): Record<string, CastingArt[]> {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(castingDir(root), 'art.json'), 'utf8')) as Record<string, unknown>;
    const out: Record<string, CastingArt[]> = {};
    for (const [k, v] of Object.entries(raw)) if (!k.startsWith('$') && Array.isArray(v)) out[k] = v as CastingArt[];
    return out;
  } catch {
    return {};
  }
}

/** `art.json` `$roles`: a role line for characters without a bible (the ghosts) or to override the bible's. */
export function readRoles(root: string): Record<string, string> {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(castingDir(root), 'art.json'), 'utf8')) as { $roles?: Record<string, string> };
    return raw.$roles && typeof raw.$roles === 'object' ? raw.$roles : {};
  } catch {
    return {};
  }
}

/** The absolute art file for `characterId`'s n-th image, or null unless the map lists an existing image under games/gtai. */
export function resolveArt(root: string, characterId: string, n: number): string | null {
  const art = readArtMap(root)[characterId]?.[n];
  if (!art || !IMAGE.test(art.file)) return null;
  const base = path.join(root, 'games', 'gtai');
  const abs = path.resolve(base, art.file);
  const rel = path.relative(base, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(abs)) return null;
  return abs;
}

const titleOf = (bible: string | null, id: string) =>
  (bible ? /^#\s*Voice bible:\s*(.+)$/m.exec(bible)?.[1]?.trim() : null) ?? id.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

export function bibleExcerpt(bible: string): string {
  const keep = /^##\s*(Want|Status move|Rhythm|Profanity register|Under pressure)/;
  const out: string[] = [];
  let on = false;
  for (const line of bible.split(/\r?\n/)) {
    if (line.startsWith('## ')) on = keep.test(line);
    if (on) out.push(line);
  }
  return out.join('\n').trim();
}

export function castingCharacters(db: Database.Database, root: string, gameId: string): CastingCharacter[] {
  const art = readArtMap(root);
  const cast = new Map(listVoices(db, gameId).filter((v) => v.status === 'cast').map((v) => [v.characterId, v.name]));
  let bibles: string[] = [];
  try { bibles = fs.readdirSync(path.join(root, 'games', 'gtai', 'voices')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)); } catch { /* no bibles */ }
  const roles = readRoles(root);
  const ids = [...new Set([...Object.keys(art), ...bibles])];
  const rounds = db.prepare('SELECT characterId, COUNT(*) AS n, SUM(status = \'open\') AS open FROM voice_cast_rounds WHERE gameId=? GROUP BY characterId').all(gameId) as Array<{ characterId: string; n: number; open: number }>;
  const byChar = new Map(rounds.map((r) => [r.characterId, r]));
  const asked = standingRequests(db, [gameId]);
  return ids.map((id): CastingCharacter => {
    const bible = readBible(root, id);
    const role = roles[id] ?? bibleRole(bible);
    return {
      id, title: titleOf(bible, id), hasArt: (art[id]?.length ?? 0) > 0, cast: cast.has(id), ...(cast.has(id) ? { castName: cast.get(id) } : {}), role, group: groupOf(id, role),
      rounds: byChar.get(id)?.n ?? 0, open: (byChar.get(id)?.open ?? 0) > 0,
      ...(asked.has(`${gameId}/${id}`) ? { asked: true } : {}),
    };
  }).sort((a, b) => CASTING_GROUPS.indexOf(a.group) - CASTING_GROUPS.indexOf(b.group) || Number(b.hasArt) - Number(a.hasArt) || a.title.localeCompare(b.title));
}

export function castingView(db: Database.Database, root: string, gameId: string, characterId: string): CastingView {
  const bible = readBible(root, characterId);
  const voices = listVoices(db, gameId).filter((v) => v.characterId === characterId);
  return {
    characterId,
    title: titleOf(bible, characterId),
    role: readRoles(root)[characterId] ?? bibleRole(bible),
    bibleExcerpt: bible ? bibleExcerpt(bible) : null,
    art: (readArtMap(root)[characterId] ?? []).map((a, n) => ({ n, label: a.label })),
    rounds: roundViews(db, gameId, characterId),
    cast: voices.find((v) => v.status === 'cast') ?? null,
    request: standingRequest(db, gameId, characterId),
    changes: listVoiceChanges(db, gameId, characterId),
    voiceNames: Object.fromEntries(voices.map((v) => [v.id, v.name])),
    characters: castingCharacters(db, root, gameId),
  };
}

const day = (ms: number) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const cell = (s: string | null | undefined) => (s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

/** One change in words: the new cast or profile, then what it replaced. */
function changeLine(c: VoiceChange, names: Record<string, string>): string {
  const voice = (id: string) => `"${cell(names[id] ?? 'a removed voice')}" (\`${id}\`)`;
  const value = (x: VoiceChange['before']) => (typeof x === 'string' ? voice(x) : x ? `\`${JSON.stringify(x)}\`` : 'none');
  return c.kind === 'cast'
    ? `- ${day(c.at)}: cast ${value(c.after)}, before ${value(c.before)}`
    : `- ${day(c.at)}: take profile of ${voice(c.voiceId)} set to ${value(c.after)}, before ${value(c.before)}`;
}

export function renderCastingLog(v: CastingView): string {
  // The voice cast NOW: after a re-cast an earlier round still says `cast`, but its voice no longer speaks the character.
  const castRound = v.cast ? v.rounds.find((r) => r.candidates.some((c) => c.voice.id === v.cast!.id)) : undefined;
  const winner = castRound?.candidates.find((c) => c.voice.id === v.cast!.id);
  const lines = [
    `# Casting log: ${v.title}`, '',
    `Generated by PoF from the casting rounds (\`${v.characterId}\`); regenerated on every change, so do not edit it by hand.`,
    'Reusable lessons go into `CASTING.md` beside this file.', '',
    winner
      ? `**Cast** in round ${castRound!.round.roundNo} (${day(castRound!.round.closedAt ?? castRound!.round.createdAt)}): "${winner.candidate.label}", seed ${winner.candidate.seed ?? 'unknown'}, model \`${castRound!.round.model}\`, voice row \`${winner.voice.id}\`${winner.voice.providerVoiceId ? `, provider voice \`${winner.voice.providerVoiceId}\`` : ''}.`
      : v.cast ? `**Cast** outside the rounds: "${cell(v.cast.name)}", voice row \`${v.cast.id}\`.`
        : `**Not cast yet**: ${v.rounds.length} round${v.rounds.length === 1 ? '' : 's'} so far.`,
  ];
  if (winner) lines.push('', '**Winning description:**', '', `> ${cell(winner.voice.designPrompt)}`, winner.candidate.note ? `\n**Owner on the winner:** ${winner.candidate.note}` : '');
  for (const { round, candidates } of v.rounds) {
    lines.push('', `## Round ${round.roundNo}: ${round.status} (${day(round.createdAt)})`, '', `**Brief:** ${round.brief}`, '', `**Sample text:** "${cell(round.sampleText)}"`, '');
    lines.push('| # | Label | Verdict | Owner note | Seed | Iterates on |', '|---|---|---|---|---|---|');
    const label = new Map(v.rounds.flatMap((r) => r.candidates.map((c) => [c.voice.id, `R${r.round.roundNo} ${c.candidate.label}`] as const)));
    candidates.forEach((c, i) => lines.push(`| ${i + 1} | ${cell(c.candidate.label)} | ${c.candidate.verdict} | ${cell(c.candidate.note)} | ${c.candidate.seed ?? ''} | ${c.candidate.parentVoiceId ? cell(label.get(c.candidate.parentVoiceId) ?? c.candidate.parentVoiceId) : ''} |`));
    lines.push('', '**Descriptions:**', '');
    candidates.forEach((c, i) => lines.push(`${i + 1}. ${cell(c.voice.designPrompt)}`));
    if (round.ownerNote) lines.push('', `**Owner's comment for the next round:** ${round.ownerNote}`);
  }
  if (v.changes.length) lines.push('', '## Changes', '', ...v.changes.map((c) => changeLine(c, v.voiceNames)));
  return `${lines.join('\n')}\n`;
}

/** Regenerate the character's casting log; returns the file, or null when it could not be written (never throws). */
export function writeCastingLog(db: Database.Database, root: string, gameId: string, characterId: string): string | null {
  if (!/^[a-z0-9-]+$/.test(characterId)) return null;
  try {
    const view = castingView(db, root, gameId, characterId);
    if (view.rounds.length === 0) return null;
    fs.mkdirSync(castingDir(root), { recursive: true });
    const file = path.join(castingDir(root), `${characterId}.md`);
    fs.writeFileSync(file, renderCastingLog(view));
    return file;
  } catch {
    return null;
  }
}
