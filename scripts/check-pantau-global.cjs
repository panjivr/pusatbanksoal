const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
class El {
  constructor(){this.children=[];this.events={};this.value='';this.hidden=false;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  addEventListener(k,v){this.events[k]=v;}
}
const path=require('node:path').join(__dirname,'../assets/pantau-global.js');
const code=fs.readFileSync(path,'utf8');
const time=Date.parse('2026-12-03T08:00:00Z');
async function test(nasaFails) {
  const els=new Map();
  const get=id=>{if(!els.has(id))els.set(id,new El());return els.get(id);};
  get('pg-area').value='world';get('pg-type').value='all';
  const eonet={events:[{id:'EONET_1',title:'Badai uji',categories:[{title:'Severe Storms'}],geometry:[{type:'Point',coordinates:[110,-6],date:new Date(time+1000).toISOString()}]}]};
  const usgs={features:[
    {properties:{title:'Gempa uji',time,url:'https://earthquake.usgs.gov/earthquakes/eventpage/test'},geometry:{type:'Point',coordinates:[-110,45]}},
    {properties:{title:'Titik tidak valid',time,url:'javascript:alert(1)'},geometry:{type:'Point',coordinates:[-110,190]}},
    {properties:{title:'Tautan tidak valid',time,url:'https://untrusted.example/'},geometry:{type:'Point',coordinates:[110,-6]}}
  ]};
  vm.runInNewContext(code,{AbortSignal,Intl,URL,document:{getElementById:get,createElement:()=>new El()},fetch:async u=>({ok:!nasaFails||!u.includes('nasa.gov'),json:async()=>u.includes('nasa.gov')?eonet:usgs})});
  await new Promise(setImmediate);
  assert.equal(get('pg-list').children.length,nasaFails?2:3);
  assert.equal(get('pg-list').children.at(-1).children.length,1);
  assert.equal(get('pg-map').hidden,true);
  assert.match(get('pg-sources').children[1].textContent,nasaFails?/tidak tersedia/:/1 kejadian/);
  get('pg-area').value='id';get('pg-area').events.change();
  assert.equal(get('pg-list').children.length,nasaFails?1:2);
  get('pg-type').value='eonet';get('pg-type').events.change();
  assert.equal(get('pg-list').children.length,nasaFails?0:1);
  await get('pg-refresh').events.click();
  assert.equal(get('pg-refresh').disabled,false);
}
(async()=>{await test(false);await test(true);console.log('PASS: parsing, invalid coordinates/URLs, region and source filters, map fallback, refresh, partial feed failure');})().catch(e=>{console.error(e);process.exitCode=1;});
