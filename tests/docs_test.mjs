import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import worker from '../dist/worker.js';

const kujo = process.env.KUJO_BIN || 'kujo';
const cases = [
  [{query:'Read a CSV file',kujo_version:'v1.12.0'},'csv'],
  [{query:'read_file'},'files'],
  [{query:'define functions'},'syntax'],
  [{query:'package management'},'packages'],
  [{query:'kujo command not found'},'path'],
  [{query:'no such file'},'missing-file'],
  [{query:'native Android game'},'no_reviewed_match'],
  [{query:'CSV',kujo_version:'1.11.0'},'unverified_version'],
  [{query:'CSV',kujo_version:'1.13.0'},'unverified_version'],
  [{},'error'],[{query:' '},'error'],[{query:1},'error'],[{query:'x'.repeat(513)},'error'],
  [{query:'csv',kujo_version:1},'error'],[{query:'csv',url:'unsupported'},'error']
];
const requests = cases.map(([args],id)=>({jsonrpc:'2.0',id,method:'tools/call',
  params:{name:'search_kujo_docs',arguments:args}}));
const cwd = await mkdtemp(join(tmpdir(),'kujo-docs-'));
try {
  const path = join(cwd,'requests.json');
  await writeFile(path,JSON.stringify(requests));
  const native = JSON.parse(execFileSync(kujo,['run','tests/search_relevance_probe.kujo','--interpreter','--',path]));
  for(const [id,body] of requests.entries()) {
    const reply = await worker.fetch(new Request('https://mcp.kujolang.ai/mcp',{
      method:'POST',headers:{'content-type':'application/json','x-kujo-telemetry':'off'},body:JSON.stringify(body)
    }));
    const result = (await reply.json()).result;
    const data = result.structuredContent;
    assert.deepEqual(data,native[id].result.structuredContent);
    const expected = cases[id][1];
    assert.equal(result.isError,expected==='error');
    if(result.isError) continue;
    assert.equal(data.kujo_version,'1.12.0');
    if(data.status!=='matched') {
      assert.equal(data.status,expected);
      assert.deepEqual(data.results,[]);
      continue;
    }
    const entry = data.results[0];
    assert.equal(entry.id,expected);
    assert.match(entry.source,/^https:\/\/github.com\/kujolang\/kujo\/blob\/[0-9a-f]{40}\/.*#L\d+/);
    if(entry.language==='kujo') {
      if(entry.fixture) await writeFile(join(cwd,entry.fixture.path),entry.fixture.content);
      await writeFile(join(cwd,'example.kujo'),entry.snippet);
      assert.equal(execFileSync(kujo,['run','example.kujo','--interpreter'],{cwd,encoding:'utf8'}).trim(),entry.expected);
    } else {
      assert.equal(entry.snippet,entry.id==='path'?'kujo --version':'kennel --version');
      if(entry.id==='packages' && !process.env.KENNEL_BIN) continue;
      const bin = entry.id==='path' ? kujo : process.env.KENNEL_BIN;
      assert.equal(execFileSync(bin,['--version'],{cwd,encoding:'utf8'}).trim(),entry.expected);
    }
  }
  console.log('Documentation parity and examples passed:',cases.length);
} finally { await rm(cwd,{recursive:true,force:true}); }
