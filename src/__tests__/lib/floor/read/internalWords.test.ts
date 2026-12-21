import { describe, expect, it } from 'vitest';
import { internalWords, isInternalWording, readable } from '@/lib/floor/read/internalWords';

/** Strings as the games' databases and registers hold them (2026-12-21). */
const INTERNAL = [
  'bLootDispensed on UARPGLootDropComponent', '/Script/jinx.JinxLocomotionComponent', 'stateMinDwell', 'State.Dazed / UGE_Gen_Dazed', 'shot_* cues',
  'C:\\Users\\someone\\Documents\\Unreal Projects', '$GODOT_BIN', 'FinalValue = BaseValue \u00d7 CurveTable->Eval(Level)', 'HealthPct <= 0.0',
  'res://boot/prologue/prologue.tscn', 'data/tables/signature_kills.json', 'rivet_strike.png is 3 frames across', '--duel-kit: jab, backhand, slam.',
  'EEnemyArchetype::Brute', 'Cutscene.PrologueTheFall.End', 'Bound to key 1; realized in UE as UGA_ForcePush + UGE_Cooldown_ForcePush.', 'n49 melee: arcs', 'commit 22d372170',
  '/Game/Materials/MI_WeatheredStone', 'npm run validate', 'ResetEngagement() clears it', 'IA_PrimaryAttack', 'health <= 50 && armed',
  'docs/quests/ does not exist', 'State.AI.Attack', 'AARPGHUD', 'the plan in pof/games/',
];
const READABLE = [
  'Q1: Dock 9', '3D & Rig', 'McCoy', '9mm pistol', 'MacLeod and DeLorean', 'line unit L9-04', 'AoE and DoT', 'DPS, HP and NPCs', 'YouTube and PlayStation', 'PoE2-style affixes',
  'Health < 50% HP', 'Act 1/2', 'and/or', '24/7', 'M4A1', 'AK-47', 'H.G. Wells', 'He stops. Then he runs.', 'e.g. a guard', '60 Hz', '5 m/s', 'pre-emptive', 'a well-lit yard',
  '$500 and a car', 'UE5', 'Level 5 (boss)', 'x1.5', 'T-800', 'WASD', 'Dr.No', 'signature kill: claw rake', '190\u00d7320', 'facade', 'defaced', 'N7', 'W-07', 'Mr. O\u2019Neill', 'walk/run/strike', 'the metro-cop on the corner', 'Walk / run / hit / fall',
];

describe('internal wording', () => {
  it.each(INTERNAL)('catches %s', (t) => expect(isInternalWording(t)).toBe(true));
  it.each(READABLE)('leaves %s alone', (t) => expect(internalWords(t)).toEqual([]));
  it('names what it found, once each, in reading order', () => {
    expect(internalWords('uses SKM_Manny, AARPGNPCActor and SKM_Manny')).toEqual(['SKM_Manny', 'AARPGNPCActor']);
    expect(isInternalWording(undefined)).toBe(false);
  });
  it('takes a hyphenated id for a code name only when a record is called that', () => {
    const ids = new Set(['metro-cop', 'rivet']);
    expect(internalWords('metro-cop, a well-lit yard, Rivet and a metro-cop-like coat', ids)).toEqual(['metro-cop']);
    expect(readable('The young officer (metro-cop). He shoots.', ids)).toBe('The young officer. He shoots.');
  });
  it('keeps what a reader can read and never rewords it', () => {
    expect(readable('A plate-armored officer (AARPGNPCActor, SKM_Manny). He holds the gate.')).toBe('A plate-armored officer. He holds the gate.');
    expect(readable('Shoves the target back; light damage. Realized as UGA_ForcePush.')).toBe('Shoves the target back; light damage.');
    expect(readable('He holds the gate.')).toBe('He holds the gate.');
    expect(readable('UGA_ForcePush')).toBeUndefined();
    expect(readable('')).toBeUndefined();
  });
});
