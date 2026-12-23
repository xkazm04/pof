/** How long one generation may take. Generous: the call is paid for, so a slow answer is worth waiting for. */
const REPLY_MAX_MS = 5 * 60_000;

/** `fetch` for a paid ElevenLabs call, with a time limit that says so when it runs out. */
export async function elevenLabsFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(REPLY_MAX_MS) });
  } catch (e) {
    if (e instanceof Error && e.name === 'TimeoutError') throw new Error(`ElevenLabs did not answer within ${REPLY_MAX_MS / 60_000} minutes`);
    throw e;
  }
}
