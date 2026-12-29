import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

export const browserPath = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, chromium.executablePath(),
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((path) => path && existsSync(path));

export const launchBrowser = () => chromium.launch({
  executablePath: browserPath, args: ['--disable-crash-reporter'],
});

export async function bundleStudy(source: string) {
  const { build } = await import('vite');
  const entry = 'virtual:study-browser.tsx';
  const built = await build({
    configFile: false,
    logLevel: 'error',
    oxc: { jsx: { runtime: 'automatic' } },
    resolve: { alias: { '@': resolve('src') } },
    plugins: [{
      name: 'study-browser',
      enforce: 'pre',
      resolveId: (id) => [entry, 'next/server'].includes(id) ? '\0' + id : undefined,
      load(id) {
        // The API module also exports a server response helper. Only its client fetch runs here.
        if (id === '\0next/server') return 'export const NextResponse = undefined;';
        if (id === '\0' + entry) return source;
      },
    }],
    build: { write: false, cssCodeSplit: false, rolldownOptions: { input: entry, output: { codeSplitting: false } } },
  });
  if (Array.isArray(built) || !('output' in built)) throw new Error('Expected one browser bundle.');
  const js = built.output.find((file) => file.type === 'chunk');
  const css = built.output.find((file) => file.type === 'asset' && file.fileName.endsWith('.css'));
  if (!js || css?.type !== 'asset') throw new Error('Expected browser JavaScript and CSS.');
  return { js: js.code, css: String(css.source) };
}
