import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transformWithOxc } from 'vite';
import { courierActor } from './rollActor.ts';
import { litColours } from './rollStage.ts';
import type { Contact } from './rollFit.ts';
import type { audit } from './rollAudit.ts';

type Report = ReturnType<typeof audit>;

const labels = new Map([
  ['foot.r','Right boot'], ['foot.l','Left boot'],
  ['palm.r','Right palm'], ['palm.l','Left palm'],
  ['guard.r','Right guard'], ['blade.r','Right blade'],
  ['back.upper','Upper back'], ['back.middle','Mid back'], ['back.lower','Lower back'], ['seat.l','Left hip'],
]);

/** Plants include the jog at both ends. Don't count either plant a
 * second time when the roll's contact schedule includes the boots. */
export function contactLabels(measured:Contact[], plants:Contact[], length:number) {
  const holds = [
    ...plants,
    ...measured.filter(p=>!p.part.startsWith('foot.')),
  ];
  return Array.from({length},(_,t)=>{
    const patches = holds.filter(({from,to})=>t>=from && t<=to).map(p=>p.part);
    if (!patches.length) return 'None';
    if (patches.length===2 && patches.every(n=>n.startsWith('palm.'))) return 'Both palms';
    if (patches.length===2 && patches.every(n=>n.startsWith('foot.'))) return 'Both boots';
    return patches.map(n=>labels.get(n) ?? n).join(' + ');
  });
}

/** Use only the measurements made with this cut. Inline them so the
 * player works from a folder without a server or a network request. */
export function reviewData(m:Report) {
  const { checks, sampling, traces } = m;
  const { measured } = checks.contactOrder;
  const centres = traces.centreTraceMetres.map(([,y,z])=>[y,z]);
  const contact = contactLabels(measured,checks.plantedFeet.measured,centres.length);
  const catchTick = measured.find(p=>p.part.startsWith('foot.') && p.from>m.tuck.tick)!.from;
  const first = (part:string)=>measured.find(p=>p.part===part)!.from;
  const ready = checks.readability.readyTick;
  const beats:[number,string][] = [
    [0,'Approach'], [sampling.rollFrom,'Gather'], [34,'Dive'], [first('palm.r'),'Hands'],
    [first('guard.r'),'Shoulder'], [m.tuck.tick,'Tuck'], [catchTick,'Catch'],
    [ready>=0 ? ready : sampling.rollTo,'Recover'],
  ];
  const flags = Object.values(checks);
  return { hz:sampling.filmHz, centres, contact, beats, passed:flags.filter(c=>c.pass).length, count:flags.length };
}

export interface InspectData {
  rows: number[][];
  paint: string;
  colours: string;
  contact: string[];
  beats: [number,string][];
  hz: number;
}

/** One self-contained page, including Poof's renderer, the garment
 * patterns and the fitted action. Opening it needs no local server. */
async function inspect(out:string,{contact,beats,hz}:ReturnType<typeof reviewData>) {
  const local = (path:string)=>fileURLToPath(new URL(path,import.meta.url)).replaceAll('\\','/');
  const result = await build({
    configFile:false, publicDir:false, logLevel:'error',
    resolve:{ alias:[{find:/^@pof-std\/([a-z0-9-]+)$/,replacement:local('../../')+'$1/src/index.ts'}] },
    build:{
      target:'es2023', write:false,
      lib:{ entry:local('../harness/rollInspect.ts'),formats:['iife'],name:'PoofInspector' },
    },
  });
  const chunks = (Array.isArray(result) ? result : [result]).flatMap(b=>'output' in b ? b.output : []);
  const [main] = chunks;
  if (chunks.length!==1 || main.type!=='chunk') throw new Error('Expected one offline Poof bundle');
  const template = readFileSync(local('../harness/rollInspect.html'),'utf8');
  const data:InspectData = {
    contact,beats,hz,
    rows:JSON.parse(readFileSync(join(out,'fit.json'),'utf8')),
    colours:Buffer.from(litColours(courierActor())).toString('base64'),
    paint:readFileSync(local('../harness/courier-paint.png')).toString('base64'),
  };
  const safe = JSON.stringify(data).replaceAll('<','\\u003c');
  const code = main.code.replace(/<\/script/gi,'<\\/script');
  writeFileSync(join(out,'inspect.html'),template.replace('__INSPECT_DATA__',()=>safe).replace('__ORBIT__',()=>code));
}

export async function review(out:string) {
  const path = new URL('../harness/rollReview.html',import.meta.url);
  const html = readFileSync(path,'utf8');
  const source = readFileSync(new URL('../harness/rollReview.ts',import.meta.url),'utf8');
  const { code } = await transformWithOxc(source,'rollReview.ts');
  const data = reviewData(JSON.parse(readFileSync(join(out,'metrics.json'),'utf8')));
  await inspect(out,data);
  const json = JSON.stringify(data).replaceAll('<','\\u003c');
  writeFileSync(join(out,'review.html'),html.replace('__ROLL_DATA__',()=>json).replace('__PLAYER__',()=>code));
}
