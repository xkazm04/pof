/** The sentence that refuses a thought whose records are not there any more. */
const NAMED_MAX = 5;

export function notThereNow(where: string, gone: readonly { id: string; name?: string }[]): string {
  const named = gone.slice(0, NAMED_MAX).map((i) => (i.name && i.name !== i.id ? `"${i.name}" (${i.id})` : `"${i.id}"`)).join(', ');
  const more = gone.length > NAMED_MAX ? ` and ${gone.length - NAMED_MAX} more` : '';
  return `not in ${where} now: ${named}${more}. Take ${gone.length === 1 ? 'it' : 'them'} out of the list and send again; nothing was sent`;
}
