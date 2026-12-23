/**
 * How a script talks to the running PoF app: where it is, what a write carries, and that a refusal is an error.
 * README.md starts the app on port 3001; POF_ORIGIN (or a script's own older name for it) points somewhere else.
 */

/**
 * @param {string[]} [names] a script's own variables, first one set wins, before POF_ORIGIN
 * @param {Record<string, string | undefined>} [env]
 */
export function appOrigin(names = [], env = process.env) {
  const set = [...names, 'POF_ORIGIN'].map((n) => env[n]).find(Boolean);
  return (set ?? 'http://localhost:3001').replace(/\/+$/, '');
}

/**
 * Headers of a write to the app. The guarded routes answer 401 without the token once one is set.
 * @param {Record<string, string | undefined>} [env]
 */
export function writeHeaders(env = process.env) {
  return { 'content-type': 'application/json', ...(env.POF_OPERATOR_TOKEN ? { 'x-operator-token': env.POF_OPERATOR_TOKEN } : {}) };
}

/**
 * The `data` of an app answer. Throws when the app refused, failed or answered something that is not its envelope, so a
 * refusal can never read as "there is nothing" or "it was applied".
 * @param {string} url @param {RequestInit} [init] @returns {Promise<any>}
 */
export async function appData(url, init) {
  const r = await fetch(url, init);
  const j = await r.json().catch(() => null);
  if (!j || j.success !== true) throw new Error(`${init?.method ?? 'GET'} ${url} answered ${r.status}: ${j?.error ? (typeof j.error === 'string' ? j.error : JSON.stringify(j.error)) : 'not an app answer'}`);
  return j.data;
}
