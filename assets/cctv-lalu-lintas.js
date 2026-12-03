'use strict';
(() => {
  const $=id=>document.getElementById(id);
  const search=$('cam-search'), region=$('cam-region'), kind=$('cam-type'), cards=Array.from($('cam-grid').children);
  const normalize=value=>String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const summaries=cards.map(card=>normalize(card.textContent+' '+card.dataset.terms));
  function render(){
    const tokens=normalize(search.value).trim().split(/\s+/).filter(Boolean);
    let found=0;
    cards.forEach((card,i)=>{
      const show=(region.value==='all'||card.dataset.region===region.value)
        &&(kind.value==='all'||card.dataset.kind===kind.value)
        &&tokens.every(token=>summaries[i].includes(token));
      card.hidden=!show;if(show)found++;
    });
    $('cam-count').textContent=found
      ?found+' sumber ditemukan.'
      :'Tidak ada sumber yang cocok. Coba nama wilayah atau hapus salah satu filter.';
  }
  $('cam-filters').hidden=false;
  search.addEventListener('input',render);region.addEventListener('change',render);kind.addEventListener('change',render);
  const reset=()=>{search.value='';region.value='all';kind.value='all';render();};
  $('cam-reset').addEventListener('click',()=>{reset();search.focus();});
  document.querySelectorAll('[data-cam-location]').forEach(link=>link.addEventListener('click',reset));
  render();
  const api='https://api.data.gov.sg/v1/transport/traffic-images';
  const formatter=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'medium',timeZone:'Asia/Singapore'});
  const load=$('cam-load'), select=$('cam-select'), wrap=$('cam-select-wrap'), frame=$('cam-frame'), img=$('cam-img'), status=$('cam-live-status');
  const known={4798:'Kawasan selatan · 4798',4799:'Kawasan selatan · 4799'};
  let cameras=[], lastAttempt=0, pending=false, imageVersion=0;
  function photo(raw){
    const id=String(raw?.camera_id??'');
    if(!/^\d{1,9}$/.test(id))return null;
    const lat=raw.location?.latitude,lon=raw.location?.longitude;
    if(typeof lat!=='number'||typeof lon!=='number'||!Number.isFinite(lat)||!Number.isFinite(lon)||
       lat<1.23||lat>1.405||lon<103.70||lon>104.01)return null;
    const time=Date.parse(raw.timestamp);
    if(!Number.isFinite(time)||time>Date.now()+5*60000)return null;
    try{
      const src=new URL(raw.image);
      if(src.origin!=='https://images.data.gov.sg'||src.username||src.password||
         !/^\/api\/traffic-images\/[\w./-]+\.(?:jpe?g|png|webp)$/i.test(src.pathname))return null;
      return {id,src:src.href,time,label:known[id]||'Kamera jalan '+id};
    }catch{return null;}
  }
  function resetImage(){
    imageVersion++;
    img.onload=null;img.onerror=null;img.removeAttribute('src');frame.hidden=true;
    $('cam-caption').textContent='';
  }
  function display(){
    resetImage();
    const c=cameras.find(cam=>cam.id===select.value);
    if(!c)return;
    const v=imageVersion;
    const when=formatter.format(c.time)+' SGT',stale=Date.now()-c.time>10*60000;
    status.textContent='Memuat satu foto pilihan dari LTA…';
    img.onload=()=>{
      if(v!==imageVersion)return;
      frame.hidden=false;
      status.textContent=stale?'Foto tersedia, tetapi sudah lebih dari 10 menit. Jangan dibaca sebagai kondisi saat ini.':'Foto tersedia dari sumber LTA. Ini foto berkala, bukan video.';
      $('cam-caption').textContent=c.label+' · Pengambilan foto: '+when;
    };
    img.onerror=()=>{
      if(v!==imageVersion)return;
      frame.hidden=true;
      status.textContent='Foto kamera ini gagal dimuat. Coba kamera lain atau buka OneMotoring.';
    };
    img.src=c.src;
  }
  select.addEventListener('change',display);
  load.addEventListener('click',async()=>{
    if(pending)return;
    if(lastAttempt && Date.now()-lastAttempt<60000){status.textContent='Sumber menyarankan jeda 1 menit sebelum memuat ulang. Kamu masih bisa memilih kamera yang sudah tersedia.';return;}
    lastAttempt=Date.now();pending=true;load.disabled=true;
    status.textContent='Meminta daftar foto terbaru dari LTA…';
    try {
      const r=await fetch(api,{credentials:'omit',signal:AbortSignal.timeout(10000),referrerPolicy:'no-referrer'});
      if(!r.ok)throw Error('Daftar foto tidak tersedia');
      const data=await r.json();
      const rows=data.items?.flatMap(item=>Array.isArray(item.cameras)?item.cameras:[])||[];
      const next=new Map();
      for(const row of rows){
        const item=photo(row);
        if(item&&(!next.has(item.id)||next.get(item.id).time<item.time))next.set(item.id,item);
      }
      cameras=Array.from(next.values()).sort((a,b)=>Number(a.id)-Number(b.id)).slice(0,24);
      if(!cameras.length){
        resetImage();select.replaceChildren();wrap.hidden=true;
        status.textContent='Tidak ada foto jalan yang bisa ditampilkan saat ini. Buka OneMotoring untuk melihat daftar operator.';
        return;
      }
      const previous=select.value;
      select.replaceChildren(...cameras.map(c=>{const option=document.createElement('option');option.value=c.id;option.textContent=c.label;return option;}));
      select.value=cameras.some(c=>c.id===previous)?previous:cameras[0].id;
      wrap.hidden=false;display();
    }catch{
      resetImage();cameras=[];select.replaceChildren();wrap.hidden=true;
      status.textContent='Sumber LTA tidak bisa dimuat saat ini. Coba lagi nanti atau buka OneMotoring.';
    }finally{
      pending=false;load.disabled=false;load.textContent='Muat ulang foto';
    }
  });
})();
