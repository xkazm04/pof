/**
 * The argument list of a UE reflection macro, for a regular expression over header text.
 *
 * `[^)]*` stops at the first closing parenthesis, so `UCLASS(ClassGroup=(Custom), meta=(BlueprintSpawnableComponent))`,
 * what Unreal writes for a new component, matched nothing. This reads three levels of parentheses, one more than
 * UE specifiers use, and has a single way to match any text, so it cannot backtrack out of hand.
 */
const INNERMOST = String.raw`\([^()]*\)`;
const NESTED = String.raw`\((?:[^()]|${INNERMOST})*\)`;
export const UE_MACRO_ARGS = String.raw`\((?:[^()]|${NESTED})*\)`;
