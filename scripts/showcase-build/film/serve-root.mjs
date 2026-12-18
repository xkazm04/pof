// Static server with byte ranges for the film compositor, rooted at poof-showcase: node serve-root.mjs [port]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = 'C:/Users/kazda/kiro/poof-showcase'; const port = Number(process.argv[2] || 4430);
const T = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webp': 'image/webp' };
http.createServer((q, r) => { const f = path.normalize(path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)));
  if (!f.startsWith(path.normalize(root)) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404).end(); return; }
  const n = fs.statSync(f).size, h = { 'content-type': T[path.extname(f)] || 'application/octet-stream', 'accept-ranges': 'bytes' }, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
  if (m) { const s = +m[1], e = m[2] ? Math.min(+m[2], n - 1) : n - 1; r.writeHead(206, { ...h, 'content-range': `bytes ${s}-${e}/${n}`, 'content-length': e - s + 1 }); fs.createReadStream(f, { start: s, end: e }).pipe(r); }
  else { r.writeHead(200, { ...h, 'content-length': n }); fs.createReadStream(f).pipe(r); } }).listen(port, '127.0.0.1');
