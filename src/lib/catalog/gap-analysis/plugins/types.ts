export interface Histogram { [value: string]: number }

export interface GapAnalysisPlugin {
  /** Attribute paths (dot-notation against `entity.data`) to histogram. `@` facets are the analyzer's own fallback (../facets.ts); never declare them. */
  dimensions: string[];
  /** A declared dimension the `data` does not hold but determines, by name. Read through `readDimension`. */
  derived?: Record<string, (data: unknown) => string | null>;
  /** Per-attribute expected-share map for under-rep detection (sum should be ~1). */
  expectedShare?: Record<string, Record<string, number>>;
  /** Short deterministic summary of one entity's `data` for the proposal prompt. */
  summarize: (data: unknown) => string;
}
