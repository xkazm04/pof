/**
 * `UCLASS(ClassGroup=(Custom), meta=(BlueprintSpawnableComponent))` is what Unreal writes for a new component. Every
 * reader of project headers must see the type behind it.
 */
import { afterEach, describe, expect, it } from 'vitest';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { parseDeclarations } from '@/lib/file-watcher';
import { parseHeader } from '@/lib/cpp-semantic-parser';
import { POST as scanProject } from '@/app/api/filesystem/scan-project/route';

const HEADER = `#pragma once
UCLASS( ClassGroup=(Custom), meta=(BlueprintSpawnableComponent) )
class POF_API UHealthComponent : public UActorComponent
{
  GENERATED_BODY()
};

USTRUCT(BlueprintType, meta=(HasNativeMake="/Script/PoF.Lib.Make(int32)"))
struct FHit
{
  GENERATED_BODY()
};

UENUM(BlueprintType)
enum class EHitKind : uint8 { Light, Heavy };
`;

let root: string | null = null;
afterEach(async () => { if (root) await fsp.rm(root, { recursive: true, force: true }); root = null; });

describe('a UE macro with parentheses inside its arguments', () => {
  it('is seen by the file watcher', () => {
    expect(parseDeclarations(HEADER).map((d) => d.name)).toEqual(['UHealthComponent', 'FHit', 'EHitKind']);
  });

  it('is seen by the semantic check, with its base class', () => {
    expect(parseHeader(HEADER).classes.map((c) => [c.name, c.kind, c.baseClass]))
      .toEqual([['UHealthComponent', 'class', 'UActorComponent'], ['FHit', 'struct', null]]);
  });

  it('is seen by the project scan', async () => {
    root = await fsp.mkdtemp(path.join(os.tmpdir(), 'pof-macro-'));
    await fsp.mkdir(path.join(root, 'Source', 'PoF'), { recursive: true });
    await fsp.writeFile(path.join(root, 'PoF.uproject'), '{}', 'utf8');
    await fsp.writeFile(path.join(root, 'Source', 'PoF', 'Health.h'), HEADER, 'utf8');
    const res = await scanProject(new NextRequest('http://127.0.0.1:3000/api/filesystem/scan-project', {
      method: 'POST', body: JSON.stringify({ projectPath: root, moduleName: 'PoF' }), headers: { 'content-type': 'application/json' },
    }));
    const body = await res.json();
    expect(body.success, JSON.stringify(body.error)).toBe(true);
    expect(body.data.classes.map((c: { name: string }) => c.name)).toEqual(['UHealthComponent', 'FHit', 'EHitKind']);
  });
});
