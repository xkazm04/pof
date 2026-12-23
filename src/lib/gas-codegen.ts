/* ══════════════════════════════════════════════════════════════════════════
   The authored shape of an ability spec: attributes, effects, tag rules, loadout.
   The C++ comes from the prompt in `@/lib/ability/effect-codegen-prompt`.
   ══════════════════════════════════════════════════════════════════════════ */

export type AttrCategory = 'meta' | 'vital' | 'primary' | 'combat' | 'progression';

export interface EditorAttribute {
  id: string;
  name: string;
  category: AttrCategory;
  defaultValue: number;
  clampMin?: number;
  clampMax?: string; // string to allow "MaxHealth" references
}

export type EffectDuration = 'instant' | 'duration' | 'infinite';

export interface EditorEffect {
  id: string;
  name: string;
  duration: EffectDuration;
  durationSec: number;
  cooldownSec: number;
  color: string;
  modifiers: { attribute: string; operation: 'add' | 'multiply'; magnitude: number }[];
  grantedTags: string[];
}

export interface TagRule {
  id: string;
  sourceTag: string;
  targetTag: string;
  type: 'blocks' | 'cancels' | 'requires';
}

export interface GASLoadoutSlot {
  id: string;
  slot: number;
  abilityName: string;
  iconColor: string;
  cooldownTag: string;
}
