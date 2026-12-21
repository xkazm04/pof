/**
 * What a production step settles, for the steps of the encounter and pipeline catalogs. An unstarted step says what it
 * decides; the shared wording (`rules/words`) covers the steps it knows, this list the rest.
 */
import type { RuleStep } from '@/lib/floor/model/l2/rules';

const DECIDES: Readonly<Record<string, string>> = {
  'Encounter Layout': 'the shape of the room, its cover and its safe spots', 'Waves & Spawns': 'who arrives, when and where', 'Win/Loss Rules': 'how the fight ends and what a retry costs',
  Hazards: 'what the room itself does to the player', '3D / Terrain': 'the model of the place', 'Ambient / Audio': 'what the place sounds like',
  Council: 'which story idea is taken, out of those proposed', Plan: 'the beats, the cast and the goal', Guards: 'whether the plan breaks a rule of the game', Package: 'the new characters, their art and the lines to record', 'In-game': 'whether it plays in the running game',
  'Beat Sheet & Shot List': 'what happens, shot by shot', 'Blocking / Body Anim': 'who moves where, and when', 'Facial / Lipsync': 'what the faces do', VO: 'who speaks', Lighting: 'the light of each moment', VFX: 'the effects and when they fire',
  'Music & SFX': 'what is heard, and when', 'Skip / Replay Rules': 'what happens when the player skips it', 'Subtitles & Loc': 'its text on screen, in every language',
  'Lore Body': 'the text the player reads', 'Unlock Rules': 'when the player gets to read it', 'Cross-References': 'what else in the world it is tied to', Illustration: 'its picture', 'Spoiler Tagging': 'what stays hidden, and until when', 'Audio Sting': 'the sound of unlocking it',
  Accessibility: 'how it reads for every player', Localization: 'its text in every language',
};

/** The rest of the steps of the `pipeline` catalogs, for the line that says what a step is for. */
const ALSO: Readonly<Record<string, string>> = {
  'Concept Brief': 'what it is and why the game needs it', 'Family Brief': 'the look every icon of the set shares', Taxonomy: 'which icons there are, and in which families', Atlas: 'how the icons are laid out on one sheet',
  'Icon 2D Art': 'its small picture', 'Test Gate': 'how it is proven to work', 'UE Packaging': 'which files go into the game',
  'Surface Type': 'how it sounds and marks when touched', 'Shader Graph': 'how the material is wired', Parameters: 'the numbers an artist may turn', Maps: 'which textures it uses', 'LOD/Perf Budget': 'what it may cost to draw', 'Instance Library': 'its variants',
  'Data Binding': 'which game value it shows', 'State Logic': 'when its look changes', Wireframe: 'where everything sits', Animation: 'how it moves',
  Behavior: 'what each layer does, and when', 'Mesh / Sprite': 'the shape of its particles', Material: 'its surface', 'Sound Hook': 'what is heard with it', 'GPU / LOD Budget': 'what it may cost, near and far', Variants: 'its other sizes and colours',
  Interaction: 'what the player can do with it', '3D & LODs': 'its model, near and far', 'Collision & Physics': 'how it blocks, falls and breaks', 'Destruction States': 'how it looks as it breaks', 'Loot on Destroy': 'what drops out of it', 'VFX / Audio': 'what is seen and heard when it is used',
  'State Schema': 'what a save remembers', 'Versioning & Migration': 'how old saves keep working', 'Save Triggers': 'when the game saves', 'Cloud / Local Storage': 'where saves are kept', 'Conflict Resolution': 'which save wins when two disagree', 'Corruption Recovery': 'what happens to a broken save', 'Slots UI': 'the screen where a save is picked', 'Load-Time Budget': 'how long a load may take',
  'Concept 2D': 'the drawing the model is built from', 'Face Gate 2D': 'whether the drawn face is good enough to build on', '3D Generation': 'the model', 'Face Gate 3D': 'whether the face survived as a model', 'Rig & Clips': 'the skeleton and its first moves', 'UE Import': 'getting it into the engine', Apparel: 'loose cloth', 'Playable Wire': 'how it answers the controls', 'Game-Tier Convert': 'a model light enough for a game', Skins: 'its other looks', 'Visual Gate': 'whether it looks right in the running game',
  'Mesh + Skeleton': 'the body every clip plays on', 'Mixamo Source': 'where the clips come from', 'Import Mixamo Clips': 'which clips are brought in', 'IK Rigs': 'how a clip is fitted to another body', 'Retarget Clips': 'the clips, fitted to this body', 'Blend Space Grid': 'which clip plays at which speed and direction', 'PoFEditor Build': 'the editor tool that wires it', ABP_VSPlayer: 'what drives the body in play', 'AM_Roll Montage': 'the roll', 'Playable Gate': 'whether it feels right in the hand',
};
/** What a step is for, as the end of "This step is about ...". */
export const purposeOf = (step: string): string | undefined => DECIDES[step] ?? ALSO[step];

export const withPurpose = (steps: readonly RuleStep[]): RuleStep[] =>
  steps.map((x) => (x.state === 'missing' && x.reason === 'Not started.' && DECIDES[x.name] ? { ...x, reason: `Not started. This step decides ${DECIDES[x.name]}.` } : x));
