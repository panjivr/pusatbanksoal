const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const code=fs.readFileSync(path.join(root,'assets/pantau-cctv-globe.js'),'utf8');
const data=JSON.parse(fs.readFileSync(path.join(root,'assets/cctv-indonesia.json'),'utf8'));
const topo=JSON.parse(fs.readFileSync(path.join(root,'assets/geo/world-land-110m.json'),'utf8'));
assert.equal(topo.type,'Topology');assert.ok(topo.objects.land);
const known=new Set();for(const r of data.points){assert.ok(!known.has(r.id));known.add(r.id);if(r.mode==='hls'){assert.ok(Number.isFinite(r.lat)&&Number.isFinite(r.lon));assert.ok(['https://livepantau.semarangkota.go.id','https://jmlive.jasamarga.com','https://cctvastra.lintasmarga.com','https://cctvbakter.my.id:2017','https://cctv.cms.co.id','https://pplterpadu.kedirikota.go.id:8888'].includes(new URL(r.stream).origin));}}
class El{
 constructor(){this.children=[];this.events={};this.textContent='';this.value='';this.hidden=false;this.classList={add(){},remove(){}};}
 addEventListener(k,v){this.events[k]=v;}
 append(...n){this.children.push(...n);}
 replaceChildren(...n){this.children=n;}
 setAttribute(k,v){this[k]=v;}
 getContext(){return null;}
 canPlayType(){return 'probably';}
 play(){this.started=true;return Promise.resolve();}
 pause(){this.started=false;}
 removeAttribute(k){delete this[k];}
 load(){}
}
(async()=>{
 const ids=new Map();const e=id=>{if(!ids.has(id))ids.set(id,new El());return ids.get(id);};
 e('gc-filter').value='all';
 const win={}; const document={getElementById:e,createElement:()=>new El()};
 const good={id:'test',name:'Simpang Jalan Umum',city:'Kota Uji',region:'Jawa Tengah',lat:-7,lon:110,mode:'hls',provider:'Dishub Uji',source:'https://pantausemar.semarangkota.go.id/',stream:'https://livepantau.semarangkota.go.id/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee/index.m3u8'};
 const portal={id:'test-portal',name:'Portal Madiun',city:'Madiun',region:'Jawa Timur',mode:'portal',provider:'Pemkot Madiun',source:'https://www.madiunkota.go.id/cctv'};
 const bad={...good,id:'test-bad',source:'https://evil.invalid/'};
 const badMedia={...good,id:'test-bad-media',name:'Media tidak diizinkan',stream:'https://evil.invalid/index.m3u8'};
 const calls=[],frames=[];
 const group={clearLayers(){this.count=0;},addTo(){return this;}};
 const leaflet={layerGroup:()=>group,circleMarker:()=>({bindTooltip(){return this;},on(){return this;},addTo(g){g.count=(g.count||0)+1;}})};
 const flat={getZoom:()=>8,on(){},getCenter:()=>({lat:-7,lng:111}),invalidateSize(){this.invalidated=true;},setView(){this.centered=true;}};
 vm.runInNewContext(code,{window:win,document,URL,AbortSignal,L:leaflet,requestAnimationFrame:f=>frames.push(f),fetch:async url=>{calls.push(url);return{ok:true,json:async()=>({points:[good,portal,bad,badMedia]})};}});
 await new Promise(setImmediate);
 assert.deepEqual(calls,['assets/cctv-indonesia.json?v=20261204-peta1']);
 assert.match(e('gc-coverage').textContent,/1 video di Bekal · 2 rujukan/);
 e('gc-filter').value='in';e('gc-filter').events.change();
 assert.equal(e('gc-list').children.length,1);
 e('gc-list').children[0].children[0].events.click();
 assert.equal(e('gc-camera').textContent,good.name);
 assert.equal(e('gc-player').children.length,0);
 await e('gc-actions').children[0].events.click();
 assert.equal(e('gc-player').children[0].src,good.stream);
 e('gc-actions').children[1].events.click();assert.equal(e('gc-player').hidden,true);
 e('gc-filter').value='out';e('gc-filter').events.change();
 assert.equal(e('gc-list').children.length,2);
 e('gc-search').value='madiun';e('gc-search').events.input();
 assert.equal(e('gc-list').children.length,1);
 e('gc-list').children[0].children[0].events.click();
 assert.match(e('gc-meta').textContent,/Lokasi kamera tidak tersedia/);
 assert.equal(e('gc-actions').children.length,1);
 e('gc-search').value='';e('gc-filter').value='all';e('gc-region').value='near';e('gc-region').events.change();
 assert.equal(e('gc-list').children.length,1);
 win.BekalUnified.setEvents([{title:'Gempa uji',lat:-7,lon:108,source:'usgs'}],'id');
 win.BekalUnified.focusEvent({title:'Gempa uji',lat:-7,lon:108,source:'usgs',url:'https://earthquake.usgs.gov/',time:1000});
 assert.equal(e('gc-camera').textContent,'Gempa uji');
 assert.equal(e('gc-badge').textContent,'GEMPA · USGS');
 assert.equal(e('gc-actions').children[0].href,'https://earthquake.usgs.gov/');
 win.BekalUnified.setLeaflet(flat);
 win.BekalUnified.showMode('map');
 while(frames.length)frames.shift()();
 assert.equal(e('pg-map').hidden,false);
 assert.equal(e('gc-canvas').hidden,true);
 assert.equal(flat.invalidated,true);
 win.BekalUnified.showMode('globe');
 assert.equal(e('pg-map').hidden,true);
 assert.equal(e('gc-canvas').hidden,false);
 console.log('PASS: integritas katalog, sumber HTTPS terpilih, filter, pemutar on-demand, penghentian dan sumber tanpa koordinat.');
})().catch(e=>{console.error(e);process.exitCode=1;});
