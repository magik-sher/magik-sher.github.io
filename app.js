(()=>{"use strict";
const stage=document.querySelector('#stage'),canvas=document.querySelector('#frames'),world=document.querySelector('.world'),panels=[...document.querySelectorAll('.scene-panel')],rail=[...document.querySelectorAll('.chapter-rail a')],hint=document.querySelector('#hintText'),next=document.querySelector('#next');
const ctx=canvas.getContext('2d',{alpha:false}),stops=[0,163,240],hashes=['intro','artist','shows','moments','final'];
const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches,FPS=24,MEDIA_SPEED=2.5,W=2560,H=1440,COUNT=241;
const conn=navigator.connection,lowPower=(navigator.deviceMemory||8)<5||(navigator.hardwareConcurrency||8)<5,slowNet=conn&&(conn.saveData||/2g|3g/.test(conn.effectiveType||'')||(conn.downlink>0&&conn.downlink<5));
const bigDisplay=matchMedia('(pointer:fine)').matches&&(Math.ceil(innerWidth*devicePixelRatio)>1920||Math.ceil(innerHeight*devicePixelRatio)>1080);
const motionTier=bigDisplay&&!lowPower&&!slowNet?'v18-1440':'v18';stage.dataset.motionTier=motionTier;
const clamp=(n,a=0,b=COUNT-1)=>Math.min(b,Math.max(a,n));
const alt=document.querySelector('#alternate'),main=[0,1,4],groupOf=[0,1,1,2,2];
let current=0,scene=0,moving=false,serial=0,rendered=0,settled=0,showIndex=0,activeVideo=null,motionStarted=0,targetId=0,pendingId=null;
const masterImages=new Map(),masterJobs=new Map(),atlas=new Map(),atlasJobs=new Map(),failed=new Set();
const nativeVideo=(direction,from,to,duration)=>{
 const video=document.createElement('video');
 video.className='motion-video';video.muted=true;video.defaultMuted=true;video.playsInline=true;
 video.preload='none';video.disablePictureInPicture=true;video.setAttribute('aria-hidden','true');
 video.setAttribute('muted','');video.setAttribute('playsinline','');
 video.dataset.direction=direction;video.dataset.from=from;video.dataset.to=to;video.dataset.duration=duration;video.style.opacity='0';
 world.insertBefore(video,canvas);return video;
};
const clips=new Map([['0:163',nativeVideo('01f',0,163,2)],['163:0',nativeVideo('01r',163,0,2)],['163:240',nativeVideo('12f',163,240,1.25)],['240:163',nativeVideo('12r',240,163,1.25)]]);
const videos=[...clips.values()];
const mediaFrame=(video,time)=>{const from=Number(video.dataset.from),to=Number(video.dataset.to);return clamp(Math.round(from+(to-from)*clamp(time/(video.duration||Number(video.dataset.duration)),0,1)))};
function pauseAll(){for(const v of videos)v.pause()}
function showCanvas(){
 canvas.style.opacity='1';
 for(const v of videos)v.style.opacity='0';
 activeVideo=null;
}
function showVideo(video){
 for(const v of videos)v.style.opacity=v===video?'1':'0';
 canvas.style.opacity='0';activeVideo=video;
}
function markFrame(frame,engine){
 rendered=frame;canvas.dataset.frame=String(frame);canvas.dataset.engine=engine;
}
function drawPicture(pic,frame,engine='sharp'){
 if(!pic)return false;
 try{ctx.drawImage(pic,0,0,W,H)}catch(_){return false}
 markFrame(frame,engine);showCanvas();return true;
}
function master(frame){return masterImages.get(frame)}
function loadMaster(frame,priority='low'){
 if(masterImages.has(frame))return Promise.resolve(masterImages.get(frame));
 if(masterJobs.has(frame))return masterJobs.get(frame);
 const index=stops.indexOf(frame);if(index<0)return Promise.resolve(null);
 const pic=new Image();pic.decoding='async';pic.fetchPriority=priority;
 const job=new Promise((resolve)=>{
  pic.onload=()=>{masterImages.set(frame,pic);masterJobs.delete(frame);if(!moving&&settled===frame)drawPicture(pic,frame);resolve(pic)};
  pic.onerror=()=>{masterJobs.delete(frame);resolve(null)};
  pic.src='assets/stop'+index+'.png?v=10';
 });
 masterJobs.set(frame,job);return job;
}
function prepareNative(video,preload='auto'){
 if(!video.getAttribute('src')){video.preload=preload;video.src='assets/'+motionTier+'/'+video.dataset.direction+'.mp4';video.load()}
 else if(preload==='auto'&&video.preload!=='auto')video.preload='auto';
}
function panel(id){
 current=id;scene=groupOf[id];stage.dataset.segment=scene;
 panels.forEach((p,j)=>{p.inert=j!==id;p.classList.toggle('is-active',j===id);p.setAttribute('aria-hidden',String(j!==id))});
 rail.forEach((a,j)=>j===scene?a.setAttribute('aria-current','step'):a.removeAttribute('aria-current'));
 alt.hidden=!scene;alt.textContent=['','Программы ↗','Об артисте ↗','Контакты ↗','Моменты ↗'][id];
 hint.textContent=scene===2?'Вернуться в начало':'Листайте вниз';
 next.setAttribute('aria-label',scene===2?'Вернуться в начало':'Следующий раздел');
}
function freezeActive(){
 if(!activeVideo)return;
 const video=activeVideo;
 if(video.readyState>=2){const frame=mediaFrame(video,video.currentTime);try{ctx.drawImage(video,0,0,W,H);markFrame(frame,'motion-still');showCanvas()}catch(_){}}
}
function warmAfter(frame){
 if(reduced)return;
 const outgoing=[...clips.entries()].filter(([key])=>key.startsWith(frame+':')).map(([,v])=>v);
 for(const v of outgoing)prepareNative(v);
 if(frame===0)loadMaster(163);else if(frame===163){loadMaster(240);loadMaster(0)}else loadMaster(163);
}
function settle(id,frame,token,video=null){
 if(token!==serial)return;
 if(moving&&motionStarted){stage.dataset.lastTransitionMs=String(Math.round(performance.now()-motionStarted));stage.dataset.lastTransitionMode=stage.dataset.transition}
 pauseAll();moving=false;settled=frame;stage.dataset.transition='idle';panel(id);
 if(master(frame))drawPicture(master(frame),frame);
 else{
  const cached=atlas.get(frame);
  if(cached)drawPicture(cached,frame,'fallback-frame');
  else if(video&&video.readyState>=2){showVideo(video);markFrame(frame,'native-pending-still')}
  loadMaster(frame,'high').then(pic=>{
   if(token!==serial||moving||settled!==frame)return;
   if(pic)drawPicture(pic,frame);
   else if(atlas.has(frame))drawPicture(atlas.get(frame),frame,'fallback-frame');
   else requestAtlas(frame,true);
  });
 }
 warmAfter(frame);
 if(pendingId!==null){const queued=pendingId;pendingId=null;if(queued!==id)requestAnimationFrame(()=>go(queued));}
}
function awaitReady(video,time,token){
 return new Promise(resolve=>{
  let sought=false;const initial=performance.now();
  function check(){
   if(token!==serial||video.error){resolve(false);return}
   if(performance.now()-initial>3500){resolve(false);return}
   if(video.readyState>=1&&!sought){
    sought=true;
    try{if(Math.abs(video.currentTime-time)>.018)video.currentTime=Math.min(time,Math.max(0,video.duration-.02))}catch(_){resolve(false);return}
   }
   if(sought&&!video.seeking&&video.readyState>=2&&Math.abs(video.currentTime-time)<.10){resolve(true);return}
   setTimeout(check,28);
  }
  check();
 });
}
async function beginNative(video,from,to,id,duration,token){
 prepareNative(video);
 const t0=0;
 if(!(await awaitReady(video,t0,token)))return false;
 const t1=video.duration||Number(video.dataset.duration);
 if(token!==serial)return false;
 try{video.playbackRate=1;const result=video.play();let timer;
  const started=await Promise.race([Promise.resolve(result).then(()=>true).catch(()=>false),new Promise(r=>{timer=setTimeout(()=>r(false),1300)})]);clearTimeout(timer);
  if(!started||token!==serial){video.pause();return false}
 }catch(_){video.pause();return false}
 if(token!==serial){video.pause();return false}
 showVideo(video);stage.dataset.transition='native';stage.dataset.firstMotionMs=String(Math.round(performance.now()-motionStarted));const quality0=video.getVideoPlaybackQuality?.();
 const ahead=clips.get(to+':'+(to>from?240:0));if(ahead&&ahead!==video)prepareNative(ahead);
 if(to===240){
  const reverse=clips.get('240:163');
  const warmReverse=()=>{if(token!==serial||video.paused)return;const ranges=video.buffered;
   if(ranges.length&&ranges.end(ranges.length-1)>=t1-.12)prepareNative(reverse);
   else setTimeout(warmReverse,90);
  };warmReverse();
 }
 let lastTime=video.currentTime,lastAdvance=performance.now();
 return new Promise(resolve=>{
  function tick(now){
   if(token!==serial){resolve(true);return}
   const time=video.currentTime;
   if(time>lastTime+.003){lastTime=time;lastAdvance=now}
   const progress=clamp((time-t0)/Math.max(.001,t1-t0),0,1);
   const logical=Math.round(from+(to-from)*progress);
   markFrame(logical,'native-video');
   if(progress>=.5&&current!==id)panel(id);
   if(time>=t1-1/60||video.ended){const q=video.getVideoPlaybackQuality?.();if(q&&quality0){stage.dataset.droppedFrames=String(q.droppedVideoFrames-quality0.droppedVideoFrames);stage.dataset.totalFrames=String(q.totalVideoFrames-quality0.totalVideoFrames)}settle(id,to,token,video);resolve(true);return}
   if(video.error||now-lastAdvance>1800){freezeActive();video.pause();resolve(false);return}
   requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
 });
}
/* Low-memory fallback only on a native playback failure. Timeline never waits for
   intermediate images; a missed image can be skipped, exact master stops remain. */
let fallbackTarget=0,fallbackDirection=1,fallbackEnd=0,fallbackSerial=0;
function requestAtlas(frame,priority=false){
 if(frame<0||frame>=COUNT||atlas.has(frame)||atlasJobs.has(frame)||failed.has(frame)||atlasJobs.size>=3)return;
 const pic=new Image();pic.decoding='async';pic.fetchPriority=priority?'high':'low';
 atlasJobs.set(frame,pic);
 pic.onload=()=>{
  atlasJobs.delete(frame);atlas.set(frame,pic);
  if(!moving&&settled===frame&&!master(frame))drawPicture(pic,frame,'fallback-frame');
  for(const [n]of atlas)if(Math.abs(n-fallbackTarget)>24&&n!==fallbackEnd&&atlas.size>8)atlas.delete(n);
  if(atlas.size>12){const ordered=[...atlas.keys()].sort((a,b)=>Math.abs(b-fallbackTarget)-Math.abs(a-fallbackTarget));while(atlas.size>12)atlas.delete(ordered.shift())}
  if(moving&&fallbackSerial===serial)warmFallback();
 };
 pic.onerror=()=>{atlasJobs.delete(frame);failed.add(frame);if(moving&&fallbackSerial===serial)warmFallback()};
 pic.src='assets/hd/'+String(frame).padStart(3,'0')+'.webp?v=10';
}
function warmFallback(){
 for(const offset of [0,4,8,12,16,20,24]){
  const n=clamp(fallbackTarget+offset*fallbackDirection);
  if((fallbackDirection>0&&n>fallbackEnd)||(fallbackDirection<0&&n<fallbackEnd))break;
  requestAtlas(n,offset===0);
  if(atlasJobs.size>=3)break;
 }
}
function fallback(from,to,id,duration,token){
 if(token!==serial)return;
 pauseAll();freezeActive();stage.dataset.transition='fallback';
 fallbackSerial=token;fallbackTarget=from;fallbackEnd=to;fallbackDirection=Math.sign(to-from)||1;
 let started=null,shown=from;
 const d=fallbackDirection;
 warmFallback();loadMaster(to,'high');
 function tick(now){
  if(token!==serial)return;
  started??=now;
  const progress=clamp((now-started)/Math.max(350,duration),0,1),wanted=Math.round(from+(to-from)*progress);
  fallbackTarget=wanted;
  const choices=[...atlas.keys()].filter(n=>d*(n-shown)>=0&&d*(wanted-n)>=0&&d*(to-n)>=0).sort((a,b)=>Math.abs(wanted-a)-Math.abs(wanted-b));
  if(choices.length&&choices[0]!==shown&&drawPicture(atlas.get(choices[0]),choices[0],'fallback-frame'))shown=choices[0];
  if(progress>=.5&&current!==id)panel(id);
  if(progress>=1){settle(id,to,token);return}
  warmFallback();requestAnimationFrame(tick);
 }
 requestAnimationFrame(tick);
}
function go(id,instant=false){
 if(moving&&!instant){pendingId=id;return}
 const requested=id,from=settled;let to=stops[groupOf[id]];
 if(!instant&&!reduced&&Math.abs(stops.indexOf(to)-stops.indexOf(from))>1){pendingId=requested;id=main[1];to=stops[1]}
 const token=++serial,distance=Math.abs(to-from);targetId=id;
 freezeActive();pauseAll();
 if(!distance||instant||reduced){settle(id,to,token);return}
 moving=true;motionStarted=performance.now();stage.dataset.transition='preparing';loadMaster(to,'high');
 const video=clips.get(from+':'+to);const duration=(Number(video?.dataset.duration)||1.5)*1000;
 if(!video||!video.canPlayType('video/mp4; codecs="avc1.640032"')){fallback(from,to,id,duration,token);return}
 beginNative(video,from,to,id,duration,token).then(ok=>{
  if(ok||token!==serial)return;
  const latest=rendered,remain=Math.abs(to-latest);
  fallback(latest,to,id,Math.max(350,duration*remain/distance),token);
 }).catch(()=>{if(token===serial)fallback(rendered,to,id,duration,token)});
}
function cancelAuto(){}
function step(d){const origin=moving?groupOf[targetId]:scene;const target=origin+d;if(target>=0&&target<=2)go(main[target])}
function blocked(){return document.querySelector('dialog[open]')||!menu.hidden}
let lastWheel=-500,sum=0,used=false,swipe;
window.addEventListener('wheel',e=>{
 if(e.ctrlKey||blocked())return;
 e.preventDefault();const now=performance.now();
 if(now-lastWheel>155){used=false;sum=0}lastWheel=now;
 if(used)return
 sum+=e.deltaY*(e.deltaMode?30:1);if(Math.abs(sum)>22){used=true;step(Math.sign(sum))}
},{passive:false});
stage.addEventListener('touchstart',e=>{swipe=e.touches.length===1&&!blocked()?e.touches[0]:null},{passive:true});
stage.addEventListener('touchend',e=>{if(!swipe||blocked())return;const t=e.changedTouches[0],dy=swipe.clientY-t.clientY,dx=swipe.clientX-t.clientX;swipe=null;if(Math.abs(dy)>38&&Math.abs(dy)>Math.abs(dx))step(Math.sign(dy))},{passive:true});
document.addEventListener('keydown',e=>{
 if(blocked()||e.target.closest('input,textarea,select,[role=tab]'))return;
 if(['Home','End','ArrowDown','ArrowUp','PageUp','PageDown','ArrowRight','ArrowLeft'].includes(e.key)){
  e.preventDefault();if(e.key==='Home')go(0);else if(e.key==='End')go(4);else step(['ArrowDown','PageDown','ArrowRight'].includes(e.key)?1:-1)}
});
alt.onclick=()=>{if(!moving)panel([0,2,1,4,3][current])};
next.onclick=()=>{go(main[((moving?groupOf[targetId]:scene)+1)%3])};
panel(0);stage.dataset.transition='idle';
loadMaster(0,'high');if(!reduced){const first=clips.get('0:163');prepareNative(first);first.addEventListener('loadeddata',()=>loadMaster(163),{once:true})}
const menu=document.querySelector('#menu'),menuBtn=document.querySelector('#menuBtn');function hideMenu(){menu.hidden=true;menuBtn.setAttribute('aria-expanded','false')}menuBtn.addEventListener('click',()=>{menu.hidden=!menu.hidden;menuBtn.setAttribute('aria-expanded',String(!menu.hidden));if(!menu.hidden)cancelAuto()});document.querySelector('#menuClose').addEventListener('click',hideMenu);document.querySelectorAll('a[href^="#"]').forEach(a=>a.addEventListener('click',e=>{const i=hashes.indexOf(a.getAttribute('href').slice(1));if(i<0)return;e.preventDefault();hideMenu();go(i);history.replaceState(null,'','#'+hashes[i])}));document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden)hideMenu();});if(location.hash){const i=hashes.indexOf(location.hash.slice(1));if(i>=0)requestAnimationFrame(()=>go(i,true))}
const formats=[{name:'Микромагия',title:'Микро<br>магия.',desc:'Карты, монеты, кольца и телефоны. Гости держат реквизит в руках и становятся частью шоу.',image:'assets/1.webp',caption:'Магия рядом / 01'},{name:'Детское шоу',title:'Детское <br>шоу.',desc:'Безопасные трюки, яркий реквизит, забавные сценки и участие каждого ребёнка.',image:'assets/kids.jpg',caption:'Семейное шоу / 02'},{name:'Сценическое шоу',title:'Сценическое <br>шоу.',desc:'Крупный реквизит, визуальные эффекты и динамичные номера, заметные даже с последних рядов.',image:'assets/stage.jpg',caption:'Большая сцена / 03'}];
const showButtons=[...document.querySelectorAll('[data-show]')],showTitle=document.querySelector('#showTitle'),showDesc=document.querySelector('#showDesc'),showImage=document.querySelector('#showImage'),showCaption=document.querySelector('#showCaption');let imgTimer=0;
function setShow(i){showIndex=i;const s=formats[i];showButtons.forEach((b,j)=>{b.setAttribute('aria-selected',String(j===i));b.tabIndex=j===i?0:-1});showTitle.innerHTML=s.title;showDesc.textContent=s.desc;showImage.style.opacity='.25';clearTimeout(imgTimer);imgTimer=setTimeout(()=>{showImage.src=s.image;showImage.alt=s.name+' SHER';showCaption.textContent=s.caption;showImage.style.opacity='1'},130)}
showButtons.forEach((b,i)=>{b.tabIndex=i? -1:0;b.addEventListener('click',()=>setShow(i));b.addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();let j=(i+(['ArrowDown','ArrowRight'].includes(e.key)?1:2))%3;setShow(j);showButtons[j].focus()}})});
const booking=document.querySelector('#booking'),form=document.querySelector('#bookingForm'),format=document.querySelector('#format'),gallery=document.querySelector('#gallery');function openBooking(value){cancelAuto();hideMenu();if(value)format.value=value;booking.showModal()}document.querySelectorAll('[data-book]').forEach(b=>b.addEventListener('click',()=>openBooking()));document.querySelector('#showBook').addEventListener('click',()=>openBooking(formats[showIndex].name));[booking,gallery].forEach(d=>{d.querySelector('.close-dialog').addEventListener('click',()=>d.close());d.addEventListener('click',e=>{if(e.target===d&&d===booking)d.close()})});form.addEventListener('submit',e=>{e.preventDefault();let msg='Здравствуйте! Хотелось бы обсудить выступление SHER.\nФормат: '+(format.value||'Помогите подобрать');const date=document.querySelector('#date').value,details=document.querySelector('#details').value.trim();if(date)msg+='\nДата: '+date;if(details)msg+='\nО событии: '+details;window.open('https://wa.me/77064304371?text='+encodeURIComponent(msg),'_blank','noopener,noreferrer')});
const photos=[['assets/kids.jpg','Детское интерактивное шоу SHER'],['assets/stage.jpg','Сценическое выступление SHER']];document.querySelectorAll('[data-photo]').forEach(b=>b.addEventListener('click',()=>{cancelAuto();const f=photos[Number(b.dataset.photo)];document.querySelector('#galleryImg').src=f[0];document.querySelector('#galleryImg').alt=f[1];document.querySelector('#galleryCaption').textContent=f[1];gallery.showModal()}));
})();
