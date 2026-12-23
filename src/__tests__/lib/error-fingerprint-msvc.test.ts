import { describe, expect, it } from 'vitest';
import { fingerprintError } from '@/lib/error-fingerprint';

const fp = (message: string, code: string | null = null) => fingerprintError(message, code, null);

/** Messages as the Microsoft compiler and linker print them in an Unreal build. */
describe('fingerprints of real MSVC messages', () => {
  const missing = (cls: string, fn: string) =>
    `unresolved external symbol "__declspec(dllimport) public: void __cdecl ${cls}::${fn}(int)" (__imp_?${fn}@${cls}@@QEAAXH@Z) referenced in function "public: void __cdecl AHero::Go(void)" (?Go@AHero@@QEAAXXZ)`;

  it('names the missing function of a module that is not linked, and keeps two of them apart', () => {
    const a = fp(missing('UNiagaraComponent', 'SetAsset'), 'LNK2019');
    expect(a).toMatchObject({ category: 'unresolved-external', pattern: 'SetAsset' });
    expect(a.fingerprint).not.toBe(fp(missing('UEnhancedInputComponent', 'BindAction'), 'LNK2019').fingerprint);
  });

  it('does not blame a missing include for a member that does not exist', () => {
    const r = fp("'AbilityTags': is not a member of 'UARPGAbility'", 'C2039');
    expect(r.category).not.toBe('missing-include');
    expect(r.fixDescription).toContain('AbilityTags');
    expect(r.fingerprint).not.toBe(fp("'Cost': is not a member of 'UARPGAbility'", 'C2039').fingerprint);
  });

  it('reads an undefined type as a forward declaration that needs its header', () => {
    expect(fp("use of undefined type 'UCameraComponent'", 'C2027')).toMatchObject({ category: 'forward-declaration', pattern: 'UCameraComponent' });
  });

  it('reads a conversion between pointer types', () => {
    expect(fp("'initializing': cannot convert from 'UObject *' to 'UTexture2D *'", 'C2440')).toMatchObject({ category: 'type-mismatch', pattern: 'UObject * → UTexture2D *' });
    expect(fp("'void Foo(AActor *)': cannot convert argument 1 from 'UObject *' to 'AActor *'", 'C2664').category).toBe('type-mismatch');
  });

  it('reads a private member', () => {
    expect(fp("'AActor::NetCullDistanceSquared': cannot access private member declared in class 'AActor'", 'C2248').category).toBe('access-specifier');
  });
});
