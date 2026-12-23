import { describe, expect, it } from 'vitest';
import { parseBlueprintJson } from '@/lib/blueprint-parser';
import { computeSemanticDiff } from '@/lib/blueprint-semantic-diff';
import { beginPlay, beginPlayBody, call, exec, node, transpile, value } from './fixture';

describe('names, parameters and outputs survive the move to C++', () => {
  it('turns Blueprint names with spaces into identifiers, the same one everywhere', () => {
    const r = transpile([
      beginPlay(['s']),
      node('s', 'K2Node_VariableSet', [exec('execute', 'in'), exec('then', 'out', ['c']), value('Current Health', 'int', 'in', { DefaultValue: '5' })], { MemberName: 'Current Health' }),
      call('c', 'Take Hit'),
      node('ce', 'K2Node_CustomEvent', [exec('then', 'out')], { MemberName: 'Take Hit' }),
    ], { Variables: [{ VarName: 'Current Health', VarType: 'int', PropertyFlags: ['CPF_Net', 'CPF_RepNotify'] }] });
    expect(r.headerCode).toContain('int32 CurrentHealth;');
    expect(r.headerCode).toContain('ReplicatedUsing = OnRep_CurrentHealth');
    expect(r.headerCode).toContain('void TakeHit();');
    expect(r.sourceCode).toContain('DOREPLIFETIME(ADoor, CurrentHealth);');
    expect(beginPlayBody(r)).toEqual(['CurrentHealth = 5;', 'TakeHit();']);
  });

  it('reports two names that become one identifier', () => {
    const r = transpile([], { Variables: [{ VarName: 'Max Ammo', VarType: 'int' }, { VarName: 'MaxAmmo', VarType: 'int' }] });
    expect(r.warnings.filter((w) => w.severity === 'error').map((w) => w.message).join()).toMatch(/MaxAmmo/);
  });

  it('keeps the parameters of a custom event and reads them in its body', () => {
    const r = transpile([
      node('ce', 'K2Node_CustomEvent', [
        value('OutputDelegate', 'delegate', 'out'), exec('then', 'out', ['a']), value('Damage Amount', 'float', 'out', { PinId: 'dmg' }),
      ], { MemberName: 'TakeHit' }),
      call('a', 'ApplyDamage', [], [value('Amount', 'float', 'in', { LinkedTo: ['dmg'] })]),
    ]);
    expect(r.headerCode).toContain('void TakeHit(float DamageAmount);');
    expect(r.sourceCode).toContain('ApplyDamage(DamageAmount);');
  });

  it('reads the frame time of Tick by its C++ name', () => {
    const r = transpile([
      node('t', 'K2Node_Event', [exec('then', 'out', ['a']), value('DeltaSeconds', 'float', 'out', { PinId: 'dt' })], { MemberName: 'ReceiveTick' }),
      call('a', 'Advance', [], [value('Time', 'float', 'in', { LinkedTo: ['dt'] })]),
    ]);
    expect(r.sourceCode).toContain('Advance(DeltaTime);');
  });

  it('does not read a parameter of an event the code is not in', () => {
    const r = transpile([
      beginPlay(['a']),
      node('ce', 'K2Node_CustomEvent', [exec('then', 'out'), value('Damage', 'float', 'out', { PinId: 'dmg' })], { MemberName: 'TakeHit' }),
      call('a', 'ApplyDamage', [], [value('Amount', 'float', 'in', { LinkedTo: ['dmg'] })]),
    ]);
    expect(beginPlayBody(r)[0]).toMatch(/TODO/);
  });

  const twoOutputs = {
    ClassName: 'BP_Door', ParentClass: 'AActor',
    Graphs: [{ GraphName: 'Get Range', GraphType: 'FunctionGraph', Nodes: [
      node('fe', 'K2Node_FunctionEntry', [exec('then', 'out', ['fr'])]),
      node('fr', 'K2Node_FunctionResult', [exec('execute', 'in'), value('Min', 'int', 'in', { DefaultValue: '1' }), value('Max', 'int', 'in', { DefaultValue: '2' })]),
    ] }],
  };
  it('returns the first output and hands the others back by reference', () => {
    const r = transpile([], { Graphs: twoOutputs.Graphs });
    expect(r.headerCode).toContain('int32 GetRange(int32& Max);');
    expect(r.sourceCode).toContain('\tMax = 2;\n\treturn 1;');
    expect(computeSemanticDiff(parseBlueprintJson(twoOutputs), r.headerCode, 'PoF').changes).toEqual([]);
  });
});

describe('the parent class decides what compiles', () => {
  it.each([['Character', 'ACharacter'], ['/Script/Engine.Character', 'ACharacter'], ['SaveGame', 'USaveGame']])('derives from the C++ name of %s', (given, cpp) => {
    expect(transpile([], { ParentClass: given }).headerCode).toContain(`: public ${cpp}\n`);
  });

  it.each(['UUserWidget', 'UGameInstance', 'USaveGame', 'UDataAsset', 'UObject'])('writes no actor tick or constructor for %s', (parent) => {
    const r = transpile([], { ClassName: 'BP_Thing', ParentClass: parent });
    expect(r.sourceCode).not.toContain('PrimaryActorTick');
    expect(r.headerCode).not.toContain('UThing();');
  });

  it('includes a project base class by the file name Unreal gives it, and says that it is a guess', () => {
    const r = transpile([], { ParentClass: 'ADoorBase' });
    expect(r.includes).toEqual(['CoreMinimal.h', 'DoorBase.h', 'ADoor.generated.h']);
    expect(r.warnings.map((w) => w.message).join()).toMatch(/"ADoorBase".*"DoorBase\.h"/);
    // Without a class prefix there is no file name to derive.
    expect(transpile([], { ParentClass: 'Doorish' }).includes).toEqual(['CoreMinimal.h', 'ADoor.generated.h']);
  });

  it('overrides the widget events by their native names and refuses events the class does not have', () => {
    const tick = (parent: string) => transpile([node('t', 'K2Node_Event', [exec('then', 'out')], { MemberName: 'Tick' })], { ParentClass: parent });
    expect(tick('UUserWidget').headerCode).toContain('virtual void NativeTick(const FGeometry& MyGeometry, float InDeltaTime) override;');
    expect(tick('UObject').headerCode).not.toContain('override');
    expect(tick('UObject').nodeLedger?.[0].disposition).toBe('refused');
  });

  it('does not take the first letter of a plain name for a class prefix', () => {
    expect(transpile([], { ClassName: 'UpgradeStation' }).className).toBe('AUpgradeStation');
    expect(transpile([], { ClassName: 'ADoor' }).className).toBe('ADoor');
  });
});
