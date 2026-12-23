/**
 * Which imported object the MetaHuman conform hands over as the body. A glTF import also makes textures and materials, and
 * Unreal does not list the mesh first (measured on a live 5.8 import, `ue-gotchas.ts`). The generated script is run as it is, in
 * Python, against a stand-in `unreal` module: no editor.
 */
import { describe, it, expect } from 'vitest';
import { buildConformPython, conformMeshToMetaHuman } from '@/lib/visual-gen/metahuman-conform';
import { pythonAvailable, runPy } from '@/__tests__/scripts/visualGenPyHarness';

/** The markers the script logs when the import returns these objects, in this order. */
function conform(imported: [path: string, type: 'Texture2D' | 'Material' | 'StaticMesh' | 'SkeletalMesh'][]): Record<string, string> {
  const driver = [
    'import sys, json, unittest.mock as m',
    'u = m.MagicMock(); sys.modules["unreal"] = u; unreal = u',
    'types = {n: type(n, (), {}) for n in ("Texture2D", "Material", "StaticMesh", "SkeletalMesh")}',
    'for n, t in types.items(): setattr(u, n, t)',
    'objects = {p: types[t]() for p, t in json.loads(sys.argv[1])}',
    'u.AssetImportTask.return_value.imported_object_paths = list(objects)',
    'u.load_asset.side_effect = objects.get',
    'u.log.side_effect = print',
    'sub = u.get_editor_subsystem.return_value',
    // As the engine: anything but a mesh has no mesh description.
    'sub.get_mesh_data_for_conforming.side_effect = lambda o: ([1, 2, 3], []) if type(o).__name__.endswith("Mesh") else None',
    'sub.conform_body_to_target.return_value = True',
    'u.AssetToolsHelpers.get_asset_tools.return_value.create_asset.return_value.get_path_name.return_value = "/Game/MH"',
    'exec(sys.argv[2])',
  ].join('\n');
  const res = runPy(['-c', driver, JSON.stringify(imported), buildConformPython('C:/gen/hero.glb')]);
  expect(res.stderr).toBe('');
  return Object.fromEntries(res.stdout.split(/\r?\n/).filter((l) => l.startsWith('POF_MH_')).map((l) => l.split('=') as [string, string]));
}

describe.skipIf(!pythonAvailable)('the mesh a MetaHuman conform uses', () => {
  it('is the mesh when the import lists the texture first', () => {
    const got = conform([['/Game/T_Skin', 'Texture2D'], ['/Game/M_Skin', 'Material'], ['/Game/Hero', 'StaticMesh']]);
    expect(got.POF_MH_IMPORT).toBe('/Game/Hero');
    expect(got).toMatchObject({ POF_MH_VERTS: '3', POF_MH_CONFORMED: 'True' });
  });

  it('may be a skinned mesh too, which the engine call also reads', () => {
    expect(conform([['/Game/T_Skin', 'Texture2D'], ['/Game/Hero', 'SkeletalMesh']])).toMatchObject({ POF_MH_IMPORT: '/Game/Hero', POF_MH_CONFORMED: 'True' });
  });

  it('is said to be missing when the import made none', async () => {
    const markers = conform([['/Game/T_Skin', 'Texture2D']]);
    expect(markers).toMatchObject({ POF_MH_CHAR: 'NONE', POF_MH_CONFORMED: 'False' });
    const res = await conformMeshToMetaHuman('C:/gen/hero.glb', {
      runExperimentFn: async () => ({ ok: true, logs: ['x'], markers, durationMs: 1, binary: 'b', args: [] }),
    });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/no mesh/i);
    expect(res.targetMeshPath).toBeUndefined();
  });

  it('nothing imported is still told apart from no mesh', () => {
    expect(conform([]).POF_MH_IMPORT).toBe('NONE');
  });
});
