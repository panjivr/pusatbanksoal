/* Public geographic references and on-demand satellite layers for Bekal. */
'use strict';
(() => {
  const gibs='https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/';
  const air=[
    ['Soekarno–Hatta · CGK',-6.1256,106.6559,'https://ourairports.com/airports/WIII/'],
    ['Juanda · SUB',-7.3798,112.787,'https://ourairports.com/airports/WARR/'],
    ['I Gusti Ngurah Rai · DPS',-8.7482,115.1672,'https://ourairports.com/airports/WADD/'],
    ['Yogyakarta International · YIA',-7.9053,110.0573,'https://ourairports.com/airports/WAHI/'],
    ['Changi · SIN',1.3644,103.9915,'https://ourairports.com/airports/WSSS/'],
    ['Tokyo Haneda · HND',35.5523,139.78,'https://ourairports.com/airports/RJTT/'],
    ['Heathrow · LHR',51.4706,-0.4619,'https://ourairports.com/airports/EGLL/'],
    ['Dubai International · DXB',25.2528,55.3644,'https://ourairports.com/airports/OMDB/'],
    ['Los Angeles International · LAX',33.9425,-118.408,'https://ourairports.com/airports/KLAX/'],
    ['Sydney · SYD',-33.9461,151.177,'https://ourairports.com/airports/YSSY/']
  ];
  const sea=[
    ['Tanjung Priok',-6.101,106.88,'https://www.openstreetmap.org/?mlat=-6.101&mlon=106.88#map=13/-6.101/106.88'],
    ['Tanjung Perak',-7.206,112.724,'https://www.openstreetmap.org/?mlat=-7.206&mlon=112.724#map=13/-7.206/112.724'],
    ['Makassar',-5.123,119.414,'https://www.openstreetmap.org/?mlat=-5.123&mlon=119.414#map=13/-5.123/119.414'],
    ['Belawan',3.79,98.69,'https://www.openstreetmap.org/?mlat=3.79&mlon=98.69#map=13/3.79/98.69'],
    ['Port of Singapore',1.262,103.841,'https://www.mpa.gov.sg/'],
    ['Port of Rotterdam',51.929,4.144,'https://www.portofrotterdam.com/en'],
    ['Port of Los Angeles',33.737,-118.271,'https://www.portoflosangeles.org/']
  ];
  const weatherSats=[['NOAA-20',43013],['NOAA-21',54234]];
  const $=id=>document.getElementById(id);
  const day=d=>d.toISOString().slice(0,10);
  const utcShift=(d,n)=>new Date(d.getTime()+n*86400000);
  const normalize=n=>((n+180)%360+360)%360-180;
  const el=(tag,text)=>{const x=document.createElement(tag);x.textContent=text;return x;};
  function popup(name,note,url){
    const box=el('div','');box.append(el('strong',name),el('p',note));
    if(url){const link=el('a','Buka sumber');link.href=url;link.target='_blank';link.rel='noopener noreferrer';box.append(link);}
    return box;
  }
  function solar(date) {
    const start=Date.UTC(date.getUTCFullYear(),0,0);
    const n=(date.getTime()-start)/86400000;
    const g=2*Math.PI*(n-1)/365.2422;
    const equation=229.18*(0.000075+0.001868*Math.cos(g)-0.032077*Math.sin(g)-0.014615*Math.cos(2*g)-0.040849*Math.sin(2*g));
    const dec=(0.006918-0.399912*Math.cos(g)+0.070257*Math.sin(g)-0.006758*Math.cos(2*g)+0.000907*Math.sin(2*g)-0.002697*Math.cos(3*g)+0.00148*Math.sin(3*g))*180/Math.PI;
    const minutes=date.getUTCHours()*60+date.getUTCMinutes()+date.getUTCSeconds()/60;
    return [dec,normalize((720-minutes-equation)/4)];
  }
  function terminator(date) {
    const [declination,lon]=solar(date),r=Math.PI/180;
    const factor=Math.tan(declination*r);
    const points=[];
    for(let x=-180;x<=180;x+=2){const c=Math.cos((x-lon)*r); const y=Math.atan(Math.abs(factor)<1e-7?(-c*Math.sign(factor||1))*1e7:-c/factor)/r;points.push([Math.max(-85,Math.min(85,y)),x]);}
    return points;
  }
  let lib;
  function satelliteLib(){
    if(window.satellite)return Promise.resolve(window.satellite);
    if(lib)return lib;
    lib=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='https://cdn.jsdelivr.net/npm/satellite.js@5.0.0/dist/satellite.min.js';
      script.integrity='sha256-JywknSRIPUr6pcomdmHpLyDv+mxP0cG7anOtzfBRyjo=';
      script.crossOrigin='anonymous';
      script.onload=()=>window.satellite?resolve(window.satellite):reject(Error('Pustaka orbit kosong'));
      script.onerror=()=>reject(Error('Pustaka orbit tidak tersedia'));
      document.head.append(script);
    }).catch(e=>{lib=null;throw e;});
    return lib;
  }
  function init(map,streets) {
    const dateField=$('pg-image-date'), mode=$('pg-basemap'), status=$('pg-atlas-status');
    let imagery,satRecords,satPending,activeRequest=0,orbitTimer;
    dateField.max=day(new Date());dateField.value=day(utcShift(new Date(),-1));
    const group=rows=>L.layerGroup(rows.map(([n,lat,lon,url])=>L.circleMarker([lat,lon],{radius:5,color:rows===air?'#1260aa':'#167051',fillOpacity:.8}).bindPopup(()=>popup(n,'Titik referensi publik · bukan data pergerakan.',url))));
    const airports=group(air),ports=group(sea),sun=L.layerGroup(),satPoints=L.layerGroup();
    function activate(id,layer){
      if($(id).checked){if(!map.hasLayer(layer))layer.addTo(map);}
      else if(map.hasLayer(layer))map.removeLayer(layer);
    }
    $('pg-airports').addEventListener('change',()=>activate('pg-airports',airports));
    $('pg-ports').addEventListener('change',()=>activate('pg-ports',ports));
    function sunlight(){
      if(!$('pg-sun').checked){activate('pg-sun',sun);return;}
      const now=new Date(),pos=solar(now);
      sun.clearLayers();
      L.polyline(terminator(now),{color:'#7a39c4',weight:2,dashArray:'6 6',interactive:false}).addTo(sun);
      L.circleMarker(pos,{radius:9,color:'#905d08',fillColor:'#ffcf36',fillOpacity:.94}).bindPopup(()=>popup('Titik Matahari','Perkiraan posisi di atas bumi. Garis ungu adalah batas siang dan malam.',null)).addTo(sun);
      activate('pg-sun',sun);
    }
    $('pg-sun').addEventListener('change',sunlight);
    window.setInterval(()=>{if(!document.hidden)sunlight();},60000);
    function tiles(){
      if(imagery)map.removeLayer(imagery);
      const d=/^\d{4}-\d{2}-\d{2}$/.test(dateField.value)&&dateField.value<=dateField.max?dateField.value:day(utcShift(new Date(),-1));
      const img=mode.value==='imagery';
      if(img) {
        if(map.hasLayer(streets))map.removeLayer(streets);
        imagery=L.tileLayer(gibs+'MODIS_Terra_CorrectedReflectance_TrueColor/default/'+d+'/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg',{maxNativeZoom:9,maxZoom:19,attribution:'NASA GIBS / MODIS Terra'});
        imagery.on('tileerror',()=>{if(mode.value==='imagery')status.textContent='Sebagian citra NASA tidak termuat. Coba tanggal lebih awal atau kembali ke peta jalan.';}).addTo(map);
      }else if(!map.hasLayer(streets))streets.addTo(map);
      status.textContent=img?'Citra harian NASA untuk '+d+' UTC. Cakupan bergantung lintasan satelit.':'Bandara dan pelabuhan adalah titik referensi, bukan posisi kendaraan.';
    }
    [dateField,mode].forEach(x=>x.addEventListener('change',tiles));
    const weather=L.layerGroup(), weatherText=$('pg-weather-status');
    let weatherRequest=0;
    $('pg-weather').addEventListener('change',async()=>{
      const id=++weatherRequest;
      activate('pg-weather',weather);
      if(!$('pg-weather').checked){weatherText.textContent='';return;}
      weatherText.textContent='Mengambil peringatan cuaca National Weather Service…';
      try {
        const response=await fetch('https://api.weather.gov/alerts/active?status=actual&message_type=alert',{credentials:'omit',signal:AbortSignal.timeout(10000)});
        if(!response.ok)throw Error('NWS tidak tersedia');
        const payload=await response.json();
        if(!Array.isArray(payload.features))throw Error('Format NWS tidak dikenali');
        if(id!==weatherRequest)return;
        const areas=payload.features.filter(f=>['Polygon','MultiPolygon'].includes(f?.geometry?.type)).slice(0,150);
        weather.clearLayers();
        L.geoJSON(areas,{style:{color:'#b64117',weight:2,fillOpacity:.12},onEachFeature:(f,layer)=>{
          const p=f.properties||{};let source='https://www.weather.gov/alerts';
          try {const u=new URL(p['@id']||f.id);if(u.origin==='https://api.weather.gov')source=u.href;}catch{}
          layer.bindPopup(()=>popup(p.event||'Peringatan cuaca AS',p.headline||p.areaDesc||'National Weather Service',source));
        }}).addTo(weather);
        weatherText.textContent=areas.length+' peringatan NWS AS dengan cakupan area yang tersedia. '+(areas.length?'Geser peta ke AS untuk melihat.':'');
      } catch {if(id===weatherRequest){weather.clearLayers();weatherText.textContent='Peringatan NWS tidak tersedia. Buka situs NWS untuk memeriksa langsung.';}}
    });

    const satText=$('pg-satellite-status');
    function drawSat(){
      if(!$('pg-satellite').checked||document.hidden||!satRecords)return;
      const now=new Date();satPoints.clearLayers();let count=0;
      for(const [name,id,rec] of satRecords.records){
        const epoch=(rec.jdsatepoch-2440587.5)*86400000;
        if(!Number.isFinite(epoch)||Math.abs(now.getTime()-epoch)>7*86400000)continue;
        const xyz=satRecords.sat.propagate(rec,now)?.position;
        if(!xyz)continue;
        const g=satRecords.sat.eciToGeodetic(xyz,satRecords.sat.gstime(now));
        const lat=satRecords.sat.degreesLat(g.latitude),lon=normalize(satRecords.sat.degreesLong(g.longitude));
        if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90)continue;
        L.circleMarker([lat,lon],{radius:7,color:'#6534a2',fillOpacity:.85}).bindPopup(()=>popup(name,'Satelit cuaca sipil · posisi estimasi dari data orbit CelesTrak.','https://celestrak.org/NORAD/elements/gp.php?CATNR='+id+'&FORMAT=TLE')).addTo(satPoints);count++;
      }
      satText.textContent=count?count+' satelit cuaca · estimasi orbit ('+now.toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta'})+' WIB).':'Tidak ada data orbit yang masih cukup baru untuk ditampilkan.';
    }
    $('pg-satellite').addEventListener('change',async()=>{
      const request=++activeRequest;
      activate('pg-satellite',satPoints);
      if(!$('pg-satellite').checked){window.clearInterval(orbitTimer);satText.textContent='';return;}
      satText.textContent='Mengambil data orbit satelit cuaca publik…';
      try{
        satPending ||= (async()=>{
          const sat=await satelliteLib();
          const results=await Promise.allSettled(weatherSats.map(async([name,id])=>{
            const res=await fetch('https://celestrak.org/NORAD/elements/gp.php?CATNR='+id+'&FORMAT=TLE',{credentials:'omit',signal:AbortSignal.timeout(10000)});
            if(!res.ok)throw Error('Sumber orbit tidak tersedia');
            const lines=(await res.text()).split(/\r?\n/),l1=lines.find(x=>x.startsWith('1 ')),l2=lines.find(x=>x.startsWith('2 '));
            if(!l1||!l2||Number(l1.slice(2,7))!==id||Number(l2.slice(2,7))!==id)throw Error('Format orbit tidak cocok');
            return [name,id,sat.twoline2satrec(l1,l2)];
          }));
          const records=results.filter(x=>x.status==='fulfilled').map(x=>x.value);
          if(!records.length)throw Error('Data orbit tidak tersedia');
          return {sat,records};
        })().catch(e=>{satPending=null;throw e;});
        const ready=await satPending;
        if(request!==activeRequest)return;
        satRecords=ready;drawSat();window.clearInterval(orbitTimer);orbitTimer=window.setInterval(drawSat,30000);
      }catch{if(request===activeRequest)satText.textContent='Data orbit tidak tersedia saat ini. Matikan lalu nyalakan layer untuk mencoba lagi.';}
    });
  }
  window.BekalAtlas={init,solar,terminator};
})();
