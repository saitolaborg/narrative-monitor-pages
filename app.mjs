import {seriesLabel,selectedMediaSeries,mediaSelection,includesRoute,fromURL,resolveState,toURL,aggregate,drillPeriod,articleURL,japaneseXSeries,periodLabel,missingDateRanges,isMediaObservation,mediaChartScale,operationSeries,operationHistory} from './model.mjs';
const $=id=>document.getElementById(id);
const labels={continuous:'継続収集対象',hold:'取得停止・保留',trial_only:'通常の定期設定なし',stopped:'継続設定あり・停止中',unverified:'稼働未確認'};
const fmt=n=>n===null||n===undefined?'未確認':Number(n).toLocaleString('ja-JP'),pct=n=>n===null?'未確認':n.toFixed(1)+'%';
const date=s=>s?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'medium'}).format(new Date(s)):'不明';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
function chartTooltip(id) {
  const tooltip=el('div',undefined,'chart-tooltip');
  tooltip.id=id;
  tooltip.setAttribute('role','tooltip');
  tooltip.hidden=true;
  return tooltip;
}
function periodHeading(period,grain,basis) {
  return periodLabel(period,grain,basis).map((label,i)=>el(i ? 'div' : 'strong',label));
}
function positionTooltip(tooltip,svg,x,y,width,height) {
  const bounds=svg.getBoundingClientRect();
  const pointX=bounds.left+x*bounds.width/width;
  const pointY=bounds.top+y*bounds.height/height;
  const maxLeft=document.documentElement.clientWidth-tooltip.offsetWidth-8;
  const maxTop=document.documentElement.clientHeight-tooltip.offsetHeight-8;
  const side=pointX+12<=maxLeft ? pointX+12 : pointX-tooltip.offsetWidth-12;
  tooltip.style.left=`${Math.max(8,Math.min(maxLeft,side))}px`;
  tooltip.style.top=`${Math.max(8,Math.min(maxTop,pointY-24))}px`;
}
function tooltipRow(label,value,color,detail) {
  const row=el('li',undefined,'chart-tooltip-row');
  const swatch=el('span',undefined,'chart-tooltip-swatch');
  swatch.style.backgroundColor=color;
  row.append(swatch,el('span',label),el('strong',value));
  if(detail)row.append(el('small',detail));
  return row;
}
function table(target,heads,rows){const t=el('table'),thead=el('thead'),tr=el('tr');for(const h of heads)tr.append(el('th',h));thead.append(tr);t.append(thead);const body=el('tbody');for(const row of rows){const tr=el('tr');for(const value of row){const cell=el('td');cell.append(value instanceof Node ? value : String(value));tr.append(cell);};body.append(tr);}t.append(body);$(target).replaceChildren(t);}
function action(label, handler) {
  const button = el('button', label, 'text-button');
  button.type = 'button';
  button.addEventListener('click', handler);
  return button;
}
function drill(changes) {
  apply({...state,...changes,...('term' in changes || 'topic' in changes ? {series:undefined} : {})});
  $('results-heading').focus();
}
function periodDrill(period) {
  drill({...drillPeriod(period, state),axis:'published'});
}
const unknownStates = new Set(['no_run','failed','unjudged']);
function external(text, value) {
  const url = articleURL(value);
  if (!url) return el('span', text);
  const link = el('a', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}
const publicationBasis = {
  publisher_explicit:'原文・タイムゾーン明記', publisher_calendar:'原文の記載日',
  m_api_timestamp:'M API提供日時・JST', m_api_csv_calendar:'M APIのCSV記載日・タイムゾーン未確認',
  rss_explicit:'RSS掲載日時', sitemap_explicit:'サイトマップ掲載日時', unknown:'根拠なし', conflict:'証拠の不一致',
};

let chartRows, chartWidth;
const chartContainer = $('chart');
const measuredChartWidth = () => Math.max(240, chartContainer.clientWidth || 960);

function chart(rows) {
  chartRows = rows;
  const width = chartWidth = measuredChartWidth();
  const height = width < 500 ? 236 : 290;
  const top = 22, bottom = height - 34, right = width - 14;
  const mode = $('media-scale').value;
  $('media-scale-note').hidden = mode !== 'log';
  const {transform, maximum} = mediaChartScale(rows, mode);
  const ticks = mode === 'linear' ? Math.min(4, maximum) : 4;
  const step = mode === 'linear' ? Math.ceil(maximum / ticks) : maximum / ticks;
  const left = Math.max(35, fmt(ticks * step).length * 8 + 12);
  const xAt = i => rows.length <= 1 ? (left + right) / 2 : left + i * (right - left) / (rows.length - 1);
  const yAt = value => bottom - (bottom - top) * value / (ticks * step);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', '記事掲載日基準の'+countLabel());
  function node(tag, attrs, text, parent = svg) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) n.setAttribute(key, value);
    if (text !== undefined) n.textContent = text;
    parent.append(n);
    return n;
  }

  for (let i = 0; i <= ticks; i++) {
    const y = yAt(i * step);
    node('line', {x1:left, y1:y, x2:right, y2:y, class:'chart-grid'});
    node('text', {x:left-7, y:y+4, 'text-anchor':'end'}, fmt(i * step));
  }
  const last = rows.length - 1;
  const tickStride = Math.max(1, Math.ceil(135 * Math.max(1,last) / (right-left)));
  const dateTicks = last >= 0 ? [0] : [];
  for (let index = tickStride; index <= last-tickStride; index += tickStride) dateTicks.push(index);
  if (last > 0) dateTicks.push(last);
  for (const index of dateTicks) {
    const x = xAt(index);
    const anchor = last === 0 ? 'middle' : index === 0 ? 'start' : index === last ? 'end' : 'middle';
    node('line', {x1:x, y1:top, x2:x, y2:bottom+5, class:'chart-grid chart-date-grid'});
    node('text', {x, y:bottom+21, 'text-anchor':anchor, class:'chart-date-label'}, rows[index].date);
  }

  const points = rows.map((row,index)=>{
    const known = isMediaObservation(row);
    return {row,index,x:xAt(index),y:known ? yAt(transform(row.occurrences)) : null,known};
  });
  if (!points.some(point=>point.known)) {
    node('text', {x:(left+right)/2,y:(top+bottom)/2,'text-anchor':'middle'}, 'データなし');
  }
  let segment = [];
  function drawSegment() {
    if (segment.length > 1) node('polyline', {
      points:segment.map(({x,y})=>`${x},${y}`).join(' '), class:'chart-series',
    });
    segment = [];
  }
  for (const point of points.filter(p=>p.known)) {
    if (segment.length && point.index !== segment.at(-1).index + 1) drawSegment();
    segment.push(point);
  }
  drawSegment();
  const guides = node('g', {class:'chart-guides', visibility:'hidden', 'aria-hidden':'true'});
  const vertical = node('line', {}, undefined, guides);
  const horizontal = node('line', {}, undefined, guides);
  const markers = node('g', {class:'chart-markers', 'aria-hidden':'true'});
  const targets = node('g', {});
  const tooltip = chartTooltip('publication-tooltip');

  const selected = selectedMediaSeries(dataset,state);
  const terms = dataset.terms.filter(term=>selected.has(term.id));
  const theme = dataset.themes.find(row=>row.id===state.topic);
  const termLabel = terms.length===1 ? seriesLabel(terms[0]) : theme ? theme.label+'の合計' :
    terms.length===dataset.terms.length ?
      (edition === 'english' ? '17系列のいずれかに一致' : '正式17語の合計') : '選択系列の合計';
  const siteLabel = state.site==='all' ? null : dataset.sites.find(s=>s.id===state.site).label;
  $('media-legend').replaceChildren(tooltipRow(termLabel,'','#006b59'));
  const dateLabel = state.grain==='day' ? '記事掲載日' : '記事掲載日（集計期間開始）';
  const dayOf = row => row.date.length === 7 ? row.date+'-01' : row.date;
  let active, pinned;
  function hide() {
    if (active) {
      active.marker?.classList.remove('active');
      active.target.removeAttribute('aria-describedby');
    }
    active = null;
    tooltip.hidden = true;
    guides.setAttribute('visibility','hidden');
  }
  function show(point) {
    if (active===point) {
      tooltip.classList.toggle('pinned',pinned===point);
      return;
    }
    hide();
    active = point;
    const {row,x,y,marker,target} = point;
    marker?.classList.add('active');
    const lines = [[vertical,{x1:x,x2:x,y1:top,y2:bottom}]];
    if (point.known) lines.push([horizontal,{x1:left,x2:right,y1:y,y2:y}]);
    for (const [line, attrs] of lines) {
      for (const [key,value] of Object.entries(attrs)) line.setAttribute(key,value);
    }
    guides.setAttribute('visibility','visible');
    horizontal.setAttribute('visibility',point.known?'visible':'hidden');
    const details = [
      ...periodHeading(row.period,state.grain,'掲載日基準'),
      el('div','中国メディア・記事掲載日ベース・'+countLabel()),
    ];
    const close = action('閉じる',()=>{pinned=null;hide();});
    close.className='chart-tooltip-close';
    details.push(close);
    const summary=el('ul');
    summary.append(tooltipRow(termLabel,point.known ? `${fmt(row.occurrences)}${edition === 'english' ? '件' : '回'}` : '欠測・未確認','#006b59'));
    details.push(summary);
    if (point.known && mode !== 'linear') details.push(el('div',
      `${mode === 'log' ? 'log₁₀(1＋実数)' : '正規化指数'} ${transform(row.occurrences).toFixed(2)}`));
    if (row.period.days>1) details.push(el('div',`保存観測を確認した掲載日 ${row.observedDays}／${row.period.days}日（収集の網羅性は未確認）`));
    if (siteLabel) details.push(el('div', `媒体：${siteLabel}`));
    if (terms.length > 1) {
      const hits = terms.filter(t=>row.termOccurrences[t.id] > 0);
      if (hits.length) {
        const list = el('ul');
        for (const term of hits) list.append(el('li', `${seriesLabel(term)}：${fmt(row.termOccurrences[term.id])}${edition === 'english' ? '件' : '回'}`));
        details.push(list);
      }
    }
    tooltip.replaceChildren(...details);
    tooltip.hidden = false;
    tooltip.classList.toggle('pinned',pinned===point);
    positionTooltip(tooltip,svg,x,y ?? bottom,width,height);
    target.setAttribute('aria-describedby', tooltip.id);
  }

  function toggle(point) {
    if (pinned===point) {pinned=null; hide();}
    else {pinned=point; show(point);}
  }
  svg.addEventListener('touchend',event=>{
    const touch = event.changedTouches[0];
    const bounds = svg.getBoundingClientRect();
    const x = (touch.clientX - bounds.left) * width / bounds.width;
    const y = (touch.clientY - bounds.top) * height / bounds.height;
    if (y < top-10 || y > bottom+10) return;
    const point = points.find(p=>x >= p.xStart && x <= p.xEnd);
    if (!point) return;
    event.preventDefault();
    toggle(point);
  }, {passive:false});

  for (const [i,point] of points.entries()) {
    const {row,index,x,y} = point;
    if(point.known)point.marker = node('circle', {cx:x,cy:y,r:4.5,class:'chart-marker'}, undefined, markers);
    const target = point.target = node('g', {
      class:'chart-point', role:'button', tabindex:i===0 ? 0 : -1,
      'aria-label':`${dateLabel} ${dayOf(row)}、${termLabel}、${point.known ? fmt(row.occurrences)+(edition === 'english' ? '件' : '回') : '欠測・未確認'}${siteLabel ? '、'+siteLabel : ''}`,
    }, undefined, targets);
    const xStart = point.xStart = index===0 ? left-12 : (xAt(index-1)+x)/2;
    const xEnd = point.xEnd = index===rows.length-1 ? right+12 : (x+xAt(index+1))/2;
    node('rect', {x:xStart,y:top-10,width:xEnd-xStart,height:bottom-top+20,fill:'transparent'}, undefined,target);
    target.addEventListener('pointerenter',event=>{
      if (event.pointerType==='touch') return;
      if (pinned!==point) pinned=null;
      show(point);
    });
    target.addEventListener('pointerleave',()=>{if (!pinned && document.activeElement!==target) hide();});
    target.addEventListener('focus',()=>{pinned=null; show(point);});
    target.addEventListener('blur',()=>{if (!pinned) hide();});
    target.addEventListener('click',event=>{
      if (event.pointerType!=='touch') toggle(point);
    });
    target.addEventListener('keydown',event=>{
      const keys = ['ArrowLeft','ArrowRight','Home','End','Escape','Enter',' '];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      if (event.key==='Escape') {pinned=null; hide(); return;}
      if (event.key==='Enter' || event.key===' ') {show(point); return;}
      const next = {ArrowLeft:Math.max(0,i-1),ArrowRight:Math.min(points.length-1,i+1),
                    Home:0,End:points.length-1}[event.key];
      target.setAttribute('tabindex',-1);
      points[next].target.setAttribute('tabindex',0);
      points[next].target.focus();
    });
  }
  chartContainer.replaceChildren(svg,tooltip);
}
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => {
    if (chartRows && measuredChartWidth()!==chartWidth) chart(chartRows);
  }).observe(chartContainer);
}
const overviewSource = {
  rss_description:'RSS配信概要',html_meta_description:'HTMLメタ概要',
  body_excerpt:'保存済み本文抜粋',listing_description:'公開一覧の概要',match_context:'一致語句周辺の抜粋',
};
const articlePageSize = 10;
let dataset, state, articles, articlePage, printGroups = [];
let edition = 'china';
const countLabel = () => edition === 'english' ? '一致記事数' : '出現回数';
function editionURL(filters = {}) {
  const params = new URLSearchParams(toURL(filters).slice(1));
  if (edition === 'english') params.set('edition', edition);
  return '?' + params.toString();
}
function articleCard(article) {
  const card = el('article', undefined, 'article');
  const site = dataset.sites.find(s=>s.id===article.site);
  const heading = el('h3');
  heading.append(external(article.title, article.url));
  card.append(el('small', site.label),heading);
  for (const id of new Set(article.matches.map(match=>match.term_id))) {
    card.append(el('span',seriesLabel(dataset.terms.find(term=>term.id===id)),'tag'));
  }
  card.append(
    el('p',article.m_api_csv && !article.body_ok && !article.matches.length
      ? '本文一致未確認'
      : edition === 'english' ? `${article.matches.length}系列に一致` : `出現 ${article.matches.reduce((sum,match)=>sum+match.occurrences,0)}回`),
    el('p',`記事掲載日 ${article.published_day || '未確認'}${article.publication_basis ? '（' + publicationBasis[article.publication_basis] + '）' : ''} ／ 初回観測 ${date(article.first_seen_at)}`),
    el('p',`${article.m_api_csv ? 'M API（手動CSV）' : ({openai:'OpenAI補完',openai_multiple:'複数経路（OpenAIで初回発見）',multiple:'複数経路',m_api:'M APIで初回発見'})[article.discovery] || '通常収集'} ／ ${article.body_ok?'本文抽出済み':article.body_received?'部分テキスト':article.attempted?'本文取得・抽出未完了':'本文未確認'}`),
    el('p',article.overview?.text || '概要未取得'),
  );
  if (article.body_fetched_at) card.append(el('p',`直近の本文取得成功 ${date(article.body_fetched_at)}`));
  if (!article.published_at && article.published_raw) {
    card.append(el('small','保存された日時の表記 '+article.published_raw));
  }
  if (article.overview?.text) card.append(el('small',overviewSource[article.overview.source]));
  const original = external('原文を開く',article.url);
  if (article.url) {
    original.className = 'original-link';
    card.append(original);
    const source = external(article.url,article.url);
    source.className = 'print-source';
    card.append(source);
  }
  return card;
}
function renderArticles(print = false) {
  const offset = print ? 0 : articlePage * articlePageSize;
  const end = print ? articles.length : Math.min(offset + articlePageSize, articles.length);
  $('article-count').textContent = articles.length ? `${fmt(offset+1)}–${fmt(end)}件 / 全${fmt(articles.length)}件` : '';
  $('article-pages').hidden = print || articles.length <= articlePageSize;
  $('previous').disabled = articlePage === 0;
  $('next').disabled = end === articles.length;
  $('articles').replaceChildren(...(articles.length ? articles.slice(offset,end).map(articleCard)
    : [el('p','選択条件で一致を確認できた記事はありません。','empty')]));
}
// Both media editions plot the aggregate of the chosen series. X plots
// each selected series using the same colors as its picker swatches.
const xPalette = ['#096958','#a33222','#175590','#734390','#8b5905','#126a82','#88245b','#42651c','#59431e',
  '#784331','#4374b8','#b2447d','#556b31','#087a85','#663f72','#a4501c','#4b5a8f','#506268'];

function monitorPicker(root, count, all, none, groups, onChange, signal) {
  let selected = new Set();
  function update(ids) {
    selected = new Set(ids);
    let themes = 0;
    for (const group of controls) {
      const size = group.series.filter(({id,input}) => (input.checked = selected.has(id))).length;
      if (group.theme && size) themes++;
      group.input.checked = size === group.series.length;
      group.input.indeterminate = size > 0 && size < group.series.length;
    }
    count.textContent = (groups.some(group=>group.theme) ? `${themes}テーマ・` : '') + `${selected.size}系列を選択中`;
    all.disabled = selected.size === groups.reduce((n, group)=>n+group.series.length,0);
    none.disabled = selected.size === 0;
  }
  function choose(ids) {
    update(ids);
    onChange(new Set(selected));
  }
  function checkbox(label, color, change) {
    const item = el('label',undefined,'selection-option');
    const input = el('input');
    input.type = 'checkbox';
    input.addEventListener('change',()=>change(input.checked));
    item.append(input);
    if (color) {
      const swatch = el('span',undefined,'selection-swatch');
      swatch.style = 'background-color:'+color;
      swatch.setAttribute('aria-hidden','true');
      item.append(swatch);
    }
    item.append(el('span',label));
    return {item,input};
  }
  function toggle(series, checked) {
    const ids = new Set(selected);
    for (const {id} of series) checked ? ids.add(id) : ids.delete(id);
    choose(ids);
  }
  const controls = groups.map(({theme,label,series,words}) => {
    const card = el('div',undefined,'selection-group');
    const grouped = series.length > 1;
    const parent = checkbox(label,series[0].color,checked=>toggle(series,checked));
    card.append(parent.item);
    const children = grouped ? el('details',undefined,'selection-details') : null;
    if (children) {
      children.append(el('summary','系列一覧'));
      card.append(children);
    }
    const items = children ? series.map(row => {
      const child = checkbox(row.label,row.color,checked=>toggle([row],checked));
      children.append(child.item);
      return {id:row.id,input:child.input};
    }) : [{id:series[0].id,input:parent.input}];
    if (words?.length) {
      const details = el('details',undefined,'selection-details');
      details.append(el('summary','公開監視ワード'),el('p',words.join(' ／ ')));
      card.append(details);
    }
    return {card,theme,input:parent.input,series:items};
  });
  root.replaceChildren(...controls.map(row=>row.card));
  all.addEventListener('click',()=>choose(groups.flatMap(group=>group.series.map(row=>row.id))),{signal});
  none.addEventListener('click',()=>choose([]),{signal});
  return {update,selected:()=>new Set(selected)};
}

let mediaPicker, mediaPickerEvents;
function setupMediaPicker() {
  mediaPickerEvents?.abort();
  mediaPickerEvents = new AbortController();
  const groups = dataset.themes.map(theme => {
    const members = dataset.terms.filter(term=>term.topic===theme.id);
    return {
      theme:true,label:theme.label,
      series:members.map(term=>({id:term.id,label:seriesLabel(term),color:'#006b59'})),
      words:theme.expressions,
    };
  }).filter(group=>group.series.length);
  mediaPicker = monitorPicker($('theme-groups'),$('media-selection-count'),
    $('media-select-all'),$('clear-theme'),groups,
    ids=>apply({...state,...mediaSelection(dataset,ids)}),mediaPickerEvents.signal);
}

function matrixButton(site,cell) {
  const keyword = dataset.themes.find(theme=>theme.id===cell.theme);
  const button = action(fmt(cell.count),()=>drill({site:site.id,topic:cell.theme}));
  button.setAttribute('aria-label',`${site.label}、${keyword.label}、${fmt(cell.count)}件の記事`);
  return button;
}
function render(){const result=aggregate(dataset,state);$('error').hidden=true;$('loading').hidden=true;$('content').hidden=false;
mediaPicker.update(selectedMediaSeries(dataset,state));
for(const k of ['start','end','site','term','topic','grain','axis','route','sort'])$(k).value=state[k];
for(const b of $('presets').children)b.setAttribute('aria-pressed',String(b.dataset.preset===state.preset));
$('updated').textContent=date(dataset.metadata.generated_at_jst);$('latest').textContent='選択媒体・期間終端までの最新収集成功: '+date(result.latestSuccess);
$('period-note').textContent = `${state.start} 〜 ${state.end}（${state.axis==='published'?'記事掲載日':'初回観測日・JST'}）`;
const spot = edition === 'english' ? dataset.partial_spots?.at(-1) : null;
const spotNote = $('english-partial-spot');
spotNote.hidden = !spot;
if (spot) {
  spotNote.textContent = `部分集計（全7媒体・JST） ${spot.start.slice(0, 10)} ${spot.start.slice(11, 19)} 〜 ${spot.end.slice(11, 19)}。期間内の発見 ${fmt(spot.dated_articles)}記事、本文照合済み ${fmt(spot.checked_articles)}記事、全系列OR一致 ${fmt(spot.matched_articles)}記事。${spot.saturated ? '検索上限に達したため、この時間帯も一部のみです。' : ''}終了時刻より後はこの集計では未確認です。`;
}
const searchCoverage = $('english-search-coverage');
searchCoverage.hidden = edition !== 'english' || !dataset.search_coverage;
$('english-search-periods').hidden = searchCoverage.hidden;
if (!searchCoverage.hidden) {
  const coverage = {complete: 0, partial: 0, unverified: 0}, periods = [];
  const labels = {complete: '検索済み', partial: '一部検索', unverified: '未確認'};
  for (const row of dataset.search_coverage) {
    if (row.day < state.start || row.day > state.end) continue;
    coverage[row.state]++;
    const previous = periods.at(-1);
    if (previous?.state === row.state) previous.end = row.day;
    else periods.push({start: row.day, end: row.day, state: row.state});
  }
  searchCoverage.textContent = `選択期間のM API検索状況（完了済みUTC日） 検索済み ${fmt(coverage.complete)}日 ／ 一部検索 ${fmt(coverage.partial)}日 ／ 未確認 ${fmt(coverage.unverified)}日。記事の集計には保存済みの観測を表示します。`;
  $('english-search-period-list').replaceChildren(...periods.map(row =>
    el('li', `${row.start}${row.start === row.end ? '' : ' 〜 ' + row.end}　${labels[row.state]}`)));
}
$('clear-filters').disabled = ['site','term','topic','route'].every(key=>state[key]==='all');
const selectedLabel = id => $(id).selectedOptions[0].textContent;
$('print-filters').textContent = [
  $('period-note').textContent,
  selectedLabel('site'), selectedLabel('term'), selectedLabel('topic'),
  selectedLabel('route'), selectedLabel('axis'), selectedLabel('grain'),
].join(' ／ ');
$('axis-note').textContent = edition === 'english' ? '記事掲載日基準で、本文が一致した記事を集計します。同じURLは1件です。' : '記事掲載日基準で、保存済みの正式17語の出現回数を集計しています。掲載日不明・矛盾の記事はグラフに含めません。';
const monthly = new Map();
for (const row of [...dataset.cohorts, ...dataset.articles]) {
  if (!includesRoute(row,state.route) || !row.published_day || row.published_day < state.start || row.published_day > state.end
      || (state.site !== 'all' && row.site !== state.site)) continue;
  const key = row.published_day.slice(0, 7) + ' ' + row.site;
  monthly.set(key, (monthly.get(key) || 0) + row.count);
}
const progressRows = ['openai','m_api'].includes(state.route) ? [] : dataset.backfill_months || [];
const backfill = new Map(progressRows.map(row => [row.month + ' ' + row.site, row]));
const progressCells = progress => [
  progress?.candidates ?? '—', progress?.pending ?? '—', progress?.extracted ?? '—',
  progress?.failed ?? '—', progress?.forbidden ?? '—',
  progress?.attempted ? pct(100 * progress.extracted / progress.attempted) : '—',
];
const months = [];
for (const month = new Date(state.start.slice(0, 7) + '-01T00:00Z');
     month.toISOString().slice(0,7) <= state.end.slice(0,7);
     month.setUTCMonth(month.getUTCMonth() + 1)) {
  const label = month.toISOString().slice(0,7);
  for (const site of result.sites) {
    const key = label + ' ' + site.id;
    const progress = backfill.get(key);
    months.push([label, site.label, monthly.get(key) ?? '保存未確認',
      ...progressCells(progress)]);
  }
}
for (const row of progressRows.filter(row => row.month === null)) {
  if (state.site !== 'all' && row.site !== state.site) continue;
  months.push(['日付不明', result.sites.find(site => site.id === row.site)?.label || row.site,
    '—', ...progressCells(row)]);
}
table('monthly-coverage', ['月（JST）', '媒体', '公開月別の保存記事', '遡及候補', '未処理・再試行', '本文成功', '未成功', '取得禁止', '本文成功率'], months);
const s = result.summary;
const matchValue = n => n || result.matchingKnown ? n : null;
$('metrics').replaceChildren(...[
  ['発見・観測記事数', s.observed, '同じURLは1記事'],
  ['一致確認済み記事数', matchValue(s.matched), '保存した一致証拠がある記事'],
  edition === 'english' ? ['系列別一致の合計', matchValue(s.occurrences), '記事ごとに同じ系列は1件'] : ['確認済み出現回数', matchValue(s.occurrences), '記事・語句・照合箇所ごとの集計'],
  ['本文未確認記事数', s.unjudged, `未試行 ${fmt(s.unattempted)} ／ 試行済み・未成功 ${fmt(s.attemptedUnresolved)}`],
].map(([label, n, definition]) => {
  const box = el('div', undefined, 'metric');
  box.append(el('span', label), el('strong', fmt(n)), el('small', definition));
  return box;
}));
$('scope').textContent=`${dataset.metadata.state_definition} ${state.series!==undefined||state.term!=='all'||state.topic!=='all'?'語句・テーマ指定中の観測母数は、その条件で一致が確認できた記事に限定します。':''} HTTP取得成功率 ${pct(s.httpRate)} ／ 抽出成功率 ${pct(s.extractRate)} ／ 累積取得試行 ${fmt(s.attempts)}件。本文対象外 ${fmt(s.bodyNA)}記事。`;
$('chart-label').textContent='記事掲載日基準 · '+countLabel()+' · '+({day:'日別',week:'週別',month:'月別'}[state.grain]);
if (selectedMediaSeries(dataset,state).size) chart(edition === 'english' ? result.publicationSeries.map(row => ({...row, occurrences: row.matched})) : result.publicationSeries);
else {
  chartRows = null;
  $('media-legend').replaceChildren();
  $('chart').replaceChildren(el('p','表示する系列を選択してください。'));
}
const undated = result.unassignedPublication;
$('publication-unassigned').textContent = `掲載日不明・矛盾 ${fmt(undated.observed)}記事 ／ 保存済み一致 ${fmt(undated.matched)}記事${edition === 'english' ? '' : '・'+fmt(undated.occurrences)+'回'}（選択中の媒体・語句・発見経路。期間に割り当てられません）`;
table('series-table',['掲載日・集計期間開始','保存記事の状態',countLabel()],result.publicationSeries.map(r=>[
  action(r.date,()=>periodDrill(r.date)),
  ({saved:'保存記事あり',no_run:'掲載記事の保存未確認',unjudged:'発見済み・一致未確認'})[r.collectionState],
  unknownStates.has(r.collectionState)?'未確認':fmt(edition === 'english' ? r.matched : r.occurrences),
]));
table('matrix',['媒体',...dataset.themes.map(theme=>theme.label)],result.matrix.map(({site,cells})=>[
  action(site.label,()=>drill({site:site.id})),
  ...cells.map(cell=>cell.count === null ? (cell.active ? '—' : '対象外') :
    matrixButton(site,cell)),
]));
const backfillLabels = {scheduled:'定期探索・取得',restricted:'取得制限',inactive:'稼働未確認',not_configured:'設定なし'};
const discoveryLabels = {allowed:'探索許可',discovered:'候補を発見',sampled:'少量試験',unavailable:'入口応答未確認',forbidden:'入口制限'};
table('sites',['媒体','種別','通常収集','バックフィル','最終成功（通常）','最終本文成功（遡及）','観測状況'],result.sites.map(site=>[
  action(site.label,()=>drill({site:site.id})),
  site.collection?.kind==='rss' ? 'RSS' : 'Web',
  labels[site.status],
  [backfillLabels[site.collection?.backfill_status],discoveryLabels[site.collection?.discovery_status]].filter(Boolean).join(' ／ '),
  date(site.latest_success_at),date(site.collection?.latest_backfill_success_at),
  site.collection?.official_url ? external(site.coverage+' ／ 公式サイト',site.collection.official_url) : site.coverage,
]));
articles = result.articles;
articlePage = 0;
renderArticles();
$('limits').replaceChildren(...[dataset.metadata.time_definition,dataset.metadata.occurrence_definition,...dataset.metadata.limitations].map(s=>el('li',s)));$('version').textContent=dataset.metadata.dictionary_version;$('dictionary').textContent=dataset.terms.map(seriesLabel).join(' ／ ');$('dictionary').hidden = $('dictionary-version').hidden = dataset.public_watch_words === false;
history.replaceState(null,'',editionURL(state));
$('print-url').textContent = new URL(editionURL({...state, preset:'custom'}), location.href).href;
}
$('media-scale').addEventListener('change', () => { if (chartRows) chart(chartRows); });
function apply(input){try{state=resolveState(input,dataset);render();}catch(e){$('error').hidden=false;$('error').textContent=e.message;}}
const statusLabels = {normal:'正常', warning:'注意', error:'異常', unknown:'状態未確認'};
const statusEditions = {china:'簡体字', english:'英語', x:'日本語X'};
const statusMaxAge = 4 * 60 * 60 * 1000;
let statusTimer;

export function statusIsFresh(timestamp, now=Date.now()) {
  const age = now - Date.parse(timestamp);
  return age >= -300000 && age <= statusMaxAge;
}

function statusBadge(state) {
  const key = Object.hasOwn(statusLabels, state) ? state : 'unknown';
  return el('span', statusLabels[key], 'system-badge system-' + key);
}

function statusGraph(label, rows, key, fixedMax) {
  const card = el('figure', undefined, 'system-graph');
  card.append(el('figcaption', label));
  if (!rows.length) {
    card.append(el('p', '未確認', 'note'));
    return card;
  }
  const max = fixedMax || Math.max(1, ...rows.map(row => row[key]));
  const columns = el('div', undefined, 'system-bars');
  for (const row of rows) {
    const column = el('div', undefined, 'system-bar');
    const bar = el('meter');
    bar.setAttribute('min', '0');
    bar.setAttribute('max', max);
    bar.setAttribute('value', row[key]);
    bar.setAttribute('aria-label', row.day + ' ' + row[key]);
    column.append(el('span', fmt(row[key])), bar, el('small', row.day.slice(5).replace('-', '/')));
    columns.append(column);
  }
  card.append(columns);
  return card;
}

const operationReasons = {
  api_limit:'API利用枠による収集待ち',
  unobserved:'観測記録なし', observation_gap:'観測間隔に欠測あり',
  infrastructure:'Docker・DB・スケジューラーの観測結果',
  infrastructure_pending:'基盤の直近観測は正常。本日の観測は継続中。',
  executions:'定期収集の実行結果を確認', coverage:'対象データの保存状況を確認', schedule:'定期実行の停止を観測',
};
const operationMarks = {normal:'●',warning:'▲',error:'×',unknown:'·'};
let operationLength=30;
let operationSignature;

function drawOperationHistory(data, now, fresh) {
  const view=operationHistory(data?.history, operationLength, new Date(now), fresh);
  const signature=JSON.stringify(view);
  if(signature===operationSignature) return;
  operationSignature=signature;
  const grid=el('table',undefined,'operation-grid');
  const header=el('tr');
  header.append(el('th','系列'));
  const edge=(day,index)=>index===0 || day.endsWith('-01');
  view.days.forEach((day,index)=>{
    const cell=el('th',undefined,edge(day,index)?'operation-month':undefined);
    cell.setAttribute('scope','col');
    cell.setAttribute('aria-label',day);
    if(edge(day,index)) cell.append(el('span',day.slice(5,7)+'月'));
    header.append(cell);
  });
  const head=el('thead');
  head.append(header);
  const body=el('tbody');
  for(const [key,label] of Object.entries(operationSeries)){
    const line=el('tr');
    const heading=el('th',label);
    heading.setAttribute('scope','row');
    line.append(heading);
    view.rows[key].forEach((row,index)=>{
      const cell=el('td',undefined,edge(row.day,index)?'operation-month':undefined);
      const button=el('button',operationMarks[row.state],'operation-cell system-'+row.state);
      button.type='button';
      const text=[label, row.day+' JST', statusLabels[row.state], operationReasons[row.reason],
        '最終観測 '+date(row.observed_at), '対象ジョブ '+fmt(row.jobs)+(row.jobs==null?'':'枠（成功 '+row.succeeded+'枠）'),
        '収集状況 '+(row.target==null?'未確認':row.filled+' / '+row.target)].join(' ／ ');
      button.setAttribute('aria-label',text);
      const show=()=>{$('operation-detail').textContent=text;};
      for(const event of ['mouseenter','focus','click']) button.addEventListener(event,show);
      cell.append(button);
      line.append(cell);
    });
    body.append(line);
  }
  grid.append(head,body);
  const scroll=$('operation-grid');
  scroll.replaceChildren(grid);
  scroll.scrollLeft=scroll.scrollWidth;
  $('operation-detail').textContent='日付のセルを選ぶと観測の詳細を表示します。';
  $('operation-legend').replaceChildren(...Object.keys(statusLabels).map(key=>
    el('span',operationMarks[key]+' '+statusLabels[key]+' '+view.states[key],'system-badge system-'+key)));
  $('operation-reasons').textContent=Object.entries(view.reasons).map(([reason,count])=>
    (operationReasons[reason] ?? '理由未確認')+' '+count+'系列日').join(' ／ ');
  const rate=([part,total])=>total ? pct(100*part/total)+'（'+part+' / '+total+'）' : '未確認（0 / 0）';
  const metrics=[
    ['基盤の正常日率',rate(view.infra),'正常日 ÷ 判定できた終了済みJST日。正常日は4時間帯ごとに正常観測があり、注意・異常がない日。'],
    ['定期収集ジョブの成功率',rate(view.jobs),'成功のみを観測した枠 ÷ 結果を観測した定期実行枠。未確認の枠と長期バックフィルを除く。'],
    ['データ取得充足率',rate(view.coverage),'充足した対象 ÷ 確認対象。メディアは各1 UTC日、日本語Xは前JST日の18系列。保存済み0件も充足に含む。'],
    ['連続正常稼働日数',view.streak+'日','表示期間内で直近の終了済みJST日から連続する基盤の正常日。未確認・注意・異常で中断。'],
  ];
  $('operation-metrics').replaceChildren(...metrics.map(([label,value,definition])=>{
    const card=el('div',undefined,'system-resource');
    card.append(el('strong',label),el('b',value),el('small',definition));
    return card;
  }));
  for(const length of [30,90]) $('operation-'+length).setAttribute('aria-pressed',String(length===operationLength));
}

function drawSystem(chinese) {
  const data = chinese.system_status;
  const now = Date.now();
  const fresh = statusIsFresh(data?.generated_at, now) && statusIsFresh(data?.observed_at, now);
  drawOperationHistory(data,now,fresh);
  $('system-overview').replaceChildren(statusBadge(fresh ? data.state : 'unknown'));
  $('system-details').hidden = !fresh;
  $('system-updated').textContent = 'ダッシュボードデータ更新（JST） ' + date(chinese.metadata.generated_at_jst) +
    (data ? ' ／ 状態観測 ' + date(data.observed_at) + ' ／ 状態生成 ' + date(data.generated_at) : '');
  if (!fresh) return;
  const dbFresh = statusIsFresh(data.database_at, now);
  const jobs = {china:'簡体字 News', english:'英語 News', x:'日本語X 日次', web:'Web遡及収集',
    history:'日本語X 長期取得', publish:'集計・GitHub Pages転送'};
  const elapsed = value => {
    if (!value) return '未確認';
    const hours = Math.floor(Math.max(0, now - Date.parse(value)) / 3600000);
    return hours >= 24 ? Math.floor(hours / 24) + '日 ' + (hours % 24) + '時間' : hours + '時間';
  };
  $('system-resources').replaceChildren(...Object.entries({cpu:'CPU', memory:'メモリ', disk:'ディスク'})
    .map(([key, label]) => el('div', label + '  ' + pct(data.resources[key]), 'system-resource')));
  const ru = dbFresh ? data.ru_x : null;
  const ruStatus = {complete:'正常',partial:'部分取得',api_limit:'API枠待ち',priority:'既存の通常収集待ち',
    unverified:'検索条件未確認',failed:'取得失敗'};
  const jobRows = [
    ['Web Scheduler', statusBadge(data.scheduler), '—', date(data.scheduler_run_at), data.scheduler_success_at
      ? date(data.scheduler_success_at) + '（' + elapsed(data.scheduler_success_at) + '前）' : '未確認'],
    ['PostgreSQL', statusBadge(data.postgres), '—', '—', '—'],
    ...Object.entries(jobs).map(([key, label]) => {
      const job = data.jobs[key];
      const confirmed = dbFresh || ['publish', 'history', 'web'].includes(key);
      return [label, statusBadge(confirmed ? job.state : 'unknown'),
        confirmed && job.reason ? operationReasons[job.reason] :
          job.running === null ? '未確認' : job.running ? '実行中' : '待機中',
        date(job.last_run_at), job.last_success_at ? date(job.last_success_at) + '（' + elapsed(job.last_success_at) + '前）' : '未確認'];
    }),
  ];
  if (data.ru_x) {
    const labels={complete:'normal',partial:'warning',api_limit:'warning',priority:'warning',failed:'error'};
    jobRows.push(['国内X（RU）',statusBadge(ru ? labels[ru.state] || 'unknown' : 'unknown'),
      ru ? ruStatus[ru.state] : '未確認',date(ru?.at),date(ru?.updated_at)]);
  }
  table('system-jobs', ['機能', '状態', '実行状況', '最終実行', '最終正常実行（JST）'], jobRows);
  const activity = dbFresh ? data.activity : {};
  const x = dbFresh ? data.x : null;
  $('system-ru-status').textContent = ru
    ? '通常収集 ／ ' + (ruStatus[ru.state] || '未確認') + ' ／ 最終実行 ' + date(ru.at) + ' ／ 最終取得 ' + date(ru.updated_at)
    : '未確認';
  $('system-ru-spot').textContent = dbFresh && chinese.ru_x ? ruSpotProgress(chinese.ru_x) : '';
  table('system-ru-days',['日付（JST）','取得済み','欠測','明示的0件'],
    ru ? ru.daily.map(row=>[row.day,row.missing===null ? '未確認' : row.saved+'／12',fmt(row.missing),row.missing===null ? '未確認' : row.zero]) : [['未確認']]);
  $('system-charts').replaceChildren(...['china', 'english', 'x'].map(key =>
    statusGraph(statusEditions[key], key === 'x' ? x?.daily || [] : activity[key]?.daily || [],
      key === 'x' ? 'saved' : 'urls', key === 'x' ? 18 : null)));
  const metrics = Object.entries(activity).flatMap(([key, edition]) =>
    Object.entries({'24':'24時間', '168':'7日間', '720':'30日間'}).map(([hours, period]) => {
      const row = edition.periods[hours];
      return [statusEditions[key], period, ...['urls','new','http_ok','http_failed','extracted','extraction_failed','matched']
        .map(field => fmt(row[field])), pct(row.extraction_rate)];
    }));
  table('system-media', ['版', '期間', 'URL発見', '新規記事', '取得成功', '取得失敗',
    '抽出成功', '抽出失敗', '一致記事', '抽出成功率'], metrics.length ? metrics : [['未確認']]);
  $('system-coverage').textContent = Object.entries(activity).map(([key, row]) =>
    statusEditions[key] + 'の直近7 UTC日（M API） ' + row.complete + '日完了・' + row.partial + '日部分・' +
      row.missing + '日未確認（未完了 ' + pct(100 * (row.partial + row.missing) / 7) + '）').join(' ／ ') || '記事検索範囲は未確認';
  const missing = x?.daily.reduce((total, row) => total + row.missing, 0);
  $('system-x-recent').textContent = x ? '直近24時間のAPI結果  成功 ' + x.success + ' ／ 部分 ' + x.partial +
    ' ／ 失敗 ' + x.failed + '。直近7日間の欠測率 ' + pct(100 * missing / 126) : '取得品質は未確認';
  table('system-x', ['日付（JST）', '取得済み（0件含む）', '欠測', '明示的0件'],
    x ? x.daily.map(row => [row.day, row.saved + '／18', row.missing, row.zero]) : [['未確認']]);
  const seriesNames = new Map((chinese.japanese_x?.terms || []).map(row => [row.id, seriesLabel(row)]));
  const cellLabels = {saved:'取得済み', zero:'0件', missing:'欠測'};
  const seriesRows = [0, ...Array.from({length:17}, (_, i) => i + 5)].map((id, column) =>
    [seriesNames.get(id) ?? (id === 0 ? 'OR全体' : '系列 ' + column),
      ...(x?.daily || []).map(row => cellLabels[row.cells?.[column]] ?? '未確認')]);
  table('system-x-series', ['系列', ...(x?.daily || []).map(row => row.day)],
    x ? seriesRows : [['未確認']]);
  const periodList = periods => periods.length ? periods.map(([a, b]) => a + ' ～ ' + b).join('、') : '—';
  const backfills = Object.entries(dbFresh ? data.backfill : {}).map(([key, row]) =>
    [statusEditions[key], statusBadge(row.state), row.start + ' ～ ' + row.end,
      fmt(row.saved) + '／' + fmt(row.total) + '（' + pct(100 * row.saved / row.total) + '）',
      fmt(row.total - row.saved),
      periodList(row.complete), periodList(row.missing), date(row.last_run_at)]);
  table('system-history', ['対象', '状態', '対象期間（終了日を除く）', '進捗', '未取得数', '取得済み期間', '未完了期間', '最終実行（JST）'],
    backfills.length ? backfills : [['未確認']]);
  const manual = Object.entries(dbFresh ? data.manual : {}).map(([key, row]) =>
    [statusEditions[key], statusBadge(row.state ?? 'unknown'),
      row.start ? row.start + ' ～ ' + row.end : '未確認', fmt(row.urls), fmt(row.attempted),
      row.attempted == null ? '未確認' : fmt(row.urls - row.attempted), fmt(row.succeeded),
      row.attempted ? pct(100 * row.succeeded / row.attempted) : '未確認', date(row.last_run_at)]);
  table('system-manual', ['対象', '状態', 'CSV掲載日の範囲', '保存URL数', '本文処理済み', '本文未試行',
    '本文取得成功', '成功率（処理済み）', '最終処理（JST）'],
    manual.length ? manual : [['未確認']]);
}

export async function start(){try{const response=await fetch(new URL('./data.json',import.meta.url),{cache:'no-cache'});if(!response.ok)throw Error('公開データの読込に失敗しました。');dataset=await response.json();dataset.themes ||= [...new Set(dataset.terms.map(t=>t.topic))].map(id=>({id,label:id}));if(dataset.metadata.schema_version!==1)throw Error('未対応のデータ形式です。');
const chinese = dataset;
const mediaStates = new Map();
const drawX = chinese.japanese_x ? setupJapaneseX(chinese) : null;
// A cached pre-migration response must never fall back to collection keywords.
const ruData = chinese.ru_x && {...chinese.ru_x, terms:chinese.ru_x.terms.map(({id,label}) =>
  ({id,label:label ?? (id === 0 ? 'OR全体' : '系列 '+id),chinese_term_id:null}))};
const drawRu = ruData ? setupJapaneseX({...chinese,japanese_x:ruData},'ru') : () => {
  $('ru-updated').textContent = '公開集計は未確認です。';
  $('ru-panel').querySelectorAll('.controls,.monitor-selection,details').forEach(node=>node.hidden=true);
};
$('china-tab').disabled = false;
$('english-tab').disabled = false;
$('x-tab').disabled = !drawX;

function setMediaOptions() {
for(const [id,rows] of [['site',dataset.sites.map(s=>[s.id,s.label])],['term',dataset.terms.map(t=>[String(t.id),seriesLabel(t)])],['topic',dataset.themes.map(t=>[t.id,t.label])]]){
  const select = $(id);
  select.replaceChildren(select.options[0]);
  for(const [value,label] of rows){const o=el('option',label);o.value=value;select.append(o);}
}
}

function showTab(key, useURL = false) {
  const englishMissing = key === 'english' && !chinese.english_media;
  if (['china','english'].includes(edition) && state && !useURL) mediaStates.set(edition,state);
  if (key !== edition) articles = null;
  $('english-unavailable').hidden = !englishMissing;
  $('china-panel').hidden = englishMissing || key === 'x' || key === 'ru' || key === 'status';
  $('status-panel').hidden = key !== 'status';
  $('x-panel').hidden = key !== 'x';
  $('ru-panel').hidden = key !== 'ru';
  for (const tab of ['china','english','x','ru','status']) {
    $(tab+'-tab').setAttribute('aria-pressed', String(tab === key));
  }
  trackTabView(key);
  if (statusTimer) clearInterval(statusTimer);
  if (key === 'status') {
    drawSystem(chinese);
    if (window.setInterval) statusTimer = window.setInterval(() => drawSystem(chinese), 60000);
    return;
  }
  if (key === 'x') { drawX(); return; }
  if (key === 'ru') { drawRu(); return; }
  edition = key;
  if (englishMissing) {
    history.replaceState(null,'',editionURL());
    return;
  }
  dataset = key === 'english' ? chinese.english_media : chinese;
  setMediaOptions();
  setupMediaPicker();
  if (useURL) {
    try {state=fromURL(location.search,dataset);}
    catch(e) {
      state=resolveState({},dataset);
      render();
      $('error').hidden=false;
      $('error').textContent='URLの条件が不正なため初期表示に戻しました。 '+e.message;
      return;
    }
  } else {
    state=resolveState(mediaStates.get(key) ?? {},dataset);
  }
  render();
}
for(const [value,label] of [['7','直近7日'],['30','直近30日'],['90','直近90日'],['6mo','直近6か月'],['365','直近1年間'],['all','全期間'],['custom','任意期間']]){const b=el('button',label);b.type='button';b.dataset.preset=value;b.addEventListener('click', () => {
  if (value === 'custom') $('start').closest('details').open = true;
  apply({...state, preset:value, grain:undefined});
});$('presets').append(b);}
$('filters').addEventListener('submit',event=>{event.preventDefault();apply({...state,...Object.fromEntries(['start','end','site','term','topic','grain','axis','route'].map(k=>[k,$(k).value]))});});
for(const id of ['start','end'])$(id).addEventListener('change',()=>apply({...state,preset:'custom',start:$('start').value,end:$('end').value,grain:undefined}));
for(const id of ['site','term','topic','grain','axis','route','sort'])$(id).addEventListener('change',()=>apply({...state,[id]:$(id).value,...(['term','topic'].includes(id)?{series:undefined}:{})}));
$('clear-filters').addEventListener('click',()=>apply({...state,site:'all',term:'all',topic:'all',route:'all',series:undefined}));
$('previous').addEventListener('click', () => { articlePage--; renderArticles(); });
$('next').addEventListener('click', () => { articlePage++; renderArticles(); });
$('fixed-link').addEventListener('click',()=>apply({...state,preset:'custom'}));
const urlEdition = () => new URLSearchParams(location.search).get('edition') === 'english' ? 'english' : 'china';
for(const length of [30,90]) $('operation-'+length).addEventListener('click',()=>{
  operationLength=length;
  drawSystem(chinese);
});
for (const tab of ['china','english','x','ru','status']) $(tab+'-tab').addEventListener('click', () => {
  if ($(tab+'-tab').getAttribute('aria-pressed') !== 'true') showTab(tab);
});
window.addEventListener('popstate',()=>showTab(urlEdition(),true));
$('monitor-tabs').hidden = false;
showTab(urlEdition(), true);
} catch(e) {
  clearInterval(statusTimer);
  $('loading').textContent = 'データを表示できません。';
  $('error').hidden = false;
  $('error').textContent = e.message;
  $('monitor-tabs').hidden = false;
  for (const tab of ['china', 'english', 'x', 'ru']) $(tab+'-tab').disabled = true;
  $('system-overview').replaceChildren(statusBadge('unknown'));
  $('system-details').hidden = true;
  $('system-updated').textContent = '';
  const statusTab = $('status-tab');
  statusTab.addEventListener('click', () => {
    $('china-panel').hidden = true;
    $('english-unavailable').hidden = true;
    $('x-panel').hidden = true;
    $('status-panel').hidden = false;
    for (const tab of ['china', 'english', 'x', 'ru', 'status']) {
      $(tab+'-tab').setAttribute('aria-pressed', String(tab === 'status'));
    }
    trackTabView('status');
  }, {once:true});
}}
function trackTabView(key) {
  try { window.monitorAnalytics?.(key); } catch {}
}
window.addEventListener('beforeprint', () => {
  if (articles) renderArticles(true);
  printGroups = [$('media-selection-list'), ...$('theme-groups').querySelectorAll('details')].filter(group=>!group.open);
  for (const group of printGroups) group.open = true;
  $('printed-at').textContent = '印刷日時（JST） ' + date(new Date());
});
window.addEventListener('afterprint',()=>{
  for (const group of printGroups) group.open = false;
  printGroups = [];
  if (articles) renderArticles();
});
if (!window.monitorAnalyticsFrame) start();

const ruSpotStart = '2026-09-21', ruSpotLastDay = '2026-11-29';

function ruSpotProgress(x) {
  const target = 70 * x.terms.length;
  const saved = x.daily.filter(row => row.day >= ruSpotStart && row.day <= ruSpotLastDay).length;
  return `履歴補完（${ruSpotStart} 〜 ${ruSpotLastDay} JST） 保存済み ${fmt(saved)}／${fmt(target)}セル、欠測 ${fmt(target-saved)}セル。`;
}

function setupJapaneseX(data, prefix='x') {
  const control = name => $(name.replace(/^x-/,prefix+'-'));
  const russian = prefix === 'ru';
  const x = data.japanese_x;
  const min = [x.coverage_start, x.daily[0]?.day].filter(Boolean).sort()[0] ?? data.metadata.generated_at_jst.slice(0,10);
  const previous = new Date(data.metadata.generated_at_jst.slice(0,10) + 'T00:00:00Z');
  previous.setUTCDate(previous.getUTCDate() - 1);
  const max = [min, previous.toISOString().slice(0,10), x.daily.at(-1)?.day ?? min].sort().at(-1);
  const start = control('x-start'), end = control('x-end');
  start.min = end.min = min;
  start.max = end.max = max;
  const period = control('x-period');
  function selectPeriod() {
    if (period.value === 'custom') return;
    if (russian && period.value === 'spot') {
      start.value = ruSpotStart;
      end.value = ruSpotLastDay;
      return;
    }
    const recent = new Date(max + 'T00:00:00Z');
    if (period.value !== 'all') recent.setUTCDate(recent.getUTCDate() - (Number(period.value) - 1));
    start.value = period.value === 'all' ? min : [min,recent.toISOString().slice(0,10)].sort().at(-1);
    end.value = max;
  }
  selectPeriod();
  period.addEventListener('change', () => { selectPeriod(); render(); });
  for (const input of [start,end]) input.addEventListener('change', () => { period.value = 'custom'; render(); });
  const collected = x.daily.length ? x.daily[0].day + ' 〜 ' + x.daily.at(-1).day : '未取得';
  control('x-updated').textContent = '集計の最終取得（JST） ' + date(x.updated_at) + ' ／ 対象日 ' + min + ' 〜 ' + max + ' ／ 保存済み ' + collected;
  if (russian) {
    const latest = x.daily.filter(row => row.day === max);
    const or = latest.find(row => row.term_id === 0);
    control('x-history-progress').textContent = `${max} JST ／ OR全体 ${fmt(or?.post_count)}件 ／ ${latest.length}／12系列取得。 ${ruSpotProgress(x)}`;
  }
  const historyEnd = '2026-11-24';
  if (!russian && x.coverage_start && x.coverage_start <= historyEnd) {
    const targetDays = (Date.parse(historyEnd) - Date.parse(x.coverage_start)) / 86400000 + 1;
    const targetCells = targetDays * x.terms.length;
    const savedCells = x.daily.filter(row => x.coverage_start <= row.day && row.day <= historyEnd).length;
    const missingCells = targetCells - savedCells;
    const status = missingCells ? '長期データを収集中' : '長期データの収集完了';
    control('x-history-progress').textContent = `${status}（${x.coverage_start} 〜 ${historyEnd} JST） 保存済み ${fmt(savedCells)}／${fmt(targetCells)}セル、欠測 ${fmt(missingCells)}セル。`;
  }
  control('x-limitations').replaceChildren(...x.limitations.map(note => el('li',note)));
  const colors = new Map(x.terms.map((term,i)=>[term.id,xPalette[i]]));
  const groups = x.terms.map(term => ({
    label:seriesLabel(term),
    series:[{id:term.id,label:seriesLabel(term),color:colors.get(term.id)}],
  }));
  const picker = monitorPicker(control('x-terms'),control('x-selection-count'),
    control('x-select-all'),control('x-select-none'),groups,render);
  picker.update(x.terms.filter(term=>russian ? term.id <= 3 : term.id === 0).map(term=>term.id));
  const inspector = control('x-day'), resultTable = control('x-table-details');
  let inspectDay = () => {};
  let dismissTooltip = () => {};
  let renderTable = () => {};
  inspector.addEventListener('input', () => inspectDay(Number(inspector.value),true));
  inspector.addEventListener('blur', () => dismissTooltip(false));
  inspector.addEventListener('keydown', event => {if(event.key==='Escape')dismissTooltip();});
  resultTable.addEventListener('toggle', () => { if (resultTable.open) renderTable(); });
  for (const id of ['x-grain','x-scale','x-comparison']) control(id).addEventListener('change',render);
  return render;

  function render() {
    const selected = picker.selected();
    const mode = control('x-comparison').value;
    const log = control('x-scale').value === 'log';
    if (!start.value || !end.value || start.value > end.value || !start.validity.valid || !end.validity.valid || !selected.size) {
      control('x-status').textContent = '有効な期間と監視系列を選択してください。';
      control('x-comparison-note').textContent = '';
      control('x-inspector').hidden = true;
      renderTable = () => {};
      dismissTooltip = () => {};
      if (russian) { $('ru-author-summary').textContent=''; $('ru-authors').replaceChildren(); }
      for (const id of ['x-chart','x-legend','x-table']) control(id).replaceChildren();
      return;
    }
    const grain = control('x-grain').value;
    const {dates,periods,series,missingDays} = japaneseXSeries(data,start.value,end.value,selected,mode,grain);
    control('x-status').textContent = `日別の欠測 ${fmt(missingDays)}セル。選択期間内に欠測日を含む週・月は空白になります。`;
    if (russian) {
      const observed = (x.author_periods || []).filter(row=>row.grain===grain);
      const range = observed.filter(row=>row.start_day>=start.value &&
        Date.parse(row.end_day)<=Date.parse(end.value)+86400000);
      const recent = range.at(-1);
      const latest = recent ? range.filter(row=>row.start_day===recent.start_day &&
        row.end_day===recent.end_day) : [];
      const overall = latest.find(row=>row.term_id===0);
      const previous = overall && observed.find(row=>row.term_id===0 && row.end_day===overall.start_day);
      const change = previous?.author_handles ? (overall.author_handles/previous.author_handles-1)*100 : null;
      control('x-author-summary').textContent = overall
        ? `OR全体のユニーク投稿アカウント（ハンドル基準） ${fmt(overall.author_handles)} ／ 1ハンドルあたり投稿 ${overall.author_handles ? (overall.post_count/overall.author_handles).toFixed(2) : '未確認'}`
          + (grain==='day' ? '' : ' ／ 前期比 '+pct(change))
        : 'ユニーク投稿アカウント（ハンドル基準）は選択期間で未取得です。';
      table('ru-authors',['対象期間（JST・終了日含まず）','系列','ユニーク投稿アカウント（ハンドル基準）'],
        latest.map(row=>[row.start_day+' ～ '+row.end_day,seriesLabel(x.terms.find(term=>term.id===row.term_id)),
          fmt(row.author_handles)]));
    }
    const rawNote = 'XはJSTの日本語投稿件数、中国メディアは保存記事の掲載日別の語句出現回数です。掲載日のタイムゾーンは日付の根拠に依存します。時系列の相関や先行だけでは因果関係や影響工作は判断できません。';
    const normNote = '表示期間内の系列ごとの最大値を100とし、全点0の系列は0、欠測日は欠測のまま表示します。';
    control('x-comparison-note').textContent = [mode !== 'x' && !russian ? rawNote : '', mode === 'normalized' ? normNote : '',
      log ? '対数軸は log₁₀(1＋値) を使い、0件を基線上に描きます。' : ''].filter(Boolean).join(' ');
    const svgNS = 'http://www.w3.org/2000/svg';
    function node(tag, attrs, parent, label) {
      const element = document.createElementNS(svgNS,tag);
      for (const [key,value] of Object.entries(attrs)) element.setAttribute(key,value);
      if (label !== undefined) element.textContent = label;
      if (parent) parent.append(element);
      return element;
    }
    const svg = node('svg',{viewBox:'0 0 800 310',role:'img','aria-label':'投稿件数の時系列'});
    const transform = log ? value => Math.log10(1 + value) : value => value;
    const invert = log ? value => 10 ** value - 1 : value => value;
    const top = series.reduce((n,line) => line.plotted.reduce((m,v) => Math.max(m, transform(v ?? 0)),n),1);
    for (const fraction of [0,.25,.5,.75,1]) {
      const y = 265 - fraction * 245;
      node('line',{x1:72,x2:780,y1:y,y2:y,class:'chart-grid'},svg);
      node('text',{x:65,y:y+4,'text-anchor':'end',class:'chart-date-label'},svg,
        Number(invert(top*fraction).toPrecision(3)).toLocaleString('ja-JP'));
    }
    const xx = index => dates.length === 1 ? 426 : 72 + index * 708 / (dates.length - 1);
    const indexes = new Set([0,Math.floor((dates.length-1)/2),dates.length-1]);
    for (const i of indexes) node('text',{x:xx(i),y:289,'text-anchor':i===0?'start':i===dates.length-1?'end':'middle',
      class:'chart-date-label'},svg,dates[i]);
    const legends = [];
    for (const line of series) {
      const color = colors.get(line.term);
      const stroke = {stroke:color,'stroke-width':2,'stroke-dasharray':line.chinese?'6 4':'none'};
      let path = '', connected = false;
      line.plotted.forEach((value,i) => {
        if (value === null) { connected = false; return; }
        const y = 265 - transform(value)*245/top;
        path += `${connected?'L':'M'}${xx(i)},${y} `;
        connected = true;
        if (dates.length <= 90 || (line.plotted[i-1] == null && line.plotted[i+1] == null)) {
          node('circle',{cx:xx(i),cy:y,r:2.5,fill:color},svg);
        }
      });
      node('path',{d:path,fill:'none',...stroke},svg);
      const legend = el('span');
      const swatch = node('svg',{width:22,height:12,'aria-hidden':'true'},legend);
      node('line',{x1:0,x2:22,y1:6,y2:6,...stroke},swatch);
      legend.append(document.createTextNode(line.label));
      legends.push(legend);
    }
    const guide = node('line',{x1:72,x2:72,y1:20,y2:265,class:'x-guide','aria-hidden':'true'},svg);
    const tooltip = chartTooltip(prefix+'-tooltip');
    control('x-chart').replaceChildren(svg,tooltip);
    control('x-legend').replaceChildren(...legends);
    const valueAt = (line,i) => line.values[i] === null ? '欠測' : mode === 'normalized'
      ? `${line.plotted[i].toFixed(1)}（${fmt(line.values[i])}）` : fmt(line.values[i]);
    let active, pinned=false;
    dismissTooltip = (force=true) => {
      if (pinned&&!force) return;
      pinned=false;
      tooltip.hidden=true;
    };
    const close = action('閉じる',()=>dismissTooltip());
    close.className='chart-tooltip-close';
    const totals = (line,i) => {
      const {known,missing,sum} = line.coverage[i];
      const unit = line.chinese ? '回' : '件';
      const value = !known ? '欠測' : `${fmt(sum)}${unit}`;
      const normalized = mode==='normalized' && line.plotted[i]!==null ? ` ／ 指数 ${line.plotted[i].toFixed(1)}` : '';
      const days = periods[i].days;
      const coverage = !known ? `未取得：${missingDateRanges(missing)}`
        : missing.length ? `部分集計：${known}日／${days}日取得済み。未取得：${missingDateRanges(missing)}`
        : days>1 ? `対象期間取得済み：${known}日／${days}日` : '取得済み';
      const source = line.chinese ? '中国メディア・記事掲載日ベースの語句出現回数' : 'M API・日本語X投稿件数（JST）';
      const label = line.term===0&&!line.chinese && !russian && data.public_watch_words !== false
        ? 'X · OR全体（17語）' : line.label;
      return tooltipRow(label,value+normalized,colors.get(line.term),`${source} ／ ${coverage}`);
    };
    inspectDay = (i,show=false) => {
      inspector.value = String(i);
      inspector.setAttribute('aria-valuetext', dates[i]);
      guide.setAttribute('x1',xx(i));
      guide.setAttribute('x2',xx(i));
      control('x-day-counts').replaceChildren(el('strong',dates[i] + '（JST）'),
        ...series.map(line => el('span',line.label + ' ' + valueAt(line,i))));
      if (!show) return;
      if (active!==i) {
        const list=el('ul');
        list.append(...series.map(line=>totals(line,i)));
        tooltip.replaceChildren(...periodHeading(periods[i],grain),close,list);
        tooltip.scrollTop=0;
        active=i;
      }
      tooltip.hidden=false;
      tooltip.classList.toggle('pinned',pinned);
      positionTooltip(tooltip,svg,xx(i),28,800,310);
    };
    inspector.max = String(dates.length - 1);
    inspectDay(dates.length - 1);
    control('x-inspector').hidden = false;
    const indexAt = event => {
      const bounds=svg.getBoundingClientRect();
      const chartX=(event.clientX-bounds.left)*800/bounds.width;
      return Math.min(dates.length-1,Math.max(0,Math.round((chartX-72)/708*(dates.length-1))));
    };
    svg.addEventListener('pointermove',event=>{
      if(event.pointerType==='touch'||pinned)return;
      const i=indexAt(event);
      if(active!==i||tooltip.hidden)inspectDay(i,true);
    });
    svg.addEventListener('pointerleave',()=>dismissTooltip(false));
    svg.addEventListener('click',event=>{
      const i=indexAt(event);
      if(pinned&&active===i) dismissTooltip();
      else {pinned=true;inspectDay(i,true);}
    });
    tooltip.addEventListener('keydown',event=>{
      if(event.key==='Escape')dismissTooltip();
    });
    let tableReady = false;
    renderTable = () => {
      if (tableReady) return;
      table(prefix+'-table',[grain === 'day' ? '日付（JST）' : '集計開始日（JST）',...series.map(line => line.label)],dates.map((day,i) =>
        [day,...series.map(line => valueAt(line,i))]));
      tableReady = true;
    };
    if (resultTable.open) renderTable();
  }
}
