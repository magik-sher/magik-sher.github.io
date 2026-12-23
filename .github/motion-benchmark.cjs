
const fs=require('fs'),http=require('http'),path=require('path'),{chromium}=require('playwright');
const root=process.cwd();
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.mp4':'video/mp4','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ttf':'font/ttf','.jpg':'image/jpeg'};
const server=http.createServer((req,res)=>{
 let f=path.join(root,decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!f.startsWith(root)){res.writeHead(403);return res.end()}
 try{let size=fs.statSync(f).size;let headers={'Content-Type':mime[path.extname(f)]||'application/octet-stream','Accept-Ranges':'bytes','Cache-Control':'public,max-age=3600'};let m=/bytes=(\d+)-(\d*)/.exec(req.headers.range||'');
 if(m){let a=+m[1],b=m[2]?Math.min(+m[2],size-1):size-1;res.writeHead(206,{...headers,'Content-Range':'bytes '+a+'-'+b+'/'+size,'Content-Length':b-a+1});fs.createReadStream(f,{start:a,end:b}).pipe(res)}else{res.writeHead(200,{...headers,'Content-Length':size});fs.createReadStream(f).pipe(res)}}catch(e){res.writeHead(404);res.end()}
});
(async()=>{
 await new Promise(r=>server.listen(8077,r));
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 const report=[];
 try{
 for(const [name,file] of [['v16','baseline.html'],['v18','index.html']]){
 const context=await browser.newContext({viewport:{width:2560,height:1440},deviceScaleFactor:1});await context.addInitScript(()=>{Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>8});Object.defineProperty(navigator,'deviceMemory',{get:()=>8})});const page=await context.newPage();const cd=await context.newCDPSession(page);
 await cd.send('Network.enable');await cd.send('Network.emulateNetworkConditions',{offline:false,latency:60,downloadThroughput:2500000,uploadThroughput:1000000});
 await page.goto('http://localhost:8077/'+file,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('#stage')?.dataset.transition==='idle');if(name==='v18'){const tier=await page.locator('#stage').getAttribute('data-motion-tier');if(tier!=='v18-1440')throw Error('Incorrect tier '+tier)}
 await page.waitForFunction(()=>document.querySelector('#frames')?.dataset.frame==='0',{timeout:15000});
 const results=[];
 for(const [direction,expect] of [[1,163],[1,240],[-1,163],[-1,0],[1,163]]){
 const start=Date.now();await page.mouse.move(700,300);await page.mouse.wheel(0,direction*150);
 await page.waitForFunction(()=>document.querySelector('#stage').dataset.transition!=='idle',{timeout:5000});
 let first=await page.evaluate(()=>new Promise(resolve=>{let a=performance.now();const s=document.querySelector('#stage');const t=setInterval(()=>{if(s.dataset.transition==='native'||s.dataset.transition==='fallback'||s.dataset.transition==='idle'||performance.now()-a>10000){clearInterval(t);resolve({ms:Math.round(performance.now()-a),mode:s.dataset.transition})}},20)}));
 await page.waitForFunction(n=>document.querySelector('#stage').dataset.transition==='idle'&&+document.querySelector('#frames').dataset.frame===n,expect,{timeout:20000});
 const data=await page.evaluate(()=>{const s=document.querySelector('#stage').dataset;return {elapsed:+s.lastTransitionMs,mode:s.lastTransitionMode,firstMotion:+s.firstMotionMs||null,dropped:+s.droppedFrames||0,total:+s.totalFrames||0}});
 results.push({expected:expect,wall:Date.now()-start,first,...data});console.log(name,results.at(-1));await page.waitForTimeout(220);
 }
 report.push({name,results});await context.close();
 }
 fs.writeFileSync('/tmp/motion-report.json',JSON.stringify(report,null,2));
 const old=report[0].results,c=report[1].results;
 if(c.some(x=>x.mode!=='native'||x.elapsed>4500||x.dropped>Math.max(3,x.total*.15)))throw Error('native motion failed or dropped too many frames');
 if(c.reduce((a,x)=>a+x.elapsed,0)>=old.reduce((a,x)=>a+x.elapsed,0)*.9)throw Error('No substantial improvement');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
