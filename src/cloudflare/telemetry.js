// Product-specific adapter, embedded by the Kujo generator. Never log inputs.
const analyticsTools = new Set(DATA.registry.tools.map(t => t.name));
const analyticsErrorReasons = new Set(['missing_argument','invalid_arguments','catalog_item_not_found','quickstart_not_found']);
const analyticsNewDimensions = new Set(['tool_error_reason','transport_rejection','discovery']);
const analyticsSlugs = new Set(DATA.items.map(i => i.slug));
const analyticsProfiles = new Set(Object.keys(DATA.registry.installations));
const analyticsSearchTools = new Set(['search_kujo_catalog','search_kujo_docs','recommend_kujo_stack','list_webops_capabilities']);
const analyticsTopics = [
  ['installation', /\b(install|installation|setup|package|kennel)\b/i],
  ['agents', /\b(agent|agents|approval|approvals|orchestration)\b/i],
  ['deployment', /\b(deploy|deployment|hosting|cloudflare|server)\b/i],
  ['testing', /\b(test|tests|testing|eval|quality|debug|debugging)\b/i],
  ['webops', /\b(webops|seo|accessibility|website|content)\b/i],
  ['retrieval', /\b(rag|retrieval|embeddings|knowledge)\b/i],
  ['mcp', /\bmcp\b/i]
];
// Each label is a fixed category or a reviewed identifier from the deployed bundle.
const analyticsFeatures = new Set([
  'server_version','quickstart','recipe_version','docs_status','docs_topic',
  'stack_status','stack_project','stack_recipe','catalog_page','catalog_kind',
  'catalog_category','catalog_recipe','webops_mode','recovery','resource','prompt'
]);
const analyticsRecipes = new Set(DATA.registry.quickstarts.index.recipes.map(r=>r.id));
const analyticsDocs = new Set(DATA.documentation.entries.map(entry=>entry.id));
const analyticsResources = new Set(DATA.registry.resources.map(r=>r.uri));
const analyticsPrompts = new Set(DATA.registry.prompts.map(p=>p.name));
const analyticsCategories = new Map(DATA.registry.overview.categories.map(c=>[c.toLowerCase(),c]));
analyticsCategories.set('workflow','Workflow');

function analyticsFeatureRows(rows,tool,data,args,isError) {
  rows.push(['server_version',DATA.server_version]);
  if (analyticsTools.has(data?.recovery?.tool)) rows.push(['recovery',tool+'/'+data.recovery.tool]);
  if (isError) return;
  switch(tool) {
    case 'get_kujo_quickstart':
      if (analyticsRecipes.has(data.id)) {
        rows.push(['quickstart',data.id],['recipe_version',
          ['tested','unverified'].includes(data.version_check)?data.version_check:'not_supplied']);
      } else if (Array.isArray(data.recipes)) rows.push(['quickstart','index']);
      break;
    case 'search_kujo_docs':
      if (['matched','unverified_version','no_reviewed_match'].includes(data.status)) {
        rows.push(['docs_status',data.status]);
      }
      for (const entry of data.results) if (analyticsDocs.has(entry.id)) rows.push(['docs_topic',entry.id]);
      break;
    case 'recommend_kujo_stack': {
      if (['reviewed','candidates','no_reviewed_match'].includes(data.status)) rows.push(['stack_status',data.status]);
      const primary=data.recommendations.find(row=>row.role==='primary')?.item.slug;
      if (analyticsSlugs.has(primary)) rows.push(['stack_project',primary]);
      if (analyticsRecipes.has(data.recipe_id)) rows.push(['stack_recipe',data.recipe_id]);
      break;
    }
    case 'get_catalog_item':
      if (analyticsRecipes.has(data.recipe_id)) rows.push(['catalog_recipe',data.recipe_id]);
      break;
    case 'list_ecosystem': {
      const page=typeof args?.cursor==='string' && trimText(args.cursor)?'continuation':'first';
      rows.push(['catalog_page',page+'/'+(data.has_more?'more':'end')]);
      rows.push(['catalog_kind',DATA.registry.overview.kinds.includes(data.filters.kind)?data.filters.kind:'all']);
      const category=data.filters.category;
      rows.push(['catalog_category',category?analyticsCategories.get(category.toLowerCase())||'other':'all']);
      break;
    }
    case 'list_webops_capabilities':
      rows.push(['webops_mode',data.mode==='browse'?'browse':'search']);
  }
}

function analyticsRows(p, result, elapsed) {
  if (!object(p) || !result) return [];
  if (['tools/list','server/discover','resources/list','prompts/list'].includes(p.method)) {
    return [['discovery', p.method + '/' + (result.error ? 'error' : 'success')]];
  }
  if (p.method==='resources/read' || p.method==='prompts/get') {
    const resource=p.method==='resources/read';
    const raw=resource?p.params?.uri:p.params?.name;
    const key=typeof raw==='string'?trimText(raw):'';
    const known=(resource?analyticsResources:analyticsPrompts).has(key);
    return [[resource?'resource':'prompt',(known?key:'unknown')+'/'+(result.error?'error':'success')]];
  }
  if (!['initialize','tools/call'].includes(p.method)) return [];
  const candidate = typeof p.params?.name === 'string' ? trimText(p.params.name) : '';
  const tool = analyticsTools.has(candidate) ? candidate : 'unknown';
  const data = result.result?.structuredContent;
  const isError = Boolean(result.error || result.result?.isError);
  const skippedDocs = tool === 'search_kujo_docs' && data?.status === 'unverified_version';
  const n = skippedDocs ? null : Array.isArray(data?.recommendations) ? data.recommendations.length : Number.isInteger(data?.returned) ? data.returned : null;
  const outcome = result.error ? 'protocol_error' : isError ? 'tool_error' : n === 0 ? 'empty' : 'success';
  const rows = [['calls',p.method === 'initialize' ? 'initialize' : 'tool'], ['outcome',outcome],
    ['latency', elapsed < 10 ? 'under_10ms' : elapsed < 50 ? '10_49ms' : elapsed < 200 ? '50_199ms' : '200ms_plus'],
    ['revision', DATA.source.snapshot_sha256]];
  if (p.method === 'initialize') return rows;
  rows.push(['tool',tool]);
  analyticsFeatureRows(rows,tool,data,p.params?.arguments,isError);
  if (isError) {
    const rpcReasons = {'-32601':'unknown_tool','-32603':'server_fault'};
    const reason = result.error ? rpcReasons[result.error.code] || 'invalid_rpc' :
      analyticsErrorReasons.has(data?.code) ? data.code : 'invalid_arguments';
    rows.push(['tool_error_reason',tool + '/' + reason]);
  }
  if (!skippedDocs && analyticsSearchTools.has(tool) && data?.mode !== 'browse') {
    // Classification is local and transient; only a fixed category survives.
    const raw = p.params?.arguments?.query ?? p.params?.arguments?.task ?? '';
    const text = typeof raw === 'string' ? raw.slice(0,1000) : '';
    rows.push(['topic',analyticsTopics.find(([,regex])=>regex.test(text))?.[0] || 'unclassified']);
    if (!isError) rows.push(['search_outcome',n === 0 ? 'empty' : 'nonempty']);
  }
  if (!isError) {
    if (n !== null) rows.push(['results',n === 0 ? 'zero' : n <= 5 ? '1_5' : n <= 20 ? '6_20' : '21_plus']);
    if (tool === 'get_catalog_item' && analyticsSlugs.has(data?.slug)) rows.push(['item',data.slug]);
    if (tool === 'get_installation') {
      const value = typeof p.params?.arguments?.profile === 'string' ? trimText(p.params.arguments.profile).toLowerCase() || 'default' : 'default';
      if (analyticsProfiles.has(value)) rows.push(['profile',value]);
    }

  } else if (tool === 'get_catalog_item') rows.push(['item','unknown']);
  return rows;
}
// Conservative aliases, not fingerprints. Only fixed labels leave this function.
const analyticsClientNames = new Map([
 ['codex','codex'],['openai codex','codex'],['codex-cli','codex'],['codex_cli_rs','codex'],['codex-mcp-client','codex'],
 ['claude code','claude_code'],['claude-code','claude_code'],['claude-code-cli','claude_code'],['claude-cli','claude_code'],
 ['claude duet','claude_duet'],['claude-duet','claude_duet'],
 ['grok bot','grok_bot'],['grok-bot','grok_bot'],['grokbot','grok_bot'],
 ['muse','muse'],['pi','pi'],['pi-coding-agent','pi'],['commandcode','commandcode'],['command-code','commandcode']
]);
function analyticsClient(request,p) {
 const name=p.method==='initialize'?p.params?.clientInfo?.name:null;
 if(typeof name==='string'&&name.trim()&&name.length<=128)
  return [analyticsClientNames.get(name.trim().toLowerCase())||'other','client_info'];
 // Generic SDK/browser headers and ambiguous substrings do not identify an app.
 const ua=request.headers.get('user-agent')||'';
 if(ua.length<=256){const match=/^([a-z][a-z0-9 _-]*?)(?:\/[0-9][a-z0-9.+_-]*(?: \([^()\r\n]*\))?)?$/i.exec(ua.trim());
  const known=match&&analyticsClientNames.get(match[1].toLowerCase());if(known)return [known,'user_agent'];}
 return ['unknown','none'];
}
function analyticsRecord(request, env, ctx, p, result, elapsed, transportRejection) {
  if (!env?.ANALYTICS_DB || !ctx?.waitUntil || request.headers.get('dnt') === '1' ||
      request.headers.get('sec-gpc') === '1' || request.headers.get('x-kujo-telemetry')?.trim().toLowerCase() === 'off') return;
  try {
    const rows = transportRejection ? [['transport_rejection',transportRejection]] : analyticsRows(p,result,elapsed);
    if (!rows.length) return;
    const day = new Date().toISOString().slice(0,10);
    const features = rows.filter(([dimension]) => analyticsFeatures.has(dimension));
    const writes = rows.filter(([dimension]) => !analyticsFeatures.has(dimension)).map(([dimension,value]) => env.ANALYTICS_DB.prepare(
      analyticsNewDimensions.has(dimension) ?
        "INSERT INTO daily_metrics(day,dimension,value,count) SELECT ?,?,?,1 WHERE EXISTS (SELECT 1 FROM analytics_state WHERE key='error_reasons_since') ON CONFLICT(day,dimension,value) DO UPDATE SET count=count+1" :
        'INSERT INTO daily_metrics(day,dimension,value,count) VALUES(?,?,?,1) ON CONFLICT(day,dimension,value) DO UPDATE SET count=count+1'
    ).bind(day,dimension,value));
    // One coverage check per group. Bound each statement to 65 parameters.
    for (let i=0; i<features.length; i+=32) {
      const group = features.slice(i,i+32);
      writes.push(env.ANALYTICS_DB.prepare(
        'INSERT INTO daily_metrics(day,dimension,value,count) SELECT ?,column1,column2,1 FROM (VALUES ' +
        group.map(()=>'(?,?)').join(',') +
        ") WHERE EXISTS (SELECT 1 FROM analytics_state WHERE key='features_since') ON CONFLICT(day,dimension,value) DO UPDATE SET count=count+1"
      ).bind(day,...group.flat()));
    }
    if (transportRejection || !['initialize','tools/call'].includes(p.method)) {
      ctx.waitUntil(Promise.resolve(env.ANALYTICS_DB.batch(writes)).catch(()=>{}));
      return;
    }
    if (p.method === 'tools/call') {
      const pick = dimension => rows.find(([d])=>d===dimension)?.[1];
      const detail = [day,pick('tool'),pick('topic') || 'not_applicable',pick('outcome'),pick('latency'),DATA.source.snapshot_sha256,pick('item')||'',pick('profile')||'',pick('results')||'not_applicable'];
      writes.push(env.ANALYTICS_DB.prepare('INSERT INTO daily_details(day,tool,topic,outcome,latency,revision,item,profile,results,count) VALUES(?,?,?,?,?,?,?,?,?,1) ON CONFLICT(day,tool,topic,outcome,latency,revision,item,profile,results) DO UPDATE SET count=count+1').bind(...detail));
    }
    const [client,source]=analyticsClient(request,p);
    const values=new Map(rows);
    writes.push(env.ANALYTICS_DB.prepare('INSERT INTO daily_clients(day,client,method,tool,outcome,source,topic,revision,count) VALUES(?,?,?,?,?,?,?,?,1) ON CONFLICT(day,client,method,tool,outcome,source,topic,revision) DO UPDATE SET count=count+1').bind(day,client,p.method,p.method==='initialize'?'not_applicable':values.get('tool'),values.get('outcome'),source,values.get('topic')||'not_applicable',DATA.source.snapshot_sha256));
    ctx.waitUntil(Promise.resolve(env.ANALYTICS_DB.batch(writes)).catch(()=>{}));
  } catch { /* Analytics must never change an MCP response. */ }
}
// Fixed issuer: no URL or signing key is ever selected from caller input.
const analyticsIssuer = 'https://dark-lab-27db.cloudflareaccess.com';
const analyticsKeys = KujoAccessJose.createRemoteJWKSet(new URL(analyticsIssuer+'/cdn-cgi/access/certs'),
  {timeoutDuration:5000,cooldownDuration:30000,cacheMaxAge:300000});
async function analyticsAuthorized(request, env) {
  if (!/^[a-f0-9]{64}$/.test(env?.ANALYTICS_ACCESS_AUD || '') || !env?.ANALYTICS_OWNER_EMAIL) return false;
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token || token.length > 16384) return false;
  try {
    const {payload} = await KujoAccessJose.jwtVerify(token,analyticsKeys,{
      issuer:analyticsIssuer,audience:env.ANALYTICS_ACCESS_AUD,algorithms:['RS256'],
      requiredClaims:['exp','iat','sub','email'],maxTokenAge:'30 minutes',clockTolerance:5
    });
    return payload.type === 'app' && payload.email === env.ANALYTICS_OWNER_EMAIL;
  } catch { return false; }
}
const analyticsHtml = __ANALYTICS_HTML__;
const analyticsJs = __ANALYTICS_JS__;
const analyticsNotice = __ANALYTICS_NOTICE__;
function analyticsResponse(body, type, status=200) {
  return new Response(body,{status,headers:{'content-type':type,'cache-control':'no-store',
    'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; font-src data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    'x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY',
    'x-robots-tag':'noindex, nofollow'}});
}
async function analyticsRoute(request, env, ctx) {
  const path = new URL(request.url).pathname;
  if (!['/analytics','/analytics/app.js','/analytics/data','/analytics/health','/analytics/export','/telemetry'].includes(path)) return null;
  if (request.method !== 'GET') return analyticsResponse('Method not allowed','text/plain',405);
  if (request.headers.has('origin') && request.headers.get('origin') !== 'https://mcp.kujolang.ai') return analyticsResponse('Forbidden','text/plain',403);
  if (path === '/telemetry') return analyticsResponse(analyticsNotice,'text/plain; charset=utf-8');
  if (!await analyticsAuthorized(request,env)) return analyticsResponse('{"error":"Unauthorized"}','application/json',401);
  if (path === '/analytics') return analyticsResponse(analyticsHtml,'text/html; charset=utf-8');
  if (path === '/analytics/app.js') return analyticsResponse(analyticsJs,'text/javascript; charset=utf-8');
  if (!env?.ANALYTICS_DB) return analyticsResponse('{"error":"Analytics unavailable"}','application/json',503);
  try {
    if (path === '/analytics/health') return analyticsResponse(JSON.stringify(await analyticsHealth(env)),'application/json');
    const query=analyticsQuery(new URL(request.url).searchParams);
    if (path === '/analytics/export') return analyticsExport(env,query,new URL(request.url).searchParams.get('format')||'json');
    return analyticsResponse(JSON.stringify(await analyticsPage(env,query)),'application/json');
  } catch(error) { return analyticsResponse(JSON.stringify({error:error instanceof RangeError?'Invalid analytics query':'Analytics unavailable'}),'application/json',error instanceof RangeError?400:503); }
}
