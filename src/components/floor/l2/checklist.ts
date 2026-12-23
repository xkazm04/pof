/**
 * A quest-map node's completion checklist (prototype `story.js` `checks`): Plot, Built, Cast, Place, Trigger,
 * Voice lines, Voices cast, Reward, Autosave, Tested, each with the source that says so. Pure. Every rule reads the
 * node, its map and the line table; `unknown` means nothing measures it and never counts as missing.
 */
import type { JsonValue } from '@/lib/floor/types';
import { asRec, stateLook } from './parts';
import { type QGraph, type QNode, type QuestMapItem, nodeStr, relation, shortTitle } from './questGraph';

export type CheckValue = string | { pick: string; label: string } | { strong: string };
export interface Check { key: string; label: string; state: string; value: CheckValue[]; source: string }

export interface LineStats { n: number; voiced: number; unknown: number; cast: number; speakers: Map<string, number> }

export interface CheckInputs {
  d: QuestMapItem;
  n: QNode;
  g: QGraph;
  /** Every questmap of the game by key (for a quest node's own map). */
  maps: ReadonlyMap<string, QuestMapItem>;
  lines: LineStats | null;
  /** The game has a line table at all. */
  lineTable: boolean;
  giverName?: string;
  /** The quest's own L1 row: its quest-level facets (dialogue, rewards, in engine). */
  questRow?: { facets: { key: string; label: string; source: string }[]; coverage: Record<string, string> };
}

type R = Record<string, JsonValue>;
const rec = (x: unknown): R => (x && typeof x === 'object' && !Array.isArray(x) ? (x as R) : {});
const list = (x: unknown): JsonValue[] => (Array.isArray(x) ? x : []);
const fmt = (v: JsonValue | undefined) => (typeof v === 'number' ? v.toLocaleString('en-US') : String(v ?? ''));
const t = (v: string): CheckValue[] => [v];

export function checks({ d, n, g, maps, lines, lineTable, giverName, questRow }: CheckInputs): Check[] {
  const nr = asRec(n);
  const inc = g.incoming(n.id), out = g.outgoing(n.id), src = n.source ?? '';
  const own = maps.get(n.id);
  const fromQuest = /^quest\.json|\/quest\.json/.test(src) || (n.kind === 'quest' && !!(rec(own).acceptance ?? rec(d).acceptance));
  const proposed = n.state === 'proposed';
  const isStatus = /^status /.test(src);
  const c: Check[] = [];
  const add = (key: string, label: string, state: string, value: CheckValue[], source: string) => c.push({ key, label, state, value, source });
  const objective = rec(nr.objective);

  // Plot
  if (nr.objective || (fromQuest && n.summary)) add('plot', 'Plot', 'done', t(nr.objective ? 'Scene + objective' : 'Summary written'), src);
  else if (proposed) add('plot', 'Plot', 'partial', t('Outline only'), src);
  else if (n.summary && !isStatus) add('plot', 'Plot', 'done', t('Summary written'), src);
  else add('plot', 'Plot', 'unknown', t('Title only'), src || 'no story source');

  // Built: the node itself
  add('build', 'Built', proposed ? 'missing' : n.state, t(proposed ? 'Plan only, not built' : stateLook(n.state).look.word), src);

  // Cast
  const chars = list(nr.characters);
  const giver = nodeStr(n, 'giver');
  const cast = chars.length + (giver && !chars.some((x) => (typeof x === 'string' ? x : rec(x).id) === giver) ? 1 : 0);
  if (cast) add('cast', 'Cast', proposed ? 'partial' : 'done', t(`${cast}${cast === 1 ? ' character' : giver ? '' : ' characters'}${giver ? ` · giver ${giverName ?? giver}` : ''}`), src);
  else add('cast', 'Cast', 'unknown', t('None recorded'), src);

  // Locality
  const kids = n.kind === 'quest' ? (own?.nodes ?? d.nodes.filter((x) => x.parent === n.id)) : [];
  const places = [...new Set(kids.map((x) => nodeStr(x, 'zone')).filter(Boolean))];
  const where = nodeStr(n, 'zone') ?? (typeof objective.location === 'string' ? objective.location : '') ?? '';
  const whereText = where || (places.length ? `${places.length} places` : '');
  if (whereText) add('place', 'Place', proposed ? 'partial' : 'done', t(whereText), src);
  else add('place', 'Place', 'unknown', t('None recorded'), src);

  // Trigger / conditions
  if (inc.length) {
    const on = inc.filter((a) => !g.back.has(a)), again = inc.filter((a) => g.back.has(a));
    const one = (a: (typeof inc)[number]): CheckValue[] => [`${relation(a, false, g.back.has(a))} `, { pick: a.from, label: shortTitle(g.at(a.from)) }];
    // Several ways in stand one under another below the checklist; the line only counts them.
    const v: CheckValue[] = on.length > 1 ? t(`${on.length} ways in, listed below`) : on.length ? one(on[0]) : t('The first step');
    if (again.length === 1) v.push('. ', ...one(again[0]));
    add('trigger', 'Trigger', inc.every((a) => a.proposed) ? 'partial' : 'done', v, inc.map((a) => a.source).join('; '));
  } else if (g.unlinked.includes(n.id)) add('trigger', 'Trigger', 'unknown', t('Unordered in sources'), d.unlinkedNote ?? '');
  else add('trigger', 'Trigger', 'unknown', t('No incoming link'), src);

  // Voice lines and casting (the lines themselves are edited on L3)
  if (lines) {
    add('voice', 'Voice lines', lines.voiced === lines.n ? 'done' : lines.unknown ? 'unknown' : lines.voiced ? 'partial' : 'missing', [{ strong: String(lines.voiced) }, ` of ${lines.n} with a final voice`], 'L1 dialogue (voice_lines, voice_takes)');
    add('cast-voice', 'Voices cast', lines.cast === lines.n ? 'done' : lines.cast ? 'partial' : 'missing', [{ strong: String(lines.cast) }, ` of ${lines.n} lines`], 'L1 dialogue speakerCast (voice_voices)');
  } else if (lineTable) add('voice', 'Voice lines', 'unknown', t(n.kind === 'unlock' ? 'Not a scene' : 'No line table'), 'no line table holds this node');

  // Reward
  const rw = rec(rec(own).reward ?? (n.id === d.l1.id ? rec(d).reward : undefined));
  const unl = out.filter((a) => a.type === 'unlocks');
  if (Object.keys(rw).length) add('reward', 'Reward', 'done', t([rw.cash !== undefined ? `${fmt(rw.cash)} cash` : '', list(rw.unlocks).length ? `${list(rw.unlocks).length} unlocks` : ''].filter(Boolean).join(' · ')), 'quest.json reward');
  else if (unl.length) add('reward', 'Reward', 'done', t(`${unl.length} unlock${unl.length > 1 ? 's' : ''}`), unl[0].source);
  else if (n.kind === 'unlock') add('reward', 'Reward', 'done', t('This node is a reward'), src);
  else if (n.parent || /^qbeat:/.test(n.id)) add('reward', 'Reward', 'n/a', t('Paid on the quest'), 'quest.json reward is quest-level, not per beat');
  else add('reward', 'Reward', 'unknown', t('None recorded'), src);

  // Autosave, where the map counts autosaves
  const autos = rec(rec(d).counts).autosaves ?? rec(rec(own).counts).autosaves;
  if (autos) {
    if (nr.autosave) add('save', 'Autosave', 'done', t('Checkpoint here'), String(nr.autosave));
    else if (nr.lines !== undefined || n.kind === 'quest') add('save', 'Autosave', 'n/a', t(n.kind === 'quest' ? `${fmt(autos)} in the quest` : 'None here'), src);
  }

  // Tested: acceptance steps, else a bot run named on the edges
  const acc = list(rec(own ?? (n.id === d.l1.id ? d : undefined)).acceptance).map(rec);
  const bot = inc.concat(out).find((a) => /bot run/i.test(a.source));
  if (acc.length) {
    const ig = acc.find((x) => x.key === 'inGame');
    const pass = acc.filter((x) => x.status === 'pass').length;
    add('tested', 'Tested', String(ig?.status ?? 'unknown'), t(ig ? 'Checked in the running game' : `${pass} of ${acc.length} checks passed`), `quest acceptance steps: ${acc.map((x) => `${String(x.label)} ${String(x.status)}`).join(', ')}`);
  } else if (bot) add('tested', 'Tested', 'partial', t('Bot run only'), bot.source);
  else add('tested', 'Tested', 'unknown', t('No test recorded'), isStatus ? 'status snapshot holds no test per beat' : src);

  // The quest's own L1 coverage, quest-level
  if (questRow) {
    const words: Record<string, string> = { dialogue: 'Dialogue', rewards: 'Rewards', inEngine: 'In engine' };
    for (const f of questRow.facets.filter((x) => words[x.key])) {
      const st = questRow.coverage[f.key] ?? 'unknown';
      add(`q-${f.key}`, words[f.key], st, t('The whole quest'), `quest-level L1 coverage: ${f.label} · ${f.source}`);
    }
  }
  return c;
}
