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

export const withPurpose = (steps: readonly RuleStep[]): RuleStep[] =>
  steps.map((x) => (x.state === 'missing' && x.reason === 'Not started.' && DECIDES[x.name] ? { ...x, reason: `Not started. This step decides ${DECIDES[x.name]}.` } : x));
