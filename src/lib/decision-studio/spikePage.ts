/**
 * Server-only: the policy a model-written page runs under. A spike is code nobody read, so it gets its own folder and
 * nothing else: an opaque origin (`sandbox allow-scripts`), no network, no forms, no popups, no navigation of the app.
 *
 * A page can always navigate ITSELF, and no directive of its own stops that. The policy of the page around it does
 * (`frame-src`), so the app frames a small wrapper of ours (`?play=1`) which frames the spike and allows only its folder.
 * What remains: WebRTC connections and `preconnect` hints, which no content policy covers.
 */

/** The folder of an option inside the area: `<ex>/<round>/<label>/` when it has one, else the round folder. */
export function optionFolderOf(rel: string): string {
  const parts = rel.replace(/\\/g, '/').split('/');
  return `${parts.slice(0, parts.length > 3 ? 3 : 2).join('/')}/`;
}

/** The absolute address of that folder, each segment encoded the way `studioFileUrl` encodes it. */
export function folderUrlOf(origin: string, gameId: string, rel: string): string {
  const folder = optionFolderOf(rel).split('/').filter(Boolean).map(encodeURIComponent).join('/');
  return `${new URL(origin).origin}/api/games/${encodeURIComponent(gameId)}/studio/file/${folder}/`;
}

/** The page's address under its option's folder. */
export function pageUrlOf(origin: string, gameId: string, rel: string): string {
  const under = rel.replace(/\\/g, '/').slice(optionFolderOf(rel).length);
  return `${folderUrlOf(origin, gameId, rel)}${under.split('/').map(encodeURIComponent).join('/')}`;
}

export const SANDBOX = 'sandbox allow-scripts';

/** A runnable page (and the scripts it starts workers from). `'self'` means nothing in an opaque origin, hence the URL. */
export function pageCsp(folder: string): string {
  return [
    SANDBOX,
    "default-src 'none'",
    `script-src ${folder} 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:`,
    `style-src ${folder} 'unsafe-inline'`,
    `img-src ${folder} data: blob:`,
    `media-src ${folder} data: blob:`,
    `font-src ${folder} data:`,
    `connect-src ${folder} data: blob:`,
    'worker-src blob:',
    "frame-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "object-src 'none'",
  ].join('; ');
}

/** An SVG opened as a document: a picture, so no script at all. */
export const SVG_CSP = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:";

export const wrapperCsp = (folder: string): string =>
  `${SANDBOX}; default-src 'none'; style-src 'unsafe-inline'; frame-src ${folder}; frame-ancestors 'self'; form-action 'none'; base-uri 'none'`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The page around a spike: the frame the app's own frame holds, so the spike cannot leave its folder. */
export function wrapperHtml(pageUrl: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Playable option</title>
<style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%;display:block}</style></head>
<body><iframe src="${esc(pageUrl)}" sandbox="allow-scripts" allow="gamepad" referrerpolicy="no-referrer" title="The option"></iframe></body></html>`;
}
