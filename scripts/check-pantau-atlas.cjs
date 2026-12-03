const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../assets/pantau-global-atlas.js'),'utf8');
class Node {
 constructor(){this.value='';this.checked=false;this.handlers={};this.textContent='';}
 addEventListener(k,v){this.handlers[k]=v;}
 append(){}
}
async function run(){
 const els=new Map(),get=id=>{if(!els.has(id))els.set(id,new Node());return els.get(id);};
 const tileUrls=[], layers=new Set(),map={hasLayer:x=>layers.has(x),removeLayer:x=>layers.delete(x)};
 const layer=()=>({on(){return this;},bindPopup(){return this;},addTo(target){if(target===map)layers.add(this);return this;},clearLayers(){}});
 const L={layerGroup:layer,tileLayer:u=>{tileUrls.push(u);return layer();},circleMarker:layer,polyline:layer,geoJSON:(a)=>{assert.equal(a.length,1);return layer();}};
 const satlib={twoline2satrec:()=>({jdsatepoch:Date.now()/86400000+2440587.5}),propagate:()=>({position:{}}),eciToGeodetic:()=>({latitude:1,longitude:2}),gstime:()=>0,degreesLat:x=>x,degreesLong:x=>x};
 const fakeFetch=async u=>{
   const sat=new URL(u).searchParams.get('CATNR');
   return sat ? {ok:true,text:async()=>`NAME\n1 ${sat} data\n2 ${sat} data`} :
     {ok:true,json:async()=>({features:[{geometry:{type:'Polygon'},properties:{}},{geometry:null}]})};
 };
 const win={setInterval:()=>1,clearInterval(){},satellite:satlib};
 vm.runInNewContext(source,{window:win,L,URL,AbortSignal,fetch:fakeFetch,document:{getElementById:get,createElement:()=>new Node(),hidden:false}});
 const sol=win.BekalAtlas.solar(new Date('2026-03-20T12:00:00Z'));
 assert.ok(sol.every(Number.isFinite)&&Math.abs(sol[0])<2&&Math.abs(sol[1])<4);
 assert.equal(win.BekalAtlas.terminator(new Date()).length,181);
 const streets=layer().addTo(map);
 win.BekalAtlas.init(map,streets);
 get('pg-airports').checked=true;get('pg-airports').handlers.change();
 assert.equal(layers.size,2);
 get('pg-ports').checked=true;get('pg-ports').handlers.change();assert.equal(layers.size,3);
 get('pg-basemap').value='imagery';get('pg-basemap').handlers.change();assert.equal(map.hasLayer(streets),false);
 assert.match(tileUrls[0],/MODIS_Terra_CorrectedReflectance_TrueColor.*\.jpg/);
 get('pg-basemap').value='streets';get('pg-basemap').handlers.change();assert.equal(map.hasLayer(streets),true);
 get('pg-sun').checked=true;get('pg-sun').handlers.change();assert.equal(layers.size,4);
 get('pg-weather').checked=true;await get('pg-weather').handlers.change();assert.match(get('pg-weather-status').textContent,/^1 peringatan/);
 get('pg-satellite').checked=true;await get('pg-satellite').handlers.change();assert.match(get('pg-satellite-status').textContent,/^2 satelit cuaca/);
 get('pg-satellite').checked=false;await get('pg-satellite').handlers.change();assert.equal(get('pg-satellite-status').textContent,'');
 console.log('PASS: solar/terminator, civilian map layers, NASA imagery switch, NWS polygons and weather satellite toggle');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
