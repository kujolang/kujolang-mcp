import {paintColumn} from './vendor/dither-kit/dither-paint.ts';
let requestGeneration=0,healthInfo=null;
const el=id=>document.getElementById(id);
const number=n=>new Intl.NumberFormat().format(n);
const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
const day=value=>new Date(value).toISOString().slice(0,10);
const today=()=>day(Date.now());
const shift=(value,n)=>day(Date.parse(value+'T00:00:00Z')+n*86400000);
function reportHeading(title,dimension){
 const heading=node('h2',title);
 const icon=el('report-icons').content.querySelector('[data-kind="'+dimension+'"]')||el('report-icons').content.firstElementChild;
 heading.prepend(icon.cloneNode(true));
 return heading;
}
function table(entries){
 const t=document.createElement('table'),head=document.createElement('tr');
 head.append(node('th','Category'),node('th','Calls'));
 t.append(head);
 const peak=Math.max(1,...entries.map(([,v])=>v??0));
 for(const [key,value] of entries){
  const row=document.createElement('tr'),label=node('td',key);
  if(value)label.style.backgroundSize=(100*value/peak)+'% 2px';
  row.append(label,node('td',value===null?'No data':number(value)));
  t.append(row);
 }
 return t;
}
function column(value,peak,color){
 const bar=document.createElement('canvas');
 bar.className='day-bar';
 bar.width=12;
 bar.height=80;
 bar.style.height=value?'max(2px, '+(value/peak*100)+'%)':'0';
 const ctx=bar.getContext('2d');
 if(ctx&&value)for(let x=0;x<12;x++)paintColumn(ctx,x,0,80,{fill:color,line:color,star:[255,255,255]},{variant:'gradient',intensity:0,dim:1,stacked:false});
 return bar;
}
function chart(entries,label){
 const plot=document.createElement('div');plot.className='daily-chart';plot.setAttribute('role','img');plot.setAttribute('aria-label',label+' Exact counts follow.');
 const peak=Math.max(1,...entries.map(([,v])=>v));
 for(const [name,value] of entries){
  const bar=column(value,peak,[6,6,6]);
  bar.title=name+': '+number(value)+' calls';
  plot.append(bar);
 }
 return plot;
}
function change(current,previous){
 if(current==null||previous==null)return {text:'No comparison',tone:''};
 const diff=current-previous;
 if(!diff)return {text:'0 calls · 0%',tone:''};
 const sign=diff>0?'+':'−';
 const rate=previous?Math.abs(diff)*100/previous:0;
 const percent=previous===0?'New activity':sign+(rate<0.1?'<0.1':rate.toFixed(1))+'%';
 return {text:sign+number(Math.abs(diff))+(Math.abs(diff)===1?' call':' calls')+' · '+percent,tone:diff>0?'increase':'decrease'};
}
function activity(series,partial){
 const box=el('daily'),exact=document.createElement('details');
 exact.append(node('summary','Exact period counts'));
 for(const s of series)exact.append(node('h3',s.label+' · '+s.range),table(s.entries));
 const size=Math.max(...series.map(s=>s.entries.length));
 if(size>400){
  box.replaceChildren(node('p','Choose week or month grouping to chart this long range.'),exact);
  return;
 }
 const tickCount=Math.min(6,Math.max(1,Math.floor(size/7)));
 const ticks=new Set(Array.from({length:tickCount+1},(_,i)=>Math.round(i*(size-1)/tickCount)));
 const tickFormat=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
 const peak=Math.max(1,...series.flatMap(s=>s.entries.map(([,v])=>v??0)));
 const readout=document.createElement('div'),plot=document.createElement('div');
 readout.className='readout';
 plot.className=series.length===1?'activity single':'activity';
 const calls=v=>v==null?'No data':number(v)+(v===1?' call':' calls');
 const fields=series.map(s=>{
  const field=document.createElement('div'),count=document.createElement('strong'),dates=document.createElement('span');
  count.style.color='rgb('+s.color.join(',')+')';
  field.append(count,dates);
  readout.append(field);
  const values=s.entries.map(([,v])=>v).filter(v=>v!==null);
  return {count,dates,total:values.length?values.reduce((a,b)=>a+b):null};
 });
 const delta=document.createElement('strong');
 if(series.length===2){
  const field=document.createElement('div');
  field.append(delta,node('span','Change vs previous'));
  readout.append(field);
 }
 function difference(index){
  const values=series.map((s,i)=>{
   if(index!==undefined)return s.entries[index]?.[1];
   return partial?null:fields[i].total;
  });
  return change(...values);
 }
 let active;
 function show(index){
  if(active)active.className='bucket';
  active=plot.children[index];
  if(active)active.className='bucket active';
  if(series.length===2){
   const {text,tone}=difference(index);
   delta.textContent=text;
   delta.className=tone;
  }
  series.forEach((s,i)=>{
   const {count,dates,total}=fields[i];
   const [label,value]=active?(s.entries[index]||['No matching period',null]):[s.range,total];
   count.textContent=series.length===1?calls(value):s.label+' · '+calls(value);
   dates.textContent=label;
  });
 }
 for(let index=0;index<size;index++){
  const button=document.createElement('button');
  button.className='bucket';
  const selected=series[0].entries[index];
  if(selected&&ticks.has(index)){
   button.setAttribute('data-tick',tickFormat.format(new Date(selected[0].slice(0,10))));
   if(index&&index<size-1)button.setAttribute('data-interior','');
  }
  if(selected?.[1]===null)button.setAttribute('data-unavailable','');
  const labels=series.map(s=>{
   const [label,value]=s.entries[index]||['No matching period',null];
   button.append(column(value,peak,s.color));
   return s.label+' '+label+', '+calls(value);
  });
  if(series.length===2)labels.push('Change '+difference(index).text);
  button.setAttribute('aria-label',labels.join('. '));
  for(const event of ['pointerenter','focus','click'])button.addEventListener(event,()=>show(index));
  button.addEventListener('blur',()=>show());
  plot.append(button);
 }
 plot.addEventListener('pointerleave',()=>show());
 show();
 const gaps=series[0].entries.some(([,v])=>v===null);
 const hint=gaps?'Hatching marks dates without collection data. ':'';
 box.replaceChildren(readout,plot,node('small',hint+'Hover, tap or focus a column for counts.'),exact);
}
async function getJson(url){const r=await fetch(url,{cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error(r.status===401?'Login expired.':'Request failed.');return r.json();}
async function pages(q,generation){const rows=[];let cursor='';do{const data=await getJson('/analytics/data?'+new URLSearchParams({...q,...(cursor?{cursor}:{})}));if(generation!==requestGeneration)throw Error('Cancelled');rows.push(...data.rows);cursor=data.next_cursor;if(rows.length>100000)throw Error('Too much detail for one view. Narrow the date range; full downloads remain available.');}while(cursor);return rows;}
function totals(rows,detailed){const result=Object.create(null);const add=(d,v,n)=>{result[d]??=Object.create(null);result[d][v]=(result[d][v]||0)+n;};for(const r of rows){if(!detailed){add(r.dimension,r.value,r.count);continue;}add('calls','tool',r.count);for(const d of ['tool','topic','outcome','latency','revision','item','profile','results'])if(r[d]&&r[d]!=='not_applicable')add(d,r[d],r.count);if(r.topic!=='not_applicable'&&['success','empty'].includes(r.outcome))add('search_outcome',r.outcome==='empty'?'empty':'nonempty',r.count);}return result;}
function presets(){const range=el('range').value;if(range==='custom')return;el('to').value=today();el('from').value=range==='all'?(healthInfo?.first_day||today()):shift(today(),1-Number(range));}
function options(field,values){const selected=el(field).value;values=[...values];if(selected&&!values.includes(selected))values.push(selected);el(field).replaceChildren();const all=node('option','All '+(field==='revision'?'revisions':field+'s'));all.value='';el(field).append(all);for(const v of values){const option=node('option',v);option.value=v;el(field).append(option);}el(field).value=values.includes(selected)?selected:'';}
function clear(){el('dashboard').hidden=true;for(const id of ['summary','daily','features','feature-coverage','breakdowns','details','health','downloads','clients'])el(id).replaceChildren();}
function period(value,group){if(group==='month')return value.slice(0,7)+'-01';if(group==='week'){const weekday=new Date(value+'T00:00:00Z').getUTCDay();return shift(value,-((weekday+6)%7));}return value;}
function timeSeries(rows,q,detailed,coveredFrom){
 const counts=new Map();
 for(const r of rows)if(detailed||r.dimension==='calls'&&r.value==='tool')counts.set(r.day,(counts.get(r.day)||0)+r.count);
 const entries=[];
 let current=period(q.from,q.group);
 while(current<=q.to){
  const next=q.group==='month'?day(Date.UTC(Number(current.slice(0,4)),Number(current.slice(5,7)),1)):shift(current,q.group==='week'?7:1);
  const start=current<q.from?q.from:current,end=next>q.to?q.to:shift(next,-1);
  const label=start===end?start:start+' – '+end;
  entries.push([label,counts.get(current)??(coveredFrom&&end>=coveredFrom?0:null)]);
  current=next;
 }
 return {entries,range:q.from+' – '+q.to};
}
function downloads(q,detailed){const box=el('downloads');box.replaceChildren();const add=(label,query,format)=>{const a=node('a',label);a.className='download';a.href='/analytics/export?'+new URLSearchParams({...query,format});a.setAttribute('download','');box.append(a);};for(const f of ['csv','json'])add('Applied view '+f.toUpperCase(),{...q,dataset:detailed?'details':'totals'},f);for(const f of ['csv','json'])add('Applied clients '+f.toUpperCase(),{...q,dataset:'clients'},f);for(const dataset of ['totals','details','clients'])for(const f of ['csv','json'])add('All '+dataset+' '+f.toUpperCase(),{dataset,from:'2000-01-01',to:today(),group:'day'},f);}
function detailTables(rows){const tools={},topics={};for(const r of rows){const t=tools[r.tool]??={calls:0,errors:0,empty:0,slow:0};t.calls+=r.count;if(['tool_error','protocol_error'].includes(r.outcome))t.errors+=r.count;if(r.outcome==='empty')t.empty+=r.count;if(r.latency==='200ms_plus')t.slow+=r.count;if(r.topic!=='not_applicable'){const v=topics[r.topic]??={calls:0,empty:0};if(['success','empty'].includes(r.outcome)){v.calls+=r.count;if(r.outcome==='empty')v.empty+=r.count;}}}
 const box=el('details');box.replaceChildren();if(!rows.length){box.append(node('p','No detailed activity in this selection. Older totals may still exist.'));return;}
 for(const [title,data] of [['Tools',tools],['Topics',topics]]){
  const t=document.createElement('table'),head=document.createElement('tr');
  const headers=[title,'Calls','Empty','Empty rate'];
  if(data===tools)headers.push('Errors','≥200 ms');
  head.append(...headers.map(h=>node('th',h)));
  t.append(head);
  for(const [name,v] of Object.entries(data).sort((a,b)=>b[1].calls-a[1].calls)){
   const row=document.createElement('tr');
   const cells=[name,number(v.calls),number(v.empty),(v.calls?100*v.empty/v.calls:0).toFixed(1)+'%'];
   if(data===tools)cells.push(number(v.errors),number(v.slow));
   row.append(...cells.map(value=>node('td',value)));
   t.append(row);
  }
  box.append(t);
 }
}
async function load(){const generation=++requestGeneration;clear();el('status').textContent='Loading retained aggregates…';
 try{
  const info=await getJson('/analytics/health');if(generation!==requestGeneration)return;healthInfo=info;for(const field of ['tool','topic','revision'])options(field,info.facets[field]);if(el('range').value==='all')presets();
  const q={from:el('from').value,to:el('to').value,group:el('group').value,tool:el('tool').value,topic:el('topic').value,revision:el('revision').value};
  if(!q.from||!q.to||q.from>q.to||q.to>today())throw Error('Choose a valid UTC date range ending no later than today.');
  const detailed=Boolean(q.tool||q.topic||q.revision),dataset=detailed?'details':'totals';
  const length=Math.round((Date.parse(q.to)-Date.parse(q.from))/86400000)+1;
  const previous={...q,to:shift(q.from,-1),from:shift(q.from,-length)};
  const compare=el('compare').checked&&previous.from>='2000-01-01';
  const [rows,prior,detailRows,clientRows]=await Promise.all([pages({...q,dataset},generation),compare?pages({...previous,dataset},generation):[],detailed?null:pages({...q,dataset:'details'},generation),pages({...q,dataset:'clients'},generation)]);if(generation!==requestGeneration)return;
  const nowTotals=totals(rows,detailed),oldTotals=totals(prior,detailed);const count=(t,d,v)=>t[d]?.[v]||0;
  const search=t=>count(t,'search_outcome','empty')+count(t,'search_outcome','nonempty');
  const coveredFrom=detailed?info.state.details_since?.slice(0,10):info.first_day;
  const partial=!coveredFrom||previous.from<=coveredFrom;
  const metrics=[['Tool calls',t=>count(t,'calls','tool')],['Initializations',t=>detailed?null:count(t,'calls','initialize')],['Empty search rate',t=>search(t)?100*count(t,'search_outcome','empty')/search(t):null],['Protocol & tool errors',t=>count(t,'outcome','protocol_error')+count(t,'outcome','tool_error')]];
  el('summary').replaceChildren();for(const [label,fn] of metrics){const a=document.createElement('article'),v=fn(nowTotals),p=fn(oldTotals),rate=label==='Empty search rate';a.append(node('h2',label));const n=node('div',v===null?'—':rate?v.toFixed(1)+'%':number(v));n.className='number';a.append(n,el('metric-icons').content.children[el('summary').children.length].cloneNode(true));if(compare){const c=node('p',partial?'Previous period lacks full coverage':p===null||v===null?'No comparable observations':rate?(v-p).toFixed(1)+' percentage points vs previous':p===0?(v?'New activity; previous count 0':'No activity in either period'):((v-p)/p*100).toFixed(1)+'% vs previous');c.className='comparison';a.append(c);}el('summary').append(a);}
  el('coverage').textContent=q.from+' through '+q.to+' UTC · '+(detailed?'Filtered detailed counters':'All retained totals')+' · earliest recorded totals '+(info.first_day||'none')+' · detailed collection started '+(info.state.details_since||'unknown')+(compare?' · previous '+previous.from+' through '+previous.to:'')+'. Missing days may reflect no traffic or collection gaps; today and the first collection day are partial.';
  const empty=count(nowTotals,'search_outcome','empty'),valid=search(nowTotals);
  el('summary').children[2].append(node('p',number(empty)+' empty of '+number(valid)+' valid search-like calls'));
  const series=[{label:compare?'Selected':'Tool calls',color:[6,6,6],...timeSeries(rows,q,detailed,coveredFrom)}];
  if(compare)series.push({label:'Previous',color:[22,70,210],...timeSeries(prior,previous,detailed,coveredFrom)});
  activity(series,partial);
  el('breakdowns').replaceChildren();for(const [dimension,title] of [['tool','MCP tools'],['topic','Search topics'],['item','Requested catalog items'],['profile','Installation profiles'],['outcome','Outcomes'],['results','Result counts'],['latency','Dispatch latency'],['revision','Catalog revisions']]){const a=document.createElement('article');a.append(reportHeading(title,dimension));const entries=Object.entries(nowTotals[dimension]||{}).sort((a,b)=>b[1]-a[1]);if(entries.length){if(['tool','topic','outcome'].includes(dimension))a.append(chart(entries.slice(0,8),title+' top eight in table order.'));a.append(table(entries));}else a.append(node('p','No recorded activity.'));el('breakdowns').append(a);}
  el('features').replaceChildren();
  const start=info.state.features_since?.slice(0,10);
  const covered=start && q.to>=start;
  const coverage=el('feature-coverage');
  if (detailed) coverage.textContent='Clear tool, topic and revision filters to see feature, resource and prompt totals.';
  else if (!start) coverage.textContent='Feature coverage is unavailable until collection starts.';
  else if (!covered) coverage.textContent='This range ends before feature collection began on '+start+'.';
  else coverage.textContent=(q.from<=start?'Partial coverage from ':'Coverage from ')+info.state.features_since+'. Counts reflect requests and suggestions. A response may show several examples. Local runs and installations are not tracked.';
  if (!detailed) {
    const features=[
      ['quickstart','Quickstart requests'],['recipe_version','Quickstart version checks'],
      ['docs_status','Documentation outcomes'],['docs_topic','Documentation examples returned'],
      ['stack_status','Recommendation outcomes'],['stack_project','Primary projects recommended'],
      ['stack_recipe','Recipes recommended'],['catalog_recipe','Recipes shown on item lookup'],
      ['catalog_page','Catalog pages'],['catalog_kind','Catalog kinds'],['catalog_category','Catalog categories'],
      ['webops_mode','WebOps requests'],['recovery','Recovery suggestions shown'],
      ['resource','Resource reads'],['prompt','Prompt requests'],['server_version','Tool calls by server release']
    ];
    for (const [dimension,title] of [...(covered?features:[]),['tool_error_reason','Tool call error reasons'],['transport_rejection','MCP transport rejections'],['discovery','MCP discovery']]) {
      const panel=node('article');
      panel.append(reportHeading(title,dimension));
      const feature=features.some(([key])=>key===dimension);
      if (!feature) panel.append(node('p','Collection started '+(info.state.error_reasons_since||'after migration 0004 is applied')+'.'));
      const values=Object.entries(nowTotals[dimension]||{}).sort((a,b)=>b[1]-a[1]);
      panel.hidden=feature&&!values.length;
      panel.append(values.length?table(values):node('p','No recorded activity.'));
      el(feature?'features':'breakdowns').append(panel);
    }
  }
  if(covered&&!detailed&&![...el('features').children].some(panel=>!panel.hidden))coverage.textContent+=' No activity recorded.';
  detailTables(detailed?rows:detailRows);
  const clientLabels={codex:'Codex',claude_code:'Claude Code',claude_duet:'Claude Duet',grok_bot:'Grok Bot',muse:'Muse',pi:'Pi',commandcode:'CommandCode',other:'Other',unknown:'Unknown'};
  const clients=el('clients');clients.replaceChildren();clients.append(node('p','Collection started '+(info.state.clients_since||'unknown')+'. Dates and tool/topic/revision filters apply. Earlier traffic has no client attribution. Names are self-reported and unverified; counts are not unique people.'));
  for(const method of ['initialize','tools/call']){clients.append(node('h3',method==='initialize'?'Client initializations':'Tool calls by client'));const counts={unknown:0,other:0};for(const r of clientRows)if(r.method===method)counts[r.client]=(counts[r.client]||0)+r.count;clients.append(table(Object.entries(counts).sort((a,b)=>b[1]-a[1]).map(([k,v])=>[clientLabels[k]||'Unknown',v])));}
  const combinations={};for(const r of clientRows)if(r.method==='tools/call'){const label=(clientLabels[r.client]||'Unknown')+' / '+r.tool+' / '+r.outcome;combinations[label]=(combinations[label]||0)+r.count;}
  if(Object.keys(combinations).length){clients.append(node('h3','Client / tool / outcome'),table(Object.entries(combinations).sort((a,b)=>b[1]-a[1])));}

  const state=info.state;el('health').replaceChildren();for(const message of ['Database read: '+info.database_read,'Hourly write/read heartbeat: '+info.heartbeat+' · '+(state.heartbeat||'not recorded'),'Last recorded traffic day: '+(info.last_day||'none'),'Private backup storage: '+(info.backups_configured?'configured':'MISSING'),'Last verified backup: '+(state.backup_success||'none'),'Backup attempt: '+(state.backup_attempt||'none')+' · '+(state.backup_error||'no recorded error'),'Historical archive through: '+(state.archive_through||'no completed historical day yet'),'History retention: daily aggregates retained until explicitly removed.',info.collection_note,...(info.facets_truncated?.length?['Filter suggestions limited to 1,000 values for '+info.facets_truncated.join(', ')+'. Exports still include all values.']:[])])el('health').append(node('p',message));
  downloads(q,detailed);el('dashboard').hidden=false;el('reauth').hidden=true;el('status').textContent='Updated '+new Date().toLocaleTimeString()+'.';
 }catch(error){if(generation===requestGeneration){clear();el('reauth').hidden=false;el('status').textContent=error.message==='Cancelled'?'Request cancelled.':error.message+' Refresh or sign in again if needed.';}}
}
el('range').addEventListener('change',presets);for(const id of ['from','to'])el(id).addEventListener('change',()=>{el('range').value='custom';});
el('compare').addEventListener('change',load);
el('refresh').addEventListener('click',load);el('logout').addEventListener('click',()=>{++requestGeneration;clear();});
window.addEventListener('pagehide',()=>{++requestGeneration;clear();});window.addEventListener('pageshow',e=>{if(e.persisted)load();});presets();load();
