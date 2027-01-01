import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
const source=await readFile('dist/worker.js','utf8');
const worker=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
const db=new DatabaseSync(':memory:');
for(const file of ['0001_analytics.sql','0002_history.sql','0003_clients.sql'])db.exec(await readFile('migrations/'+file,'utf8'));
let lastBatch;
const pending=[];const env={ANALYTICS_DB:{prepare(sql){return{bind(...values){return{sql,values};}};},async batch(stmts){lastBatch=stmts;db.exec('BEGIN');try{for(const s of stmts)db.prepare(s.sql).run(...s.values);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}}}};
async function call(method,name,ua,headers={}){
 db.exec('DELETE FROM daily_clients');
 const params=method==='initialize'?{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name,version:'PRIVATE-VERSION'}}:{name:'get_kujo_overview',arguments:{},clientInfo:{name:'Codex'}};
 const r=await worker.fetch(new Request('https://mcp.kujolang.ai/mcp',{method:'POST',headers:{'content-type':'application/json',...(ua?{'user-agent':ua}:{}),'x-client-id':'PRIVATE-IDENTITY',...headers},body:JSON.stringify({jsonrpc:'2.0',id:'PRIVATE-ID',method,params})}),env,{waitUntil(p){pending.push(p);}});
 assert.equal(r.status,200);await Promise.all(pending.splice(0));
 const rows=db.prepare('SELECT * FROM daily_clients').all();assert(!JSON.stringify(rows).includes('PRIVATE'));return rows;
}
for(const [name,client] of [['Codex','codex'],['Claude Code','claude_code'],['Claude Duet','claude_duet'],['Grok Bot','grok_bot'],['Muse','muse'],['Pi','pi'],['CommandCode','commandcode']]){
 let rows=await call('initialize',name,'Muse/1.2');assert.equal(rows[0].client,client);assert.equal(rows[0].source,'client_info');assert.equal(rows[0].method,'initialize');
 rows=await call('tools/call',null,name+'/1.2');assert.equal(rows[0].client,client);assert.equal(rows[0].source,'user_agent');assert.equal(rows[0].tool,'get_kujo_overview');
}
assert.equal((await call('initialize','PRIVATE-NAME@example.com','Codex/1'))[0].client,'other');
for(const ua of [null,'node','python-requests/2.0','Mozilla/5.0','mcp-sdk/1.0','not-codex/1','Pi PRIVATE-DATA','Codex/1 PRIVATE-DATA','x'.repeat(300)]){const r=await call('tools/call',null,ua);assert.equal(r[0].client,'unknown');assert.equal(r[0].source,'none');}
assert.equal((await call('initialize','x'.repeat(129),null))[0].client,'unknown');
assert.equal((await call('initialize','',null))[0].client,'unknown');
await call('initialize','Codex',null);assert.equal((await call('tools/call',null,null))[0].client,'unknown');
for(const headers of [{'dnt':'1'},{'sec-gpc':'1'},{'x-kujo-telemetry':'off'},{'x-kujo-telemetry':'Off'}])assert.equal((await call('tools/call',null,'Codex/1',headers)).length,0);
assert.throws(()=>db.prepare("INSERT INTO daily_clients VALUES('2026-10-23','PRIVATE-NAME','initialize','not_applicable','success','none','not_applicable',?,1)").run('a'.repeat(64)));
console.log('Client allowlist, sources, unknowns, spoofable labels, no session linkage, privacy canaries and opt-outs passed');

for(const [ua,client] of [['codex_cli_rs/1.0 (Mac OS; PRIVATE-OS)','codex'],['claude-code/2.0 (cli)','claude_code'],['claude-cli/2.0 (external, cli)','claude_code']])assert.equal((await call('tools/call',null,ua))[0].client,client);

// Original counters still work before migration, and migrated writes reconcile in the same transaction.
async function attributedCall(method,params,headers={}){
 const response=await worker.fetch(new Request('https://mcp.kujolang.ai/mcp',{
  method:'POST',headers:{'content-type':'application/json',...headers},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})
 }),env,{waitUntil(p){pending.push(p);}});
 await Promise.all(pending.splice(0));
 return response.json();
}
const missing={name:'get_catalog_item',arguments:{}};
assert.equal((await attributedCall('tools/call',missing)).result.structuredContent.code,'missing_argument');
const count=(dimension,value)=>db.prepare('SELECT COALESCE(SUM(count),0) AS n FROM daily_metrics WHERE dimension=? AND value=?').get(dimension,value).n;
assert.equal(count('outcome','tool_error'),1);
assert.equal(count('tool_error_reason','get_catalog_item/missing_argument'),0);
db.exec(await readFile('migrations/0004_error_attribution.sql','utf8'));
await attributedCall('tools/call',missing);
await attributedCall('tools/call',{name:'private-tool-name'});
await attributedCall('tools/list',{});
await attributedCall('tools/call',missing,{'mcp-protocol-version':'private-version'});
assert.equal(count('outcome','tool_error'),2);
assert.equal(count('outcome','protocol_error'),1);
assert.equal(count('tool_error_reason','get_catalog_item/missing_argument'),1);
assert.equal(count('tool_error_reason','unknown/unknown_tool'),1);
assert.equal(count('discovery','tools/list/success'),1);
assert.equal(count('transport_rejection','protocol_version'),1);
assert(!JSON.stringify(db.prepare('SELECT * FROM daily_metrics').all()).includes('private-'));

// Exercise actual aggregate SQL across the feature migration, including old Worker rows.
const metricTotal=dimension=>db.prepare('SELECT COALESCE(SUM(count),0) AS n FROM daily_metrics WHERE dimension=?').get(dimension).n;
const toolCall=(name,args={})=>attributedCall('tools/call',{name,arguments:args});
await toolCall('get_kujo_quickstart');
assert.equal(count('quickstart','index'),0);
const previous=metricTotal('calls');
db.exec(await readFile('migrations/0005_feature_usage.sql','utf8'));
assert.equal(metricTotal('calls'),previous);
assert.equal(count('discovery','tools/list/success'),1);
const manifest=JSON.parse(await readFile('mcp.manifest.json','utf8'));
for (const method of ['resources/list','prompts/list']) {
 await attributedCall(method,{});
 assert.equal(count('discovery',method+'/success'),1);
}
for (const uri of manifest.resources) {
 await attributedCall('resources/read',{uri});
 assert.equal(count('resource',uri+'/success'),1);
}
for (const name of manifest.prompts) {
 await attributedCall('prompts/get',{name,arguments:{task:'private-task'}});
 assert.equal(count('prompt',name+'/success'),1);
}
await attributedCall('resources/read',{uri:'private-uri'});
await attributedCall('prompts/get',{name:'private-name',arguments:{}});
assert.equal(count('resource','unknown/error'),1);
assert.equal(count('prompt','unknown/error'),1);
assert.equal(metricTotal('calls'),previous);
const index=(await toolCall('get_kujo_quickstart')).result.structuredContent;
assert.equal(count('quickstart','index'),1);
for (const {id} of index.recipes) {
 await toolCall('get_kujo_quickstart',{recipe:id,kujo_version:'1.12.0'});
 assert.equal(count('quickstart',id),1);
}
assert.equal(count('recipe_version','tested'),7);
await toolCall('get_kujo_quickstart',{recipe:'hello-world',kujo_version:'private-version'});
await toolCall('get_kujo_quickstart',{recipe:'document-qa'});
await toolCall('get_kujo_quickstart',{recipe:'private-recipe'});
assert.equal(count('recipe_version','unverified'),1);
assert.equal(count('recipe_version','not_supplied'),1);
assert.equal(count('tool_error_reason','get_kujo_quickstart/quickstart_not_found'),1);
assert.equal(metricTotal('quickstart'),10);
for (const [query,id] of [['CSV','csv'],['read_file','files'],['functions','syntax'],['package','packages'],['command not found','path'],['no such file','missing-file']]) {
 await toolCall('search_kujo_docs',{query});
 assert(count('docs_topic',id)>0);
}
const priorEmpty=count('search_outcome','empty');
await toolCall('search_kujo_docs',{query:'private-terms'});
assert.equal(count('search_outcome','empty'),priorEmpty+1);
await toolCall('search_kujo_docs',{query:'csv',kujo_version:'private-version'});
assert.equal(count('search_outcome','empty'),priorEmpty+1);
assert.equal(db.prepare("SELECT count FROM daily_details WHERE tool='search_kujo_docs' AND topic='not_applicable' AND results='not_applicable' AND outcome='success'").get().count,1);
assert.equal(lastBatch.filter(stmt=>stmt.sql.includes('features_since')).length,1);
assert.equal(count('docs_status','matched'),6);
for(const status of ['no_reviewed_match','unverified_version']) assert.equal(count('docs_status',status),1);
for (const task of ['build a REST API','build a REST API and a static site','read a CSV file']) await toolCall('recommend_kujo_stack',{task});
for(const status of ['reviewed','candidates','no_reviewed_match']) assert.equal(count('stack_status',status),1);
assert.equal(count('stack_project','crud-api'),1);
assert.equal(count('stack_recipe','rest-api'),1);
assert.equal(count('recovery','recommend_kujo_stack/search_kujo_docs'),1);
await toolCall('get_catalog_item',{slug:'crud-api'});
assert.equal(count('catalog_recipe','rest-api'),1);
const first=(await toolCall('list_ecosystem',{limit:1,category:'Workflow'})).result.structuredContent;
await toolCall('list_ecosystem',{category:'Workflow',cursor:first.next_cursor,limit:200});
await toolCall('list_ecosystem',{category:'private-category',kind:'project'});
assert.equal(count('catalog_category','Workflow'),2);
assert.equal(count('catalog_category','other'),1);
assert.equal(count('catalog_kind','project'),1);
assert.equal(count('catalog_page','first/more'),1);
assert.equal(count('catalog_page','continuation/end'),1);
await toolCall('list_webops_capabilities');
await toolCall('list_webops_capabilities',{query:'accessibility'});
assert.equal(count('webops_mode','browse'),1);
assert.equal(count('webops_mode','search'),1);
await toolCall('get_kujo_overview');
await toolCall('get_installation',{profile:'ai'});
await toolCall('search_kujo_catalog',{query:'private-query'});
for(const {name} of manifest.tools) assert(count('tool',name)>0);
assert.equal(count('server_version',manifest.server.version),metricTotal('calls')-previous);
const snapshot=()=>JSON.stringify(['daily_metrics','daily_details','daily_clients'].map(t=>db.prepare('SELECT * FROM '+t).all()));
const before=snapshot();
for (const headers of [{dnt:'1'},{'sec-gpc':'1'},{'x-kujo-telemetry':'off'},{'x-kujo-telemetry':'Off'}]) {
 await attributedCall('tools/call',{name:'get_kujo_quickstart',arguments:{recipe:'hello-world'}},headers);
 await attributedCall('resources/read',{uri:manifest.resources[0]},headers);
 await attributedCall('prompts/get',{name:manifest.prompts[0],arguments:{task:'private-task'}},headers);
}
assert.equal(snapshot(),before);
assert(!before.toLowerCase().includes('private-'));
assert(!before.includes(first.next_cursor));
console.log('Feature usage verified across tools, quickstarts, documentation, prompts, resources and opt-outs');
