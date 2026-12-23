/** One number out of a source table cell. A blank cell is never a number: `Number('')` is 0, a value the source did not state. */

export const isBlankCell = (value: unknown): boolean => value == null || String(value).trim() === '';

/** A required number: a blank or a text cell throws and names its owner. */
export function requiredNumber(value: unknown, owner: string): number {
  if (isBlankCell(value)) throw new Error(`${owner} is blank`);
  const result = Number(value);
  if (!Number.isFinite(result)) throw new Error(`${owner} is not numeric`);
  return result;
}
