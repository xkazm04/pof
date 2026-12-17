#!/usr/bin/env node
/** Run a heavy job (Blender, texture baking, big conversions) inside a machine-wide slot: node tools/heavy.mjs [--min 20] -- <exe> <args...> */
import { spawn } from 'node:child_process'; import { take } from './slots.mjs';
const a = process.argv.slice(2); const k = a.indexOf('--'); const m = a.indexOf('--min'); const min = m >= 0 && m < k ? Number(a[m + 1]) : 20;
const [exe, ...rest] = a.slice(k + 1); await take('heavy', 3, 8);
const p = spawn(exe, rest, { stdio: 'inherit', windowsHide: true });
const t = setTimeout(() => { console.error(`heavy job stopped after ${min} min`); spawn('taskkill', ['/PID', String(p.pid), '/T', '/F']); }, min * 60000);
p.on('error', (e) => { console.error(e.message); process.exit(1); }); p.on('close', (c) => { clearTimeout(t); process.exit(c ?? 1); });
