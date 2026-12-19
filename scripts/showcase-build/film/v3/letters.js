'use strict'
// A deliberately uneven display alphabet, in 100-unit caps. The clipped corners
// and flared stems are drawn into the face. The keyline always goes BEHIND it.
const letters={
 A:[73,'M-2 101 19 3 51 -2 75 97 50 101 46 79 25 81 22 99Z M28 62 43 61 34 21Z'],
 B:[67,'M3 4C29 -4 62 -3 63 21Q65 37 50 46C75 52 72 97 24 99L2 101Z M24 22 24 41Q42 36 40 26Q39 19 24 22Z M24 58 24 80Q43 78 43 65Q43 55 24 58Z'],
 C:[68,'M66 31 44 36Q44 13 34 21C24 28 20 82 35 79Q42 79 45 60L67 65C61 113 -3 118 1 54C4 -12 64 -17 66 31Z'],
 D:[68,'M2 3C47 -7 69 9 67 47Q66 96 4 101Z M26 23 25 77C46 75 53 19 26 23Z'],
 E:[60,'M3 2 60 -1 56 21 25 23 24 40 52 37 49 58 24 59 24 79 60 74 57 97 1 101Z'],
 F:[61,'M2 3 63 -1 59 22 25 23 25 41 54 38 51 60 25 61 25 98 3 102Z'],
 G:[72,'M67 28 45 34C43 5 22 24 24 60Q26 88 46 76L47 60 34 61 37 44 70 41 67 91C33 112 -2 99 1 52C6 -16 65 -9 67 28Z'],
 H:[69,'M2 2 27 0 25 39 44 36 44 3 68 -1 65 96 42 100 43 59 25 61 25 98 1 101Z'],
 I:[30,'M2 3 28 -1 26 98 2 101Z'],
 J:[59,'M31 3 57 0 55 67C54 110 0 111 -1 75L18 64Q23 92 30 73Z'],
 K:[71,'M1 3 26 -1 24 40 46 1 72 0 43 47 71 94 46 102 26 61 25 98 2 101Z'],
 L:[57,'M3 3 28 -1 25 78 58 73 55 98 1 101Z'],
 M:[89,'M0 100 6 3 32 0 45 48 59 3 84 -1 89 98 65 101 64 42 48 89 38 91 24 43 22 97Z'],
 N:[71,'M1 101 3 3 25 -1 47 52 45 4 69 0 67 98 47 101 23 49 25 98Z'],
 O:[71,'M36 -1C84 -5 80 96 35 101C-13 107 -9 3 36 -1Z M36 20C21 19 20 81 34 80C50 80 51 18 36 20Z'],
 P:[66,'M3 3C44 -7 66 3 65 31Q64 63 25 67L25 98 1 101Z M25 21 25 47Q41 44 42 31Q43 18 25 21Z'],
 Q:[73,'M38 -1Q80 -2 67 70L60 83 76 96 57 110 45 98C-13 120 -12 1 38 -1Z M36 21Q20 21 25 68L32 80 28 65 38 58 45 66Q53 18 36 21Z'],
 R:[69,'M2 3C37 -4 64 -2 64 28Q63 49 46 56L70 94 45 102 24 61 25 98 1 100Z M25 21 24 45Q41 42 41 29Q41 19 25 21Z'],
 S:[66,'M63 21 44 33C40 10 14 22 29 34L53 49C81 71 58 105 27 101Q3 98 -1 78L19 65C26 91 52 80 37 67L13 52C-19 25 34 -30 63 21Z'],
 T:[66,'M-1 3 68 -1 64 21 45 23 44 97 20 101 21 24 0 26Z'],
 U:[69,'M1 3 26 -1 25 63C24 87 43 84 43 62L44 3 68 0 66 65C65 111 2 117 2 66Z'],
 V:[72,'M-1 3 24 -1 35 69 48 2 73 0 49 98 20 101Z'],
 W:[96,'M-2 3 22 0 29 61 40 8 57 4 68 62 74 3 98 0 83 97 59 101 48 55 38 98 15 101Z'],
 X:[71,'M0 4 25 -1 36 31 48 1 72 0 48 48 72 96 46 101 35 67 22 99 -2 101 22 51Z'],
 Y:[70,'M-2 4 23 -1 35 36 48 2 72 -1 46 58 46 98 21 101 23 60Z'],
 Z:[65,'M2 3 65 -1 63 18 28 79 64 75 61 98 0 101 1 82 35 22 2 25Z'],
 '0':[68,'M39 -1C81 -1 76 99 31 101C-14 102 -6 0 39 -1Z M38 20C25 17 18 80 31 80C44 81 51 20 38 20Z'],
 '1':[47,'M-3 17 25 1 43 -1 41 97 15 101 17 31 3 38Z'],
 '2':[65,'M0 29C13 -17 70 -8 63 30Q60 46 26 79L64 74 61 98 0 101 1 82C27 53 53 17 33 21Q26 22 22 37Z'],
 '3':[66,'M0 20C15 -9 63 -9 61 22Q60 37 45 47C84 56 59 114 18 99Q4 94 -1 80L16 65Q29 88 39 74Q46 57 20 60L21 42C53 34 37 7 19 32Z'],
 '4':[71,'M1 56L30 1L58 0L56 52L68 51L66 74L55 74L54 99L32 100L33 75L-1 75Z M20 54L35 53L38 19Z'],
 '5':[66,'M7 1L63 0L61 21L26 22L24 36Q48 26 59 45Q69 61 60 82Q50 104 27 101Q3 99 0 78L20 70Q25 86 35 80Q43 73 40 60Q36 46 22 58L2 56Z'],
 '6':[66,'M58 2Q32 21 26 41C75 20 78 106 29 101C-16 96 -2 3 58 2Z M24 64C20 89 45 85 43 63Q41 48 24 64Z'],
 '7':[64,'M3 3 64 -1 62 18 31 100 5 101 36 23 1 26Z'],
 '8':[67,'M15 48C-13 16 24 -11 51 3Q75 16 51 45C87 74 48 112 17 98Q-14 82 15 48Z M33 40C52 29 37 11 27 23Q22 30 33 40Z M33 58C15 71 28 90 40 77Q46 67 33 58Z'],
 '9':[66,'M6 97Q33 78 39 60C-11 84 -13 -3 36 -1C83 1 71 99 6 100Z M42 36C45 11 20 15 23 37Q27 52 42 36Z'],
 '?':[63,'M0 25Q8 -1 37 -1C72 -2 69 37 49 53Q38 62 38 70L17 72C15 49 42 39 39 26Q33 13 19 36Z M16 80 39 77 37 99 14 102Z'],
 '!':[32,'M1 3 33 -1 23 69 6 72Z M5 81 27 78 25 99 3 102Z'],
 '.':[26,'M3 81 25 78 23 99 1 102Z'],
 '-':[39,'M0 43 40 39 37 59 0 62Z'],
 ' ':[29,'']
}
for(const g of Object.values(letters))g[1]=new Path2D(g[1])
function typeWidth(str,track=8){return [...str].reduce((w,k)=>w+letters[k][0]+track,0)-track}
function word(str,x,y,height,fill,opts={}){
  const {age=5,rate=.024,r=-4,skew=-.16,track=8,width=Infinity,
    rim=black,edge=0,shadow=black,depth=9,weight=8,noise=1,shine=true}=opts
  if(age<0)return
  const w=typeWidth(str,track),h=height/100
  at(x,y,r,min(h,width/w),h)
  c.transform(1,0,skew,1,0,0)
  const shape=new Path2D(), bottom=new Path2D()
  let dx=-w/2
  for(const [i,ch] of [...str].entries()){
    const [advance,g]=letters[ch],a=age-i*rate
    const impact=sinpi(a/.18),appear=ease(a,0,.115)
    if(a>=0&&ch!==' '){
      let m=new DOMMatrix().translate(dx+advance*.5,noise*(hash(i+33)*5-2)+22*(1-appear))
        .rotate(noise*(hash(i+122)*4-2)+9*(1-appear)).scale(appear+.10*impact,appear+.125*impact).translate(-advance*.5,-50)
      shape.addPath(g,m)
      bottom.addPath(g,new DOMMatrix().translate(3,depth).multiply(m))
    }
    dx+=advance+track
  }
  function ink(p,col,t){
    if(t){c.lineWidth=t;c.strokeStyle=col;c.stroke(p)}
    c.fillStyle=col;c.fill(p,'evenodd')
  }
  if(edge){ink(bottom,edge,weight+6);ink(shape,edge,weight+6)}
  if(depth){ink(bottom,shadow,weight+1);ink(shape,rim,weight)}
  else if(weight)ink(shape,rim,weight)
  ink(shape,fill,0)
  if(shine&&height>70){
    c.save();c.clip(shape,'evenodd')
    // A second pass of screen ink catches the lower bevel.
    c.lineWidth=7;c.strokeStyle='#6b270c30';c.stroke(new Path2D(shape))
    c.translate(-1.5,2.1);c.lineWidth=3.5;c.strokeStyle='#ffffff88';c.stroke(shape)
    c.restore()
  }
  end()
}
// Compact signs for the factual copy. Anchor at the optical centre of the text.
function label(str,x,y,size,fill=black,face='Press',track=.048,maxWidth=8192){
  at(x,y)
  c.font=(face==='Grotesk'?'700 ':'')+size+'px '+face
  c.letterSpacing=size*track+'px'
  c.textAlign='center';c.textBaseline='alphabetic'
  const metrics=c.measureText('H')
  c.fillStyle=fill;c.fillText(str,size*track/2,metrics.actualBoundingBoxAscent*.5,maxWidth)
  end()
}
function tag(str,x,y,w,h,fill=yellow,opts={}){
  const {age=2,r=-2,col=black,size=h*.72,face='Press',track=.055,tilt=-.10}=opts
  if(age<=0)return
  const q=back(age,0,.25)
  at(x+35*(q-1),y+18*(1-q),r+4*(q-1),q)
  c.transform(1,0,tilt,1,0,0)
  const pts=[[-w/2-2,-h/2+2],[w*.48,-h/2-2],[w/2,-h/2],[w/2-3,h/2+2],[-w/2,h/2]]
  at(7,8);poly(pts,black,black,5);end()
  poly(pts,fill,black,6)
  label(str,0,0,size,col,face,track,w-48)
  end()
}
