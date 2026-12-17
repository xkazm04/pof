import localFont from 'next/font/local';

// The two house faces, self-hosted from the OFL woff2 files in ./fonts (licences beside them).
// They are byte-identical to the base64 faces the prototypes inlined in fonts.css.
//
// The family names stay exactly `Anton` and `Space`, as in the prototypes, because canvas code
// (the Crate's paper textures) draws with `ctx.font = '... Space'` and waits on
// `document.fonts.load('40px Anton')`: a generated family name would silently fall back to Arial.
// `font-display: block` matches the prototypes (no late swap of the display face).

export const Anton = localFont({
  src: './fonts/anton-normal.woff2',
  weight: '400',
  style: 'normal',
  display: 'block',
  variable: '--font-anton',
  declarations: [{ prop: 'font-family', value: 'Anton' }],
});

export const Space = localFont({
  src: './fonts/space-grotesk-normal.woff2',
  weight: '300 700',
  style: 'normal',
  display: 'block',
  variable: '--font-space',
  declarations: [{ prop: 'font-family', value: 'Space' }],
});

/** Class names that declare `--font-anton` and `--font-space`; put them on `<html>`. */
export const fontVariables = `${Anton.variable} ${Space.variable}`;
