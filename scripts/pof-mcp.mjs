#!/usr/bin/env node
// Poof's tools for a session opened in this repository: `.mcp.json` starts this file, so the entry holds on every computer.
// It runs the tools built in this checkout. A git worktree is never installed: without its own it uses the main checkout's.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mainCheckout } from './tool-path.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), main = mainCheckout(ROOT);
const TOOLS = path.join('tools', 'pof-mcp');
const server = [ROOT, ...(main ? [main] : [])].map((dir) => path.join(dir, TOOLS, 'dist', 'index.js')).find((file) => fs.existsSync(file));

if (server) await import(pathToFileURL(server).href);
else {
  // stdout belongs to the protocol.
  console.error(`pof-mcp is not built. In ${path.join(ROOT, TOOLS)} run "npm install", then "npm run build", and connect again.`);
  process.exitCode = 1;
}
