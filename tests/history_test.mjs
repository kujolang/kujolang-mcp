import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const db=new DatabaseSync(':memory:');
for(const file of ['0001_analytics.sql','0002_history.sql','0003_clients.sql'])db.exec(await readFile('migrations/'+file,'utf8'));
const D1={prepare(sql){return {bind(...values){return {async all(){return {success:true,results:db.prepare(sql).all(...values)};},async run(){db.prepare(sql).run(...values);return {success:true};},sql,values};}};},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)db.prepare(s.sql).run(...s.values);db.exec('COMMIT');return [];}catch(e){db.exec('ROLLBACK');throw e;}}};
const objects=new Map();let corrupt=false;
const bucket={async put(k,v){objects.set(k,v);},async get(k){return objects.has(k)?{async text(){return corrupt?'corrupt':objects.get(k);}}:null;}};
const context=vm.createContext({Date,URLSearchParams,URL,TextEncoder,ReadableStream,Response,crypto,btoa,atob,RangeError,analyticsTopics:[['agents'],['testing']],analyticsResponse:(body,type,status=200)=>new Response(body,{status,headers:{'content-type':type,'cache-control':'no-store'}})});
vm.runInContext(await readFile('src/cloudflare/analytics-history.js','utf8'),context);
const {analyticsQuery:query,analyticsPage:page,analyticsExport:exportData,analyticsMaintenance:maintain,analyticsHealth:health,analyticsBackupDay:backup}=vm.runInContext('({analyticsQuery,analyticsPage,analyticsExport,analyticsMaintenance,analyticsHealth,analyticsBackupDay})',context);
const env={ANALYTICS_DB:D1,ANALYTICS_BACKUPS:bucket};
const q=s=>query(new URLSearchParams(s));
const put=db.prepare('INSERT INTO daily_metrics VALUES(?,?,?,?)');
put.run('2024-01-01','calls','tool',10);put.run('2024-01-02','calls','tool',20);put.run('2024-02-01','calls','tool',3);
for(let i=0;i<1100;i++)put.run('2024-03-01','item','item_'+String(i).padStart(4,'0'),i);
let p=await page(env,q('from=2024-01-01&to=2024-12-31'));assert.equal(p.rows.length,500);let all=[...p.rows];while(p.next_cursor){p=await page(env,q('from=2024-01-01&to=2024-12-31&cursor='+encodeURIComponent(p.next_cursor)));all.push(...p.rows);}assert.equal(all.length,1103);assert.equal(new Set(all.map(r=>[r.day,r.dimension,r.value].join('|'))).size,1103);
let months=await page(env,q('from=2024-01-01&to=2024-02-28&group=month'));assert.equal(months.rows[0].count,30);
let weeks=await page(env,q('from=2024-01-01&to=2024-01-07&group=week'));assert.equal(weeks.rows.length,1);assert.equal(weeks.rows[0].count,30);
for(const input of ['from=2024-02-30','from=2025-01-01&to=2024-01-01','dataset=oops','dataset=totals&dataset=details','group=anything','dataset=details&tool=a%27','dataset=details&revision=raw','tool=search','cursor=evil','cursor='+encodeURIComponent(btoa('null'))])await assert.rejects(async()=>page(env,q(input)),RangeError);
p=await page(env,q('from=2024-01-01&to=2024-12-31'));await assert.rejects(()=>page(env,q('from=2024-01-02&to=2024-12-31&cursor='+encodeURIComponent(p.next_cursor))),RangeError);
const rev='a'.repeat(64),detail=db.prepare('INSERT INTO daily_details VALUES(?,?,?,?,?,?,?,?,?,?)');
detail.run('2024-01-01','search_kujo_catalog','agents','empty','under_10ms',rev,'','','zero',2);
detail.run('2024-01-01','search_kujo_catalog','testing','success','10_49ms',rev,'','','1_5',6);
detail.run('2024-01-01','get_catalog_item','not_applicable','tool_error','200ms_plus',rev,'unknown','','not_applicable',1);
p=await page(env,q('dataset=details&from=2024-01-01&to=2024-02-01&topic=agents&tool=search_kujo_catalog&revision='+rev));assert.equal(p.rows.length,1);assert.equal(p.rows[0].count,2);
let exported=await exportData(env,q('from=2024-01-01&to=2024-12-31'),'json').json();assert.equal(exported.rows.length,1103);
const csv=await exportData(env,q('from=2024-01-01&to=2024-12-31'),'csv').text();assert.equal(csv.trim().split('\r\n').length,1104);
put.run('2024-03-02','item','=FORMULA',1);const escaped=await exportData(env,q('from=2024-03-02&to=2024-03-02'),'csv').text();assert(escaped.includes("'=FORMULA"));
const key=await backup(env,'2024-03-01');const saved=JSON.parse(objects.get(key));assert.equal(saved.totals.length,1100);assert.equal(saved.schema_version,3);
// Restore data from a real backup body into a fresh database; verify all values.
const restored=new DatabaseSync(':memory:');restored.exec(await readFile('migrations/0001_analytics.sql','utf8'));for(const r of saved.totals)restored.prepare('INSERT INTO daily_metrics VALUES(?,?,?,?)').run(r.day,r.dimension,r.value,r.count);assert.equal(restored.prepare('SELECT SUM(count) AS n FROM daily_metrics').get().n,1100*1099/2);
corrupt=true;await assert.rejects(()=>backup(env,'2024-03-01'));corrupt=false;
await maintain(env);let info=await health(env);assert.equal(info.database_read,'ok');assert.equal(info.heartbeat,'recent');assert(info.state.backup_success);assert.equal(info.state.backup_error,'');assert.equal(info.first_day,'2024-01-01');assert.equal(info.state.archive_through,'2024-01-07');
await maintain(env);info=await health(env);assert.equal(info.state.archive_through,'2024-01-14');assert.equal(db.prepare('SELECT count FROM daily_metrics WHERE day=? AND dimension=?').get('2024-01-01','calls').count,10);
await assert.rejects(()=>maintain({...env,ANALYTICS_BACKUPS:{async put(){throw Error('storage unavailable');}}}));info=await health(env);assert(info.state.backup_error);assert(info.state.backup_success);
db.prepare("UPDATE analytics_state SET value='2020-01-01T00:00:00Z' WHERE key='heartbeat'").run();assert.equal((await health(env)).heartbeat,'stale');
console.log('History: real SQLite pagination, filters/grouping, complete exports, formula escaping, backup corruption/failure, restore, catch-up and health passed');
// Exercise the generated request adapter against real SQLite, including opt-out.
const {default:worker}=await import('../dist/worker.js');
const pending=[];const ctx={waitUntil(promise){pending.push(promise);}};
const request=off=>new Request('https://mcp.kujolang.ai/mcp',{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',...(off?{'x-kujo-telemetry':'off'}:{})},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'search_kujo_catalog',arguments:{query:'agent'}}})});
let response=await worker.fetch(request(false),env,ctx);assert.equal(response.status,200);assert(!(await response.json()).error);await Promise.all(pending);
const liveDay=new Date().toISOString().slice(0,10);const recorded=db.prepare('SELECT SUM(count) AS n FROM daily_details WHERE day=?').get(liveDay).n;assert.equal(recorded,1);
response=await worker.fetch(request(true),env,ctx);assert.equal(response.status,200);await Promise.all(pending);assert.equal(db.prepare('SELECT SUM(count) AS n FROM daily_details WHERE day=?').get(liveDay).n,recorded);
console.log('Generated Worker records real aggregate transactions; opt-outs remain excluded');
// Restore both datasets from one day without combining their overlapping counts.
restored.exec(await readFile('migrations/0002_history.sql','utf8'));
const detailedSnapshot=JSON.parse(objects.get(await backup(env,'2024-01-01')));
for(const r of detailedSnapshot.totals)restored.prepare('INSERT INTO daily_metrics VALUES(?,?,?,?)').run(r.day,r.dimension,r.value,r.count);
for(const r of detailedSnapshot.details)restored.prepare('INSERT INTO daily_details VALUES(?,?,?,?,?,?,?,?,?,?)').run(...['day','tool','topic','outcome','latency','revision','item','profile','results','count'].map(k=>r[k]));
assert.equal(restored.prepare('SELECT SUM(count) AS n FROM daily_details').get().n,9);
assert.equal(restored.prepare("SELECT SUM(count) AS n FROM daily_metrics WHERE day='2024-01-01'").get().n,10);
// Large facet sets report their limit instead of silently omitting suggestions.
for(let i=0;i<1001;i++)detail.run('2024-01-02','search_kujo_catalog','agents','success','under_10ms',i.toString(16).padStart(64,'0'),'','','1_5',1);
const bounded=await health(env);assert.equal(bounded.facets.revision.length,1000);assert(bounded.facets_truncated.includes('revision'));
console.log('Both backup datasets restore independently; facet limits are explicit');

const cp=await page(env,q('dataset=clients&from='+liveDay+'&to='+liveDay+'&tool=search_kujo_catalog'));
assert.equal(cp.rows.length,1);assert.equal(cp.rows[0].client,'unknown');assert.equal(cp.rows[0].count,1);
const clientExport=await exportData(env,q('dataset=clients'),'json').json();assert.equal(clientExport.rows.length,1);
const clientSnapshot=JSON.parse(objects.get(await backup(env,liveDay)));assert.equal(clientSnapshot.clients.length,1);
restored.exec(await readFile('migrations/0003_clients.sql','utf8'));
for(const r of clientSnapshot.clients)restored.prepare('INSERT INTO daily_clients VALUES(?,?,?,?,?,?,?,?,?)').run(...['day','client','method','tool','outcome','source','topic','revision','count'].map(k=>r[k]));
assert.equal(restored.prepare('SELECT SUM(count) AS n FROM daily_clients').get().n,1);
console.log('Client filtering, complete export and backup restore passed');

for (const file of ['0004_error_attribution.sql','0005_feature_usage.sql']) {
 const migration=await readFile('migrations/'+file,'utf8');
 db.exec(migration);
 restored.exec(migration);
}
db.prepare('INSERT INTO daily_metrics VALUES(?,?,?,?)').run(liveDay,'quickstart','hello-world',3);
const featureQuery=q('from='+liveDay+'&to='+liveDay);
const featureCSV=await exportData(env,featureQuery,'csv').text();
assert(featureCSV.includes('"quickstart","hello-world","3"'));
const featureSnapshot=JSON.parse(objects.get(await backup(env,liveDay)));
const feature=featureSnapshot.totals.find(row=>row.dimension==='quickstart');
assert.equal(feature.count,3);
restored.prepare('INSERT INTO daily_metrics VALUES(?,?,?,?)').run(feature.day,feature.dimension,feature.value,feature.count);
assert.equal(restored.prepare("SELECT count FROM daily_metrics WHERE dimension='quickstart'").get().count,3);
assert((await health(env)).state.features_since);
console.log('Feature coverage, totals export and verified backup restore passed');

const categoryDay='2023-03-03';
const categories=q('from='+categoryDay+'&to='+categoryDay);
for(let i=0;i<499;i++)put.run(categoryDay,'catalog_category',String(i),1);
put.run(categoryDay,'catalog_category','🐕'.repeat(128),1);
put.run(categoryDay,'catalog_category','🐶',1);
const boundary=await page(env,categories);
assert.equal(boundary.rows.length,500);
assert(boundary.next_cursor);
const remainder=await page(env,{...categories,cursor:boundary.next_cursor});
assert.equal(remainder.rows.length,1);
assert.equal(remainder.rows[0].value,'🐶');
assert.equal((await exportData(env,categories,'json').json()).rows.length,501);
assert.equal(JSON.parse(objects.get(await backup(env,categoryDay))).totals.length,501);
