import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import jsonCell from "./scripts/eslint/jsonCell.mjs";
import noGluedAlpha from "./scripts/eslint/noGluedAlpha.mjs";
import writeLock from "./scripts/eslint/writeLock.mjs";

// The hex-colour selector and the 12px legibility-floor selectors, shared by the app-wide rule and the
// stricter Floor Plan override (below).
const HEX_COLOUR = [
  {
    selector: "Literal[value=/^#[0-9a-fA-F]{6,8}$/]",
    message: "Avoid hardcoded hex colors. Import from @/lib/chart-colors or use a CSS variable.",
  },
];
const LEGIBILITY_FLOOR = [
  {
    // Legibility floor: no Tailwind text-[<12px] arbitrary sizes. The design system's
    // floor is 12px (text-xs); dense meta uses text-2xs (10px) via ui/MicroLabel or the
    // TEXT_SCALE tokens, which own the justified exceptions.
    //
    // The regex covers 6 and 7 as well as 8–11: the original range silently
    // exempted the smallest sizes in the codebase (SVG chart labels), which is
    // the opposite of what a floor should do.
    selector: "Literal[value=/text-\\[(?:6|7|8|9|10|11)px\\]/]",
    message: "Text below the 12px legibility floor. Use text-xs (12px), or ui/MicroLabel / TEXT_SCALE for justified dense meta (WCAG 1.4.4).",
  },
  {
    // Same floor, seen through a template literal. A `Literal` selector only
    // matches plain string classNames, so every `className={`… text-[9px] …`}`
    // escaped the rule entirely — and template classNames are the dominant
    // form in this codebase.
    selector: "TemplateElement[value.raw=/text-\\[(?:6|7|8|9|10|11)px\\]/]",
    message: "Text below the 12px legibility floor (in a template className). Use text-xs (12px), or ui/MicroLabel / TEXT_SCALE for justified dense meta (WCAG 1.4.4).",
  },
  {
    // Same floor, expressed as an inline style. `style={{ fontSize: 9 }}` renders
    // exactly as illegibly as `text-[9px]` but was invisible to a className-only
    // rule. Numeric literals only — a computed size can't be judged statically.
    selector: "Property[key.name='fontSize'] > Literal[value<12][value>0]",
    message: "Inline fontSize below the 12px legibility floor. Use text-xs (12px), or ui/MicroLabel / TEXT_SCALE for justified dense meta (WCAG 1.4.4).",
  },
];
// Floor Plan v2 (port WP0) starts at zero: no `as unknown as` double casts either.
const NO_DOUBLE_CAST = {
  selector: "TSAsExpression[expression.type='TSAsExpression'][expression.typeAnnotation.type='TSUnknownKeyword']",
  message: "No `as unknown as` in the Floor Plan: parse at the boundary (zod) instead.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // An error from the start: no file had one left when the rule came (2026-12-23).
    plugins: { poof: { rules: { "no-glued-alpha": noGluedAlpha, "write-lock": writeLock, "json-cell": jsonCell } } },
    // Every rule is an error: a clean lint prints nothing, so one new finding is seen. What was there on 2026-12-24 is counted per
    // file and rule in eslint-suppressions.json; a count may only go down (`npm run lint:prune` after fixing one). Never add to it.
    linterOptions: { reportUnusedDisableDirectives: "error" },
    rules: {
      "poof/no-glued-alpha": "error",
      "@typescript-eslint/no-explicit-any": "error",
      // A name that starts with _ is there for its place, not its value.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }],
    },
  },
  // The app only. A script prints because that is its output, and it has no page whose colours or text sizes could follow a token.
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      // Raw console usage: use src/lib/logger.ts instead. console.error is the standard error-reporting path.
      "no-console": ["error", { allow: ["error"] }],
    },
  },
  // Not in tests: there a colour or a small size is the value under test.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/__tests__/**"],
    rules: {
      // Hardcoded hex colors: use chart-colors.ts tokens or CSS variables instead.
      "no-restricted-syntax": ["error", ...HEX_COLOUR, ...LEGIBILITY_FLOOR],
      "poof/write-lock": "error",
      "poof/json-cell": "error",
    },
  },
  // The file the rule sends everyone to: it holds the colours.
  {
    files: ["src/lib/chart-colors.ts"],
    rules: { "no-restricted-syntax": ["error", ...LEGIBILITY_FLOOR] },
  },
  // Floor Plan v2 (docs/architecture/floorplan-v2-port.md section 7): the new code starts at zero, as errors.
  // tokens.ts is the one file allowed to hold colour literals (the token source); it keeps every other rule.
  {
    files: ["src/components/floor/**/*.{ts,tsx}", "src/lib/floor/**/*.{ts,tsx}"],
    rules: {
      "no-console": ["error", {}],
      "@typescript-eslint/no-explicit-any": "error",
      "no-restricted-syntax": ["error", ...HEX_COLOUR, ...LEGIBILITY_FLOOR, NO_DOUBLE_CAST],
    },
  },
  {
    files: ["src/components/floor/tokens/tokens.ts"],
    rules: { "no-restricted-syntax": ["error", ...LEGIBILITY_FLOOR, NO_DOUBLE_CAST] },
  },
  // The test of withOpacity writes out the exact strings it returns for a hex colour.
  {
    files: ["src/__tests__/lib/chart-colors-opacity.test.ts"],
    rules: { "poof/no-glued-alpha": "off" },
  },
  // A .cjs file is CommonJS by its extension: `require` is its import syntax, not a legacy habit to fix.
  {
    files: ["**/*.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Standalone tooling (e.g. the pof-mcp headless server) — separate package,
    // own tsconfig/lint; not part of the Next app build.
    "tools/**",
    // The Standard is a separate package with its own gates (`npm run check:standard`); no lint gate yet.
    "standard/**",
    // Separate front-ends (apps/marketplace) carry their own eslint config and gate
    // (`npm run check:marketplace`).
    "apps/**",
    // Git worktrees created under .claude/worktrees are full duplicate checkouts
    // of the app source; linting them double-counts every problem (and reports
    // stale copies of files being refactored). They are not part of this build.
    ".claude/**",
  ]),
]);

export default eslintConfig;
