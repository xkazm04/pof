/**
 * What a production step is for, on the pages that say so beside every step (`pipeline`). The words themselves live in
 * `read/stepPurpose.ts`, keyed by catalog and step; this list adds the steps whose purpose reads as a topic
 * ("This step is about the roll") and not as a decision.
 */
import type { RuleStep } from '@/lib/floor/model/l2/rules';
import { stepPurpose } from '../stepPurpose';

/** The rest of the steps of the `pipeline` catalogs, for the line that says what a step is for. */
const ALSO: Readonly<Record<string, string>> = {
  'Family Brief': 'the look every icon of the set shares', Taxonomy: 'which icons there are, and in which families', Atlas: 'how the icons are laid out on one sheet',
  'Surface Type': 'how it sounds and marks when touched', 'Shader Graph': 'how the material is wired', Parameters: 'the numbers an artist may turn', Maps: 'which textures it uses', 'LOD/Perf Budget': 'what it may cost to draw', 'Instance Library': 'its variants',
  'Data Binding': 'which game value it shows', 'State Logic': 'when its look changes', Wireframe: 'where everything sits',
  Behavior: 'what each layer does, and when', 'Mesh / Sprite': 'the shape of its particles', 'Sound Hook': 'what is heard with it', 'GPU / LOD Budget': 'what it may cost, near and far', Variants: 'its other sizes and colours',
  Interaction: 'what the player can do with it', '3D & LODs': 'its model, near and far', 'Collision & Physics': 'how it blocks, falls and breaks', 'Destruction States': 'how it looks as it breaks', 'Loot on Destroy': 'what drops out of it', 'VFX / Audio': 'what is seen and heard when it is used',
  'State Schema': 'what a save remembers', 'Versioning & Migration': 'how old saves keep working', 'Save Triggers': 'when the game saves', 'Cloud / Local Storage': 'where saves are kept', 'Conflict Resolution': 'which save wins when two disagree', 'Corruption Recovery': 'what happens to a broken save', 'Slots UI': 'the screen where a save is picked', 'Load-Time Budget': 'how long a load may take',
  'Concept 2D': 'the drawing the model is built from', 'Face Gate 2D': 'whether the drawn face is good enough to build on', '3D Generation': 'the model', 'Face Gate 3D': 'whether the face survived as a model', 'Rig & Clips': 'the skeleton and its first moves', 'UE Import': 'getting it into the engine', Apparel: 'loose cloth', 'Playable Wire': 'how it answers the controls', 'Game-Tier Convert': 'a model light enough for a game', Skins: 'its other looks', 'Visual Gate': 'whether it looks right in the running game',
  'Mesh + Skeleton': 'the body every clip plays on', 'Mixamo Source': 'where the clips come from', 'Import Mixamo Clips': 'which clips are brought in', 'IK Rigs': 'how a clip is fitted to another body', 'Retarget Clips': 'the clips, fitted to this body', 'Blend Space Grid': 'which clip plays at which speed and direction', 'PoFEditor Build': 'the editor tool that wires it', ABP_VSPlayer: 'what drives the body in play', 'AM_Roll Montage': 'the roll', 'Playable Gate': 'whether it feels right in the hand',
};
/** What a step is for, as the end of "This step is about ...". */
export const purposeOf = (step: string, catalogId?: string): string | undefined => stepPurpose(step, catalogId) ?? ALSO[step];

/** Fills in what an unstarted step decides where the reader has not; `readSteps` already does it for its catalog. */
export const withPurpose = (steps: readonly RuleStep[], catalogId?: string): RuleStep[] => steps.map((x) => {
  const what = x.state === 'missing' && x.reason === 'Not started.' ? stepPurpose(x.name, catalogId) : undefined;
  return what ? { ...x, reason: `Not started. This step decides ${what}.` } : x;
});

/** The few steps the pipeline names after an engine file, for the page (the pipeline's own label stays the key everywhere else). */
const SAID: Readonly<Record<string, string>> = { 'PoFEditor Build': 'Editor tool', ABP_VSPlayer: 'Animation driver', 'AM_Roll Montage': 'The roll' };
export const stepSaid = (step: string): string => SAID[step] ?? step;
