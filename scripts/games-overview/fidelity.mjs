// Run from the checkout with the temporary Next page on 3417.
// The two prescribed instruments work on a disposable copy outside the checkout.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const mode = process.argv[2] ?? 'check';
assert.ok(['capture', 'check', 'frames'].includes(mode));
const ref = process.env.POF_PORT_REF ?? 'C:/t/pof-port-ref';
const contest = process.env.CONTEST_SCRIPTS ?? 'C:/Users/kazda/kiro/ai-registry/skills/contest/scripts';
const docs = resolve('docs/port/games-overview');
const { roles } = JSON.parse(readFileSync(join(docs, 'roles.json'), 'utf8'));
const url = state => 'http://localhost:3417/blueprint-harness?state=' + state;
const states = {
  overview: [],
  cast: ['.gtai .castRail'],
  group: ['.gtai .castRail', '.page-heading'],
  sheet: ['.gtai .castRail', '.stamp[data-person=rivet]'],
};
const dir = mkdtempSync(join(tmpdir(), 'pof-blueprint-'));
const index = 'winner/index.html';
function run(name, ...args) {
  const result = spawnSync('python', [join(contest, name + '.py'), ...args], { cwd: dir, encoding: 'utf8' });
  if (result.error) throw result.error;
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  assert.equal(result.status, 0);
  return result.stdout;
}

function frames(state, file, winner, port) {
  const out = join(dir, state);
  const output = run('side-by-side', file, url(state), out, '--width', '1440x900',
    '--row-winner', winner, '--row-port', port, '--nth', '0');
  assert.equal(output.match(/page errors: none/g)?.length, 2);
  for (const prefix of ['winner', 'port']) for (const suffix of ['1-load', '2-row-click']) {
    assert.ok(statSync(join(out, prefix + '-' + suffix + '.png')).size);
  }
  cpSync(out, join(docs, 'media', state), { recursive: true });
}

try {
  if (mode !== 'check') {
    cpSync(join(ref, 'winner'), join(dir, 'winner'), { recursive: true });
    cpSync(join(ref, 'winner-data'), join(dir, 'data'), { recursive: true });
  }
  if (mode === 'frames') {
    writeFileSync(join(dir, 'winner/cast.html'), "<!doctype html><script>location.replace('index.html#people/gtai')</script>");
    frames('overview', index, '.compare', '.overview-tools>button');
    frames('cast', 'winner/cast.html', '.stamp[data-person=rivet]', '.stamp[data-person=rivet]');
  } else {
    let count = 0;
    for (const [state, clicks] of Object.entries(states)) {
      const file = state + '.json';
      const subset = Object.fromEntries(Object.entries(roles).filter(([, spec]) => spec.state === state));
      assert.ok(Object.keys(subset).length);
      count += Object.keys(subset).length;
      writeFileSync(join(dir, file), JSON.stringify({ roles: subset }));
      const contract = join(docs, state + '.contract.json');
      if (mode === 'capture') run('style-contract', mode, index, file, contract,
        ...clicks.flatMap(selector => ['--drive', 'click:' + selector]));
      const captured = JSON.parse(readFileSync(contract, 'utf8'));
      assert.deepEqual(Object.keys(captured).sort(), Object.keys(subset).sort());
      for (const [name, spec] of Object.entries(subset)) {
        assert.equal(captured[name]?.selector, spec.winner);
        assert.ok(!spec.accept?.length);
      }
      if (mode === 'check') run('style-contract', mode, url(state), file, contract);
    }
    assert.equal(count, Object.keys(roles).length);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
