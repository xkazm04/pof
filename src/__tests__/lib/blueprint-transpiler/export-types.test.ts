import { describe, expect, it } from 'vitest';
import { parseBlueprintJson } from '@/lib/blueprint-parser';
import { beginPlay, call, exec, node, transpile } from './fixture';

const typed = (VarType: object) => parseBlueprintJson({ Variables: [{ VarName: 'X', VarType }] }).variables[0];
const cpp = (VarType: object) => transpile([], { Variables: [{ VarName: 'X', VarType }] }).headerCode.match(/\t(.+) X;/)?.[1];

describe('a variable keeps the type Unreal exported', () => {
  it.each([
    ['a float', { PinCategory: 'real', PinSubCategory: 'float' }, 'float'],
    ['a struct', { PinCategory: 'struct', PinSubCategoryObject: '/Script/CoreUObject.Vector' }, 'FVector'],
    ['another struct', { PinCategory: 'struct', PinSubCategoryObject: '/Script/Engine.HitResult' }, 'FHitResult'],
    ['an object', { PinCategory: 'object', PinSubCategoryObject: '/Script/Engine.StaticMesh' }, 'UStaticMesh*'],
    ['an actor', { PinCategory: 'object', PinSubCategoryObject: '/Script/Engine.Character' }, 'ACharacter*'],
    ['a class', { PinCategory: 'class', PinSubCategoryObject: '/Script/Engine.Pawn' }, 'TSubclassOf<APawn>'],
    ['a class of any actor', { PinCategory: 'class', PinSubCategoryObject: '/Script/Engine.Actor' }, 'TSubclassOf<AActor>'],
    ['a byte colour', { PinCategory: 'struct', PinSubCategoryObject: '/Script/CoreUObject.Color' }, 'FColor'],
    ['an enum', { PinCategory: 'byte', PinSubCategoryObject: '/Script/Engine.ECollisionChannel' }, 'ECollisionChannel'],
    ['an array', { PinCategory: 'name', ContainerType: 'Array' }, 'TArray<FName>'],
    ['a set', { PinCategory: 'int', ContainerType: 'Set' }, 'TSet<int32>'],
    ['a map', { PinCategory: 'name', ContainerType: 'Map', PinValueType: { TerminalCategory: 'int' } }, 'TMap<FName, int32>'],
  ])('%s', (_label, type, expected) => {
    expect(cpp(type)).toBe(expected);
  });

  it('leaves a plain category and a type already in C++ alone', () => {
    expect(typed({ PinCategory: 'int' }).type).toBe('int');
    expect(cpp({ PinCategory: 'object', PinSubCategoryObject: 'UStaticMesh*' })).toBe('UStaticMesh*');
  });

  it('declares the classes the header names', () => {
    const { headerCode } = transpile([], { Variables: [{ VarName: 'X', VarType: { PinCategory: 'object', PinSubCategoryObject: '/Script/Engine.StaticMesh' } }] });
    expect(headerCode).toContain('\nclass UStaticMesh;\n');
    expect(headerCode.indexOf('class UStaticMesh;')).toBeLessThan(headerCode.indexOf('UCLASS()'));
  });
});

describe('every graph of the export is counted', () => {
  const graphs = (extra: object[]) => ({ Graphs: [{ GraphName: 'EventGraph', GraphType: 'EventGraph', Nodes: [] }, ...extra] });

  it('reads a second event graph', () => {
    const r = transpile([], graphs([{ GraphName: 'Combat', GraphType: 'EventGraph', Nodes: [beginPlay(['a']), call('a', 'Arm')] }]));
    expect(r.nodeCount).toBe(2);
    expect(r.sourceCode).toContain('Arm();');
  });

  it('names a macro graph it does not translate', () => {
    const r = transpile([], graphs([{ GraphName: 'DoTwice', GraphType: 'MacroGraph', Nodes: [call('a', 'Arm')] }]));
    expect(r.warnings.map((w) => w.message).join()).toMatch(/Macro "DoTwice".*1 node/);
  });

  it('writes the construction script as OnConstruction, and nothing for an empty one', () => {
    const script = (next?: string[], rest: object[] = []) => graphs([{ GraphName: 'UserConstructionScript', GraphType: 'FunctionGraph', Nodes: [node('fe', 'K2Node_FunctionEntry', [exec('then', 'out', next)]), ...rest] }]);
    const r = transpile([], script(['a'], [call('a', 'Arrange')]));
    expect(r.headerCode).toContain('virtual void OnConstruction(const FTransform& Transform) override;');
    expect(r.sourceCode).toContain('Super::OnConstruction(Transform);\n\n\tArrange();');
    expect(r.headerCode).not.toContain('UserConstructionScript');
    expect(transpile([], script()).headerCode).not.toContain('Construction');
  });
});
