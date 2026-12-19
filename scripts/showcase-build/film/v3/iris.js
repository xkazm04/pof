'use strict'
// A mechanical iris closes on the table light. Each blade is bounded by
// the same swept curve as its neighbour, so the aperture stays clean at
// sub-frame exposures even as the blades overlap the edge of the frame.
function iris(t){
  const a=t-cue.panels
  if(a<-.71||a>.61)return
  const stop=smooth(a,-.68,-.08)
  const open=smooth(a,.036,.59)
  const r=1510*max(0,1-stop+open)
  const phase=-19+stop*55+48*open
  const n=9
  const dt=TAU/n
  const cx=1002-42*stop,cy=707-167*stop
  at(cx,cy,phase)
  const swing=1-r/1510
  const edge=(i,d,lead=0)=>[d*cos(dt*i+lead),d*sin(dt*i+lead)]
  const lead=(.29+.86*swing)
  // Underprint only the area outside the moving hole.
  c.beginPath()
  c.rect(-2000,-2000,4000,4000)
  c.moveTo(...edge(0,r))
  for(let i=1;i<n;i++)c.lineTo(...edge(i,r))
  c.closePath()
  c.fillStyle=black;c.fill('evenodd')
  for(let i=0;i<n;i++){
    const [x,y]=edge(i,r),[u,v]=edge(i+1,r)
    const b=r+954
    const [mx,my]=edge(i+1,b,.48*lead)
    const fill=grad(x,y,mx,my,'#201e22','#48414a','#18161c','#0a0a0c')
    c.beginPath()
    c.moveTo(x,y);c.lineTo(u,v)
    c.quadraticCurveTo(mx,my,...edge(i+1,r+2482,lead))
    c.lineTo(...edge(i,r+2482,lead))
    c.quadraticCurveTo(...edge(i,b,.48*lead),x,y)
    finish(fill,black,13)
    clip()
    dots(-1544,-1539,3090,3083,'#06040d7a',12,3.8)
    for(let j=0;j<20;j++){
      const d=(j+.75)*44
      const angle=(j**.97)*.0019
      c.beginPath()
      c.moveTo(...edge(i,r+d,.43*angle))
      c.quadraticCurveTo(...edge(i,b+d,.47*lead+angle),...edge(i,r+2482,lead+.93*angle))
      finish(null,j%3===0?'#ffdab23b':'#161519aa',j%3===0?2:6)
    }
    const [tx,ty]=edge(i+.66,r+635,.24*lead)
    circle(tx,ty,21,'#635750',black,7)
    line(tx-11,ty+7,tx+11,ty-7,black,5)
    line(x,y,u,v,scarlet,11)
    end()
  }
  end()
  // The closing bearing winks before the ten agent cards fly into place.
  const face=back(a,-.385,-.064)*(1-smooth(a,.053,.283))
  if(face>0){
    at(cx,cy,-8+3*sin(a*12),face)
    sprite('reel',0,0,842,276*a,.504,.494)
    circle(0,0,251,black,scarlet,24)
    circle(0,0,225,'#131116',cream,5)
    at(-430,-228,0,1.01)
    personality(4,a+.41)
    end()
    glint(271,-193,77*pulse(a,-.19,.47),cream,30)
    glint(-245,277,47*pulse(a,-.12,.33),yellow,18)
    end()
  }
}
