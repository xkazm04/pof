import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { readPitch } from '@/lib/games/intake/files';
import { readLaneJsonFile } from '@/lib/games/laneJson';
import { listVoices } from '@/lib/voice/voice-db';
import { roundViews, type CastCandidate } from '@/lib/voice/castingDb';
import {
  bibleRole, castingDir, readArtMap, readRoles, renderCastingLog, resolveArt,
} from '@/lib/voice/castingView';
import { readBible } from '@/lib/voice/design';
import type { VoiceRow } from '@/lib/voice/types';
import { castLookSchema, type CastDoc, type CastVoice } from '../cast';
import { bossCharacter, bossTargetFile } from './castArt';

function document(file: string | null): string {
  return file && fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '';
}

function documents(dir: string): Map<string, string> {
  const result = new Map<string, string>();
  if (!fs.existsSync(dir)) return result;
  for (const file of fs.readdirSync(dir).sort()) {
    if (/^[a-z0-9-]+\.md$/i.test(file)) result.set(file.slice(0, -3), document(path.join(dir, file)));
  }
  return result;
}

export function plain(text: string) {
  return text.replace(/\*\*|`/g, '').replace(/^- /, '').trim();
}

export function shortName(id: string) {
  return id.split(/[-_]/).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}

/** Find a short, distinctive role within this person's own references. Keep
 * the full wording in the source panel, including caveats and alternate names. */
const roleTerms = [
  /line unit [a-z0-9-]+/i, /crash-test ghost|stamping-press ghost|laser-cutter ghost|elder spot-welder ghost/i,
  /command suit|press king|courier[- ]hub|fever sprinter|magnet crane/i,
  /analog hoarder|underground boss|union boss|information broker|vacuum nun|parking-garage kingpin/i,
  /3D printer|V8 zealot|side boss|political lackey|CRUMB FM|payphone fixer|Grand Recycler/i,
  /crisis negotiator|beat cop|patrol sergeant|appliance control|quartermaster|Dock 9/i,
  /quest mini-boss|quest boss|finale mini-boss|headquarters|master server|Torque's companion/i,
];

export function roleLabel(kind: string, references: string, fallback: string) {
  for (const pattern of roleTerms) {
    const term = pattern.exec(references)?.[0];
    if (term) return term.charAt(0).toUpperCase() + term.slice(1);
  }
  if (kind === 'setpiece') return 'Set piece';
  return fallback;
}

interface Target { name: string; detail: string; act: string | null }

/** The art team owns these names, image stems and proposed roles in BOSSES.md. */
function targetsOf(source: string) {
  const targets = new Map<string, Target>();
  for (const row of source.split(/\r?\n/)) {
    const base = /img\/([a-z0-9_-]+)\.jpg/.exec(row)?.[1];
    const name = /\*\*(.+?)\*\*/.exec(row)?.[1];
    if (!base || !name) continue;
    const cells = row.split('|').map((field) => field.trim()).filter(Boolean);
    const act = cells[1]?.match(/^([1-4]),/)?.[1];
    const placement = act ? 'act' + act : base.includes('finale') ? 'finale' : base.startsWith('mini_act3_') ? 'act3' : null;
    targets.set(bossCharacter(base), { name, detail: cells.at(-1) ?? '', act: placement });
  }
  return targets;
}

function asVoice(row: VoiceRow, detail?: CastCandidate): CastVoice {
  return {
    id: row.id, name: row.name, label: detail?.label ?? row.name,
    status: row.status, designPrompt: row.designPrompt ?? '',
    verdict: detail?.verdict ?? null, ownerNote: detail?.note ?? null, seed: detail?.seed ?? null,
  };
}

/** Use the Voice room's rows and round verdicts, including candidates without
 * a round. A generated log on disk is a reference when no live rounds exist. */
function voiceSource(db: Database.Database, root: string) {
  const logs = documents(castingDir(root));
  const playbook = logs.get('CASTING');
  logs.delete('CASTING');
  const voices = listVoices(db, 'gtai');
  const ids = [...new Set([...logs.keys(), ...voices.map((row) => row.characterId)])].sort();
  const roles = z.record(z.string(), z.string()).parse(readRoles(root));
  const art = z.record(z.string(), z.array(z.object({ file: z.string(), label: z.string() }))).parse(readArtMap(root));

  function forCharacter(id: string, name: string) {
    const bible = readBible(root, id);
    const role = roles[id] ?? bibleRole(bible);
    const rows = voices.filter((v) => v.characterId === id);
    const cast = rows.find((v) => v.status === 'cast') ?? null;
    const history = rows.length ? roundViews(db, 'gtai', id) : [];
    const rounds = history.map(({ round, candidates }) => ({
      roundNo: round.roundNo, brief: round.brief, sampleText: round.sampleText, model: round.model,
      status: round.status, ownerNote: round.ownerNote,
      voices: candidates.map((c) => asVoice(c.voice, c.candidate)),
    }));
    const winner = rounds.flatMap((r) => r.voices).find((v) => v.id === cast?.id);
    const log = history.length ? renderCastingLog({
      characterId: id, title: name, role, bibleExcerpt: null, art: [], rounds: history, cast, characters: [],
    }) : logs.get(id);
    const references = (art[id] ?? []).map(({ label }, n) => ({
      label, image: resolveArt(root, id, n)
        ? '/api/games/gtai/voice/casting/art?character=' + encodeURIComponent(id) + '&n=' + n
        : null,
    }));
    return {
      role, bible, log, references, rounds, voiceCount: rows.length,
      voice: winner ?? (cast ? asVoice(cast) : null),
    };
  }
  return { ids, playbook, logs, forCharacter };
}

export function castSources(db: Database.Database, root: string) {
  const looksFile = path.join(root, 'games/gtai/cast/looks.json');
  const looks = z.record(z.string(), castLookSchema).parse(fs.existsSync(looksFile) ? readLaneJsonFile(looksFile) : {});
  const pitch = readPitch('gtai', root).text.split(/\r?\n/).map((row) => row.trim());
  const guide = document(bossTargetFile(root));
  const targets = targetsOf(guide);
  const bosses = documents(path.join(root, 'games/gtai/bosses'));
  const casting = voiceSource(db, root);
  const library: CastDoc[] = [];
  if (casting.playbook) library.push({ title: 'Casting playbook', text: casting.playbook });
  if (guide) library.push({ title: 'Boss targets', text: guide });
  for (const key of ['brain', 'feel', 'next', 'spar']) {
    const text = bosses.get(key);
    if (text) library.push({ title: text.split(/\r?\n/)[0]?.replace(/^# /, '') ?? key, text });
  }
  return { looks, pitch, targets, bosses, casting, library };
}

export type CastSources = ReturnType<typeof castSources>;

/** Specific rows, never a keyword search across the full pitch. A passing
 * mention in another person's brief is not a role or an act assignment. */
export function pitchRole(name: string, rows: string[]) {
  return rows.find((row) => {
    if (row.startsWith('| **')) {
      const first = row.split('|')[1];
      return first?.includes('**' + name + '**') || first?.includes('**' + name + ':');
    }
    return /^\*\*(Protagonist|Human antagonist)\*\*/.test(row) && row.includes('**' + name + '**');
  });
}

export function pitchExcerpt(id: string, name: string, source: CastSources) {
  // The cast reset retired the early protagonist sketch. Read his premise
  // and current quest opening instead.
  const row = id === 'rivet'
    ? source.pitch.find((entry) => entry.startsWith('- **Rivet** is '))
    : pitchRole(name, source.pitch);
  const detail = row?.split('|').map((s) => s.trim()).filter(Boolean).join(' · ');
  const start = new Map([
    ['don-fax', 'Don Fax leads'], ['rivet', 'Rivet at the start'],
    ['scientist', 'Discovery:'], ['general-krump', 'Finale boss: General Krump'],
  ]).get(id);
  const notes = source.pitch.filter((line) => line.startsWith('- **' + name + ':**')
    || line.startsWith('- **' + name + '** (') || (start && line.startsWith('- **' + start)));
  return [detail, ...notes].filter(Boolean).join('\n\n');
}
