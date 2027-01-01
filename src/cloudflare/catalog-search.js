function matches(item, kind, category) {
  if (kind && item.kind !== kind) return false;
  if (category.toLowerCase() === 'workflow') return item.kind === 'workflow';
  return item.category.toLowerCase().includes(category.toLowerCase());
}

// Mirrors the native ranker in src/catalog.kujo. Search rules and index are generated from Kujo.
const searchRules = DATA.search_rules;

function singular(word) {
  if ([...word].length <= 3 || !word.endsWith('s') || /(?:ss|us|is)$/.test(word) ||
      searchRules.invariant.includes(word)) return word;
  if ([...word].length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  return word.slice(0, -1);
}

function searchPhrase(query) {
  return query.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').map(singular).join(' ');
}

function searchTerms(phrase, webops) {
  const unique = new Set();
  let expanded = ' ' + phrase + ' ';
  const phrases = webops ? [...searchRules.phrases, ...searchRules.webops_phrases] : searchRules.phrases;
  for (const [from, to] of phrases) expanded = expanded.replaceAll(' ' + from + ' ', ' ' + to + ' ');
  for (const word of expanded.split(' ')) {
    let term = own(searchRules.aliases, word) ? searchRules.aliases[word] : word;
    if (webops && own(searchRules.webops_aliases, term)) term = searchRules.webops_aliases[term];
    if ([...term].length < 2 || searchRules.stop.includes(term)) continue;
    unique.add(term);
    if (unique.size === 24) break;
  }
  const topical = [...unique].filter(term => !searchRules.scope.includes(term) &&
    (!webops || !searchRules.webops_scope.includes(term)));
  const context = !webops && topical.length ? [...unique].filter(term => searchRules.scope.includes(term))
    .map(term => ' ' + term + ' ') : [];
  return {terms:webops || topical.length ? topical : [...unique], context};
}

function search(query, kind = '', category = '', limit = 10, prefix = '') {
  const phrase = searchPhrase(query);
  const {terms, context} = searchTerms(phrase, prefix === 'webops-');
  const words = terms.map(term => [term, ' ' + term + ' ']);
  const weights = searchRules.weights;
  const scored = [];
  for (let i = 0; i < DATA.items.length; i++) {
    const item = DATA.items[i], entry = index[i];
    if (!matches(item, kind, category) || !item.slug.startsWith(prefix)) continue;
    let score = 0;
    const matched_terms = [];
    for (const [term, word] of words) {
      const weight = entry.identity.includes(word) ? weights.identity :
        entry.metadata.includes(word) ? weights.metadata : entry.prose.includes(word) ? weights.prose : 0;
      if (!weight) continue;
      score += weight + weights.coverage;
      matched_terms.push(term);
    }
    if (score) {
      for (const word of context) {
        if (entry.identity.includes(word) || entry.prose.includes(word)) score += weights.context;
      }
    }
    if (phrase && (entry.slug_words === phrase || entry.title_words === phrase)) score += weights.exact;
    if (score) scored.push({score, matched_terms, i});
  }
  return scored.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, limit)
    .map(({score, matched_terms, i}) => ({score, matched_terms, item: publicItem(DATA.items[i])}));
}

function webopsCapabilities(query, limit) {
  if (!query || searchPhrase(query) === 'webops') {
    const capabilities = DATA.items.filter(item => item.slug.startsWith('webops-')).slice(0, limit)
      .map(item => ({score: 0, matched_terms: [], item: publicItem(item)}));
    return {query:query || 'webops', mode:'browse', capabilities, returned:capabilities.length};
  }
  const capabilities = search(query, '', '', limit, 'webops-');
  const data = {query, mode:'search', capabilities, returned:capabilities.length};
  if (!capabilities.length) data.recovery = {
    tool:'list_webops_capabilities', arguments:{limit},
    message:'Try a more specific topic or browse all WebOps capabilities.'
  };
  return data;
}
