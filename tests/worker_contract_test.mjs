import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const source=await readFile('dist/worker.js','utf8');
const worker=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
const catalog=JSON.parse(await readFile('data/catalog.json','utf8'));
async function request(method,params){const response=await worker.fetch(new Request('https://mcp.kujolang.ai/mcp',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}));assert.equal(response.status,200);assert.equal(response.headers.get('x-content-type-options'),'nosniff');return response.json()}
function native(method,params){const result=spawnSync(process.env.KUJO_BIN||'kujo',['run','server.kujo','--interpreter','--','--request',JSON.stringify({jsonrpc:'2.0',id:1,method,params})],{encoding:'utf8',maxBuffer:4000000});assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout)}
for(const slug of ['software-factory','cms','kujo','kennel','commerce','email','kujo-pi','kujo-opencode','bb-kujo','kujo-cmd','paperclip','watchdog','ssg','videoops-quality-review']){const params={name:'get_catalog_item',arguments:{slug}};const actual=await request('tools/call',params);assert.equal(actual.result.isError,false);assert.deepEqual(actual.result.structuredContent,native('tools/call',params).result.structuredContent)}
const factory=(await request('tools/call',{name:'get_catalog_item',arguments:{slug:'software-factory'}})).result.structuredContent;
assert.equal(factory.version,'0.2.1');
assert.match(factory.install_command,/git clone --branch 0\.2\.1/);
assert.ok(!Object.values(catalog.installation.profile_commands).some(command=>String(command).includes('software-factory')));
for(const profile of Object.keys(catalog.installation.profile_commands)){const params={name:'get_installation',arguments:{profile}};const actual=await request('tools/call',params),other=native('tools/call',params);assert.equal(actual.result.isError,false);assert.deepEqual(actual.result.structuredContent.members,other.result.structuredContent.members);assert.equal(actual.result.structuredContent.command,other.result.structuredContent.command)}
const overview=await request('tools/call',{name:'get_kujo_overview',arguments:{}});assert.equal(overview.result.structuredContent.runtime_version,catalog.items.find(i=>i.slug==='kujo').version);assert.equal(overview.result.structuredContent.runtime_version,native('tools/call',{name:'get_kujo_overview',arguments:{}}).result.structuredContent.runtime_version);
const list=await request('tools/list',{});assert.equal(list.result.tools.length,9);assert.ok(list.result.tools.every(t=>t.annotations.readOnlyHint&&!t.annotations.destructiveHint));
for(const [name,args] of [['search_kujo_catalog',{query:'x'.repeat(513)}],['get_installation',{profile:'unknown'}],['get_catalog_item',{slug:'missing'}],['get_kujo_overview',{unexpected:true}]])assert.equal((await request('tools/call',{name,arguments:args})).result.isError,true);
for(const [name,args,code] of [
 ['get_catalog_item',{slug:'https://github.com/kujolang/agents-sdk'}],
 ['get_catalog_item',{slug:'agent-sdk'}],
 ['get_catalog_item',{slug:'agents-sdk-missing'},'catalog_item_not_found'],
 ['get_catalog_item',{},'missing_argument'],
 ['search_kujo_catalog',{query:'mcp',kind:'projects'},'invalid_arguments'],
 ['search_kujo_catalog',{query:'mcp',category:'missing-category'}],
 ['recommend_kujo_stack',{query:'agent'},'invalid_arguments'],
 ['recommend_kujo_stack',{task:'xylophonometric'}]
]){
 const params={name,arguments:args};
 const actual=(await request('tools/call',params)).result;
 assert.deepEqual(actual.structuredContent,native('tools/call',params).result.structuredContent);
 assert.equal(actual.structuredContent.code,code);
 if(!code&&name==='get_catalog_item')assert.equal(actual.structuredContent.slug,'agents-sdk');
 if(!code&&name!=='get_catalog_item')assert(actual.structuredContent.recovery);
}
const quickstart='get_kujo_quickstart';
const ids=['hello-world','rest-api','static-site','document-qa','agent-approval','deterministic-eval','webops-review'];
const indexDoc=(await request('tools/call',{name:quickstart,arguments:{}})).result.structuredContent;
assert.deepEqual(indexDoc.recipes.map(recipe=>recipe.id),ids);
const resources=(await request('resources/list',{})).result.resources;
const manifest=JSON.parse(await readFile('mcp.manifest.json','utf8'));
assert.deepEqual(list.result.tools.map(tool=>tool.name),manifest.tools.map(tool=>tool.name));
assert.deepEqual(resources.map(resource=>resource.uri),manifest.resources);
for(const args of [{},...ids.map(recipe=>({recipe})),{recipe:'agent-approval',kujo_version:'v1.12.0'},
 {recipe:'agent-approval',kujo_version:'1.9.0'},{recipe:'__proto__'},{recipe:'x'.repeat(65)},{recipe:1},{extra:true}]){
 const params={name:quickstart,arguments:args};
 const actual=(await request('tools/call',params)).result;
 assert.deepEqual(actual.structuredContent,native('tools/call',params).result.structuredContent);
 if(ids.includes(args.recipe)&&!args.kujo_version){
  const recipe=actual.structuredContent;
  assert.equal(recipe.catalog_revision,catalog.source.snapshot_sha256);
  assert.match(recipe.source_commit,/^[a-f0-9]{40}$/);
  assert(recipe.catalog_slugs.every(slug=>catalog.items.some(item=>item.slug===slug)));
  assert(recipe.sources.every(url=>url.startsWith('https://github.com/kujolang/')));
  assert(recipe.smoke.command&&recipe.smoke.expected);
  {
   const slug = recipe.catalog_slugs[1] ?? 'kujo';
   const item = (await request('tools/call',{name:'get_catalog_item',arguments:{slug}})).result.structuredContent;
   assert.equal(item.recipe_id,recipe.id);
   assert.equal(item.recipe_package_version,recipe.package_version);
   if (['rest-api','static-site','document-qa'].includes(recipe.id)) assert.equal(item.version,recipe.package_version);
   assert(recipe.sources[0].includes('/'+recipe.source_commit+'/'));
  }
  if (recipe.id === 'hello-world') {
   const cwd = await mkdtemp(join(tmpdir(),'kujo-first-'));
   try {
    await writeFile(join(cwd,recipe.fixture.path),recipe.fixture.content);
    const run = spawnSync(process.env.KUJO_BIN || 'kujo',recipe.smoke.command.split(' ').slice(1),{cwd,encoding:'utf8'});
    assert.equal(run.status,0,run.stderr);
    assert.equal(run.stdout.trim(),recipe.smoke.expected);
   } finally { await rm(cwd,{recursive:true}); }
  }
  const params={uri:recipe.resource_uri};
  const resource=(await request('resources/read',params)).result.contents[0];
  assert.deepEqual(JSON.parse(resource.text),recipe);
  assert.deepEqual(JSON.parse(native('resources/read',params).result.contents[0].text),recipe);
 }
 if(args.kujo_version)assert.equal(actual.structuredContent.version_check,args.kujo_version==='v1.12.0'?'tested':'unverified');
}
const modernPayload={jsonrpc:'2.0',id:3,method:'tools/call',params:{name:quickstart,arguments:{recipe:'agent-approval'},
 _meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientInfo':{name:'quickstart-check',version:'1'},'io.modelcontextprotocol/clientCapabilities':{}}}};
const modern=await worker.fetch(new Request('https://mcp.kujolang.ai/mcp',{method:'POST',headers:{
 'content-type':'application/json','mcp-protocol-version':'2026-07-28','mcp-method':'tools/call','mcp-name':quickstart},
 body:JSON.stringify(modernPayload)}));
assert.equal(modern.status,200);
assert.equal((await modern.json()).result.structuredContent.id,'agent-approval');
assert.equal((await worker.fetch(new Request('https://invalid.example/mcp'))).status,403);
assert.equal((await worker.fetch(new Request('https://mcp.kujolang.ai/mcp'))).status,405);
assert.equal((await worker.fetch(new Request('https://mcp.kujolang.ai/mcp',{method:'POST',body:'x'}))).status,415);
assert.equal((await worker.fetch(new Request('https://mcp.kujolang.ai/mcp',{method:'POST',headers:{'content-type':'application/json'},body:'x'.repeat(131073)}))).status,413);
assert.equal((await request('no-such-method',{})).error.code,-32601);

async function browse(args, parity = false) {
 const params = {name:'list_ecosystem', arguments:args};
 const result = (await request('tools/call',params)).result;
 if (parity) assert.deepEqual(result.structuredContent,native('tools/call',params).result.structuredContent);
 return result.structuredContent;
}
for (const category of overview.result.structuredContent.categories) {
 assert((await browse({category,limit:1},true)).returned > 0);
}
assert.equal((await browse({category:'Workflow',limit:1},true)).total,catalog.counts.workflows);
assert.equal((await browse({category:'workflow',kind:'project'},true)).total,0);
for (const limit of [1,100,200]) {
 const seen = [];
 let cursor = '';
 do {
  const page = await browse({limit,cursor},limit === 1 && seen.length < 2);
  assert.equal(page.total,catalog.items.length);
  assert.equal(page.has_more,!!page.next_cursor);
  seen.push(...page.items.map(i=>i.slug));
  assert(seen.length <= page.total && page.returned > 0);
  cursor = page.next_cursor;
 } while(cursor);
 assert.deepEqual(seen,catalog.items.map(i=>i.slug));
}
const token = (await browse({limit:1})).next_cursor;
for (const args of [{cursor:'old'+token},{cursor:token,kind:'skill'}]) {
 assert.match((await browse(args,true)).error,/Restart/);
}

for (const args of [{cursor:1},{cursor:'x'.repeat(257)},{cursor:token,limit:201},{cursor:token,extra:true}]) {
 assert((await browse(args,true)).error);
}
const filtered = await browse({limit:2,category:'Workflow'});
const nextPage = await browse({limit:3,category:'Workflow',cursor:filtered.next_cursor},true);
assert.deepEqual(nextPage.items.map(i=>i.slug),catalog.items.filter(i=>i.kind==='workflow').slice(2,5).map(i=>i.slug));
assert.deepEqual(await browse({limit:3,category:'Workflow',cursor:filtered.next_cursor}),nextPage);
console.log('Worker contracts passed including filtered pagination, replay and recipe versions');
