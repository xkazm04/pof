/**
 * What is wrong with the options that take a value, or undefined: the last argument has none, and one followed by
 * another option has lost its own. Without this an `--out` with no folder reads as "not given", and the command writes
 * into its default place.
 */
export function missingValue(args: readonly string[], valued: readonly string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    if (!valued.includes(args[i])) continue;
    const value = args[++i];
    if (value === undefined) return `${args[i - 1]} expects a value`;
    if (value.startsWith('--')) return `${args[i - 1]} expects a value, not ${value}`;
  }
  return undefined;
}
