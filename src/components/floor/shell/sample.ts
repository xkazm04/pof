/**
 * Sample data is shown only when it is asked for: `?sample=1` in the address, in development only. A game the server
 * cannot answer for shows its error, never the staged fixtures (they carry the names of real games).
 */
export const SAMPLE_PARAM = 'sample';

export function sampleAsked(): boolean {
  if (process.env.NODE_ENV === 'production' || typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get(SAMPLE_PARAM) === '1';
}

/** The same place without the sample parameter: the way back to the game's own data. */
export function withoutSample(href: string): string {
  const url = new URL(href);
  url.searchParams.delete(SAMPLE_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}
