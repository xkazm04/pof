/**
 * Server-only: the arena's other test runs and its stations, for a game whose files Poof reads. Every session is read (no cut)
 * from the game's folder, its lanes and the engine's user folder; what can not be read is a note.
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveSources } from '@/lib/games/combatLab/combatSources';
import { readStations } from '@/lib/games/combatLab/readStations';
import type { SourceDir } from '@/lib/games/combatLab/readCombatLab';
import type { CombatSession, FloorCombat } from '@/lib/floor/model/combat';
import { gameRootFor } from '@/lib/games/gameRoot';
import { jsonOf } from '@/lib/floor/doorText';
import { dependOn, fileStamp } from '../deps';
import type { FloorGame } from '../game';
import { titleOf } from '../l2/entry';
import { lanesOf } from '../sources';
import { changedAt } from './history';
import { labOf } from './known';
import { sessionFacts, stationFacts } from './words';

const MAX_BYTES = 2_000_000;

function sourcesOf(game: FloorGame) {
  const lab = labOf(game);
  if (!lab) return undefined;
  const set = resolveSources(lab.cfg, gameRootFor(lab.id), lanesOf(lab.id), 'auto');
  return set ? { cfg: lab.cfg, sources: set.selected } : undefined;
}

/** The names of a folder's JSON files; the read depends on each of them. */
function jsonIn(dir: string): string[] {
  const list = (): string[] => { try { return fs.readdirSync(dir).filter((n) => n.toLowerCase().endsWith('.json')).sort(); } catch { return []; } };
  const names = list();
  dependOn(`combat-dir:${dir}`, () => list().map((n) => `${n}=${fileStamp(path.join(dir, n))}`).join(','));
  return names;
}

const where = (s: SourceDir): string => (s.id === 'main' ? '' : ` (${s.telemetryDirs ? 'played on this computer' : s.label})`);

/** The session files whose date may have to come from a history. */
export function sessionFiles(game: FloorGame): { root: string; rel: string }[] {
  const from = sourcesOf(game);
  if (!from) return [];
  return from.sources.filter((s) => !s.telemetryDirs).flatMap((s) => from.cfg.telemetryDirs.flatMap((rel) => jsonIn(path.join(s.root, rel)).map((name) => ({ root: s.root, rel: `${rel}/${name}` }))));
}

export function combatSessions(game: FloorGame, notes: string[]): CombatSession[] {
  const from = sourcesOf(game);
  if (!from) return [];
  const out: CombatSession[] = [], seen = new Set<string>();
  for (const s of from.sources) {
    for (const rel of s.telemetryDirs ?? from.cfg.telemetryDirs) {
      for (const name of jsonIn(path.join(s.root, rel))) {
        const file = `${rel}/${name}`, abs = path.join(s.root, rel, name);
        let text: string, doc: unknown;
        try {
          if (fs.statSync(abs).size > MAX_BYTES) throw new Error('too large');
          text = fs.readFileSync(abs, 'utf8');
          const json = jsonOf(text.replace(/^\uFEFF/, ''));
          if (!json.ok) throw new Error(json.error);
          doc = json.data;
        } catch {
          notes.push(`The test run ${file}${where(s)} can not be read.`);
          continue;
        }
        // Lanes carry copies of the same run: it is shown once.
        if (seen.has(`${name}\u0000${text}`)) continue;
        seen.add(`${name}\u0000${text}`);
        const facts = sessionFacts(doc);
        if (!facts.length) { notes.push(`${file}${where(s)} holds nothing Poof knows how to show.`); continue; }
        const said = (doc as { ranAt?: unknown }).ranAt;
        const own = typeof said === 'string' && !Number.isNaN(Date.parse(said)) ? new Date(said).toISOString() : undefined;
        const history = own || s.telemetryDirs ? null : changedAt(s.root, file);
        const stem = name.replace(/\.json$/i, '').replace(/^arena[-_]|[-_]telemetry$/gi, '');
        out.push({
          id: s.id === 'main' ? file : `${s.id}:${file}`, title: `Arena test: ${titleOf(stem).toLowerCase()}${where(s)}`, file,
          ranAt: own ? { iso: own, from: 'file' } : history ? { iso: history, from: 'history' } : null, facts,
        });
      }
    }
  }
  return out.sort((a, b) => (b.ranAt?.iso ?? '').localeCompare(a.ranAt?.iso ?? '') || a.title.localeCompare(b.title));
}

export function combatArena(game: FloorGame, notes: string[]): FloorCombat['arena'] {
  const from = sourcesOf(game);
  const dir = from?.cfg.stationsDir;
  if (!from || !dir) return [];
  for (const s of from.sources.filter((x) => !x.telemetryDirs)) jsonIn(path.join(s.root, dir));
  return readStations(dir, from.sources).items.flatMap((st) => {
    if (st.unreadable) { notes.push(`The arena file ${dir}/${st.file} can not be read.`); return []; }
    return [{ name: st.name ?? titleOf(st.id ?? st.file.replace(/\.json$/i, '')), facts: stationFacts(st) }];
  });
}
