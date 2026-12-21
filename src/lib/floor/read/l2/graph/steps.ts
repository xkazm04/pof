/**
 * The production steps of a record, graded and worded by the shared reader (`read/l2/stepGrade.ts`), so the page, its
 * room row and every other record page say the same of a step. A step nobody has started says what it answers.
 */
import type { RuleStep } from '@/lib/floor/model/l2/rules';
import { stepReader } from '../stepGrade';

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

export function recordSteps(catalogId: string, entityId: string): RuleStep[] {
  return stepReader(catalogId)(entityId).all.map((x) => (x.state === 'missing' && FOR[x.name] ? { ...x, reason: FOR[x.name] } : x));
}
