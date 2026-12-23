import { describe, expect, it } from 'vitest';
import { CHECKLIST_EXPECTATIONS } from '@/lib/checklist-expectations';
import { checkExpectations, parseHeader } from '@/lib/cpp-semantic-parser';
import { getModuleChecklist } from '@/lib/module-registry';

describe('checklist expectations can be asked for and can be met', () => {
  it('each one belongs to an item its module declares', () => {
    const orphans = Object.entries(CHECKLIST_EXPECTATIONS)
      .filter(([id, e]) => !getModuleChecklist(e.moduleId).some((i) => i.id === id))
      .map(([id]) => id);
    expect(orphans).toEqual([]);
  });

  it('an engine override counts as the function it is, though it carries no UFUNCTION', () => {
    const { primary } = CHECKLIST_EXPECTATIONS['aa-1'];
    expect(primary.expectedFunctions).toEqual(['NativeUpdateAnimation']);
    const header = `UCLASS()\nclass ${primary.className} : public ${primary.baseClass}\n{\npublic:\n\tvirtual void NativeUpdateAnimation(float DeltaSeconds) override;\n\tvirtual FString GetNote() const override final;\n\tvoid Plain();\n};`;
    const parsed = parseHeader(header);
    expect(parsed.classes[0].overrides).toEqual(['NativeUpdateAnimation', 'GetNote']);
    expect(checkExpectations(parsed, primary).missingFunctions).toEqual([]);
    expect(checkExpectations(parseHeader(header.replace(' override;', ';')), primary).missingFunctions).toEqual(['NativeUpdateAnimation']);
  });
});
