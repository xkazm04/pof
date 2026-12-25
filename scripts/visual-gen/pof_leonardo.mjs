#!/usr/bin/env node
/**
 * PoF Leonardo generator — text->image via Leonardo's GPT Image 2 (v2 endpoint) as the
 * 2D step before TripoSR. Submit (v2 /generations, autoregressive gpt-image-2 + a preset
 * style like RENDER_3D), poll (v1 GET /generations/:id), download, then ALWAYS delete the
 * cloud generation (download-then-delete — never leave assets on the account). Same
 * mechanism + cleanup discipline as the personas `leonardo` skill, parameterized for model
 * + preset. Emits POF_LEO_* markers. Needs LEONARDO_API_KEY in env.
 * It costs money: without --yes it only says what it would order (scripts/consent.mjs).
 *
 *   node pof_leonardo.mjs --prompt "..." --output out.png --style RENDER_3D \
 *     --quality HIGH --width 1024 --height 1536 [--model gpt-image-2] [--no-cleanup] --yes
 */
import { writeFileSync, mkdirSync } from 'fs';
import { dirname, resolve } from 'path';
import { needYes } from '../consent.mjs';

const API_KEY = process.env.LEONARDO_API_KEY;
const V2 = 'https://cloud.leonardo.ai/api/rest/v2';
const V1 = 'https://cloud.leonardo.ai/api/rest/v1';

function parseArgs(argv) {
  const o = {};
  for (let i = 2; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2), n = argv[i + 1];
      if (n && !n.startsWith('--')) { o[k] = n; i++; } else o[k] = true;
    }
  }
  return o;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function req(method, url, body) {
  const opts = { method, headers: { accept: 'application/json', authorization: `Bearer ${API_KEY}` } };
  if (body) { opts.headers['content-type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const res = await fetch(url, opts);
  const txt = await res.text();
  if (!res.ok) throw new Error(`${res.status}: ${txt.slice(0, 300)}`);
  try { return JSON.parse(txt); } catch { return txt; }
}

/** The generation is paid for and about to be deleted, so the download gets three tries. */
async function downloadImage(url) {
  let last;
  for (let i = 0; i < 3; i++) {
    if (i > 0) await sleep(2000);
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`image download ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length === 0) throw new Error('image download was empty');
      return buf;
    } catch (e) { last = e; }
  }
  throw last;
}

async function main() {
  const a = parseArgs(process.argv);
  // A flag with no value parses as `true`, which would pay first and fail at resolve(true).
  if (typeof a.prompt !== 'string' || typeof a.output !== 'string') { console.log('POF_LEO_ERROR=need --prompt --output'); process.exit(1); }
  for (const dim of ['width', 'height']) {
    if (a[dim] !== undefined && !(Number.parseInt(a[dim], 10) > 0)) { console.log(`POF_LEO_ERROR=--${dim} must be a positive integer`); process.exit(1); }
  }

  needYes('scripts/visual-gen/pof_leonardo.mjs', [
    `order 1 picture from Leonardo (model ${a.model || 'gpt-image-2'}, quality ${a.quality || 'HIGH'}, ${a.width || 1024} x ${a.height || 1536})`,
    'take up to about 4 minutes',
    'spend the owner\'s Leonardo credits (the number is printed when the order is placed)',
  ]);
  if (!API_KEY) { console.log('POF_LEO_ERROR=no LEONARDO_API_KEY'); process.exit(1); }

  const params = {
    quality: a.quality || 'HIGH',
    prompt: a.prompt,
    quantity: 1,
    width: parseInt(a.width || '1024', 10),
    height: parseInt(a.height || '1536', 10),
    prompt_enhance: 'OFF',
  };
  if (a.style) params.style = a.style;

  // Before anything is bought: an image that cannot be saved is deleted unseen.
  const outPath = resolve(a.output);
  try { mkdirSync(dirname(outPath), { recursive: true }); }
  catch (e) { console.log('POF_LEO_ERROR=' + String(e.message || e).slice(0, 300)); process.exit(1); }

  let genId;
  // Idempotent: the `finally` below and a signal can both reach it.
  async function deleteGeneration() {
    if (!genId || a['no-cleanup']) return;
    const id = genId;
    genId = undefined;
    try { await req('DELETE', `${V1}/generations/${id}`); console.log('POF_LEO_CLEANED=' + id); }
    catch { console.log('POF_LEO_CLEANUP_FAILED=' + id); }
  }
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.once(sig, () => {
      console.log('POF_LEO_ERROR=interrupted by ' + sig);
      deleteGeneration().finally(() => process.exit(sig === 'SIGINT' ? 130 : 143));
    });
  }

  try {
    const sub = await req('POST', `${V2}/generations`, { public: false, model: a.model || 'gpt-image-2', parameters: params });
    genId = sub.generate?.generationId;
    if (!genId) throw new Error('no generationId: ' + JSON.stringify(sub).slice(0, 200));
    console.log(`POF_LEO_GENID=${genId} cost=${sub.generate?.apiCreditCost}`);

    let gen;
    for (let i = 0; i < 80; i++) {
      let d;
      // A flaky poll must not cost a paid generation (same rule as lib/leonardo.ts): only a
      // 4xx other than 429 says retrying is pointless.
      try { d = await req('GET', `${V1}/generations/${genId}`); }
      catch (e) {
        if (/^4(?!29)\d\d:/.test(String(e.message))) throw e;
        await sleep(3000);
        continue;
      }
      gen = d.generations_by_pk;
      if (gen?.status === 'COMPLETE') break;
      if (gen?.status === 'FAILED') throw new Error('generation FAILED');
      await sleep(3000);
    }
    const img = (gen?.generated_images || [])[0];
    if (!img) throw new Error('no images (timed out?)');
    const buf = await downloadImage(img.url);
    writeFileSync(outPath, buf);
    console.log(`POF_LEO_DONE=${outPath.replace(/\\/g, '/')} bytes=${buf.length}`);
  } catch (e) {
    console.log('POF_LEO_ERROR=' + String(e.message || e).slice(0, 300));
    process.exitCode = 1;
  } finally {
    await deleteGeneration();
  }
}
main();
