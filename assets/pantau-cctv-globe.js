'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const main=$('cctv-indonesia');
  if(!main)return;
  const canvas=$('gc-canvas'), ctx=canvas.getContext('2d'), search=$('gc-search'), filter=$('gc-filter'), region=$('gc-region');
  const catalog=$('gc-list'), player=$('gc-player'), state=$('gc-player-state');
  const libBase='https://cdn.jsdelivr.net/npm/';
  const packages={
    d3:['d3@7.9.0/dist/d3.min.js','8glLv2FBs1lyLE/kVOtsSw8OQswQzHr5IfwVj864ZTk='],
    topojson:['topojson-client@3.1.0/dist/topojson-client.min.js','Jc0CrkhsxQY+AhWk5M+xXeg3AMh6xIusTVfcaq8+u4k='],
    Hls:['hls.js@1.6.13/dist/hls.min.js','fEfNl9em57mNliPdjtmm1Fr0vkCF4MIAHNcXXCtM+wc=']
  };
  const pending=new Map();
  const allowedSources=new Set(['www.madiunkota.go.id','binamarga.pu.go.id','www.youtube.com','atcs-dishub.bandung.go.id','smartcity.jakarta.go.id','pantausemar.semarangkota.go.id','gasta.ponorogo.go.id','kominfo.magetan.go.id','dishub.kedirikota.go.id']);
  const label=mode=>mode==='hls'?'Video di Bekal':'Portal resmi';
  const norm=t=>String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const element=(tag,t='')=>{const x=document.createElement(tag);x.textContent=t;return x;};
  let rows=[], shown=[], selected=null, land=null, geometry=null, projection=null, screen=[], dirty=false, token=0, hls=null, currentVideo=null;
  let lon=115,lat=-4,zoom=1.25,w=0,h=0,dpr=1,drag=null;
  const MAX_ZOOM=55;
  let leafMap=null,cameraMarkers=null,mode='globe',events=[];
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
      if(u.origin==='https://pplterpadu.kedirikota.go.id:8888')return /^\/[a-z0-9_]+\/index\.m3u8$/i.test(u.pathname)?u.href:null;
      const official=new Set(['https://jmlive.jasamarga.com','https://cctvastra.lintasmarga.com','https://cctvbakter.my.id:2017','https://cctv.cms.co.id']);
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
  function leafSet(a,b,z){
    if(leafMap&&mode==='map')leafMap.setView([b,a],Math.min(16,Math.max(2,z)));
  }
  function showMode(next,scroll=false){
    if(next==='map'&&!leafMap){$('gc-map-state').textContent='Peta detail tidak tersedia. Gunakan globe atau daftar.';return;}
    const switched=mode!==next;
    if(switched&&mode==='map'&&leafMap){const center=leafMap.getCenter();setCenter(center.lng,center.lat,Math.pow(1.32,leafMap.getZoom()-3));}
    mode=next;const isMap=mode==='map';
    $('pg-map').hidden=!isMap;canvas.hidden=isMap;
    const control=$('gc-mode');control.textContent=isMap?'Globe':'Peta detail';
    control.setAttribute('aria-pressed',String(isMap));
    if(isMap&&switched)requestAnimationFrame(()=>{if(mode==='map'){leafMap.invalidateSize();leafSet(lon,lat,zoom<2?4:Math.round(3+Math.log(zoom)/Math.log(1.32)));leafCameras();}});
    if(!isMap&&switched)requestAnimationFrame(syncSize);
    if(scroll)$('cctv-indonesia').scrollIntoView({block:'start'});
  }
  function setLeaflet(map){
    leafMap=map;cameraMarkers=L.layerGroup().addTo(map);
    map.on('zoomend',leafCameras);leafCameras();
  }
  function leafCameras(){
    if(!cameraMarkers||!leafMap)return;
    cameraMarkers.clearLayers();
    const groups=new Map(),focus=leafMap.getZoom();
    for(const r of shown){
      if(r.lat===null)continue;
      const key=focus<9?r.city:focus<13?r.lat.toFixed(2)+':'+r.lon.toFixed(2):r.lat+':'+r.lon;
      if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);
    }
    for(const list of groups.values()){
      const r=list.find(x=>x.id===selected?.id)||list[0],active=r.id===selected?.id;
      L.circleMarker([r.lat,r.lon],{radius:list.length>1?9:6,color:'#172c40',weight:1.2,fillColor:active?'#fee38d':list.some(x=>x.mode==='hls')?'#37c79a':'#6ba3ea',fillOpacity:.94})
        .bindTooltip(list.length>1?list.length+' lokasi · '+r.city:'CCTV · '+r.name)
        .on('click',()=>{if(list.length>1&&focus<12){leafMap.setView([r.lat,r.lon],12);return;}choose(r);})
        .addTo(cameraMarkers);
    }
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
    const eventGrid=new Map();
    for(const e of events){
      if(geometry.geoDistance([lon,lat],[e.lon,e.lat])>=Math.PI/2-.007)continue;
      const [x,y]=projection([e.lon,e.lat]);if(x<0||x>w||y<0||y>h)continue;
      const k='e'+Math.round(x/15)+':'+Math.round(y/15),p=eventGrid.get(k)||{x,y,items:[],event:true};
      p.items.push(e);eventGrid.set(k,p);
    }
    screen.push(...eventGrid.values());
    for(const p of screen){
      const size=p.items.length>1?Math.min(15,8+Math.log2(p.items.length)):p.active?7:4.5;
      ctx.beginPath();ctx.arc(p.x,p.y,size,0,Math.PI*2);
      ctx.fillStyle=p.event?(p.items.some(e=>e.source==='usgs')?'#ffab63':'#db9cff'):p.active?'#fee38d':p.items.some(r=>r.mode==='hls')?'#71f3c3':'#7fb7ff';ctx.fill();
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
    $('gc-meta').textContent=r.city+' · '+r.region+' · '+r.provider+(r.mode==='portal'?(r.lat===null?' · Lokasi kamera tidak tersedia untuk peta Bekal.':' · Titik wilayah; lokasi kamera ada di portal.') :r.approximate?' · Penanda peta menunjukkan perkiraan wilayah. Nama simpang atau nomor KM mengikuti sumber operator.':'');
    const wrapper=$('gc-actions');wrapper.replaceChildren();
    if(r.stream){
      const b=element('button','Putar CCTV di sini');b.type='button';b.addEventListener('click',()=>play(r));wrapper.append(b);
      const stop=element('button','Hentikan');stop.type='button';stop.addEventListener('click',resetVideo);wrapper.append(stop);
    }else state.textContent='Sumber ini tidak menyediakan tayangan yang bisa diputar langsung di Bekal.';
    const a=element('a','Portal operator ↗');a.href=r.source;a.target='_blank';a.rel='noopener noreferrer';wrapper.append(a);
  }
  function choose(r){
    selected=r;details(r);render();
    if(r.lat!==null){setCenter(r.lon,r.lat,r.mode==='hls'?36:6);leafSet(r.lon,r.lat,r.mode==='hls'?Math.max(12,leafMap?.getZoom()||0):9);}
  }
  function focusEvent(e){
    selected=null;resetVideo();render();
    $('gc-camera').textContent=e.title;$('gc-badge').textContent=e.source==='usgs'?'GEMPA · USGS':'KEJADIAN ALAM · NASA EONET';
    const stamp=Number.isFinite(e.time)?new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(e.time)+' WIB':'Waktu tidak tersedia';
    $('gc-meta').textContent=(e.category||'Kejadian alam')+' · '+stamp;
    const box=$('gc-actions');box.replaceChildren();
    try{const u=new URL(e.url);if(u.protocol==='https:'&&!u.username&&!u.password&&['earthquake.usgs.gov','eonet.gsfc.nasa.gov'].includes(u.hostname)){
      const a=element('a','Buka sumber kejadian ↗');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';box.append(a);
    }}catch{}
    setCenter(e.lon,e.lat,Math.max(zoom,5));leafSet(e.lon,e.lat,Math.max(5,leafMap?.getZoom()||0));
  }
  window.BekalUnified={
    setLeaflet,showMode,focusEvent,mode:()=>mode,
    setEvents(list,area){
      events=list.filter(e=>Number.isFinite(e?.lat)&&Number.isFinite(e?.lon));
      if(area==='id'){setCenter(118,-2.5,3);leafSet(118,-2.5,4);}
      else if(area==='world'){setCenter(0,12,1);leafSet(0,12,2);}
      redraw();
    }
  };
  function inRegion(r,kind){
    const a=norm([r.city,r.region,r.name].join(' '));
    if(kind==='jatim')return a.includes('jawa timur')||/madiun|ponorogo|magetan|ngawi|kertosono|kediri|mojokerto|surabaya|gresik|malang|pasuruan|gempol|probolinggo|pandaan|juanda|banyuwangi/.test(a);
    if(kind!=='near')return true;
    if(r.lat===null)return /madiun|ponorogo|magetan|ngawi|kertosono|kediri/.test(a);
    const rad=Math.PI/180,dlat=(r.lat+7.865)*rad,dlon=(r.lon-111.462)*rad;
    const f=Math.sin(dlat/2)**2+Math.cos(-7.865*rad)*Math.cos(r.lat*rad)*Math.sin(dlon/2)**2;
    return 12742*Math.asin(Math.min(1,Math.sqrt(f)))<=150;
  }
  function render(){
    const terms=norm(search.value).trim().split(/\s+/).filter(Boolean);
    shown=rows.filter(r=>inRegion(r,region.value)&&(filter.value==='all'||(filter.value==='in')===(r.mode==='hls'))&&terms.every(t=>norm([r.name,r.city,r.region,r.provider].join(' ')).includes(t)));
    catalog.replaceChildren();
    for(const r of shown){
      const li=element('li'),b=element('button',r.name);b.type='button';b.setAttribute('aria-pressed',String(r.id===selected?.id));
      b.append(element('small',r.city+' · '+label(r.mode)));b.addEventListener('click',()=>choose(r));li.append(b);catalog.append(li);
    }
    $('gc-count').textContent=shown.length?shown.length+' hasil di daftar.':'Tidak ada titik yang cocok dengan filter.';
    leafCameras();redraw();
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
    if(p.event){if(p.items.length>1&&zoom<8){const e=p.items[0];setCenter(e.lon,e.lat,Math.max(5,zoom*2.25));}else focusEvent(p.items[0]);return;}
    if(p.items.length===1){choose(p.items[0]);return;}
    if(zoom<16){const r=p.items[0];setCenter(r.lon,r.lat,Math.min(52,Math.max(12,zoom*2.6)));return;}
    const r=p.items.find(x=>x.id!==selected?.id)||p.items[0];choose(r);
  });
  canvas.addEventListener('keydown',e=>{
    const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]};
    if(!directions[e.key])return;e.preventDefault();const [x,y]=directions[e.key];setCenter(lon+x*18/zoom,lat+y*12/zoom);
  });
  $('gc-mode').addEventListener('click',()=>showMode(mode==='globe'?'map':'globe'));
  $('gc-home').addEventListener('click',()=>{setCenter(115,-4,1.25);leafSet(115,-4,4);});
  $('gc-in').addEventListener('click',()=>mode==='map'&&leafMap?leafMap.zoomIn():setCenter(lon,lat,zoom*1.45));
  $('gc-out').addEventListener('click',()=>mode==='map'&&leafMap?leafMap.zoomOut():setCenter(lon,lat,zoom/1.45));
  search.addEventListener('input',render);filter.addEventListener('change',render);
  region.addEventListener('change',()=>{
    render();
    if(region.value==='near'){setCenter(111.462,-7.865,13);leafSet(111.462,-7.865,8);}
    else if(region.value==='jatim'){setCenter(112.5,-7.9,9);leafSet(112.5,-7.9,7);}
  });
  async function request(path){
    const r=await fetch(path,{credentials:'omit',signal:AbortSignal.timeout(9000)});if(!r.ok)throw Error('Data tidak termuat');return r.json();
  }
  request('assets/cctv-indonesia.json?v=20261204-peta1').then(data=>{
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
  }).catch(()=>{$('gc-map-state').textContent='Globe tidak termuat. Peta detail, daftar CCTV, dan pemutar tetap dapat digunakan.';if(leafMap)showMode('map');});
})();
