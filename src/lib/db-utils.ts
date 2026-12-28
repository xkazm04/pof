/** The parsed cell when it is an array (`wantArray`) or a plain object, else null. */
export function readJsonCell(raw: unknown, wantArray: boolean): object | null {
  try {
    const value: unknown = JSON.parse(String(raw));
    return value !== null && typeof value === 'object' && Array.isArray(value) === wantArray ? value : null;
  } catch {
    return null;
  }
}
