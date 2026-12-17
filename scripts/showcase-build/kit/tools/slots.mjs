/** Machine-wide slots shared by the ten lanes (files in the temp dir, released when the holder's PID is gone). */
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const dir = path.join(os.tmpdir(), 'poof-showcase-slots'); fs.mkdirSync(dir, { recursive: true });
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
export async function take(kind, count, minFreeGb = 6) {
  const t0 = Date.now(); let told = false;
  for (;;) {
    if (os.freemem() / 2 ** 30 >= minFreeGb) for (let i = 0; i < count; i++) {
      const f = path.join(dir, `${kind}-${i}`);
      try { const pid = Number(fs.readFileSync(f, 'utf8')); if (pid && !alive(pid)) fs.rmSync(f, { force: true }); } catch {}
      try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); const free = () => fs.rmSync(f, { force: true }); process.on('exit', free); return free; } catch {}
    }
    if (!told && Date.now() - t0 > 5000) { told = true; console.log(`waiting for a ${kind} slot (other lanes are using them)`); }
    await new Promise((r) => setTimeout(r, 1500));
  }
}
