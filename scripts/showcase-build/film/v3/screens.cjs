// Sample twenty consecutive frames on each screen in both ten-game shots.
// Reverse the two camera moves independently of the compositor. Compare
// luma correlation, which tolerates reflections, scanlines and paper grain.
const games=[
  // source, wall in-point (frame 236), laptop in-point (at cue.panels),
  // laptop crop left, right, row and focal point
  ['browser-strategy',530,171,0,539,0,.51],
  ['mech-shooter',339,198,822,1212,0,.51],
  ['jrpg',369,126,304,721,1,.47],
  ['hex-tbs',203,177,1454,1800,0,.42],
  ['wasteland-racing',279,318,496,865,0,.49],
  ['mm-dnd-rpg',339,246,678,1100,1,.50],
  ['decision-hero-story',285,114,1169,1497,0,.30],
  ['browser-arpg',22,333,0,347,1,.46],
  ['crpg-fallout',135,31,1057,1471,1,.39],
  ['battle-chess',435,279,1428,1800,1,.45]
]
function rotate(x,y,deg){
  const a=deg*Math.PI/180
  return [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)]
}
function wall(id,x,y){
  const [a,b]=rotate(x-960,y-558,2.1)
  const dx=a+742-id%5*371,dy=b+320-(id<5?0:285)
  const tilt=[1.6963,0.4674,-1.1369,-0.184,1.3075,0.2053,1.0458,0,-0.2262,-1.771]
  const [u,v]=rotate(dx,dy,-tilt[id])
  if(Math.abs(u)>93||Math.abs(v)>59)return
  return [.5+u/282.864,.5+v/160.212]
}
function laptop(id,x,y,t){
  const [,,,l,r,row,focus]=games[id]
  const [a,b]=rotate(x-960,y-537-5*Math.sin(t*3),1.6-.7*Math.sin(t*2.7))
  const z=1.044+.047*((2.52-t)/2.19)**3
  const dx=a/z+900-l,dy=b/z+417-(row?419:4)
  if(dx<64||dx>r-l-64||dy<47||dy>(row?176:368))return
  const w=415*16/9
  return [(dx+(w-r+l)*focus)/w,dy/415]
}
function sample(image,n,u,v){
  const x=u*256-.5,y=v*144-.5
  const i=Math.floor(x),j=Math.floor(y),p=(144*n+j)*256+i
  const w=x-i,h=y-j
  return (1-h)*(image[p]*(1-w)+image[p+1]*w)+h*(image[p+256]*(1-w)+image[p+257]*w)
}
function scores(frames,source,id,first,offset,panels){
  const offsets=[-5,-1,0,1,5]
  const total=offsets.map(()=>0)
  let fixed=0
  for(let n=0;n<20;n++){
    const f=first+n
    const points=[]
    for(let i=0;i<256*144;i++){
      const x=(i%256+.5)*7.5,y=(Math.floor(i/256)+.5)*7.5
      const uv=first===231?wall(id,x,y):laptop(id,x,y,(f-panels)*4.63/131)
      if(uv)points.push([frames[256*144*f+i],...uv])
    }
    const compare=(index)=>{
      let xx=0,yy=0,xy=0,tx=0,ty=0
      for(const [x,u,v] of points){
        const y=sample(source,index,u,v)
        xx+=x*x;yy+=y*y;xy+=x*y;tx+=x;ty+=y
      }
      const m=points.length
      return (xy*m-tx*ty)/Math.sqrt((xx*m-tx*tx)*(yy*m-ty*ty))
    }
    offsets.forEach((s,i)=>{total[i]+=compare(offset+n+s)/20})
    fixed+=compare(offset)/20
  }
  return {r:total[2],drift:Math.max(...total)-total[2],gain:total[2]-fixed}
}
module.exports=function checkScreens(frames,decode,panels){
  const misses=[]
  console.log('20 frames per game | wall, then laptop | correlation / best timing gain / gain over freeze')
  for(const [id,[name,wallIn,lapIn]] of games.entries()){
    const data=decode('../src/'+name+'.mp4',['-an','-vf',
      'trim=end_frame='+(Math.max(wallIn,lapIn+42)+26)+',scale=256:144:flags=area','-pix_fmt','gray','-f','rawvideo'])
    const results=[scores(frames,data,id,231,wallIn-5,panels),scores(frames,data,id,panels+42,lapIn+42,panels)]
    console.log(name,...results.map(({r,drift,gain})=>[r,drift,gain].map(k=>k.toFixed(5)).join('/')))
    results.forEach(({r,drift,gain},i)=>{
      if(!(r>.72 && drift<.001 && gain>.01))misses.push([name,i?'laptop':'wall'])
    })
  }
  if(misses.length)throw Error('Screen check failed '+JSON.stringify(misses))
}
