// Exercise the actual local player, including the two neighbouring
// attacks that share frame 1851 in the two different editions.
const assert=require('node:assert/strict')
const {chromium}=require('C:/Users/kazda/kiro/pof/node_modules/@playwright/test')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {slotIn,slotOut,slotFrames,totalFrames,reservedSlot}=require('./timeline.js')
const {score}=require('./score.js')
async function test(){
  const b=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--disable-accelerated-video-decode']})
  try{
    const p=await b.newPage({viewport:{width:1366,height:850}})
    const errors=[]
    p.on('pageerror',e=>errors.push(String(e)))
    p.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
    await p.goto(pathToFileURL(path.resolve(__dirname,'review.html')).href,{waitUntil:'domcontentloaded'})
    const ready=async(full,expected,ms)=>{
      await p.waitForFunction(([s,f])=>{
        const v=document.querySelector('video')
        return v.readyState>=2&&!v.seeking&&v.duration===s&&Math.floor(v.currentTime*30)===f
      },[totalFrames(full)/30,expected],{timeout:10000})
      const label=await p.locator('#frame').innerText()
      assert(label.includes(String(expected).padStart(4,'0')),label)
      if(ms!=null){
        const note=await p.locator('#onset').innerText()
        assert(note.endsWith((ms/1000).toFixed(3)+' s'),note+' at '+label)
      }
    }
    await ready(false,0)
    await p.selectOption('#scene',String(slotIn))
    await ready(false,slotIn,83260)
    await p.click('#previous')
    await ready(false,slotIn-1)
    await p.keyboard.press('ArrowRight')
    await ready(false,slotIn,83260)
    await p.click('#long')
    await ready(true,slotOut,83260)
    await p.selectOption('#scene',String(slotIn))
    await ready(true,slotIn,61690)
    await p.keyboard.press('Shift+ArrowRight')
    await ready(true,slotIn+30)
    await p.click('#short')
    await ready(false,slotIn,83260)
    await p.click('#loop')
    await p.waitForFunction(()=>document.querySelector('video').currentTime>63)
    await p.waitForFunction(()=>document.querySelector('video').currentTime<60.6)
    await p.click('#loop')
    await p.click('#play')
    await p.selectOption('#scene',String(slotIn))
    await ready(false,slotIn,83260)
    await p.click('[data-kind=kick]',{modifiers:['Shift']})
    await ready(false,1837,61240)
    await p.keyboard.press('BracketRight')
    await ready(false,1846,61530)
    await p.keyboard.press('BracketRight')
    await ready(false,slotIn,83260)
    await p.click('[data-kind=snap]')
    await ready(false,1905,85055)
    await p.keyboard.press('BracketLeft')
    await ready(false,1891,84600)
    // Switch on a moving frame after the splice. Both the numeric
    // counter and the playhead should resume in the same scene.
    const rolling=async(full,threshold)=>{
      await p.waitForFunction(([s,f])=>{
        const v=document.querySelector('video')
        const frame=Number(document.querySelector('#scrub').getAttribute('aria-valuenow'))
        return v.duration===s&&!v.paused&&!v.seeking&&frame>f&&Math.abs(frame-v.currentTime*30)<3
      },[totalFrames(full)/30,threshold],{timeout:8000})
      const {frame,x,w}=await p.evaluate(()=>{
        const scrub=document.querySelector('#scrub')
        const rect=scrub.getBoundingClientRect()
        return {frame:Number(scrub.getAttribute('aria-valuenow')),
          x:document.getElementById('cursor').getBoundingClientRect().left-rect.left,w:rect.width}
      })
      assert(Math.abs(x-w*frame/totalFrames(full))<1)
    }
    await p.selectOption('#speed','.5')
    await p.click('#play')
    await rolling(false,1894)
    await p.click('#long')
    await rolling(true,slotFrames+1899)
    await p.click('#short')
    await rolling(false,1904)
    await p.click('#play')
    await p.selectOption('#speed','1')
    assert.equal(await p.locator('#scene').inputValue(),String(slotIn))
    await p.evaluate(()=>document.fonts.ready)
    for(const [width,height] of [[320,682],[375,800],[390,815],[667,375],[768,980],[1366,800],[1920,1080]]){
      await p.setViewportSize({width,height})
      await p.click('[data-kind=soft]')
      assert(await p.evaluate(()=>{
        const overflow=Array.from(document.querySelectorAll('button,output')).some(b=>b.scrollWidth>b.clientWidth+1)
        return !overflow&&document.documentElement.scrollWidth<=innerWidth
      }),'Player overflow at '+width)
    }
    for(const full of [false,true]){
      await p.click(full?'#long':'#short')
      await p.waitForFunction(s=>document.querySelector('video').duration===s,totalFrames(full)/30)
      // Select in seconds first. Rounding before omitting the interval
      // would hide a mistake in the player's own rounding convention.
      const list=score.flatMap(([ms])=>{
        const inGap=ms>=reservedSlot.startS*1000&&ms<reservedSlot.endS*1000
        if(inGap&&!full)return []
        const f=Math.round(ms*.03)-(!full&&ms>=reservedSlot.endS*1000?slotFrames:0)
        return f<totalFrames(full)?[[f,ms]]:[]
      })
      const shown=await p.evaluate(()=>marks.map(m=>[m.f,m.ms]))
      assert.deepEqual(shown,list)
      if(process.argv.includes('--all')){
        await p.locator('#scrub').focus()
        await p.keyboard.press('Home')
        await ready(full,0)
        for(const [f,ms] of list){
          if(f!==0)await p.keyboard.press('BracketRight')
          await ready(full,f,ms)
        }
      }
      console.log(totalFrames(full)/30,'seconds,',shown.length,'attacks checked')
    }
    assert.deepEqual(errors,[])
  }finally{await b.close()}
}
test().catch(err=>{console.error(err);process.exitCode=1})
