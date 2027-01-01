import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import worker from '../dist/worker.js';

const suite = JSON.parse(await readFile(new URL('./fixtures/search-relevance.json', import.meta.url), 'utf8'));
const tools = {
  search: {name:'search_kujo_catalog', input:'query', output:'results'},
  recommend: {name:'recommend_kujo_stack', input:'task', output:'recommendations'},
  webops: {name:'list_webops_capabilities', input:'query', output:'capabilities'}
};
const requests = suite.cases.map((fixture, id) => {
  const tool = tools[fixture.tool];
  const args = {limit:3, ...fixture.args};
  if (fixture.input !== undefined) args[tool.input] = fixture.input;
  return {jsonrpc:'2.0', id, method:'tools/call', params:{name:tool.name, arguments:args}};
});
const scratch = await mkdtemp(join(tmpdir(), 'mcp-search-relevance-'));
try {
  const requestPath = join(scratch, 'requests.json');
  await writeFile(requestPath, JSON.stringify(requests));
  const nativeRun = spawnSync(process.env.KUJO_BIN || 'kujo',
    ['run', 'tests/search_relevance_probe.kujo', '--interpreter', '--', requestPath],
    {encoding:'utf8', timeout:30000, maxBuffer:2*1024*1024});
  assert.equal(nativeRun.status, 0, nativeRun.error?.message || nativeRun.stderr);
  const native = JSON.parse(nativeRun.stdout);
  const passed = {search:0,recommend:0,webops:0};
  for (const [id, fixture] of suite.cases.entries()) {
    const reply = await worker.fetch(new Request('https://mcp.kujolang.ai/mcp', {
      method:'POST',
      headers:{'content-type':'application/json', 'x-kujo-telemetry':'off'},
      body:JSON.stringify(requests[id])
    }));
    assert.equal(reply.status, 200, fixture.id);
    const actual = (await reply.json()).result;
    assert.equal(actual.isError, false, fixture.id);
    const data = actual.structuredContent;
    assert.deepEqual(data, native[id].result.structuredContent, fixture.id + ' runtime parity');
    const results = data[tools[fixture.tool].output];
    const slugs = results.map(result => result.item.slug);
    const detail = fixture.id + ' returned ' + slugs.join(', ');
    assert(slugs.length <= 3, detail);
    if (fixture.tool === 'webops') {
      assert.equal(data.mode, fixture.browse ? 'browse' : 'search', detail);
      assert.equal(data.returned, slugs.length, detail);
      assert(slugs.every(slug => slug.startsWith('webops-')), detail);
      if (fixture.browse) assert.equal(slugs.length, 3, detail);
      assert(results.every(result => fixture.browse ?
        result.matched_terms.length === 0 : result.matched_terms.some(term => term !== 'webops')), detail);
    }
    if (fixture.recipe) {
      assert.equal(data.recipe_id,fixture.recipe,detail);
      assert(data.recipe_package_version);
    }
    if (fixture.unreviewed) {
      assert.notEqual(data.status,'reviewed',detail);
      assert.equal(data.recipe_id,undefined);
      assert(data.question);
    }
    if (fixture.args?.limit) assert(slugs.length <= fixture.args.limit);
    if (fixture.tool === 'recommend' && fixture.empty) assert.equal(data.status,'no_reviewed_match');
    if (fixture.id === 'rest') {
      assert.equal(results[1].role,'optional_agent_skill');
      assert(results[0].profiles.includes('showcases'));
    }
    if (fixture.first) assert.equal(slugs[0],fixture.first,detail);
    if (fixture.top) assert(fixture.top.some(slug => slugs.includes(slug)),detail);
    if (fixture.empty) assert.deepEqual(slugs,[],detail);
    if (fixture.recovery) assert.equal(data.recovery?.tool,fixture.recovery,detail);
    passed[fixture.tool]++;
  }
  console.log(JSON.stringify({fixtureVersion:suite.version, passed, total:suite.cases.length, nativeWorkerParity:true}));
} finally {
  await rm(scratch, {recursive:true, force:true});
}
