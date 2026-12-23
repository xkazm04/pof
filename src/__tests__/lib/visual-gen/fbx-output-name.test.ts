import { describe, expect, it } from 'vitest';
import { takeFbxOutput, type FbxNameFs } from '@/lib/visual-gen/fbx-output-name';

/** Two folders of one drive, in memory: a test here must not write into the real generated folder. */
function memory() {
  const files = new Map<string, string>();
  const fs: FbxNameFs = {
    exists: (p) => files.has(p),
    read: (p) => {
      const t = files.get(p);
      if (t === undefined) throw new Error(`ENOENT ${p}`);
      return t;
    },
    write: (p, text) => void files.set(p, text),
  };
  /** What the route does around a conversion that wrote its file. */
  const convert = (inputPath: string): string => {
    const { name, finish } = takeFbxOutput('out', inputPath, fs);
    files.set(`out/${name}`, inputPath);
    finish(true);
    return name;
  };
  const nameFor = (inputPath: string): string => {
    const { name, finish } = takeFbxOutput('out', inputPath, fs);
    finish(false);
    return name;
  };
  return { files, fs, convert, nameFor };
}

describe('the name of a converted FBX', () => {
  it('two files with one name give two files, each with its own content', () => {
    const { files, convert } = memory();
    const a = convert('C:/A/model.fbx');
    const b = convert('C:/B/model.fbx');
    expect(a).toBe('model.glb');
    expect(b).toMatch(/^model-[0-9a-f]{6}\.glb$/);
    expect(files.get(`out/${a}`)).toBe('C:/A/model.fbx');
    expect(files.get(`out/${b}`)).toBe('C:/B/model.fbx');
  });

  it('the same source again writes its own file again, whichever name it has', () => {
    const { convert } = memory();
    const first = [convert('C:/A/model.fbx'), convert('C:/B/model.fbx')];
    expect([convert('C:/A/model.fbx'), convert('C:/B/model.fbx')]).toEqual(first);
    expect(convert('C:\\A\\model.fbx')).toBe('model.glb');
    expect(convert('C:/A/x/../model.fbx')).toBe('model.glb');
  });

  it('two names that become one safe name are two sources', () => {
    const { convert } = memory();
    expect(convert('C:/A/my rock.fbx')).toBe('my_rock.glb');
    expect(convert('C:/A/my_rock.fbx')).toMatch(/^my_rock-[0-9a-f]{6}\.glb$/);
  });

  it('a file with no record, or one that cannot be read, keeps the plain name as before', () => {
    const { files, nameFor } = memory();
    files.set('out/model.glb', 'converted before sources were written down');
    expect(nameFor('C:/B/model.fbx')).toBe('model.glb');
    files.set('out/model.glb.source.json', '{ not json');
    expect(nameFor('C:/B/model.fbx')).toBe('model.glb');
  });

  it('a record whose file is gone holds no name', () => {
    const { files, convert, nameFor } = memory();
    convert('C:/A/model.fbx');
    files.delete('out/model.glb');
    expect(nameFor('C:/B/model.fbx')).toBe('model.glb');
  });

  it('two that run at the same time get two names; one that failed gives its name back', () => {
    const { fs, nameFor } = memory();
    const a = takeFbxOutput('out', 'C:/A/model.fbx', fs);
    const b = takeFbxOutput('out', 'C:/B/Model.fbx', fs);
    expect(a.name).toBe('model.glb');
    expect(b.name).toMatch(/^Model-[0-9a-f]{6}\.glb$/);
    a.finish(false);
    b.finish(false);
    expect(nameFor('C:/B/model.fbx')).toBe('model.glb');
  });

  it('a record that cannot be written does not undo the conversion', () => {
    const { fs } = memory();
    const { finish } = takeFbxOutput('out', 'C:/A/model.fbx', { ...fs, write: () => { throw new Error('disk full'); } });
    expect(() => finish(true)).not.toThrow();
  });

  it('a name with nothing safe in it still converts', () => {
    const { convert } = memory();
    expect(convert('C:/A/\u5CA9.fbx')).toBe('converted.glb');
  });
});
