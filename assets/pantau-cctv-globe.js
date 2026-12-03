'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const main=$('cctv-indonesia');
  if(!main)return;
  const canvas=$('gc-canvas'), ctx=canvas.getContext('2d'), search=$('gc-search'), filter=$('gc-filter');
  const catalog=$('gc-list'), player=$('gc-player'), state=$('gc-player-state');
  const libBase='https://cdn.jsdelivr.net/npm/';
  const packages={
    d3:['d3@7.9.0/dist/d3.min.js','8glLv2FBs1lyLE/kVOtsSw8OQswQzHr5IfwVj864ZTk='],
    topojson:['topojson-client@3.1.0/dist/topojson-client.min.js','Jc0CrkhsxQY+AhWk5M+xXeg3AMh6xIusTVfcaq8+u4k='],
    Hls:['hls.js@1.6.13/dist/hls.min.js','fEfNl9em57mNliPdjtmm1Fr0vkCF4MIAHNcXXCtM+wc=']
  };
  const pending=new Map();
  const allowedSources=new Set(['www.madiunkota.go.id','binamarga.pu.go.id','www.youtube.com','atcs-dishub.bandung.go.id','smartcity.jakarta.go.id','pantausemar.semarangkota.go.id']);
  const label=mode=>mode==='hls'?'Video di Bekal':'Portal resmi';
  const norm=t=>String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const element=(tag,t='')=>{const x=document.createElement(tag);x.textContent=t;return x;};
  let rows=[], shown=[], selected=null, land=null, geometry=null, projection=null, screen=[], dirty=false, token=0, hls=null, currentVideo=null;
  let lon=115,lat=-4,zoom=1.25,w=0,h=0,dpr=1,drag=null;
  const MAX_ZOOM=55;
  function script(key) {
    if(window[key])return Promise.resolve(window[key]);
    if(pending.has(key))return pending.get(key);
    const p=new Promise((resolve,reject)=>{
      const [src,hash]=packages[key],node=document.createElement('script');
      node.src=libBase+src;node.integrity='sha256-'+hash;node.crossOrigin='anonymous';
      node.onload=()=>window[key]?resolve(window[key]):reject(Error('Pustaka tidak tersedia'));
      node.onerror=()=>reject(Error('Pustaka tidak dapat dimuat'));
      document.head.append(node);
    }).catch(e=>{pending.delete(key);throw e;});
    pending.set(key,p);return p;
  }
  function sourceUrl(raw) {
    try {const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&allowedSources.has(u.hostname)?u.href:null;}catch{return null;}
  }
  function streamUrl(raw) {
    try {
      const u=new URL(raw);
      if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)return null;
      if(u.origin==='https://livepantau.semarangkota.go.id')return /^\/[0-9a-f-]{36}\/index\.m3u8$/i.test(u.pathname)?u.href:null;
      const official=new Set(['https://jmlive.jasamarga.com','https://cctvastra.lintasmarga.com','https://cctvbakter.my.id:2017']);
      return official.has(u.origin)&&/\.m3u8$/i.test(u.pathname)?u.href:null;
    }catch{return null;}
  }
  function validate(r) {
    const source=sourceUrl(r?.source);
    if(!r||!source||typeof r.id!=='string'||!r.name)return null;
    const hasPoint=Number.isFinite(r.lat)&&Number.isFinite(r.lon)&&r.lat>= -12&&r.lat<=9&&r.lon>=94&&r.lon<=142;
    if(r.mode==='hls'&&!hasPoint)return null;
    const stream=r.mode==='hls'?streamUrl(r.stream):null;
    return {id:r.id,name:String(r.name).slice(0,120),city:String(r.city||'').slice(0,80),region:String(r.region||'').slice(0,80),lat:hasPoint?r.lat:null,lon:hasPoint?r.lon:null,approximate:r.approximate===true,mode:stream?'hls':'portal',provider:String(r.provider||'').slice(0,100),source,stream};
  }
  function setCenter(a,b,z=zoom){
    lon=((a+180)%360+360)%360-180;lat=Math.max(-83,Math.min(83,b));zoom=Math.min(MAX_ZOOM,Math.max(.56,z));redraw();
  }
  function redraw(){if(dirty)return;dirty=true;requestAnimationFrame(()=>{dirty=false;draw();});}
  function syncSize(){
    const rect=canvas.getBoundingClientRect();w=Math.max(1,rect.width);h=Math.max(1,rect.height);
    dpr=Math.min(window.devicePixelRatio||1,2);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    redraw();
  }
  function shape(path,d,fill,stroke,width=1){
    ctx.beginPath();path(d);
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
  }
  function draw() {
    if(!ctx||!geometry||!w||!h)return;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const radius=Math.min(w,h)*.405*zoom;
    projection.rotate([-lon,-lat,0]).scale(radius).translate([w/2,h/2]);
    const path=geometry.geoPath(projection,ctx);
    const fill=ctx.createRadialGradient(w*.37,h*.30,0,w*.48,h*.48,Math.max(radius,110));
    fill.addColorStop(0,'#285776');fill.addColorStop(1,'#13253a');
    shape(path,{type:'Sphere'},fill,'#78a2cc',1.25);
    shape(path,geometry.geoGraticule10(),null,'rgba(160,201,226,.30)',.65);
    if(land)shape(path,land,'#4e695f','#8ba897',.55);
    const bin=new Map();
    for(const r of shown){
      if(r.lat===null||geometry.geoDistance([lon,lat],[r.lon,r.lat])>=Math.PI/2-.007)continue;
      const [x,y]=projection([r.lon,r.lat]);if(x<0||x>w||y<0||y>h)continue;
      const key=Math.round(x/18)+':'+Math.round(y/18);
      const p=bin.get(key)||{x,y,items:[]};p.items.push(r);
      if(r.id===selected?.id){p.x=x;p.y=y;p.active=true;}
      bin.set(key,p);
    }
    screen=[...bin.values()];
    for(const p of screen){
      const size=p.items.length>1?Math.min(15,8+Math.log2(p.items.length)):p.active?7:4.5;
      ctx.beginPath();ctx.arc(p.x,p.y,size,0,Math.PI*2);
      ctx.fillStyle=p.active?'#fee38d':p.items.some(r=>r.mode==='hls')?'#71f3c3':'#7fb7ff';ctx.fill();
      ctx.strokeStyle='#081929';ctx.lineWidth=1.4;ctx.stroke();
      if(p.items.length>1){ctx.font='bold 10px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#081929';ctx.fillText(String(p.items.length),p.x,p.y);}
    }
  }
  function resetVideo(){
    token++;
    if(hls){hls.destroy();hls=null;}
    if(currentVideo){currentVideo.pause();currentVideo.removeAttribute('src');currentVideo.load();currentVideo=null;}
    player.replaceChildren();player.hidden=true;state.textContent='';
  }
  async function play(r){
    if(!r.stream)return;
    resetVideo();const vtoken=token;
    const video=element('video');video.controls=true;video.playsInline=true;video.preload='metadata';video.crossOrigin='anonymous';
    player.append(video);player.hidden=false;currentVideo=video;state.textContent='Menghubungkan ke siaran resmi '+r.provider+'…';
    const fail=()=>{if(vtoken===token)state.textContent='Siaran saat ini tidak dapat diputar. Coba kamera lain atau buka portal operator.';};
    video.addEventListener('error',fail);
    video.addEventListener('playing',()=>{if(vtoken===token)state.textContent='Memutar siaran publik dari '+r.provider+'.';});
    video.addEventListener('waiting',()=>{if(vtoken===token)state.textContent='Menunggu gambar dari operator…';});
    try {
      if(video.canPlayType('application/vnd.apple.mpegurl')){
        video.src=r.stream;await video.play().catch(()=>{if(vtoken===token)state.textContent='Tekan ▶ pada pemutar untuk memulai.';});
      }else{
        const Hls=await script('Hls');if(vtoken!==token)return;
        if(!Hls.isSupported()){fail();return;}
        hls=new Hls({maxBufferLength:12,backBufferLength:0,manifestLoadingMaxRetry:1,levelLoadingMaxRetry:1,fragLoadingMaxRetry:1});
        hls.on(Hls.Events.ERROR,(_,error)=>{if(vtoken===token&&error.fatal){fail();hls?.destroy();hls=null;}});
        hls.on(Hls.Events.MANIFEST_PARSED,()=>video.play().catch(()=>{if(vtoken===token)state.textContent='Tekan ▶ pada pemutar untuk memulai.';}));
        hls.loadSource(r.stream);hls.attachMedia(video);
      }
    }catch{fail();}
  }
  function details(r) {
    resetVideo();
    $('gc-camera').textContent=r.name;$('gc-badge').textContent=label(r.mode);
    $('gc-meta').textContent=r.city+' · '+r.region+' · '+r.provider+(r.mode==='portal'?(r.lat===null?' · Lokasi kamera tidak tersedia untuk peta Bekal.':' · Titik wilayah; lokasi kamera ada di portal.') :r.approximate?' · Titik mewakili ruas. Posisi pastinya lihat nomor KM dari operator.':'');
    const wrapper=$('gc-actions');wrapper.replaceChildren();
    if(r.stream){
      const b=element('button','Putar CCTV di sini');b.type='button';b.addEventListener('click',()=>play(r));wrapper.append(b);
      const stop=element('button','Hentikan');stop.type='button';stop.addEventListener('click',resetVideo);wrapper.append(stop);
    }else state.textContent='Sumber ini tidak menyediakan tayangan yang bisa diputar langsung di Bekal.';
    const a=element('a','Portal operator ↗');a.href=r.source;a.target='_blank';a.rel='noopener noreferrer';wrapper.append(a);
  }
  function choose(r){
    selected=r;details(r);render();
    if(r.lat!==null)setCenter(r.lon,r.lat,r.mode==='hls'?52:7);
  }
  function render(){
    const terms=norm(search.value).trim().split(/\s+/).filter(Boolean);
    shown=rows.filter(r=>(filter.value==='all'||(filter.value==='in')===(r.mode==='hls'))&&terms.every(t=>norm([r.name,r.city,r.region,r.provider].join(' ')).includes(t)));
    catalog.replaceChildren();
    for(const r of shown){
      const li=element('li'),b=element('button',r.name);b.type='button';b.setAttribute('aria-pressed',String(r.id===selected?.id));
      b.append(element('small',r.city+' · '+label(r.mode)));b.addEventListener('click',()=>choose(r));li.append(b);catalog.append(li);
    }
    $('gc-count').textContent=shown.length?shown.length+' hasil di daftar.':'Tidak ada titik yang cocok dengan filter.';
    redraw();
  }
  canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,lon,lat,radius:Math.max(60,Math.min(w,h)*.405*zoom),moved:false};canvas.setPointerCapture?.(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{
    if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.hypot(dx,dy)>5)drag.moved=true;
    if(drag.moved){canvas.classList.add('gc-grabbing');setCenter(drag.lon-dx*65/drag.radius,drag.lat+dy*55/drag.radius);}
  });
  canvas.addEventListener('pointercancel',()=>{drag=null;canvas.classList.remove('gc-grabbing');});
  canvas.addEventListener('pointerup',e=>{
    if(!drag)return;const moved=drag.moved;drag=null;canvas.classList.remove('gc-grabbing');if(moved)return;
    const bounds=canvas.getBoundingClientRect(),px=e.clientX-bounds.left,py=e.clientY-bounds.top;
    const p=screen.map(q=>[q,Math.hypot(q.x-px,q.y-py)]).filter(x=>x[1]<17).sort((a,b)=>a[1]-b[1])[0]?.[0];
    if(!p)return;
    if(p.items.length===1){choose(p.items[0]);return;}
    if(zoom<16){const r=p.items[0];setCenter(r.lon,r.lat,Math.min(52,Math.max(12,zoom*2.6)));return;}
    const r=p.items.find(x=>x.id!==selected?.id)||p.items[0];choose(r);
  });
  canvas.addEventListener('keydown',e=>{
    const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]};
    if(!directions[e.key])return;e.preventDefault();const [x,y]=directions[e.key];setCenter(lon+x*18/zoom,lat+y*12/zoom);
  });
  $('gc-home').addEventListener('click',()=>setCenter(115,-4,1.25));
  $('gc-in').addEventListener('click',()=>setCenter(lon,lat,zoom*1.45));
  $('gc-out').addEventListener('click',()=>setCenter(lon,lat,zoom/1.45));
  search.addEventListener('input',render);filter.addEventListener('change',render);
  async function request(path){
    const r=await fetch(path,{credentials:'omit',signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error('Data tidak termuat');return r.json();
  }
  request('assets/cctv-indonesia.json').then(data=>{
    rows=(data.points||[]).map(validate).filter(Boolean);
    const total=rows.filter(r=>r.mode==='hls').length;
    $('gc-coverage').textContent=total+' video di Bekal · '+(rows.length-total)+' rujukan operator';
    selected=rows.find(r=>r.mode==='hls')||null;
    if(selected)details(selected);
    render();
  }).catch(()=>{$('gc-coverage').textContent='Katalog tidak termuat';$('gc-count').textContent='Muat ulang halaman untuk mencoba lagi.';});
  if(ctx) Promise.all([script('d3'),script('topojson'),request('assets/geo/world-land-110m.json')]).then(([d,t,geo])=>{
    geometry=d;projection=d.geoOrthographic().clipAngle(90).precision(.35);land=t.feature(geo,geo.objects.land);
    if('ResizeObserver' in window)new ResizeObserver(syncSize).observe(canvas);
    else window.addEventListener('resize',syncSize);
    syncSize();
  }).catch(()=>{$('gc-map-state').textContent='Globe tidak termuat. Daftar CCTV dan pemutar tetap dapat digunakan.';});
})();
