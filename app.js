(()=>{"use strict";
const journey=document.querySelector('#journey'),stage=document.querySelector('#stage'),canvas=document.querySelector('#frames'),panels=[...document.querySelectorAll('.scene-panel')],rail=[...document.querySelectorAll('.chapter-rail a')],hint=document.querySelector('#hintText'),next=document.querySelector('#next');
const ctx=canvas.getContext('2d',{alpha:false}),stops=[0,163,240],hashes=['intro','artist','shows','moments','final'];const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
const FPS=24,W=2560,H=1440,FRAMES=241,ATLAS_COUNT=241;
let current=-1,target=0,rendered=-1,showIndex=0,raf=0,sourceFailed=false,dir=1;
const sourceCache=new Map(),atlasCache=new Map(),atlasJobs=new Map(),failedAtlas=new Set();let decodeChain=Promise.resolve();
const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n)),length=()=>Math.max(1,journey.offsetHeight-stage.offsetHeight),position=()=>clamp(-journey.getBoundingClientRect().top/length()),delay=ms=>new Promise(r=>setTimeout(r,ms));
function frameAt(p){return Math.round(clamp(p)*(FRAMES-1))}
function atlasURL(i){return 'assets/hd/'+String(i).padStart(3,'0')+'.webp?v=10'}
function getAtlas(i){if(i<0||i>=ATLAS_COUNT||atlasCache.has(i)||atlasJobs.has(i)||failedAtlas.has(i))return;const image=new Image();image.decoding='async';const job=new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject;image.src=atlasURL(i)}).then(()=>{atlasJobs.delete(i);atlasCache.set(i,image);if(target===i)drawFrame(target);warm(target,dir)}).catch(()=>{atlasJobs.delete(i);failedAtlas.add(i)});atlasJobs.set(i,job)}
function warm(frame,direction=1){const i=frame;for(const j of [i,i+direction,i-direction,i+2*direction,i+3*direction,i+4*direction]){if(atlasJobs.size>=5)break;if(!sourceCache.has(j))getAtlas(j)}for(const [j]of atlasCache)if(Math.abs(i-j)>5)atlasCache.delete(j)}
function hasFrame(i){return sourceCache.has(i)||atlasCache.has(i)}
const masters=new Map();
function drawFrame(i){target=clamp(i,0,240);
if(masters.has(target)){
 if(rendered!==target||canvas.dataset.engine!=='sharp'){
 ctx.drawImage(masters.get(target),0,0,W,H);rendered=target;
 canvas.dataset.frame=String(target);canvas.dataset.engine='sharp';
 
 }
 return true;
}
const d=sourceCache.get(target),group=atlasCache.get(target);if(!d&&!group)return false;const engine=d?'source-video':'compatibility-frames';if(rendered===target&&canvas.dataset.engine===engine)return true;
if(d){try{if(d.bitmap)ctx.drawImage(d.bitmap,0,0,W,H);else{const f=new VideoFrame(d.data,{format:d.format,codedWidth:W,codedHeight:H,timestamp:target*41667,layout:d.layout,colorSpace:d.colorSpace});ctx.drawImage(f,0,0,W,H);f.close()}}catch(_){if(!group)return false;ctx.drawImage(group,0,0,W,H)}}else{ctx.drawImage(group,0,0,W,H)}canvas.style.opacity='1';rendered=target;canvas.dataset.frame=String(target);canvas.dataset.engine=engine;return true}
let media;function getMedia(){return media??=(typeof VideoDecoder!=='undefined'&&location.protocol!=='file:'?Promise.all([fetch('assets/video-index.json?v=10').then(r=>r.json()),fetch('assets/original.mp4?v=10').then(r=>r.arrayBuffer())]).then(async([index,bytes])=>{const config={codec:index.codec,codedWidth:index.width,codedHeight:index.height,description:Uint8Array.from(atob(index.description),c=>c.charCodeAt(0)),hardwareAcceleration:'prefer-software'};const support=await VideoDecoder.isConfigSupported(config);if(!support.supported)throw Error('Codec unavailable');return{index,bytes,config}}).catch(()=>{sourceFailed=true;return null}):Promise.resolve(null))}
async function decodeRange(lo,hi){if(sourceFailed)return;const m=await getMedia();if(!m)return;lo=Math.max(0,lo);hi=Math.min(240,hi);if(Array.from({length:hi-lo+1},(_,i)=>i+lo).every(i=>sourceCache.has(i)))return;
const packets=m.index.packets;let start=0,end=0;for(let j=0;j<packets.length;j++){if(packets[j].k&&packets[j].i<=lo)start=j;if(packets[j].i<=hi)end=j}end=Math.min(packets.length-1,end+4);
let err=null;const copies=[];const decoder=new VideoDecoder({output:frame=>{const i=Math.round(frame.timestamp*FPS/1e6);if(i<lo||i>hi||sourceCache.has(i)){frame.close();return}copies.push((async()=>{try{if(!frame.format)throw Error('No CPU format');const data=new Uint8Array(frame.allocationSize());const layout=await frame.copyTo(data);sourceCache.set(i,{data,layout,format:frame.format,colorSpace:frame.colorSpace?.toJSON?.()})}catch(_){try{sourceCache.set(i,{bitmap:await createImageBitmap(frame)})}catch(e){err=e}}finally{frame.close();if(i===target)drawFrame(target)}})())},error:e=>{err=e}});try{decoder.configure(m.config);for(let j=start;j<=end;j++){if(err)throw err;const q=packets[j];decoder.decode(new EncodedVideoChunk({type:q.k?'key':'delta',timestamp:q.t,duration:41667,data:new Uint8Array(m.bytes,q.o,q.s)}));while(decoder.decodeQueueSize>8&&!err)await delay(0)}await decoder.flush();await Promise.all(copies);if(err)throw err}catch(e){sourceFailed=true;console.warn('Using compatibility frame renderer',e)}finally{if(decoder.state!=='closed')decoder.close()}}
function prepare(a,b){const lo=Math.min(a,b),hi=Math.max(a,b);const run=decodeChain.then(async()=>{for(const[i,e]of sourceCache){if(i<lo-6||i>hi+6){if(e.bitmap)e.bitmap.close();sourceCache.delete(i)}}await decodeRange(lo,hi)});decodeChain=run.catch(()=>{sourceFailed=true});return decodeChain}
let busy=false,requested=-1;
function prefetch(f){
 if(sourceFailed||busy||typeof VideoDecoder==='undefined'||location.protocol==='file:')return;
 const ahead=clamp(f+dir*6,0,240);
 if(sourceCache.has(f)&&sourceCache.has(ahead))return;
 if(requested===f&&sourceCache.has(f))return;
 requested=f;busy=true;
 prepare(Math.max(0,f-(dir>0?5:17)),Math.min(240,f+(dir>0?17:5))).finally(()=>{
   busy=false;
   if(target!==f)prefetch(target);
 });
}

const alt=document.querySelector('#alternate'),main=[0,1,4],groupOf=[0,1,1,2,2];
let scene=0,moving=false,serial=0;
function panel(id){
 current=id;scene=groupOf[id];stage.dataset.segment=scene;
 panels.forEach((p,j)=>{p.inert=j!==id;p.classList.toggle('is-active',j===id);p.setAttribute('aria-hidden',String(j!==id))});
 rail.forEach((a,j)=>j===scene?a.setAttribute('aria-current','step'):a.removeAttribute('aria-current'));

 alt.hidden=!scene;alt.textContent=['','Программы ↗','Об артисте ↗','Контакты ↗','Моменты ↗'][id];
 hint.textContent=scene===2?'Вернуться в начало':'Листайте вниз';
 next.setAttribute('aria-label',scene===2?'Вернуться в начало':'Следующий раздел');
}
function show(f){
 drawFrame(f);warm(f,dir);prefetch(f);

}
function go(id,instant=false){
 const token=++serial,start=Math.max(0,rendered),end=stops[groupOf[id]],distance=Math.abs(end-start);
 if(!distance||instant||reduced){moving=false;panel(id);show(end);return}
 moving=true;dir=Math.sign(end-start);
 const duration=(420+distance*7.3)/.7;
 let elapsed=0,prev=0;
 function tick(now){
 if(token!==serial)return;
 const dt=prev?Math.min(48,now-prev):0;prev=now;
 const a=Math.min(1,(elapsed+dt)/duration),f=Math.round(start+(end-start)*a*a*(3-2*a));
 show(f);
 if(rendered===f||(failedAtlas.has(f)&&f!==end))elapsed+=dt;
 if(a>=.5&&current!==id)panel(id);
 if(a===1&&rendered===end){moving=false;return}
 requestAnimationFrame(tick);
 }
 requestAnimationFrame(tick);
}
function cancelAuto(){}
function step(d){if(!moving&&scene+d>=0&&scene+d<=2)go(main[scene+d])}
function blocked(){return document.querySelector('dialog[open]')||!menu.hidden}
let lastWheel=-500,sum=0,used=false,swipe;
window.addEventListener('wheel',e=>{
 if(e.ctrlKey||blocked())return;
 e.preventDefault();const now=performance.now();
 if(now-lastWheel>155){used=false;sum=0}lastWheel=now;
 if(moving||used){used=true;return}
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
next.onclick=()=>{if(!moving)go(main[(scene+1)%3])};
panel(0);show(0);

stops.forEach((f,i)=>{
 const pic=new Image();pic.decoding='async';pic.fetchPriority=i?'low':'high';
 pic.onload=()=>{masters.set(f,pic);if(target===f)drawFrame(f)};
 pic.src='assets/stop'+i+'.png?v=10';
});
const menu=document.querySelector('#menu'),menuBtn=document.querySelector('#menuBtn');function hideMenu(){menu.hidden=true;menuBtn.setAttribute('aria-expanded','false')}menuBtn.addEventListener('click',()=>{menu.hidden=!menu.hidden;menuBtn.setAttribute('aria-expanded',String(!menu.hidden));if(!menu.hidden)cancelAuto()});document.querySelector('#menuClose').addEventListener('click',hideMenu);document.querySelectorAll('a[href^="#"]').forEach(a=>a.addEventListener('click',e=>{const i=hashes.indexOf(a.getAttribute('href').slice(1));if(i<0)return;e.preventDefault();hideMenu();go(i);history.replaceState(null,'','#'+hashes[i])}));document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden)hideMenu();});if(location.hash){const i=hashes.indexOf(location.hash.slice(1));if(i>=0)requestAnimationFrame(()=>go(i,true))}
const formats=[{name:'Микромагия',title:'Микро<br>магия.',desc:'Карты, монеты, кольца и телефоны. Гости держат реквизит в руках и становятся частью шоу.',image:'assets/1.webp',caption:'Магия рядом / 01'},{name:'Детское шоу',title:'Детское <br>шоу.',desc:'Безопасные трюки, яркий реквизит, забавные сценки и участие каждого ребёнка.',image:'assets/kids.jpg',caption:'Семейное шоу / 02'},{name:'Сценическое шоу',title:'Сценическое <br>шоу.',desc:'Крупный реквизит, визуальные эффекты и динамичные номера, заметные даже с последних рядов.',image:'assets/stage.jpg',caption:'Большая сцена / 03'}];
const showButtons=[...document.querySelectorAll('[data-show]')],showTitle=document.querySelector('#showTitle'),showDesc=document.querySelector('#showDesc'),showImage=document.querySelector('#showImage'),showCaption=document.querySelector('#showCaption');let imgTimer=0;
function setShow(i){showIndex=i;const s=formats[i];showButtons.forEach((b,j)=>{b.setAttribute('aria-selected',String(j===i));b.tabIndex=j===i?0:-1});showTitle.innerHTML=s.title;showDesc.textContent=s.desc;showImage.style.opacity='.25';clearTimeout(imgTimer);imgTimer=setTimeout(()=>{showImage.src=s.image;showImage.alt=s.name+' SHER';showCaption.textContent=s.caption;showImage.style.opacity='1'},130)}
showButtons.forEach((b,i)=>{b.tabIndex=i? -1:0;b.addEventListener('click',()=>setShow(i));b.addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();let j=(i+(['ArrowDown','ArrowRight'].includes(e.key)?1:2))%3;setShow(j);showButtons[j].focus()}})});
const booking=document.querySelector('#booking'),form=document.querySelector('#bookingForm'),format=document.querySelector('#format'),gallery=document.querySelector('#gallery');function openBooking(value){cancelAuto();hideMenu();if(value)format.value=value;booking.showModal()}document.querySelectorAll('[data-book]').forEach(b=>b.addEventListener('click',()=>openBooking()));document.querySelector('#showBook').addEventListener('click',()=>openBooking(formats[showIndex].name));[booking,gallery].forEach(d=>{d.querySelector('.close-dialog').addEventListener('click',()=>d.close());d.addEventListener('click',e=>{if(e.target===d&&d===booking)d.close()})});form.addEventListener('submit',e=>{e.preventDefault();let msg='Здравствуйте! Хотелось бы обсудить выступление SHER.\nФормат: '+(format.value||'Помогите подобрать');const date=document.querySelector('#date').value,details=document.querySelector('#details').value.trim();if(date)msg+='\nДата: '+date;if(details)msg+='\nО событии: '+details;window.open('https://wa.me/77064304371?text='+encodeURIComponent(msg),'_blank','noopener,noreferrer')});
const photos=[['assets/kids.jpg','Детское интерактивное шоу SHER'],['assets/stage.jpg','Сценическое выступление SHER']];document.querySelectorAll('[data-photo]').forEach(b=>b.addEventListener('click',()=>{cancelAuto();const f=photos[Number(b.dataset.photo)];document.querySelector('#galleryImg').src=f[0];document.querySelector('#galleryImg').alt=f[1];document.querySelector('#galleryCaption').textContent=f[1];gallery.showModal()}));
})();
