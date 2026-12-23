/** A light copy of a checkout: its HEAD, one commit deep, only the named folders. */
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** Without a shell: a shell would split a path at its spaces. */
function git(args, cwd) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed:\n${r.stderr || r.error?.message || r.stdout}`);
}

/** @param {string} repo the checkout @param {string} to the folder to create @param {string[]} folders */
export function cloneFolders(repo, to, folders) {
  git(['clone', '-q', '--depth', '1', '--filter=blob:none', '--sparse', pathToFileURL(repo).href, to]);
  git(['sparse-checkout', 'set', ...folders], to);
}
