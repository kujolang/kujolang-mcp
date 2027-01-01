// Online release check. Run only the reviewed, pinned demos in disposable directories.
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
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
  assert.deepEqual(card.setup_commands.slice(0,3),[
    'git clone --depth 1 --branch v'+card.package_version+' '+url,'cd '+project,'git rev-parse HEAD'
  ]);
  execFileSync('git',['-c','advice.detachedHead=false','clone','--quiet','--depth','1','--branch','v'+card.package_version,url,cwd],{timeout:90000,env});
  const run = (bin,...args) => execFileSync(bin,args,{cwd,env,encoding:'utf8',timeout:90000}).trim();
  assert.equal(run('git','rev-parse','HEAD'),pin);
  return {cwd,run,card};
}
try {
  const api = await checkout('rest-api','crud-api','b63f081524b1c52ba58c5f7949ab2862a7845a83');
  assert.equal(api.card.serve_command,'KUJO_CRUD_API_HOST=127.0.0.1 kujo run main.kujo');
  const server = spawn(kujo,['run','main.kujo'],{cwd:api.cwd,env,stdio:['ignore','pipe','inherit']});
  const closed = new Promise(resolve => server.once('close',resolve));
  try {
    await once(server,'spawn');
    const lines = createInterface({input:server.stdout});
    const deadline = setTimeout(()=>lines.close(),10000);
    let ready = false;
    try {
      for await (const line of lines) {
        if (line.startsWith('Server listening on http://127.0.0.1:4100')) {
          ready = true;
          break;
        }
      }
    } finally { clearTimeout(deadline); lines.close(); }
    assert(ready && server.exitCode === null,'Local demo exited or failed to announce loopback readiness');
    assert.equal(api.card.smoke.command,'curl -fsS http://127.0.0.1:4100/health');
    assert.deepEqual(JSON.parse(api.run('curl','-fsS','http://127.0.0.1:4100/health')),
      {database:'connected',items:5,status:'ok'});
  } finally {
    if (server.exitCode === null) server.kill();
    const deadline = setTimeout(()=>server.kill('SIGKILL'),5000);
    try { await closed; } finally { clearTimeout(deadline); }
  }

  const site = await checkout('static-site','ssg','6e7d9d5008aebc54e1b97a3837b5344271d0d88c');
  assert.equal(site.card.setup_commands[3],'npm ci --ignore-scripts --no-audit --no-fund');
  site.run('npm','ci','--ignore-scripts','--no-audit','--no-fund');
  const build = ['run','./build.kujo','--','--site-url','https://example.com'];
  assert.equal(site.card.smoke.command,'kujo '+build.join(' '));
  assert.match(site.run(kujo,...build),/Build complete.*Posts generated: 4.*Pages generated: 3/s);
  assert.match(await readFile(join(site.cwd,'output/index.html'),'utf8'),/<html/i);

  const qa = await checkout('document-qa','rag','667af5bfa6a57a3c6e0788d1603f43e652a54864');
  const rag = (...args)=>JSON.parse(qa.run(kujo,'run','main.kujo','--interpreter',...args));
  const prefix = 'KUJO_RAG_EMBEDDING_PROVIDER=hash kujo run main.kujo --interpreter ';
  assert.equal(qa.card.setup_commands[3],prefix+'ingest --path ./examples/kujo_docs --recursive true');
  const ingested = rag('ingest','--path','./examples/kujo_docs','--recursive','true');
  assert.equal(ingested.summary.provider,'hash');
  assert.equal(ingested.summary.documents,4);
  assert.deepEqual(ingested.errors,[]);
  const question = 'How does Kujo handle module imports?';
  assert.equal(qa.card.smoke.command,prefix+'query --question "'+question+'"');
  const {count,citations:[first]} = rag('query','--question',question);
  assert.equal(count,4);
  assert.deepEqual([first.path,first.line_start,first.line_end],['./examples/kujo_docs/LANGUAGE_SPEC.md',1,6]);
  console.log('Pinned API, static site and local retrieval demos passed');
} finally { await rm(root,{recursive:true,force:true}); }
