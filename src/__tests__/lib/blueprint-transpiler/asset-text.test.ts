import { describe, expect, it } from 'vitest';
import { transpile } from './fixture';

const header = (v: object) => transpile([], { Variables: [{ VarName: 'X', VarType: 'float', ...v }] }).headerCode;

describe('text typed by a designer cannot break the header', () => {
  it('keeps a tooltip inside its comment', () => {
    expect(header({ Tooltip: 'Speed */ in m/s' })).toContain('/** Speed * / in m/s */');
  });

  it('keeps a category inside its string', () => {
    expect(header({ Category: 'The "Big" one' })).toContain('Category = "The \\"Big\\" one"');
  });

  it('writes a whole number with an f suffix as a float C++ accepts', () => {
    expect(header({ DefaultValue: '5f' })).toContain('float X = 5.f;');
    expect(header({ DefaultValue: '0.5f' })).toContain('float X = 0.5f;');
  });
});
