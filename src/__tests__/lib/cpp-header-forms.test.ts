import { describe, expect, it } from 'vitest';
import { checkExpectations, parseHeader } from '@/lib/cpp-semantic-parser';

const cls = (body: string, head = 'class GAME_API AHero : public ACharacter') => parseHeader(`UCLASS()\n${head}\n{\n${body}\n};`).classes[0];

describe('header forms Unreal 5 code uses', () => {
  it('sees a component held in a TObjectPtr, the form the engine templates use', () => {
    const body = 'UPROPERTY(VisibleAnywhere)\nTObjectPtr<UCameraComponent> Camera;\nUPROPERTY()\nTObjectPtr<class USpringArmComponent> Boom;\nUStaticMeshComponent *Mesh;';
    expect(cls(body).componentTypes).toEqual(['UCameraComponent', 'USpringArmComponent', 'UStaticMeshComponent']);
    const parsed = parseHeader(`UCLASS()\nclass AHero : public ACharacter\n{\n${body}\n};`);
    expect(checkExpectations(parsed, { className: 'AHero', expectedComponents: ['UCameraComponent'] }).missingComponents).toEqual([]);
  });

  it('keeps the code after a comment that holds a URL, and a URL in a string', () => {
    const c = cls('/** See https://example.com/doc */\nUPROPERTY(meta = (HelpUrl = "https://example.com/a"))\nfloat Speed;\n/* second */\nUPROPERTY()\nfloat Jump; // http://x');
    expect(c.properties.map((p) => p.name)).toEqual(['Speed', 'Jump']);
    expect(c.properties[0].specifiers).toEqual(['meta = (HelpUrl = "https://example.com/a")']);
  });

  it('reads bitfields and fixed arrays', () => {
    const c = cls('UPROPERTY()\nuint8 bIsOpen : 1;\nUPROPERTY()\nint32 Slots[4];');
    expect(c.properties.map(({ name, type }) => ({ name, type }))).toEqual([{ name: 'bIsOpen', type: 'uint8' }, { name: 'Slots', type: 'int32' }]);
  });

  it('reads the parent of a final class', () => {
    expect(cls('', 'class GAME_API AHero final : public ACharacter').baseClass).toBe('ACharacter');
  });
});
