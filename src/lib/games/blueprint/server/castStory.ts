import { parseQuestPackage } from '@/lib/catalog/pipelines/contracts/contractsParse';
import { listQuestIds } from '@/lib/catalog/pipelines/contracts/contractsRead';
import { ACT_SOUL, BASELINE_VARIABLES, ENDING_NODE } from '@/lib/games/gtai-quest/campaignBaseline';
import { loadLedger } from '@/lib/games/gtai-quest/loadContext';
import type { QuestPackage } from '@/lib/games/gtai-quest/types';
import { campaignMapOf } from '@/lib/games/story/campaignMap';
import type { CastGroup, CastLine, CastLink, CastPerson } from '../cast';
import { pitchRole, plain, type CastSources } from './castSources';

function readPackages(root: string) {
  const folders = listQuestIds(root);
  const packages = loadLedger(root).map((row) => {
    const parsed = parseQuestPackage(row, row.id);
    if (!parsed.ok) throw new Error('Cannot read ' + row.id + ' — ' + parsed.error);
    return parsed.data;
  });
  const missing = folders.filter((id) => !packages.some((p) => p.id === id));
  if (missing.length) throw new Error('Missing or invalid quest packages — ' + missing.join(', '));
  return packages;
}

/** Project the Voice queue's source packages directly. This leaves both the
 * queue and its take approvals intact, even on a newly created database. */
function linesFor(ledger: QuestPackage[], id: string): CastLine[] {
  return ledger.flatMap((quest) => quest.lines.filter((l) => l.speaker === id).map((line) => {
    const beat = quest.beats.find((b) => b.lineIds.includes(line.id));
    return {
      questId: quest.id, lineId: line.id, text: line.text, purpose: [...line.purpose],
      beatId: beat?.id ?? null, beatTitle: beat?.title ?? null,
    };
  }));
}

/** These character associations are editorial readings of named beats.
 * The graph has no canonical assignment field. Resolve every node on read. */
const beatReadings: Record<string, [string, string, string][]> = {
  rivet: [
    ['prologue.line-accident', 'Pitch premise', 'Rivet survives the line accident.'],
    ['prologue.police-takedown', 'Pitch premise', 'The police meet Rivet at the factory.'],
    ['clock-out.tutorial', 'Pitch premise', 'The player takes control of Rivet.'],
    ['act1.krump-radio', 'Pitch proposal', 'Krump offers Rivet work.'],
    ['act2', 'Pitch inference', 'Rivet takes contracts from both sides.'],
    ['act3.twist', 'Pitch premise', 'Rivet discovers who is behind the sabotage.'],
    ['act3.betrayal', 'Named beat', 'A friendly boss betrays Rivet.'],
    ['finale.pentagon-raid', 'Pitch premise', 'Rivet leads the raid.'],
    [ENDING_NODE, 'Open ending', 'The final punchline remains open.'],
  ],
  'general-krump': [
    ['act1.krump-radio', 'Named beat', 'Krump first appears on the radio.'],
    ['act2', 'Pitch proposal', 'Krump and the bosses start naming the same targets.'],
    ['act3.twist', 'Pitch inference', 'Krump directs CLEAN SWEEP in the pitch.'],
    ['act3.krump-hostile', 'Proposed beat', 'Krump turns on Rivet.'],
    ['act4', 'Pitch proposal', 'The four souls face Krump’s forces.'],
    ['finale.pentagon-raid', 'Boss design', 'Krump confronts Rivet in his command suit.'],
    [ENDING_NODE, 'Open ending', 'Krump might surrender on live radio.'],
  ],
  'metro-cop': [['clock-out.tutorial', 'Casting inference', 'Several beat cops share this voice.']],
};

function proposedActs(row: string) {
  const acts = new Set<string>();
  const role = row.split('|').at(-2) ?? '';
  for (const match of role.matchAll(/\bacts? ([1-4])(?:[-–]([1-4]))?/gi)) {
    acts.add('act' + match[1]);
    if (match[2]) acts.add('act' + match[2]);
  }
  if (/\bfinale\b/i.test(role)) acts.add('finale');
  return acts;
}

export function castStory(root: string, source: CastSources) {
  const ledger = readPackages(root);
  const { graph, acts } = campaignMapOf(ledger);
  const nodes = new Map(graph.nodes.map((node, order) => [node.id, { ...node, order }]));
  const candidates = BASELINE_VARIABLES.find((variable) => variable.name === 'betrayer')?.values ?? [];
  function forCharacter(id: string, name: string, kind: string) {
    const lines = linesFor(ledger, id);
    const links: CastLink[] = [];
    function link(key: string, source: string, detail: string, beat?: { id: string; title: string }) {
      const node = nodes.get(key);
      const act = node?.lanes?.[0];
      if (!node || !act) return;
      links.push({
        node: key, act, actTitle: nodes.get(act)?.title ?? act, source, detail,
        beat: beat?.id ?? null, title: beat?.title ?? node.title ?? key,
      });
    }

    for (const quest of ledger) {
      const character = quest.characters.find((c) => c.id === id);
      const key = 'quest.' + quest.id;
      if (character) link(key, 'Quest roster', [quest.title, character.name, character.role].join(' · '));
      for (const beat of quest.beats) {
        const n = lines.filter((line) => line.questId === quest.id && line.beatId === beat.id).length;
        if (n) link(key + '.play', 'Speaker', n + (n === 1 ? ' line · ' : ' lines · ') + quest.title, beat);
        if (id === 'patch' && !n && /\bPatch\b/.test(beat.summary)) {
          link(key + '.play', 'Beat mention', beat.summary, beat);
        }
      }
    }
    for (const [act, soul] of Object.entries(ACT_SOUL)) {
      const flag = graph.variables.find((v) => v.name === 'soul_' + soul + '_unlocked');
      const writer = flag?.writers.find((key) => nodes.get(key)?.parent === act);
      if (writer && soul === id) link(writer, 'Proposed unlock', flag?.doc ?? name);
      if (writer && (id === 'scientist' || id === 'rivet')) {
        link(writer, 'Pitch inference', 'Dr. Kilohm helps Rivet discover the four ghosts.');
      }
      if (soul === id) link('finale.pentagon-raid', 'Pitch proposal', 'The proposed raid calls on all four souls.');
    }
    if (kind === 'prologue') link('prologue.police-takedown', 'Casting inference', 'Prologue role from the casting brief.');
    if (candidates.includes(id)) link('act3.betrayal', 'Open candidate', 'Only the owner can choose the betrayer.');
    for (const [key, basis, detail] of beatReadings[id] ?? []) link(key, basis, detail);
    const target = source.targets.get(id);
    if (target?.act && id !== 'general-krump') link(target.act, 'Boss proposal', target.detail);
    const row = pitchRole(name, source.pitch);
    if (row && kind !== 'boss') {
      for (const act of proposedActs(row)) {
        if (act === 'act3' && candidates.includes(id)) continue;
        if (!links.some((l) => l.act === act)) link(act, 'Pitch proposal', plain(row.split('|').at(-2) ?? row));
      }
    }
    const position = (link: CastLink) => nodes.get(link.node)?.order ?? Infinity;
    return { lines, links: links.sort((a, b) => position(a) - position(b)) };
  }

  function actGroups(people: CastPerson[]): CastGroup[] {
    const cast = people.filter((p) => p.game === 'gtai');
    const groups: CastGroup[] = acts.map(({ act, title }) => {
      const row = source.pitch.find((entry) => entry.startsWith('| ' + title + ' '));
      return {
        game: 'gtai', id: act, name: title, length: row?.split('|')[2]?.trim() || null,
        ids: cast.filter((p) => p.links.some((l) => l.act === act)).map((p) => p.id),
      };
    });
    groups.push({
      game: 'gtai', id: 'outside', name: 'Not placed', length: null,
      ids: cast.filter((p) => !p.links.length).map((p) => p.id),
    });
    return groups;
  }
  return { ledger, forCharacter, actGroups };
}
