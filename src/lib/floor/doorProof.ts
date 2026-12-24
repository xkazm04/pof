/** The proof reader's door (client-safe): what arrives as text from `floor/proof` is checked here before it is used. */
import { z } from 'zod';

const MetaSchema = z.strictObject({
  name: z.string(), home: z.enum(['game', 'poof']), size: z.number(), modified: z.string(),
  /** Present when the middle is left out: where the end begins in the text, and how many bytes are not shown. */
  cut: z.strictObject({ at: z.number(), omitted: z.number() }).optional(),
  /** The file is no longer what a check was written about. */
  changed: z.string().optional(),
});
export type ProofTextMeta = z.infer<typeof MetaSchema>;

function parsed(text: string): { value: unknown } | undefined {
  try { return { value: JSON.parse(text) as unknown }; } catch { return undefined; }
}

export const isJson = (text: string): boolean => parsed(text) !== undefined;

/** The `X-Poof-File` header, or undefined when it is not one. */
export function proofMeta(header: string | null): ProofTextMeta | undefined {
  return MetaSchema.safeParse(parsed(decodeURIComponent(header ?? ''))?.value).data;
}
