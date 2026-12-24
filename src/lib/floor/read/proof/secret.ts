/** Server-only: names that usually hold secrets. Poof does not show such a file, whoever named it. */

const FOLDERS: ReadonlySet<string> = new Set(['.git', '.ssh', '.aws', '.gnupg', '.azure', '.kube', '.docker']);
const FILES: readonly RegExp[] = [
  /^\.env($|[._-])/, /\.env$/, /\.(pem|key|pfx|p12|p8|ppk|jks|keystore|kdbx|gpg|asc)$/, /^id_(rsa|dsa|ecdsa|ed25519)($|[._-])/,
  /^\.?(credentials?|secrets?)($|\.)/, /^client[._-]secrets?.*\.json$/, /(^|[._-])(credentials|secrets)\.(json|ya?ml|toml|ini|txt|xml|properties)$/,
  /^[._]?(npmrc|netrc|pypirc|htpasswd|git-credentials|pgpass)$/, /service[._-]?account.*\.json$/,
];

/** `rel` is a path inside a game's folder. Windows drops trailing dots and spaces, so they are dropped here too. */
export function isSecretName(rel: string): boolean {
  const parts = rel.toLowerCase().split(/[\\/]+/).map((p) => p.replace(/[. ]+$/, ''));
  const file = parts[parts.length - 1] ?? '';
  return parts.some((p) => FOLDERS.has(p)) || FILES.some((re) => re.test(file));
}
