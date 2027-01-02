import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
class Element {
 constructor(){this.children=[];this.style={};this.listeners={};this.hidden=true;this.textContent='';this.value='';this.checked=false;}
 prepend(...nodes){this.children.unshift(...nodes);}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 getContext(){return {fillRect(){},fillStyle:''};}
 setAttribute(){}
 addEventListener(name,fn){this.listeners[name]=fn;}
}
const elements=new Map();const document={getElementById(id){if(!elements.has(id))elements.set(id,new Element());return elements.get(id);},createElement(){return new Element();}};
const el=id=>document.getElementById(id);el('range').value='30';el('group').value='day';
const icon={cloneNode:()=>new Element()};
el('metric-icons').content={children:Array(4).fill(icon)};
el('report-icons').content={querySelector:()=>icon};
const html=await readFile('src/cloudflare/dashboard.html','utf8');
assert.doesNotMatch(html.match(/<input[^>]+id="compare"[^>]*>/)[0],/checked/);
const window=new Element(),requests=[];let fail=false,pending=null;
const date=new Date().toISOString().slice(0,10),rev='a'.repeat(64);
const health={state:{features_since:date,details_since:'2020-01-01',heartbeat:new Date().toISOString(),backup_success:'2026-10-23'},facets:{tool:['search_kujo_catalog'],topic:['agents'],revision:[rev]},first_day:'2020-01-01',last_day:date,heartbeat:'recent',database_read:'ok',backups_configured:true,collection_note:'Best effort'};
let priorCount=14;
const context=vm.createContext({document,window,Intl,Date,Math,AbortSignal,URLSearchParams,fetch:async(url,options)=>{
 requests.push({url,options});if(pending)return pending;if(fail)return {ok:false,status:401};
 const q=new URL(url,'https://example.com').searchParams;
 let data=url.includes('/health')?health:{rows:q.get('dataset')==='clients'?[{day:date,client:'codex',method:'tools/call',tool:'search_kujo_catalog',outcome:'empty',source:'user_agent',count:3}]:q.get('dataset')==='details'?[{day:date,tool:'search_kujo_catalog',topic:'agents',outcome:'empty',latency:'under_10ms',revision:rev,item:'',profile:'',results:'zero',count:2}]:[{day:date,dimension:'calls',value:'tool',count:7},{day:date,dimension:'catalog_category',value:'constructor',count:17},{day:date,dimension:'quickstart',value:'hello-world',count:2},{day:date,dimension:'tool_error_reason',value:'search_kujo_catalog/missing_argument',count:3}],next_cursor:null};
 if(q.get('dataset')==='totals'&&q.get('to')<date)data.rows=[{day:q.get('to'),dimension:'calls',value:'tool',count:priorCount}];
 return {ok:true,async json(){return data;}};
}});
vm.runInContext(await readFile('src/cloudflare/vendor/dashboard-bundle.js','utf8'),context);
await new Promise(resolve=>setImmediate(resolve));
assert.equal(el('dashboard').hidden,false);assert.equal(el('summary').children[0].children[1].textContent,'7');assert.equal(el('downloads').children.length,10);
assert(JSON.stringify(el('features')).includes('hello-world'));
assert.equal(el('features').children.length,16);
assert(el('feature-coverage').textContent.includes(date));
assert(el('feature-coverage').textContent.includes('Partial'));
assert(JSON.stringify(el('features')).includes('"textContent":"17"'));
assert.equal(el('daily').children[1].children[0].children.length,1);
assert.equal(requests.filter(r=>r.url.includes('dataset=totals')).length,1);
el('compare').checked=true;
await el('compare').listeners.change();
const [readout,plot]=el('daily').children;
assert.equal(plot.children.length,30);
const last=plot.children.at(-1);
assert.equal(last.children.length,2);
assert.match(last.children[0].style.height,/ 50%/);
assert.match(last.children[1].style.height,/ 100%/);
last.listeners.pointerenter();
assert.equal(readout.children[0].children[0].textContent,'Selected · 7 calls');
assert.equal(readout.children[1].children[0].textContent,'Previous · 14 calls');
assert.equal(readout.children[1].children[1].textContent,new Date(Date.parse(date)-30*86400000).toISOString().slice(0,10));
const change=readout.children[2].children[0];
assert.equal(change.textContent,'−7 calls · −50.0%');
assert.equal(change.className,'decrease');
plot.children[0].listeners.focus();
assert.equal(change.textContent,'0 calls · 0%');
assert.equal(change.className,'');
assert.equal(readout.children[0].children[0].textContent,'Selected · 0 calls');
plot.listeners.pointerleave();
assert.equal(readout.children[0].children[0].textContent,'Selected · 7 calls');
for(const [count,expected] of [[6,'+1 call · +16.7%'],[0,'+7 calls · New activity']]){
 priorCount=count;
 await el('refresh').listeners.click();
 const [fields,bars]=el('daily').children;
 bars.children.at(-1).listeners.pointerenter();
 assert.equal(fields.children[2].children[0].textContent,expected);
 assert.equal(fields.children[2].children[0].className,'increase');
}
priorCount=14;
el('compare').checked=false;
await el('compare').listeners.change();
assert.equal(el('daily').children[1].children[0].children.length,1);
assert.equal(el('daily').children[0].children.length,1);
el('compare').checked=true;
el('range').value='custom';
el('from').value='2024-03-01';
el('to').value='2024-03-31';
el('group').value='month';
await el('refresh').listeners.click();
const [months,buckets]=el('daily').children;
assert.equal(buckets.children.length,2);
buckets.children[1].listeners.click();
assert.equal(months.children[0].children[1].textContent,'No matching period');
assert.equal(months.children[2].children[0].textContent,'No comparison');
assert.equal(months.children[1].children[1].textContent,'2024-02-01 – 2024-02-29');
el('group').value='day';
el('range').value='30';
el('range').listeners.change();
health.state.features_since='2019-01-01T12:00:00Z';
await el('refresh').listeners.click();
assert(el('feature-coverage').textContent.startsWith('Coverage from'));
assert.equal(el('features').children.length,16);
delete health.state.features_since;
await el('refresh').listeners.click();
assert.equal(el('features').children.length,0);
assert(el('feature-coverage').textContent.includes('unavailable'));
health.state.features_since=date;
el('range').value='custom';
el('from').value=el('to').value='2020-01-01';
await el('refresh').listeners.click();
assert.equal(el('features').children.length,0);
assert(el('feature-coverage').textContent.includes('before'));
el('to').value=date;
await el('refresh').listeners.click();
assert(JSON.stringify(el('breakdowns')).includes('search_kujo_catalog/missing_argument'));
assert.equal(requests[0].options.credentials,'same-origin');assert.equal(requests[0].options.redirect,'error');assert.equal(requests[0].options.headers,undefined);
assert(JSON.stringify(el('clients')).includes('Codex'));assert(JSON.stringify(el('clients')).includes('Unknown'));assert(JSON.stringify(el('clients')).includes('Other'));assert(el('downloads').children.some(n=>n.href?.includes('dataset=clients')));
el('range').value='30';el('range').listeners.change();health.state.details_since=date;
el('tool').value='search_kujo_catalog';await el('refresh').listeners.click();
assert.equal(el('features').children.length,0);
assert(el('feature-coverage').textContent.includes('Clear tool'));assert.equal(el('summary').children[0].children[1].textContent,'2');assert.equal(el('summary').children[2].children[1].textContent,'100.0%');assert(el('downloads').children[0].href.includes('dataset=details'));assert(el('downloads').children[0].href.includes('tool=search_kujo_catalog'));
assert.equal(el('daily').children[0].children[0].children[0].textContent,'Selected · 2 calls');
el('daily').children[1].children[0].listeners.pointerenter();assert.equal(el('daily').children[0].children[1].children[0].textContent,'Previous · No data');
el('range').value='all';el('range').listeners.change();assert.equal(el('from').value,'2020-01-01');
el('range').value='custom';el('from').value='2026-01-10';el('to').value='2026-01-01';await el('refresh').listeners.click();assert(el('status').textContent.includes('valid UTC date'));assert.equal(el('dashboard').hidden,true);
el('range').value='30';el('range').listeners.change();fail=true;await el('refresh').listeners.click();assert.equal(el('dashboard').hidden,true);assert.equal(el('summary').children.length,0);assert.equal(el('reauth').hidden,false);
fail=false;let resolve;pending=new Promise(r=>{resolve=r;});const loading=el('refresh').listeners.click();el('logout').listeners.click();resolve({ok:true,async json(){return health;}});await loading;assert.equal(el('dashboard').hidden,true);
pending=null;await el('refresh').listeners.click();assert.equal(el('dashboard').hidden,false);window.listeners.pagehide();assert.equal(el('dashboard').hidden,true);assert.equal(el('downloads').children.length,0);
console.log('Dashboard filters, detailed metrics, comparisons, full/filtered downloads, date errors, expiration and stale-response clearing passed');
