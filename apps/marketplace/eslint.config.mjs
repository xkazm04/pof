import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

// The marketplace's own lint gate. The repo root ignores apps/** and this file takes over, with the
// same house rules as the studio, tightened for a public site (errors, not warnings).
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    settings: { next: { rootDir: '.' } },
    rules: {
      // No raw console in app code (there is no logger here; a public page should not log).
      'no-console': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      'no-restricted-syntax': [
        'error',
        {
          // Colours live in src/tokens.css (CSS) and src/tokens.ts (canvas/WebGL); nowhere else.
          selector: 'Literal[value=/^#[0-9a-fA-F]{3,8}$/]',
          message: 'No hex colour literals. Use a CSS variable from src/tokens.css, or COLORS from @m/tokens in canvas code.',
        },
        {
          selector: 'TemplateElement[value.raw=/#[0-9a-fA-F]{6}\\b/]',
          message: 'No hex colour literals in templates. Use a CSS variable from src/tokens.css, or COLORS from @m/tokens.',
        },
        {
          selector: "Property[key.name='fontSize'] > Literal[value<12][value>0]",
          message: 'Text below the 12 px legibility floor.',
        },
      ],
    },
  },
  {
    // The one TS file allowed to spell colours out (it mirrors src/tokens.css for canvas/WebGL
    // code), and the test that pins the palette.
    files: ['src/tokens.ts', 'test/tokens.test.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    // Node build scripts and tests may print.
    files: ['scripts/**', 'test/**'],
    rules: { 'no-console': 'off' },
  },
  globalIgnores(['.next/**', 'out/**', '.build-*/**', 'public/**', 'next-env.d.ts']),
]);
