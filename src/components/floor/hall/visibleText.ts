/** Characters that hide, move or reorder text on a screen: control, format (direction marks, zero width) and odd spaces. */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}]|(?! )\p{Zs}/gu;

/** The text with every such character written out as its code, so what is read is what would run. */
export const visibleText = (s: string): string =>
  s.replace(HIDDEN, (c) => `⟨U+${(c.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')}⟩`);
