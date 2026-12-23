import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseUE5AbilitySystem } from '@/lib/ue5-source-parser';

let root: string;
const write = (name: string, text: string) => fs.writeFileSync(path.join(root, 'Source', 'Game', 'AbilitySystem', name), text);

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-ability-forms-'));
  fs.mkdirSync(path.join(root, 'Source', 'Game', 'AbilitySystem'), { recursive: true });
  fs.writeFileSync(path.join(root, 'Game.uproject'), '{}');
  write('ARPGGameplayTags.cpp', [
    'UE_DEFINE_GAMEPLAY_TAG_COMMENT(Ability_Fireball, "Ability.Fireball", "Says \\"boom\\"")',
    'UE_DEFINE_GAMEPLAY_TAG(Cooldown_Fireball, "Cooldown.Fireball");',
    'UE_DEFINE_GAMEPLAY_TAG_STATIC(State_Casting, "State.Casting");',
    '// UE_DEFINE_GAMEPLAY_TAG(Old_Tag, "Old.Tag");',
  ].join('\n'));
  write('GA_Fireball.h', 'UCLASS()\nclass UGA_Fireball final : public UARPGGameplayAbility\n{\n  float BaseDamage = 35.f;\n  float DashDistance = -120.f;\n};');
  write('GA_Fireball.cpp', '// AbilityManaCost = 99.f;\nAbilityManaCost = 20.f;\nAbilityCooldownTag = ARPGGameplayTags::Cooldown_Fireball;\nActivationOwnedTags.AddTag(State_Casting);');
  write('GA_Dash.h', 'UCLASS()\nclass GAME_API UGA_Dash : public UARPGGameplayAbility\n{\n};');
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe('parseUE5AbilitySystem reads the forms UE code uses', () => {
  it('reads every tag macro, and not one that is commented out', async () => {
    const { tags } = await parseUE5AbilitySystem(root);
    expect(tags.map((t) => [t.tagString, t.comment])).toEqual([
      ['Ability.Fireball', 'Says "boom"'], ['Cooldown.Fireball', ''], ['State.Casting', ''],
    ]);
  });

  it('reads an ability class with or without the module API macro', async () => {
    const { abilities } = await parseUE5AbilitySystem(root);
    expect(abilities.map((a) => a.className).sort()).toEqual(['UGA_Dash', 'UGA_Fireball']);
    expect(abilities.find((a) => a.className === 'UGA_Fireball')).toMatchObject({
      baseDamage: 35, dashDistance: -120, manaCost: 20, cooldownTag: 'Cooldown.Fireball', activationOwnedTags: ['State.Casting'],
    });
  });
});
