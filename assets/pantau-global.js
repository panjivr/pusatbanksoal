'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const sources = {
    usgs: {name:'USGS', url:'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson', color:'#e06c22'},
    eonet: {name:'NASA EONET', url:'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&limit=100', color:'#9255ce'}
  };
  const formatter = new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'});
  let events = [], map, points, selected = new Map();
  const date = value => Number.isFinite(value) ? formatter.format(value) + ' WIB' : 'Waktu tidak tersedia';
  const element = (tag, text) => {const node=document.createElement(tag);if(text)node.textContent=text;return node;};
  function evidence(value, allowed) {
    try {const u=new URL(value);return u.protocol==='https:' && !u.username && !u.password && allowed.includes(u.hostname) ? u.href : '';}
    catch {return '';}
  }
  function item(source, title, geometry, time, url, category) {
    const [lng,lat]=Array.isArray(geometry)?geometry:[];
    if (!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180) return null;
    return {source,title:String(title||'Kejadian tanpa judul').slice(0,200),lat,lng,time,url,category};
  }
  const point = geom => {
    if(geom?.type==='Point')return geom.coordinates;
    if(geom?.type==='Polygon')return geom.coordinates?.[0]?.[0];
    if(geom?.type==='MultiPolygon')return geom.coordinates?.[0]?.[0]?.[0];
    return null;
  };
  function unpack(key,data) {
    if(key==='usgs') {
      if(!Array.isArray(data.features))throw Error('Format USGS tidak dikenali');
      return data.features.map(f=>item(key,f.properties?.title,point(f.geometry),f.properties?.time,
        evidence(f.properties?.url,['earthquake.usgs.gov']),'Gempa')).filter(Boolean);
    }
    if(!Array.isArray(data.events))throw Error('Format NASA tidak dikenali');
    return data.events.map(e=>{
      const g=(e.geometry||[]).filter(x=>point(x)).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))[0];
      const link=e.id ? 'https://eonet.gsfc.nasa.gov/api/v3/events/'+encodeURIComponent(e.id) : '';
      return item(key,e.title,point(g),Date.parse(g?.date),link,e.categories?.[0]?.title||'Kejadian alam');
    }).filter(Boolean);
  }
  function detail(e){
    const box=element('div');box.append(element('strong',e.title),element('p',sources[e.source].name+' · '+date(e.time)));
    if(e.url){const a=element('a','Buka sumber resmi');a.href=e.url;a.target='_blank';a.rel='noopener noreferrer';box.append(a);}
    return box;
  }
  function render(focus=false) {
    const area=$('pg-area').value, type=$('pg-type').value, search=($('pg-search')?.value||'').trim().toLowerCase();
    const onlyFire=$('pg-fire')?.checked;
    const shown=events.filter(e=>(!onlyFire||e.category.toLowerCase()==='wildfires')&&(!search||e.title.toLowerCase().includes(search))&&(type==='all'||e.source===type)&&(area==='world'||(e.lat>=-12&&e.lat<=8&&e.lng>=93&&e.lng<=143)));
    $('pg-list').replaceChildren();points?.clearLayers();selected=new Map();
    if(typeof window!=='undefined')window.BekalUnified?.setEvents(shown,focus?area:null);
    if(focus&&map&&!(typeof window!=='undefined'&&window.BekalUnified))map.setView(area==='id'?[-2.5,118]:[12,0],area==='id'?4:2);
    $('pg-result').textContent=shown.length ? shown.length+' kejadian sesuai filter.' : 'Belum ada kejadian untuk filter ini dari sumber yang berhasil dimuat.';
    shown.forEach(e=>{
      if(map)selected.set(e,L.circleMarker([e.lat,e.lng],{radius:6,color:sources[e.source].color,weight:2,fillOpacity:.8}).bindPopup(()=>detail(e)).addTo(points));
    });
    for(const e of shown.slice(0,60)){
      const row=element('li');
      const unified=typeof window!=='undefined'?window.BekalUnified:null;
      const title=map||unified?element('button',e.title):element('strong',e.title);
      if(map||unified){title.type='button';title.addEventListener('click',()=>{
        if(unified){unified.focusEvent(e);$('cctv-indonesia').scrollIntoView({block:'start'});if(unified.mode()==='map')selected.get(e)?.openPopup();}
        else {map.setView([e.lat,e.lng],Math.max(map.getZoom(),5));selected.get(e)?.openPopup();$('pg-map').scrollIntoView({block:'nearest'});}
      });}
      const text=element('div');text.append(title,element('small',sources[e.source].name+' · '+e.category+' · '+date(e.time)));
      row.append(text);
      if(e.url){const a=element('a','Sumber resmi');a.href=e.url;a.target='_blank';a.rel='noopener noreferrer';row.append(a);}
      $('pg-list').append(row);
    }
  }
  async function refresh() {
    const button=$('pg-refresh');button.disabled=true;$('pg-status').textContent='Menghubungi USGS dan NASA…';
    const outcomes=await Promise.all(Object.entries(sources).map(async([key,s])=>{
      try{
        const res=await fetch(s.url,{signal:AbortSignal.timeout(10000),credentials:'omit',referrerPolicy:'no-referrer'});
        if(!res.ok)throw Error('HTTP '+res.status);
        return {key,items:unpack(key,await res.json())};
      }catch{return {key,error:true};}
    }));
    events=outcomes.flatMap(o=>o.items||[]).sort((a,b)=>(b.time||0)-(a.time||0));
    $('pg-sources').replaceChildren(...outcomes.map(o=>element('li',sources[o.key].name+': '+(o.error?'tidak tersedia':o.items.length+' kejadian dengan titik peta'))));
    const ok=outcomes.filter(o=>!o.error).length;
    $('pg-status').textContent=ok ? (ok===2?'Data diambil: ':'Data sebagian diambil: ')+date(Date.now()) : 'Kedua sumber tidak dapat dihubungi. Coba muat ulang.';
    render();button.disabled=false;
  }
  if(typeof L!=='undefined'){
    try{
      if(!window.BekalUnified)$('pg-map').hidden=false;
      map=L.map('pg-map',{minZoom:2}).setView([12,0],2);
      const base=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'})
        .on('tileerror',()=>{$('pg-map-status').hidden=false;}).addTo(map);
      points=L.layerGroup().addTo(map);
      window.BekalAtlas?.init(map, base);
      window.BekalUnified?.setLeaflet(map);
    }catch{map=null;}
  }
  if(!map){$('pg-map').hidden=true;$('pg-map-status').hidden=false;}
  $('pg-fire')?.addEventListener('change',()=>{if($('pg-fire').checked)$('pg-type').value='eonet';render();});
  $('pg-atlas')?.addEventListener('change',event=>{if(event.target.id!=='pg-search'&&event.target.id!=='pg-fire'&&typeof window!=='undefined')window.BekalUnified?.showMode('map',true);});
  $('pg-search')?.addEventListener('input',()=>render());
  $('pg-refresh').addEventListener('click',refresh);
  $('pg-area').addEventListener('change',()=>render(true));
  $('pg-type').addEventListener('change',()=>{if($('pg-type').value==='usgs' && $('pg-fire'))$('pg-fire').checked=false;render();});
  refresh();
})();
