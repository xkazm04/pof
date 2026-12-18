/** Bootstrap of the sample game page (runs inside the sandboxed frame). */
import { bindInput, createInputCore } from '@pof-std/engine-input';
import { connectHost, createLocalStore } from '@pof-std/engine-host';
import { askNarrator, exportSave, importSave, runSample, saveHost, loadHost, roundTripLocal, SAMPLE_ID, type SampleEnv, type SampleState } from './sample.ts';

const logEl = document.getElementById('log') as HTMLElement;
const log = (line: string): void => {
  logEl.textContent += `${line}\n`;
};

const data = (await (await fetch('./data/hello.json')).json()) as { greeting: string; authoredLine: string };
log(`data: ${data.greeting}`);

const env: SampleEnv = {
  client: connectHost(window.parent, { gameId: SAMPLE_ID, engineVersion: '0.1.0' }),
  local: createLocalStore(),
  log,
  now: () => new Date().toISOString(),
  authoredLine: data.authoredLine,
};

let state: SampleState = { gold: 0 };
state = await runSample(env);

const on = (id: string, fn: () => Promise<void>): void => {
  document.getElementById(id)?.addEventListener('click', () => void fn());
};
on('b-save-host', () => saveHost(state, env));
on('b-load-host', () => loadHost(env));
on('b-save-local', () => roundTripLocal(state, env));
on('b-export', () => exportSave(state, env));
on('b-import', () => importSave(state, env));
on('b-ai', () => askNarrator(env));

// engine-input: each press on the pad is logged with the sim frame of its own timestamp.
const STEP = 1000 / 60;
const input = createInputCore({ clock: { frameOf: (t) => Math.floor(t / STEP) } });
bindInput(document.getElementById('pad') as HTMLElement, input, {
  onFeed: (r) => {
    if (r.kept && r.record.phase === 'down') log(`input: ${r.record.action} from ${r.record.source} at frame ${r.record.frame}`);
  },
});
