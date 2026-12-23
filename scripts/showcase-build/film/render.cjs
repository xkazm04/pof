// node render.cjs [--stills 1,9.5,20] : renders comp.html frame by frame (30 fps) to frames/, or a few stills to stills/.
const {chromium}=require((process.env.POOF_REPO?process.env.POOF_REPO+'/node_modules/':'')+'@playwright/test');const fs=require('fs');
const a=process.argv.slice(2);const st=a.indexOf('--stills')>=0?a[a.indexOf('--stills')+1].split(',').map(Number):null;
(async()=>{const b=await chromium.launch({channel:'chrome',args:['--headless=new','--autoplay-policy=no-user-gesture-required','--mute-audio']});const p=await b.newPage({viewport:{width:1920,height:1080}});const e=[];p.on('pageerror',x=>e.push(x.message));p.on('requestfailed',r=>e.push('failed '+r.url()));
await p.goto('http://127.0.0.1:4430/video/comp.html',{waitUntil:'load'});await p.evaluate(()=>document.fonts.ready);
const out=st?'stills':'frames';fs.mkdirSync(__dirname+'/'+out,{recursive:true});const times=st||Array.from({length:1800},(_,i)=>i/30);const t0=Date.now();
for(const [i,t] of times.entries()){await p.evaluate(t=>window.render(t),t);await p.screenshot({path:`${__dirname}/${out}/${st?'s'+String(t).replace('.','_'):String(i).padStart(5,'0')}.jpg`,type:'jpeg',quality:94});if(!st&&i%300===0)console.log(`frame ${i} at ${((Date.now()-t0)/1000).toFixed(0)} s`)}
console.log('done',times.length,'errors',e.slice(0,5));await b.close()})();
