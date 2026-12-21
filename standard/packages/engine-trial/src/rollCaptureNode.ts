import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePng, type RawImage } from '@pof-std/engine-cook';
import type { Model, Shot } from '../harness/rollStage.ts';
import { launchBrowser } from './matrix.ts';
import { follow } from './rollStage.ts';
import { startTrialServer } from './server.ts';
import { film, sheet } from './rollMediaNode.ts';

export type CaptureFrame = (shot: Shot) => Promise<RawImage>;

export async function shoot(rows: number[][], run: (take: CaptureFrame) => Promise<void>, model: Model = 'courier'): Promise<void> {
  const server = await startTrialServer();
  try {
    const browser = await launchBrowser('chrome-gpu', true);
    try {
      const page = await browser.newPage();
      page.on('pageerror', e => process.stderr.write(e.message + '\n'));
      page.on('console', m => { if (m.type() === 'error') process.stderr.write(m.text() + '\n'); });
      // The trial server intentionally has HMR disabled. Serve our static shell
      // directly so Vite does not inject a client that tries to open a socket.
      await page.route(server.url + 'roll.html', route => route.fulfill({
        path: fileURLToPath(new URL('../harness/roll.html', import.meta.url)), contentType: 'text/html',
      }));
      await page.goto(server.url + 'roll.html');
      await page.waitForFunction(() => window.courier !== undefined);
      const info = await page.evaluate(({ rows, model }) => window.courier.init(rows, model), { rows, model });
      process.stdout.write(JSON.stringify(info) + '\n');
      await run(async shot => {
        const payload = await page.evaluate(s => window.courier.take(s), shot);
        return { width: shot.width, height: shot.height, rgba: Buffer.from(payload, 'base64') };
      });
      await page.evaluate(() => window.courier.close());
    } finally { await browser.close(); }
  } finally { await server.close(); }
}

export interface Study {
  columns: number;
  width: number;
  height: number;
  scale: number;
  panels: Omit<Shot, 'width' | 'height'>[];
}

/** Costume and contact review. Panels may use tick -1 for the bind pose. */
export async function study(rows: number[][], out: string, layout: Study): Promise<void> {
  const { columns, width, height, scale, panels } = layout;
  const grid = sheet(columns, Math.ceil(panels.length/columns), width, height);
  await shoot(rows, async take => {
    for (const [i, panel] of panels.entries()) {
      const shot = await take({ ...panel, width: width*scale, height: height*scale });
      grid.add(shot, i, panel.tick < 0 ? undefined : panel.tick);
    }
    await grid.save(join(out, 'study.png'));
  });
}

export async function proofs(rows: number[][], out: string): Promise<void> {
  await shoot(rows, async take => {
    const grid = sheet(4, 3, 512, 360);
    const ticks = [5, 28, 38, 42, 46, 48, 51, 54, 57, 61, 67, 75];
    for (const [i, tick] of ticks.entries()) {
      const camera = follow('side', tick);
      grid.add(await take({ tick, camera, width: 1024, height: 720 }), i, tick);
    }
    await grid.save(join(out, 'body-side.png'));
    const camera = follow('gameplay', 47);
    writeFileSync(join(out, 'body-game.png'), await encodePng(await take({ tick: 47, camera, width: 1280, height: 720 })));
  }, 'body');
}

/** A small, numbered working print for frame-by-frame movement review. */
export async function watch(rows: number[][], out: string) {
  await shoot(rows, async take => {
    const grid = sheet(6,5,390,240);
    const width = 780, height = 480;
    async function* frames() {
      for (let tick=0; tick<rows.length; tick++) {
        const camera = follow('side',tick);
        const frame = await take({ tick,camera,width,height,look:'realistic-v1' });
        if (tick>=36 && tick<=65) grid.add(frame,tick-36,tick);
        yield frame;
      }
    }
    await film(join(out,'watch.mp4'),width,height,60,frames());
    await grid.save(join(out,'watch.png'));
  });
}
