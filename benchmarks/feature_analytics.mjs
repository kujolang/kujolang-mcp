// Count SQL work independently of machine speed or network latency.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const worker=(await import(pathToFileURL(process.argv[2] || 'dist/worker.js'))).default;
const db=new DatabaseSync(':memory:');
for(const file of readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort()) {
  db.exec(readFileSync('migrations/'+file,'utf8'));
}
let statements=0,batches=0;
const env={ANALYTICS_DB:{
  prepare(sql) {
    return {bind(...args){return ()=>db.prepare(sql).run(...args);}};
  },
  batch(ops) {
    db.exec('BEGIN');
    for(const op of ops)op();
    db.exec('COMMIT');
    batches++;
    statements+=ops.length;
  }
}};
const hash=createHash('sha256');
const calls=[
  ['list_ecosystem',{limit:1}],
  ['recommend_kujo_stack',{task:'build a REST API'}],
  ['get_kujo_quickstart',{recipe:'rest-api'}],
  ['search_kujo_docs',{query:'csv file functions package command not found missing file'}],
  ['search_kujo_docs',{query:'CSV',kujo_version:'1.11.0'}]
];
for(const [name,args] of calls) {
  const before=statements,pending=[];
  const request=new Request('https://mcp.kujolang.ai/mcp',{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})
  });
  const response=await worker.fetch(request,env,{waitUntil(p){pending.push(p);}});
  await Promise.all(pending);
  const text=await response.text();
  assert(response.ok && JSON.parse(text).result?.structuredContent && !JSON.parse(text).result.isError);
  hash.update(text);
  console.log(name,statements-before);
}
assert.equal(batches,calls.length);
console.log({statements,batches,digest:hash.digest('hex')},
  db.prepare("SELECT value,count FROM daily_metrics WHERE dimension='search_outcome'").all());
db.close();
