// End-to-end playback of the local export in installed Chrome. No server.
// This measures the media element as well as decoded bytes and output frames.
const {chromium}=require('C:/Users/kazda/kiro/pof/node_modules/@playwright/test')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const assert=require('node:assert/strict')
const {totalFrames}=require('./timeline.js')
const full=process.argv.includes('--full')
const player=process.argv.includes('--player')
const strict=process.argv.includes('--strict')
const movie=full?'review-full-timeline.mp4':'poof-behind-the-build-v3.mp4'
const frames=totalFrames(full)
async function play(){
  const browser=await chromium.launch({channel:'chrome',headless:true,args:[
    '--mute-audio','--disable-accelerated-video-decode','--disable-background-timer-throttling'
  ]})
  try{
    const page=await browser.newPage({viewport:{width:960,height:540}})
    const url=pathToFileURL(path.resolve(__dirname,player?'review.html':movie)).href
    await page.goto(url+(player&&full?'#full':''),{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>document.querySelector('video')?.readyState>=2)
    const result=await page.evaluate(async ms=>{
      const v=document.querySelector('video')
      // Chrome starts a bare file automatically. Keep any frames it
      // discarded before the rewind separate from the measured pass.
      v.pause()
      const before=v.getVideoPlaybackQuality()
      v.currentTime=0
      v.muted=true
      v.playbackRate=1
      const start=performance.now(),events=[]
      let first,last,count=0,atStart,previous=-1
      const jumps=[],dropEvents=[]
      let dropped=before.droppedVideoFrames
      const record=(_,m)=>{
        const index=Math.round(m.mediaTime*30)
        const now=v.getVideoPlaybackQuality()
        if(now.droppedVideoFrames!==dropped){
          dropEvents.push([index,now.droppedVideoFrames-dropped])
          dropped=now.droppedVideoFrames
        }
        // Capture every deviation, even if a duplicate and a missed
        // frame would otherwise cancel out in the total.
        if(index!==previous+1)jumps.push([previous,index])
        previous=index
        atStart??=now
        first??=m.mediaTime
        last=m.mediaTime
        count++
        if(!v.ended)v.requestVideoFrameCallback(record)
      }
      v.requestVideoFrameCallback(record)
      for(const event of ['waiting','stalled','abort','playing','ended']){
        v.addEventListener(event,()=>events.push([event,v.currentTime]))
      }
      const done=new Promise((resolve,reject)=>{
        const id=setTimeout(()=>reject(Error('Timed out at '+v.currentTime)),ms)
        v.addEventListener('ended',()=>{clearTimeout(id);resolve()},{once:true})
        v.addEventListener('error',()=>{clearTimeout(id);reject(Error(v.error.message))},{once:true})
      })
      await v.play()
      await done
      const quality=v.getVideoPlaybackQuality()
      return {duration:v.duration,position:v.currentTime,elapsed:(performance.now()-start)/1000,
        width:v.videoWidth,height:v.videoHeight,ended:v.ended,first,last,count,
        decoded:quality.totalVideoFrames,dropped:quality.droppedVideoFrames,
        beforeRewind:before.droppedVideoFrames,atFirst:atStart?.droppedVideoFrames,
        during:quality.droppedVideoFrames-(atStart?.droppedVideoFrames??0),jumps,dropEvents,
        audioBytes:v.webkitAudioDecodedByteCount,videoBytes:v.webkitVideoDecodedByteCount,events}
    },(frames/30+60)*1000)
    console.log(movie,player?'review player':'direct file',JSON.stringify(result))
    assert.equal(result.width,1920)
    assert.equal(result.height,1080)
    assert.equal(result.duration,frames/30)
    assert.equal(result.position,frames/30)
    assert(result.ended&&result.audioBytes>0&&result.videoBytes>0)
    assert(result.decoded>=frames-1&&result.last>=result.duration-.15)
    assert(!result.events.some(([name])=>name==='abort'))
    if(strict){
      assert.deepEqual(result.jumps,[])
      assert.equal(result.count,frames)
      assert.equal(result.during,0)
    }
  }finally{await browser.close()}
}
play().catch(e=>{console.error(e);process.exitCode=1})
