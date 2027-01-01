// Online release check. Run only the reviewed, pinned demos in disposable directories.
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import worker from '../dist/worker.js';

const root = await mkdtemp(join(tmpdir(),'kujo-recipes-'));
const kujo = process.env.KUJO_BIN || 'kujo';
const env = {PATH:process.env.PATH, HOME:root, KUJO_RAG_EMBEDDING_PROVIDER:'hash', KUJO_CRUD_API_HOST:'127.0.0.1'};
async function checkout(recipe, project, pin) {
  const reply = await worker.fetch(new Request('https://mcp.kujolang.ai/mcp',{
    method:'POST',headers:{'content-type':'application/json','x-kujo-telemetry':'off'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'get_kujo_quickstart',arguments:{recipe}}})
  }));
  const card = (await reply.json()).result.structuredContent;
  assert.equal(card.source_commit,pin);
  const cwd = join(root,project);
  const url = 'https://github.com/kujolang/'+project+'.git';
  execFileSync('git',['clone','--quiet','--depth','1','--branch','v'+card.package_version,url,cwd],{timeout:90000,env});
  const run = (bin,...args) => execFileSync(bin,args,{cwd,env,encoding:'utf8',timeout:90000}).trim();
  assert.equal(run('git','rev-parse','HEAD'),pin);
  return {cwd,run,card};
}
try {
  const api = await checkout('rest-api','crud-api','b63f081524b1c52ba58c5f7949ab2862a7845a83');
  const server = spawn(kujo,['run','main.kujo'],{cwd:api.cwd,env,stdio:['ignore','pipe','inherit']});
  try {
    let log = '';
    server.stdout.on('data',chunk=>{log+=chunk;});
    for(let i=0;i<100 && server.exitCode===null && !log.includes('Server listening');i++) await delay(100);
    assert.match(log,/Server listening on http:\/\/127.0.0.1:4100/);
    assert.equal(api.card.smoke.command,'curl -fsS http://127.0.0.1:4100/health');
    assert.deepEqual(JSON.parse(api.run('curl','-fsS','http://127.0.0.1:4100/health')),
      {database:'connected',items:5,status:'ok'});
  } finally { server.kill(); }

  const site = await checkout('static-site','ssg','6e7d9d5008aebc54e1b97a3837b5344271d0d88c');
  site.run('npm','ci','--ignore-scripts','--no-audit','--no-fund');
  const build = ['run','./build.kujo','--','--site-url','https://example.com'];
  assert.equal(site.card.smoke.command,'kujo '+build.join(' '));
  assert.match(site.run(kujo,...build),/Build complete.*Posts generated: 4.*Pages generated: 3/s);
  assert.match(await readFile(join(site.cwd,'output/index.html'),'utf8'),/<html/i);

  const qa = await checkout('document-qa','rag','667af5bfa6a57a3c6e0788d1603f43e652a54864');
  const rag = (...args)=>JSON.parse(qa.run(kujo,'run','main.kujo','--interpreter',...args));
  const ingested = rag('ingest','--path','./examples/kujo_docs','--recursive','true');
  assert.equal(ingested.summary.provider,'hash');
  assert.equal(ingested.summary.documents,4);
  assert.deepEqual(ingested.errors,[]);
  const question = 'How does Kujo handle module imports?';
  assert(qa.card.smoke.command.endsWith('--question "'+question+'"'));
  const {count,citations:[first]} = rag('query','--question',question);
  assert.equal(count,4);
  assert.deepEqual([first.path,first.line_start,first.line_end],['./examples/kujo_docs/LANGUAGE_SPEC.md',1,6]);
  console.log('Pinned API, static site and local retrieval demos passed');
} finally { await rm(root,{recursive:true,force:true}); }
