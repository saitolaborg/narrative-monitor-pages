// Pure JST aggregation and URL state, shared by UI and node:test. No dependencies.
export const presets=['7','30','90','6mo','365','all','custom'];
export const jstDay=(date=new Date())=>new Date(date.getTime()+9*3600000).toISOString().slice(0,10);
const addDays=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export function validDay(s){return /^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;}
export function autoGrain(start,end){const days=(Date.parse(end)-Date.parse(start))/86400000+1;return days<=60?'day':days<=180?'week':'month';}
export const seriesLabel = series => series.label ?? series.phrase ?? series.keyword;

export function selectedMediaSeries(data, state) {
 return new Set(data.terms.filter(term => state.series !== undefined
  ? state.series.includes(String(term.id))
  : (state.term === 'all' || String(term.id) === state.term) &&
    (state.topic === 'all' || term.topic === state.topic)).map(term => term.id));
}

export function mediaSelection(data, ids) {
 const term = ids.size === 1 ? data.terms.find(row => ids.has(row.id)) : null;
 const theme = data.themes.find(row => {
  const members = data.terms.filter(term => term.topic === row.id);
  return members.length === ids.size && members.every(term => ids.has(term.id));
 });
 if (ids.size === data.terms.length) return {term:'all',topic:'all',series:undefined};
 if (theme) return {term:'all',topic:theme.id,series:undefined};
 if (term) return {term:String(term.id),topic:term.topic,series:undefined};
 return {term:'all',topic:'all',series:[...ids].map(String)};
}

export function resolveState(input,data,now=new Date()){
 const preset=presets.includes(input.preset)?input.preset:'30',today=jstDay(now);
 let start=input.start,end=input.end;
 if(preset==='all'){start=data.metadata.range_start||today;end=data.metadata.range_end>today?data.metadata.range_end:today;}
 else if(preset==='6mo'){
  end=today;
  const d=new Date(today+'T00:00Z'), day=d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth()-6);
  const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  d.setUTCDate(Math.min(day,last));
  start=d.toISOString().slice(0,10);
 }
 else if(preset!=='custom'){end=today;start=addDays(today,1-Number(preset));}
 if(!validDay(start||'')||!validDay(end||''))throw Error('開始日と終了日を正しい日付で指定してください。');
 if(start>end)throw Error('開始日は終了日以前にしてください。');
 const site=data.sites.some(s=>s.id===input.site)?input.site:'all';
 const term=data.terms.some(t=>String(t.id)===input.term)?input.term:'all';
 const topic=data.terms.some(t=>t.topic===input.topic)?input.topic:'all';
 const series = input.series === undefined ? undefined : String(input.series).split(',');
 return {preset,start,end,site,term,topic,...(series === undefined ? {} :
  {series:data.terms.map(t=>String(t.id)).filter(id=>series.includes(id))}),route:['regular','openai','m_api'].includes(input.route)?input.route:'all',grain:['day','week','month'].includes(input.grain)?input.grain:autoGrain(start,end),metric:input.metric==='occurrences'?'occurrences':'articles',axis:input.axis==='published'?'published':'first_seen',sort:['published','observed','occurrences'].includes(input.sort)?input.sort:'axis'};
}
export function fromURL(search,data,now){return resolveState(Object.fromEntries(new URLSearchParams(search)),data,now);}
export function toURL(state){return '?'+new URLSearchParams(state).toString();}
export function bucket(day,grain){if(grain==='month')return day.slice(0,7);if(grain==='week'){let n=new Date(day+'T00:00:00Z').getUTCDay();return addDays(day,-((n+6)%7));}return day;}
const weekdays = ['日','月','火','水','木','金','土'];
function calendarDate(day, includeYear=true) {
 const [year,month,date]=day.split('-').map(Number);
 return (includeYear ? `${year}年` : '')+`${month}月${date}日`;
}
export function periodLabel({start,end,days},grain,basis='JST') {
 const first=calendarDate(start);
 if(grain==='day'){
  const weekday=weekdays[new Date(start+'T00:00:00Z').getUTCDay()];
  return [`${first}（${weekday}）`,basis==='JST' ? '00:00〜翌日00:00 JST' : '記事掲載日の暦日'];
 }
 const range=start===end ? first : first+'〜'+calendarDate(end,start.slice(0,4)!==end.slice(0,4));
 return [range,`${days}日間の合計（${grain==='week'?'週別':'月別'}・${basis}）`];
}
export function missingDateRanges(days) {
 const ranges=[];
 for(const day of days){
  const last=ranges.at(-1);
  if(last && addDays(last[1],1)===day)last[1]=day;
  else ranges.push([day,day]);
 }
 return ranges.map(([start,end])=>{
  const first=calendarDate(start,false);
  if(start===end)return first;
  if(start.slice(0,7)===end.slice(0,7))return `${first.slice(0,-1)}〜${Number(end.slice(8))}日`;
  return first+'〜'+calendarDate(end,false);
 }).join('、');
}
export function drillPeriod(period, state) {
 const end = state.grain === 'week' ? addDays(period, 6) :
   state.grain === 'month' ? addDays(new Date(Date.UTC(+period.slice(0,4), +period.slice(5), 1)).toISOString().slice(0,10), -1) : period;
 const start = state.grain === 'month' ? period + '-01' : period;
 return {preset:'custom',start:start < state.start ? state.start : start,
   end:end > state.end ? state.end : end,grain:'day'};
}

export function articleURL(value) {
 try {
  const url = new URL(value);
  return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
 } catch {
  return null;
 }
}

export function includesRoute(row, route) {
 if (route==='regular') return !['openai','m_api'].includes(row.discovery);
 if (route==='openai') return ['openai','openai_multiple'].includes(row.discovery);
 if (route==='m_api') return row.discovery==='m_api' || row.m_api_csv===true;
 return true;
}
export function aggregate(data,state){
 const selectedTerms=selectedMediaSeries(data,state);
 const filterMatch=state.series!==undefined||state.term!=='all'||state.topic!=='all';
 const matching=(a)=>(a.matches||[]).filter(m=>selectedTerms.has(m.term_id));
 const all = [...data.cohorts,...data.articles].filter(a=>(state.site==='all'||a.site===state.site)&&includesRoute(a,state.route));
 const population=all.filter(a=>!filterMatch||matching(a).length);
 const axis=state.axis==='published'?'published_day':'first_seen_day';
 const undated=population.filter(a=>!a.published_day);
 const inPeriod = a => a[axis] && a[axis]>=state.start && a[axis]<=state.end;
 const rows=population.filter(inPeriod);
 const coverageRows=all.filter(inPeriod);
 const canUseRuns=['all','regular'].includes(state.route);
 const english = data.terms.length > 0 && data.terms.every(term => term.language === 'en');
 const confirmed = a => (english ? a.checked : a.body_ok || (!a.body_applicable && a.checked)) || (a.matches || []).length>0;
 function counts(items){
  const sum=(test)=>items.filter(test).reduce((n,a)=>n+a.count,0), attempts=items.reduce((n,a)=>n+a.attempts*a.count,0);
  const successes=items.reduce((n,a)=>n+a.success_attempts*a.count,0),known=items.reduce((n,a)=>n+a.http_known_attempts*a.count,0);
  const http=items.reduce((n,a)=>n+a.http_ok_attempts*a.count,0);
  return {observed:sum(()=>true),bodyOK:sum(a=>a.body_ok),unjudged:sum(a=>a.body_applicable&&!a.body_ok),received:sum(a=>a.body_received),
   matched:sum(a=>matching(a).length>0),occurrences:items.reduce((n,a)=>n+matching(a).reduce((x,m)=>x+m.occurrences,0),0),
   attempts,successes,failures:items.reduce((n,a)=>n+a.failure_attempts*a.count,0),httpRate:attempts&&known===attempts?100*http/attempts:null,extractRate:attempts?100*successes/attempts:null,
   checked:sum(a=>a.checked),bodyNA:sum(a=>!a.body_applicable),
   unattempted:sum(a=>a.body_applicable&&!a.attempted),
   attemptedUnresolved:sum(a=>a.body_applicable&&a.attempted&&!a.body_ok)};
 }
 const time=new Map();
 const periods=new Map();
 // Fill zeroes only within the selected range; accompanying run coverage disambiguates missing data.
 for(let day=state.start;day<=state.end;day=addDays(day,1)){
  const key=bucket(day,state.grain);
  if(!time.has(key)){
   time.set(key,[]);
   periods.set(key,[]);
  }
  periods.get(key).push(day);
 }
 for(const a of coverageRows)time.get(bucket(a[axis],state.grain))?.push(a);
 const selectedRuns=canUseRuns?data.sites.filter(s=>state.site==='all'||s.id===state.site).flatMap(s=>s.runs).filter(r=>{const day=jstDay(new Date(r.started_at));return day>=state.start&&day<=state.end;}):[];
 const series=[...time].map(([date,items])=>{const runs=selectedRuns.filter(r=>bucket(jstDay(new Date(r.started_at)),state.grain)===date);
 const collectionState=items.some(confirmed)?'saved':items.length?'unjudged':axis==='first_seen_day' && runs.some(r=>r.confirmed&&r.matching_observed)?'observed_zero':runs.some(r=>r.status==='failed')?'failed':'no_run';
 return {date,collectionState,...counts(filterMatch ? items.filter(a=>matching(a).length) : items)};});
 const publishedBuckets=new Map([...time.keys()].map(day=>[day,[]]));
 // The publication chart has its own axis, including retrospectively discovered articles.
 for(const article of all) {
  const day=article.published_day;
  if(day && day>=state.start && day<=state.end) publishedBuckets.get(bucket(day,state.grain)).push(article);
 }
 const publicationSeries=[...publishedBuckets].map(([date,items])=>{
  const collectionState=items.some(confirmed)?'saved':items.length?'unjudged':'no_run';
  const termOccurrences={};
  for(const item of items) for(const hit of matching(item)) {
   termOccurrences[hit.term_id]=(termOccurrences[hit.term_id] || 0)+hit.occurrences;
  }
  const days=periods.get(date);
  const observedDays=new Set(items.filter(confirmed).map(item=>item.published_day));
  return {date,collectionState,...counts(items),termOccurrences,
   period:{start:days[0],end:days.at(-1),days:days.length}, observedDays:observedDays.size};
 });
 const sites=data.sites.filter(s=>state.site==='all'||s.id===state.site).map(s=>{
  const items=rows.filter(a=>a.site===s.id),sourceRuns=canUseRuns?s.runs:[],runs=sourceRuns.filter(r=>jstDay(new Date(r.started_at))>=state.start&&jstDay(new Date(r.started_at))<=state.end);
  const saved=runs.filter(r=>r.confirmed),latest=sourceRuns.filter(r=>r.confirmed&&r.matching_observed&&r.status==='complete'&&r.finished_at&&jstDay(new Date(r.finished_at))<=state.end).map(r=>r.finished_at).sort().at(-1)||null;
  const observationState=items.length?(items.some(confirmed)?'保存観測あり':'発見済み・一致未確認'):runs.some(r=>r.status==='failed')?'収集失敗あり':runs.length&&!saved.length?'保存未確認':saved.length?'観測0件（保存確認あり）':'対象期間のrunなし／欠測未確認';
  return {...s,...counts(items),periodRuns:runs.length,coverage:observationState,latestPeriodSuccess:latest};
 });
 const terms=data.terms.filter(t=>selectedTerms.has(t.id)).map(t=>({...t,...counts(rows.map(a=>({...a,matches:(a.matches||[]).filter(m=>m.term_id===t.id)})))}));
 const termTopics = new Map(data.terms.map(term=>[term.id,term.topic]));
 const activeTopics = new Set([...selectedTerms].map(id=>termTopics.get(id)));
 const matrix = sites.map(site => {
  const siteCoverage = coverageRows.filter(a => a.site === site.id);
  const observed = siteCoverage.some(confirmed) ||
    (!siteCoverage.length && canUseRuns && state.axis !== 'published' && site.runs.some(run => run.matching_observed && run.confirmed &&
      inPeriod({[axis]:jstDay(new Date(run.started_at))})));
  const cells = (data.themes || []).map(theme => {
   const active = activeTopics.has(theme.id);
   const count = rows.filter(a=>a.site===site.id && matching(a).some(m=>
     termTopics.get(m.term_id)===theme.id)).length;
   return {theme:theme.id, count:active && (observed || count) ? count : null, active:Boolean(active)};
  });
  return {site,cells};
 });
 const topics=[...new Set(data.terms.filter(t=>selectedTerms.has(t.id)).map(t=>t.topic))].map(topic=>{
  const tids=new Set(data.terms.filter(t=>t.topic===topic).map(t=>t.id));
  return {topic,...counts(rows.map(a=>({...a,matches:(a.matches||[]).filter(m=>tids.has(m.term_id)&&selectedTerms.has(m.term_id))})))};
 });
 const sortField=state.sort==='published'?'published_day':state.sort==='observed'?'first_seen_at':axis;
 const occurrences=a=>a.matches.reduce((sum,m)=>sum+m.occurrences,0);
 const compareTime=(a,b,field)=>(b[field]||'').localeCompare(a[field]||'');
 const articles=rows.filter(a=>matching(a).length || (!filterMatch && a.m_api_csv && a.id)).map(a=>({...a,matches:matching(a)}));
 articles.sort((a,b)=>(state.sort==='occurrences'?occurrences(b)-occurrences(a):0)
  || compareTime(a,b,sortField) || compareTime(a,b,'first_seen_at') || a.id.localeCompare(b.id));
 const unassignedPublication=counts(undated);
 return {summary:counts(rows),unassignedPublication,unknownPublication:unassignedPublication.observed,
  series,publicationSeries,sites,terms,topics,matrix,articles,
  matchingKnown:series.some(row=>['saved','observed_zero'].includes(row.collectionState)),
  latestSuccess:sites.map(s=>s.latestPeriodSuccess).filter(Boolean).sort().at(-1)||null};
}

// Compare Japanese X counts with Chinese media occurrences on publication days.
export function japaneseXSeries(data, start, end, selected, comparison, grain = 'day') {
  let dates = [];
  for (let day = new Date(start + 'T00:00:00Z'); day <= new Date(end + 'T00:00:00Z'); day.setUTCDate(day.getUTCDate() + 1)) {
    dates.push(day.toISOString().slice(0,10));
  }
  const chinese = new Map(), observed = new Set();
  if (comparison !== 'x' && data.japanese_x.terms.some(term => term.chinese_term_id !== null)) {
    const chineseIds = new Set(data.japanese_x.terms
      .filter(term => selected.has(term.id) && term.chinese_term_id !== null).map(term => term.chinese_term_id));
    if (chineseIds.size) {
      for (const row of data.cohorts) {
        if (row.checked && row.published_day >= start && row.published_day <= end) observed.add(row.published_day);
      }
      for (const row of data.articles) {
        if (!row.published_day || row.published_day < start || row.published_day > end) continue;
        if (row.checked) observed.add(row.published_day);
        for (const match of row.matches) {
          if (chineseIds.has(match.term_id)) {
            const key = row.published_day + ':' + match.term_id;
            chinese.set(key, (chinese.get(key) ?? 0) + match.occurrences);
          }
        }
      }
    }
  }
  const x = new Map(data.japanese_x.daily.map(row => [row.day + ':' + row.term_id,row.post_count]));
  const series = [];
  for (const term of data.japanese_x.terms) {
    if (!selected.has(term.id)) continue;
    series.push({label:'X · ' + seriesLabel(term), chinese:false, term:term.id,
      values:dates.map(day => x.get(day + ':' + term.id) ?? null)});
    if (comparison !== 'x' && term.chinese_term_id !== null) {
      const phrase = seriesLabel(data.terms.find(t => t.id === term.chinese_term_id));
      series.push({label:'中国メディア · ' + phrase, chinese:true, term:term.id,
        values:dates.map(day => chinese.get(day + ':' + term.chinese_term_id) ?? (observed.has(day) ? 0 : null))});
    }
  }
  const missingDays = series.reduce((sum, line) => sum + line.values.filter(value => value === null).length, 0);
  const buckets = new Map();
  for (const [index, day] of dates.entries()) {
    const key = bucket(day,grain);
    if (!buckets.has(key)) buckets.set(key,[]);
    buckets.get(key).push(index);
  }
  const groups = [...buckets.values()];
  const periods = groups.map(indexes => ({
    start:dates[indexes[0]],end:dates[indexes.at(-1)],days:indexes.length
  }));
  for (const line of series) {
    line.coverage = groups.map(indexes => {
      const missing = [];
      let sum = 0;
      for (const index of indexes) {
        const value = line.values[index];
        if (value === null) missing.push(dates[index]);
        else sum += value;
      }
      return {missing,sum,known:indexes.length-missing.length};
    });
    line.values = line.coverage.map(part => part.missing.length ? null : part.sum);
    const max = line.values.reduce((current,value) => Math.max(current,value ?? 0),0);
    line.plotted = comparison === 'normalized'
      ? line.values.map(value => value === null || max === 0 ? value : value * 100 / max)
      : line.values;
  }
  return {dates:periods.map(period=>period.start),periods,series,missingDays};
}


export function isMediaObservation(row) {
 return ['saved','observed_zero'].includes(row.collectionState) &&
  Number.isFinite(row.occurrences) && row.occurrences >= 0;
}

export function mediaChartScale(rows, mode) {
 const known = rows.filter(isMediaObservation);
 const peak = known.reduce((max,row)=>Math.max(max,row.occurrences),0);
 const transform = mode==='normalized' ? value=>peak ? value*100/peak : 0 :
  mode==='log' ? value=>Math.log10(1+value) : value=>value;
 return {transform, maximum:mode==='normalized' ? 100 : Math.max(1, transform(peak))};
}

export const operationSeries = {
 infra:'システム基盤', china:'中国メディア（中）', english:'中国メディア（英）', x:'国内X（CN）', ru:'国内X（RU）',
};

export function operationHistory(history, length, now, fresh) {
 const today=jstDay(now);
 const days=Array.from({length}, (_,index)=>addDays(today,index-length+1));
 const rows=Object.fromEntries(Object.keys(operationSeries).map(key=>{
  const saved=new Map((history?.[key] ?? []).map(row=>[row.day,row]));
  return [key,days.map(day=>{
   const row=saved.get(day);
   if(!row) return {day,state:'unknown',reason:'unobserved'};
   if(row.state==='normal' && ((day===today && !fresh) ||
      (day<today && row.reason==='infrastructure_pending'))) return {...row,state:'unknown',reason:'observation_gap'};
   return row;
  })];
 }));
 const complete=rows.infra.slice(0,-1);
 const media=[...rows.china,...rows.english,...rows.x,...rows.ru];
 const total=(key)=>media.reduce((sum,row)=>sum+(row[key] ?? 0),0);
 let streak=0;
 for(const row of [...complete].reverse()){
  if(row.state!=='normal') break;
  streak++;
 }
 const states={normal:0,warning:0,error:0,unknown:0};
 const reasons={};
 for(const row of [...rows.infra,...media]){
  states[row.state]++;
  if(row.state==='warning' || row.state==='error') reasons[row.reason]=(reasons[row.reason] ?? 0)+1;
 }
 return {days,rows,streak,states,reasons,
  infra:[complete.filter(row=>row.state==='normal').length,complete.filter(row=>row.state!=='unknown').length],
  jobs:[total('succeeded'),total('jobs')],coverage:[total('filled'),total('target')]};
}
