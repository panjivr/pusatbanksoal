const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'../assets/cctv-lalu-lintas.js'),'utf8');
class El {
  constructor(){this.children=[];this.events={};this.textContent='';this.value='';this.dataset={};this.hidden=false;}
  addEventListener(k,v){this.events[k]=v;}
  replaceChildren(...nodes){this.children=nodes;}
  removeAttribute(k){delete this[k];}
  focus(){this.focused=true;}
}
async function run({fail=false,stale=false}={}){
 const ids=new Map();const e=id=>{if(!ids.has(id))ids.set(id,new El());return ids.get(id);};
 const fresh=Date.now()-(stale?12:2)*60000;
 function row(id,host='images.data.gov.sg',lat=1.26){
  return {camera_id:id,location:{latitude:lat,longitude:103.82},timestamp:new Date(fresh).toISOString(),image:'https://'+host+'/api/traffic-images/2026/12/example.jpg'};
 }
 const rows=[row('4798'),row('4798'),row('999','evil.invalid'),row('2710','images.data.gov.sg',1.47)];
 const cards=[Object.assign(new El(),{textContent:'Kota Madiun',dataset:{region:'jatim',kind:'kota',terms:'ponorogo'}}),
 Object.assign(new El(),{textContent:'Tol Jawa Timur',dataset:{region:'jatim',kind:'tol',terms:'Binamarga'}})];
 e('cam-grid').children=cards;e('cam-region').value=e('cam-type').value='all';
 const doc={getElementById:e,querySelectorAll:()=>[],createElement:()=>new El()};
 let requests=0;
 vm.runInNewContext(src,{document:doc,Intl,URL,AbortSignal,fetch:async(u)=>{requests++;assert.equal(u,'https://api.data.gov.sg/v1/transport/traffic-images');return {ok:!fail,json:async()=>({items:[{cameras:rows}]})};}});
 assert.equal(requests,0);
 assert.match(e('cam-count').textContent,/^2 sumber/);
 e('cam-search').value='ponorogo madiun';e('cam-search').events.input();assert.equal(cards[0].hidden,false);assert.equal(cards[1].hidden,true);
 e('cam-type').value='tol';e('cam-type').events.change();assert.match(e('cam-count').textContent,/Tidak ada/);
 e('cam-reset').events.click();assert.equal(e('cam-search').focused,true);assert.match(e('cam-count').textContent,/^2 sumber/);
 await e('cam-load').events.click();
 assert.equal(requests,1);
 if(fail){assert.match(e('cam-live-status').textContent,/tidak bisa/);return;}
 assert.equal(e('cam-select').children.length,1);assert.equal(e('cam-select').value,'4798');
 assert.equal(e('cam-frame').hidden,true);e('cam-img').onload();assert.equal(e('cam-frame').hidden,false);
 assert.match(e('cam-caption').textContent,/SGT/);
 assert.match(e('cam-live-status').textContent,stale?/lebih dari 10 menit/:/bukan video/);
 await e('cam-load').events.click();assert.equal(requests,1);assert.match(e('cam-live-status').textContent,/1 menit/);
 e('cam-img').onerror();assert.equal(e('cam-frame').hidden,true);
}
(async()=>{await run();await run({fail:true});await run({stale:true});console.log('PASS: filter kombinasi, tanpa pemuatan otomatis, URL resmi, deduplikasi, timestamp SGT, foto lama, rate limit, fallback API dan foto.');})().catch(e=>{console.error(e);process.exitCode=1;});
