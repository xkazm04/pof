/** The PoF Unreal tools raise when the engine refuses, run against a stub `unreal` (no editor). */
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'child_process';
import path from 'path';
import { PYTHON, pythonAvailable } from './visualGenPyHarness';

const TOOLSETS = path.resolve('ue/PoFToolset/Content/Python/pof_toolset/toolsets').replace(/\\/g, '/');
const DRIVER = `
import sys, types, importlib.util
class Ism:
    def update_instance_transform(self, index, transform, **kw): return index < 2
    def get_instance_count(self): return 2
class Actor:
    def get_path_name(self): return 'A'
    def get_actor_label(self): return 'A'
    def get_component_by_class(self, c): return Ism()
class Sub:
    def get_all_level_actors(self): return [Actor()]
    def get_editor_world(self): return object()
class NFL:
    @staticmethod
    def spawn_system_at_location(world, system, loc): return None
class Stub(types.ModuleType):
    def __getattr__(self, name): return type(name, (), {'__init__': lambda self, *a, **k: None})
u = Stub('unreal'); u.uclass = lambda: (lambda c: c); u.get_editor_subsystem = lambda c: Sub()
u.load_asset = lambda p: object(); u.NiagaraFunctionLibrary = NFL
sys.modules['unreal'] = u
t = types.ModuleType('toolset_registry'); t.tool_call = lambda f: f; sys.modules['toolset_registry'] = t
def load(name):
    s = importlib.util.spec_from_file_location(name, sys.argv[1] + '/' + name + '.py'); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
def attempt(f):
    try: print('OK', f())
    except RuntimeError as e: print('RAISED', e)
ism = load('mesh_instances').PoFInstancedMeshTools; fx = load('niagara').PoFNiagaraTools
attempt(lambda: ism.update_instance_transform('A', 1, 0, 0, 0))
attempt(lambda: ism.update_instance_transform('A', 999, 0, 0, 0))
attempt(lambda: fx.spawn_niagara('/Game/FX', 0, 0, 0))
`;

describe.runIf(pythonAvailable)('PoFToolset refusals', () => {
  it('a move or a spawn the engine refused is an error, not an answer', () => {
    const r = spawnSync(PYTHON, ['-I', '-c', DRIVER, TOOLSETS], { encoding: 'utf8' });
    expect(r.stderr).toBe('');
    expect(r.stdout.trim().split(/\r?\n/)).toEqual([
      'OK updated index=1',
      'RAISED instance 999 was not moved: the component has 2 instances',
      'RAISED Unreal did not spawn: /Game/FX',
    ]);
  });
});
