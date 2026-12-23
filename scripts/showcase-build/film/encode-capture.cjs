// Turn raw capture material into a film, and remove the raw folder only once the film is there.
const fs = require('node:fs'), { spawnSync } = require('node:child_process');

/**
 * Run ffmpeg in `raw` with `args` (inputs and codec), writing `film`. Throws, with the raw folder left in place, when
 * ffmpeg is missing, fails or writes nothing: the capture took the GPU for half a minute and can be encoded again.
 * @param {string} raw @param {string} film @param {string[]} args
 * @param {{ run?: (args: string[], cwd: string) => { status: number | null, stderr?: string, error?: Error } }} [io]
 */
function encodeCapture(raw, film, args, { run = (a, cwd) => spawnSync('ffmpeg', a, { cwd, encoding: 'utf8', windowsHide: true }) } = {}) {
  fs.rmSync(film, { force: true }); // an older film must not pass for this one
  const r = run(['-y', '-loglevel', 'error', ...args, film], raw);
  const why = r.status !== 0 ? (r.stderr || r.error?.message || `exit ${r.status}`).trim() : fs.existsSync(film) ? null : 'no film was written';
  if (why) throw new Error(`ffmpeg: ${why} (the raw capture is kept in ${raw})`);
  fs.rmSync(raw, { recursive: true, force: true });
}
module.exports = { encodeCapture };
