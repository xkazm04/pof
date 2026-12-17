#!/usr/bin/env node
/** Serve the owner report and every built game: node serve.mjs [--port 4400]. /  = report, /play/<id>/ = games/<id>/dist, /game/<id>/ = files of the game folder (images only). */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const i = process.argv.indexOf('--port'); const port = i > 0 ? Number(process.argv[i + 1]) : 4400; const root = 'C:/Users/kazda/kiro/poof-showcase';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.ktx2': 'image/ktx2' };
http.createServer((q, r) => {
  let u; try { u = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { r.writeHead(400).end(); return; }
  const g = u.match(/^\/play\/([\w-]+)(\/.*)?$/); if (g && !g[2]) { r.writeHead(301, { location: `/play/${g[1]}/` }).end(); return; }
  const base = g ? path.join(root, 'games', g[1], 'dist') : path.join(root, 'report'); const f = path.normalize(path.join(base, (g ? g[2] : u).replace(/\/$/, '/index.html')));
  if (!f.startsWith(path.normalize(base)) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404).end('not found'); return; }
  const size = fs.statSync(f).size; const h = { 'content-type': types[path.extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache', 'accept-ranges': 'bytes' }; const m = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || '');
  if (m) { const s = +m[1]; const e = m[2] ? Math.min(+m[2], size - 1) : size - 1; r.writeHead(206, { ...h, 'content-range': `bytes ${s}-${e}/${size}`, 'content-length': e - s + 1 }); fs.createReadStream(f, { start: s, end: e }).pipe(r); } else { r.writeHead(200, { ...h, 'content-length': size }); fs.createReadStream(f).pipe(r); }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
