/**
 * The production steps of a record with what was said about each: written or not, whether its test passed, and the
 * newest judge's problem and proposed fix in the judge's own words with the rubric tags cut off. Same verdict rule as
 * the room (`read/l1/catalog.ts`): newest verdict per step, a failed one takes "done" back to "partial", and a verdict
 * on other content than today's is marked as older.
 */
import type { GraphStep } from '@/lib/floor/model/l2/graph';
import { getCatalogPipeline } from '@/lib/catalog/pipeline-registry';
import { listArtifactVerdicts } from '@/lib/pipeline-artifacts-db';
import { listVerdicts, type JudgeVerdict } from '@/lib/status/judge-verdicts-db';

/** What each step answers, for a reader who sees it unwritten. Keyed by the pipeline's own step names. */
const FOR: Readonly<Record<string, string>> = {
  'Concept Brief': 'What it is and what the player should feel.',
  'State Graph': 'The states and what moves between them.',
  'Blackboard Schema': 'What the character remembers and who writes it.',
  'Transition Rules': 'The exact rule for each change of state, and which one wins.',
  'Hook Points': 'The animation, effect and sound that start in each state.',
  Persistence: 'What survives a save and a reload.',
  'Navigation Graph': 'Which screen leads to which, and the way back.',
  'Component Inventory': 'The parts each screen is built from.',
  'Input Mapping': 'The button for each action on each screen.',
  'Transitions / Animation': 'How one screen replaces another.',
  'VFX / SFX Juice': 'The sound and motion of a press, an open and a close.',
  Accessibility: 'Contrast, text size, focus order and motion options.',
  Localization: 'Every line of text with its translations.',
  'Branch Graph': 'Who says what, and where each answer leads.',
  'Conditions & Effects': 'What a line needs and what it changes.',
  'Skill Checks': 'The attributes that open or close an answer.',
  'VO Script': 'The spoken lines and how they are read.',
  Camera: 'Where the camera stands for each line.',
  'Subtitles & Choices UI': 'How lines and answers are shown.',
  'Story Graph': 'The beats, choices and endings, and what leads to what.',
  'Impact Walk': 'What changes elsewhere when a beat changes.',
  Trigger: 'What starts the lesson.',
  'Lock / Sandbox': 'Which controls are taken away while it runs.',
  'Step Sequence': 'What the player is asked to do, in order.',
  'Success / Skip / Fail': 'Every way the lesson can end.',
  'Pointer / Highlight 2D': 'The mark that points at the control.',
  'VFX / Audio Cue': 'What the player sees and hears on success.',
  VO: 'The coach\u2019s lines.',
  Telemetry: 'What is counted, to see if the lesson works.',
  'Action Mapping': 'The button for every action.',
  'Context Stack': 'Which buttons work in play, in dialogue and in menus.',
  'Deadzone & Haptics': 'Stick feel and vibration.',
  'Rebinding UI': 'How a player changes a button.',
  'Input Glyphs': 'The button pictures shown on screen.',
  'Tutorial Prompts': 'When each control is taught.',
  'Platform Cert': 'The console rules it must meet.',
  'Icon 2D Art': 'The icon.',
  'Test Gate': 'The automatic test that proves it in the engine.',
  'UE Packaging': 'The files the engine needs.',
};

/** `[rubric v4+canon] [median-of-3: 83,83,85] <problem> FIX: <fix>` as its two halves. */
export function splitFindings(raw: string): { problem?: string; fix?: string } {
  const t = raw.replace(/^(\s*\[[^\]]*\])+\s*/, '').trim();
  const i = t.search(/\bFIX:\s*/);
  // The store cuts a finding at a fixed length: a text that stops mid-sentence says so.
  const cut = (x: string) => (raw.length >= 1500 && /[\w,]$/.test(x) ? `${x}\u2026` : x);
  const problem = i < 0 ? cut(t) : t.slice(0, i).trim();
  const fix = i < 0 ? '' : cut(t.slice(i).replace(/^FIX:\s*/, '').trim());
  return { ...(problem ? { problem } : {}), ...(fix ? { fix } : {}) };
}

/** What a stored failure reason says, without its marker word. */
function reasonOf(raw: string | undefined): string | undefined {
  const t = raw?.replace(/^(UNGRADED|TEMPLATE|SOURCED)\b[\s:\u2014-]*/, '').trim();
  return t ? t.slice(0, 1200) : undefined;
}

export function recordSteps(catalogId: string, entityId: string): GraphStep[] {
  const pipeline = getCatalogPipeline(catalogId);
  if (!pipeline) return [];
  const rows = new Map(listArtifactVerdicts(catalogId, entityId).map((a) => [a.step, a]));
  const judged = new Map<string, JudgeVerdict>();
  for (const v of listVerdicts(catalogId)) {
    if (v.entityId !== entityId) continue;
    const have = judged.get(v.step);
    if (!have || (v.judgedAt ?? '') > (have.judgedAt ?? '')) judged.set(v.step, v);
  }
  return pipeline.steps.map(({ label }) => {
    const a = rows.get(label);
    const purpose = FOR[label];
    if (!a) return { label, state: 'missing', ...(purpose ? { for: purpose } : {}) };
    const j = judged.get(label);
    const reason = reasonOf(a.reason);
    return {
      label,
      state: a.status === 'pass' && j?.verdict !== 'fail' ? 'done' : 'partial',
      ...(purpose ? { for: purpose } : {}),
      ...(a.status !== 'pass' && reason ? { reason } : {}),
      ...(j ? { verdict: j.verdict, score: j.score, ...splitFindings(j.findings) } : {}),
      ...(j?.contentHash && a.contentHash && j.contentHash !== a.contentHash ? { stale: true } : {}),
    };
  });
}

/** How many steps of each entity are written, in one read per catalog. */
export function writtenCounts(catalogId: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of listArtifactVerdicts(catalogId)) out.set(a.entityId, (out.get(a.entityId) ?? 0) + 1);
  return out;
}
