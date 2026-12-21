/** Validate the same decoded garment and palette used for the contact
 * pass. Keep designed joins separate from unintended layer crossings. */
import { foldedTriangles } from '@pof-std/engine-character';
import { skinDirections, skinPositions } from '@pof-std/engine-render3d';
import type { Pose, Vec3 } from '@pof-std/engine-motion';
import { behind, connectedSurfaces, crossings, hierarchyOf } from './rollIntersections.ts';
import type { Garment, PointArray } from './rollSurface.ts';

function section(name:string, [x,y]:Vec3) {
  if (name==='trousers') return y>.858 ? 'hip' : (y>.545?'thigh':'calf')+(x<0?'.r':'.l');
  if (/^(index|thumb|ring|middle|pinky|palm)/.test(name)) return 'hand.'+name.slice(-1);
  if (/^(ear|face|mouth|eye|brow|lid|lower|freck)/.test(name)) return 'face';
  return name;
}

// Embedded trims, hair roots, a neck socket and fastenings are intended
// to cross their host surfaces in the bind pose. None of these pairs
// is a free garment passing through an independently moving limb.
const joined = new Set([
  'jerkin/belt','jerkin/buckle','jerkin/laces','belt/buckle','sling/satchel',
  'face/hair','face/neck','hair/tie','hair/tail','tie/tail',
  'sole.r/vamp.r','shaft.r/straps.r','vamp.r/straps.r',
  'sole.l/vamp.l','shaft.l/straps.l','vamp.l/straps.l',
]);

interface Crossing {
  pair:string;
  frames:number;
  first:number;
  last:number;
  peakCount:number;
  maxDepthMm:number;
  tick:number;
  vertex:number;
}

export function deformationAudit(g:Garment) {
  const {mesh} = g;
  const h = hierarchyOf(mesh,section);
  const surface = connectedSurfaces(mesh);
  const inside:Record<string,number> = {};
  let self = 0, firstSelf = -1;
  const pairs = h.shells.flatMap((a,i)=>h.shells.slice(i+1).map(b=>({
    a,b,pair:a.name+'/'+b.name,
    seam:joined.has(a.name+'/'+b.name) || joined.has(b.name+'/'+a.name),
  })));
  const seams = pairs.filter(v=>v.seam);
  const loose = pairs.filter(v=>!v.seam);
  const intersections = new Map<string,Crossing>();
  const skin = { positions:skinPositions,directions:skinDirections };
  let peak = 0, total = 0, frames = 0, maxDepth = 0;
  let peakAt = -1;
  const byGroup: Record<string,number> = {};
  return {
    add(t:number,pose:Pose,p:PointArray) {
      frames++;
      const bad = foldedTriangles(mesh,g.palette(pose,t),skin);
      if (bad.length>peak) { peak=bad.length; peakAt=t; }
      total += bad.length;
      for (const i of bad) {
        const name = mesh.groups[mesh.labels[mesh.indices[i*3]]].name;
        byGroup[name] = (byGroup[name] ?? 0)+1;
      }
      h.refit(p);
      for (const {name,root} of h.shells) {
        crossings(p,root,root,(a,b)=>{
          if (surface[a.a]!==surface[b.a]) return;
          if (!self) firstSelf = t;
          self++;
          inside[name] = (inside[name]??0)+1;
        });
      }
      for (const {a,b,pair} of loose) {
        const n = crossings(p,a.root,b.root);
        if (!n) continue;
        const r = intersections.get(pair) ??
          {pair,frames:0,first:t,last:t,peakCount:0,maxDepthMm:0,tick:t,vertex:-1};
        r.frames++;
        r.last = t;
        r.peakCount = Math.max(n,r.peakCount);
        for (const hit of [behind(p,a,b),behind(p,b,a)]) {
          if (1000*hit.depth<=r.maxDepthMm) continue;
          r.maxDepthMm = 1000*hit.depth;
          r.tick = t;
          r.vertex = hit.index;
          maxDepth = Math.max(maxDepth,r.maxDepthMm);
        }
        intersections.set(pair,r);
      }
    },
    read() {
      return {
        foldedTriangles: {
          boundMax:0, peak,total,peakAt,byGroup,samples:frames,
          trianglesPerPose:mesh.indices.length/3,pass:total===0 && frames>0,
        },
        selfCrossings: {
          boundMax:0, total:self, firstTick:firstSelf, bySection:inside, samples:frames,
          surfaces:new Set(surface).size, pass:frames>0 && self===0,
          method:'Strict non-adjacent triangle crossings within each section of a connected mesh. Separate pieces in the same section, such as studs set into leather, are excluded.',
        },
        clothing: {
          boundMaxMm:10,maxDepthMm:maxDepth,samples:frames,
          sections:h.shells.map(s=>s.name), testedPairs:loose.length,
          constructionJoints:seams.map(s=>s.pair),
          unexpectedCrossings:[...intersections.values()],
          method:'Strict triangle crossings between separate sections. Estimate inset on both sides from the nearest surface along its face normal, starting at crossed edges. Shared seams, embedded hardware and sockets excluded.',
          pass:maxDepth<=10 && frames>0,
        },
      };
    },
  };
}
