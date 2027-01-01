// Offline product review. Print observations, without grading or sending telemetry.
import assert from 'node:assert/strict';
import worker from '../dist/worker.js';

async function call(name, args = {}) {
  const response = await worker.fetch(new Request('https://mcp.kujolang.ai/mcp', {
    method: 'POST',
    headers: {'content-type': 'application/json', 'x-kujo-telemetry': 'off'},
    body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name, arguments: args}})
  }));
  assert.equal(response.status, 200);
  const {result, error} = await response.json();
  assert(!error && result?.isError === false, JSON.stringify(error ?? result?.content));
  return result.structuredContent;
}

const overview = await call('get_kujo_overview');
console.log(overview.catalog_revision, overview.counts);
console.log('Recipes:', (await call('get_kujo_quickstart')).recipes.map(r => r.id));
const page = await call('list_ecosystem', {limit: 200});
console.log('Unfiltered list:', page.returned, Object.keys(page));
for (const category of [...overview.categories, 'Factories']) {
  const {returned} = await call('list_ecosystem', {category, limit: 200});
  console.log(category, returned);
}
console.log('Workflow kind:', (await call('list_ecosystem', {kind: 'workflow'})).returned);
for (const task of [
  'hello world', 'write my first Kujo program', 'install Kujo on Windows',
  'kujo command not found', 'read a CSV file', 'build a REST API',
  'send an email', 'chat with my PDFs', 'build a static site from Markdown',
  'add a human approval step to my agent', 'check my website for accessibility',
  'build a native Android game'
]) {
  const {results} = await call('search_kujo_catalog', {query: task, limit: 3});
  const {recommendations} = await call('recommend_kujo_stack', {task, limit: 3});
  const slugs = rows => rows.map(r => r.item.slug).join(', ') || 'empty';
  console.log(task, '|', slugs(results), '|', slugs(recommendations) === slugs(results) ? 'same' : slugs(recommendations));
}
