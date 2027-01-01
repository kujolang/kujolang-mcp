// Product-specific recovery for the bundled public catalog.
function quickstartTool(a) {
  const extra = Object.keys(a).sort().find(key => !['recipe', 'kujo_version'].includes(key));
  if (extra !== undefined) return bad('unknown argument: ' + extra);
  const recipe = stringArg(a, 'recipe', '', 64);
  const version = stringArg(a, 'kujo_version', '', 32);
  if (recipe.error) return bad(recipe.error);
  if (version.error) return bad(version.error);
  const docs = DATA.registry.quickstarts;
  if (!recipe.value) return good(docs.index);
  if (!own(docs.recipes, recipe.value)) {
    const message = 'Unknown quickstart recipe. Call get_kujo_quickstart with {} to list published recipe IDs.';
    return {...bad(message),structuredContent:{error:message,code:'quickstart_not_found',
      recovery:{tool:'get_kujo_quickstart',arguments:{}}}};
  }
  const data = docs.recipes[recipe.value];
  if (!version.value) return good(data);
  const tested = [data.tested_kujo_version, 'v' + data.tested_kujo_version].includes(version.value);
  return good({...data,version_check:tested ? 'tested' : 'unverified'});
}

function catalogPage(a) {
  const {cursor, ...filters} = a;
  const checked = baseTool('list_ecosystem', filters);
  if (checked.isError) return checked;
  const token = stringArg(a, 'cursor', '', 256);
  if (token.error) return bad(token.error);
  const {kind, category} = checked.structuredContent.filters;
  const rows = DATA.items.filter(item => matches(item, kind, category));
  const prefix = [DATA.source.snapshot_sha256, kind, category, ''].join(':');
  const start = token.value ? rows.findIndex((_, i) => token.value === prefix + (i + 1)) : 0;
  if (start < 0) return bad('Invalid or stale cursor. Restart without cursor.');
  const items = rows.slice(start, start + (a.limit ?? 100)).map(publicItem);
  const end = start + items.length;
  return good({items, returned: items.length, total: rows.length, filters: {kind, category},
    has_more: end < rows.length, next_cursor: end < rows.length ? prefix + (end + 1) : ''});
}

const tool = (name, a) => {
  const result = dispatchTool(name, a);
  if (name !== 'get_catalog_item' || result.isError) return result;
  const item = result.structuredContent;
  const recipe = Object.values(DATA.registry.quickstarts.recipes).find(r =>
    item.slug === 'kujo' ? r.catalog_slugs.length === 1 : r.catalog_slugs.includes(item.slug));
  return recipe ? good({...item,recipe_id:recipe.id,recipe_package_version:recipe.package_version}) : result;
};

function searchDocs(a) {
  const extra = Object.keys(a).sort().find(k => !['query','kujo_version'].includes(k));
  if (extra !== undefined) return bad('unknown argument: ' + extra);
  const query = stringArg(a,'query','',512);
  const version = stringArg(a,'kujo_version','',32);
  if (query.error || !query.value) return bad(query.error || 'query is required and must be a non-empty string');
  if (version.error) return bad(version.error);
  const docs = DATA.documentation;
  const supported = ['',docs.version,'v'+docs.version].includes(version.value);
  const words = ' ' + searchPhrase(query.value) + ' ';
  const results = supported ? docs.entries.filter(entry =>
    entry.terms.some(t => words.includes(' ' + searchPhrase(t) + ' '))) : [];
  const status = !supported ? 'unverified_version' : results.length ? 'matched' : 'no_reviewed_match';
  return good({status,kujo_version:docs.version,returned:results.length,results});
}

const dispatchTool = (name, a) => {
  if (name === 'search_kujo_docs') return searchDocs(a);
  if (name === 'list_ecosystem') return catalogPage(a);
  if (name === 'get_kujo_quickstart') return quickstartTool(a);
  const examples = DATA.registry.recovery_examples;
  if (!own(examples, name)) return baseTool(name, a);

  if (name === 'get_catalog_item' && Object.keys(a).every(key => key === 'slug')) {
    const slug = stringArg(a, 'slug', '', 128).value;
    if (slug?.startsWith('https://')) {
      const items = DATA.items.filter(item => item.github_url === slug || item.website_url === slug);
      if (items.length === 1) return good(publicItem(items[0]));
    }
  }

  const result = baseTool(name, a);
  const data = result.structuredContent;
  if (result.isError) {
    let message = data.error;
    let code = 'invalid_arguments';
    let recovery = {tool: name, arguments: examples[name]};
    if (name === 'get_catalog_item' && message.startsWith('Catalog item not found:')) {
      code = 'catalog_item_not_found';
      const slug = trimText(a.slug);
      const alias = slug.toLowerCase();
      const aliases = DATA.registry.catalog_item_aliases;
      if (own(aliases, alias)) {
        const item = DATA.items.find(candidate => candidate.slug === aliases[alias]);
        if (item) return good(publicItem(item));
      }
      const candidates = search(slug, '', '', 3).map(({item}) => ({slug:item.slug,title:item.title,kind:item.kind}));
      recovery = {tool:'search_kujo_catalog',arguments:{query:slug,limit:5},candidates};
      message += '. Use a canonical slug from search results.';
    } else {
      const field = name === 'get_catalog_item' ? 'slug' : name === 'search_kujo_catalog' ? 'query' : 'task';
      if (message.startsWith(field + ' is required') &&
          (!own(a, field) || (typeof a[field] === 'string' && !trimText(a[field])))) code = 'missing_argument';
      message += '. Example arguments: ' + JSON.stringify(examples[name]);
    }
    return {...result,content:[{type:'text',text:message}],structuredContent:{error:data.error,code,recovery}};
  }
  if (name === 'search_kujo_catalog' && data.returned === 0) {
    const recovery = (trimText(a.kind ?? '') || trimText(a.category ?? '')) ?
      {tool:name,arguments:{query:data.query,limit:10},message:'Retry without kind and category filters.'} :
      searchDocs({query:data.query}).structuredContent.returned ?
      {tool:'search_kujo_docs',arguments:{query:data.query},message:'Try a reviewed language example.'} :
      {tool:'list_ecosystem',arguments:{limit:10},message:'Try a shorter capability or browse the ecosystem.'};
    return good({...data,recovery});
  }
  if (name === 'recommend_kujo_stack') {
    const words = ' ' + searchPhrase(data.task) + ' ';
    const routes = DATA.stacks.filter(r => r.phrases.some(p => words.includes(' ' + p + ' ')));
    if (routes.length === 1) return good({...routes[0].data,task:data.task,
      recommendations:routes[0].data.recommendations.slice(0,a.limit ?? 6)});
    data.recommendations = data.recommendations.filter(row =>
      row.matched_terms.some(term => !DATA.generic_terms.includes(term)));
    data.method = 'Catalog matches only. No reviewed stack for this task.';
    data.question = 'What specific output should the project produce?';
    data.status = data.recommendations.length ? 'candidates' : 'no_reviewed_match';
    if (data.recommendations.length) return good({...data,next_step:'Inspect each candidate with get_catalog_item before choosing.'});
    if (searchDocs({query:data.task}).structuredContent.returned) {
      return good({...data,next_step:'Try a reviewed language example.',
        recovery:{tool:'search_kujo_docs',arguments:{query:data.task}}});
    }
    return good({...data,next_step:'Try a short capability search or browse the ecosystem.',
      recovery:{tool:'list_ecosystem',arguments:{limit:10}}});
  }
  return result;
};
