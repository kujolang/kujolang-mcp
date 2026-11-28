// Product-specific recovery for the bundled public catalog.
const tool = (name, a) => {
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
      const candidates = search(a.slug, '', '', 3).map(({item}) => ({slug:item.slug,title:item.title,kind:item.kind}));
      recovery = {tool:'search_kujo_catalog',arguments:{query:a.slug,limit:5},candidates};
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
      {tool:'list_ecosystem',arguments:{limit:10},message:'Try a shorter capability or browse the ecosystem.'};
    return good({...data,recovery});
  }
  if (name === 'recommend_kujo_stack' && data.recommendations.length === 0) {
    return good({...data,next_step:'Try a short capability search or browse the ecosystem.',
      recovery:{tool:'list_ecosystem',arguments:{limit:10}}});
  }
  return result;
};
