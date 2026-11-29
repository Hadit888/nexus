import { impermanentLoss, liquidityScenario } from './scenario.mjs';
import { readWallet } from './wallet.mjs';

const element = id => document.getElementById(id);
const append = (parent,tag,text,className) => {
  const child = document.createElement(tag);
  child.textContent = text;
  if (className) child.className = className;
  parent.append(child);
  return child;
};
const usd = new Intl.NumberFormat('pl-PL',{style:'currency',currency:'USD',maximumFractionDigits:2});
const compact = new Intl.NumberFormat('pl-PL',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:2});
const number = new Intl.NumberFormat('pl-PL',{maximumFractionDigits:4});
const date = new Intl.DateTimeFormat('pl-PL',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Warsaw'});
const day = new Intl.DateTimeFormat('pl-PL',{dateStyle:'medium',timeZone:'UTC'});
const show = (value, formatter) => Number.isFinite(value) ? formatter(value) : 'Brak danych';
const pct = value => show(value,n => number.format(n)+'%');
const signed = value => (value > 0 ? '+' : '') + pct(value);
const dataUrl = (path,params) => '/api/' + path + '?' + new URLSearchParams(params);
const state = {mode:'live',loading:false,snapshot:null,chart:[],market:0,history:0,analysis:0};
const selectors = ['pool-a','pool-b'].map(element);
const chosen = index => state.snapshot?.pools.find(pool => pool.id === selectors[index].value);
const analystSelect = element('analyst-select');
const riskDetail = {
  stable:'Odchylenie od parytetu może zwiększyć udział słabszego aktywa w puli.',
  volatile:'Gdy relacja cen się zmienia, wartość pozycji może odbiegać od wartości samych trzymanych tokenów.',
  concentrated:'Po wyjściu ceny poza zakres pozycja może przestać naliczać opłaty i zostać skupiona w jednym aktywie.',
  classic:'Wariant stable lub volatile wymaga potwierdzenia w odczycie kontraktu.',
  unknown:'Brak danych pozwalających ustalić model ryzyka puli.',
};
const riskLabels = {stable:'Odchylenie od parytetu',volatile:'Zmiana relacji cen',concentrated:'Wyjście z zakresu',classic:'Typ do weryfikacji',unknown:'Brak oceny'};
const typeLabels = {stable:'Classic stable',volatile:'Classic volatile',concentrated:'Slipstream',classic:'Classic',unknown:'Do weryfikacji'};

async function api(url, options = {}) {
  const response = await fetch(url,options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Błąd źródła danych.');
  return data;
}

const classic = new Set(['classic','stable','volatile']);
const knownRisks = new Set(['stable','volatile','concentrated']);

function addTokenIcons(target,symbol) {
  const stack = append(target,'span','','token-stack');
  stack.setAttribute('aria-hidden','true');
  const tokens = symbol.split(/\s*\/\s*|–|\s+-\s+/).slice(0,2);
  for (const name of tokens) {
    const normalized = name.trim().toUpperCase();
    const tone = /^(USDC|USDBC|WETH|ETH)\b/.test(normalized) ? ' token-blue' : /^(AERO|CBBTC|BTC)\b/.test(normalized) ? ' token-gold' : '';
    append(stack,'span',normalized[0] || '·','token'+tone);
  }
}

function drawMetrics(pools) {
  const available = pools.filter(pool => Number.isFinite(pool.tvl));
  const total = available.reduce((sum,pool) => sum+pool.tvl,0);
  const apy = pools.map(pool => pool.total).filter(Number.isFinite);
  const apr = pools.map(pool => pool.feeApr).filter(Number.isFinite);
  const known = pools.filter(pool => knownRisks.has(pool.classification)).length;
  const metrics = element('metrics');
  metrics.replaceChildren();
  metrics.setAttribute('aria-busy',String(state.loading));
  const cards = [
    ['◈','Total Value Locked',available.length ? compact.format(total) : 'Brak danych',available.length < pools.length ? 'Suma dostępnych wartości' : 'W ramach katalogu'],
    ['▤','Available Pools',state.snapshot ? String(pools.length) : '—','Pule w wybranym trybie'],
    ['⌁','Estimated APR / APY',apy.length ? pct(Math.max(...apy)) : apr.length ? pct(Math.max(...apr)) : 'Brak danych',
      apy.length ? 'Najwyższy raportowany APY' : apr.length ? 'Najwyższy szacunek APR opłat' : 'Brak dostępnego APR i APY'],
    ['◇','Risk Overview',pools.length ? known+' / '+pools.length : '—','Pule z opisanym profilem IL','risk-metric'],
  ];
  for (const [icon,label,value,note,style] of cards) {
    const card = append(metrics,'article','','metric glass'+(style ? ' '+style : ''));
    const header = append(card,'div','','metric-top');
    append(header,'span',icon,'metric-icon').setAttribute('aria-hidden','true');
    append(header,'span',label);
    const amount = append(card,'strong',state.loading ? '' : value,state.loading ? 'skeleton' : undefined);
    if (state.loading) amount.setAttribute('aria-hidden','true');
    append(card,'small',state.loading ? 'Pobieranie danych…' : note);
  }
}

function drawMarket() {
  const pools = state.snapshot?.pools || [];
  const term = element('filter').value.trim().toLowerCase();
  const key = element('sort').value;
  const type = element('pool-type').value || 'all';
  const rows = pools.filter(pool => [pool.symbol,pool.strategy].some(text => text.toLowerCase().includes(term))
    && (type === 'all' || (type === 'classic' ? classic.has(pool.classification) : pool.classification === type)))
    .sort((a,b) => (b[key] ?? -Infinity)-(a[key] ?? -Infinity) || a.id.localeCompare(b.id));
  const target = element('rows');
  target.replaceChildren();
  target.setAttribute('aria-busy',String(state.loading));
  if (state.loading) {
    for (let row=0;row<3;row++) {
      const placeholder = append(target,'tr','');
      placeholder.setAttribute('aria-hidden','true');
      for (let cell=0;cell<9;cell++) append(append(placeholder,'td',''),'span','','skeleton');
    }
  }
  rows.forEach((pool,index) => {
    const row = append(target,'tr','');
    append(row,'td',String(index+1),'rank');
    const name = append(append(row,'td',''),'div','','pair-cell');
    addTokenIcons(name,pool.symbol);
    const button = append(name,'button',pool.symbol,'pool-button');
    button.type = 'button';
    button.setAttribute('aria-label','Ustaw pulę A · '+pool.symbol);
    button.addEventListener('click',() => {
      selectors[0].value = pool.id;
      selectPool();
      element('strategies').scrollIntoView({block:'start'});
      selectors[0].focus({preventScroll:true});
    });
    const protocol = append(row,'td',state.mode === 'demo' ? 'Symulacja' : pool.strategy);
    append(protocol,'span',typeLabels[pool.classification] || 'Typ do weryfikacji','field-note');
    append(row,'td',show(pool.tvl,compact.format),'numeric');
    const returns = append(row,'td','','numeric');
    append(returns,'span',pct(pool.total),pool.total > 0 ? 'yield-positive' : undefined);
    append(returns,'span',Number.isFinite(pool.feeApr) ? pct(pool.feeApr)+' APR szac.' : 'APR: brak danych','field-note');
    append(row,'td',show(pool.volume,compact.format),'numeric');
    const fee = append(row,'td',pct(pool.fee),'numeric');
    if (pool.feeSource) fee.title = pool.feeSource;
    append(append(row,'td',''),'span',riskLabels[pool.classification] || 'Brak oceny','risk-tag'+(knownRisks.has(pool.classification) ? '' : ' neutral'));
    const compare = append(append(row,'td',''),'button','+ B','row-action');
    compare.type = 'button';
    compare.setAttribute('aria-label','Porównaj jako pulę B · '+pool.symbol);
    compare.addEventListener('click',() => {
      selectors[1].value = pool.id;
      drawComparison();
      element('strategies').scrollIntoView({block:'start'});
      selectors[1].focus({preventScroll:true});
    });
  });
  if (!rows.length && !state.loading) {
    append(append(target,'tr',''),'td',pools.length ? 'Brak pul pasujących do filtrów.' : 'Brak rekordów w tym trybie.').colSpan = 9;
  }
  element('row-count').textContent = state.loading ? 'Pobieranie katalogu…' : rows.length+' z '+pools.length+' pul';
}

function drawComparison() {
  const reward = Number(element('reward').value), ratio = Number(element('ratio').value);
  element('reward-val').textContent = signed(reward);
  element('ratio-val').textContent = signed(ratio);
  const comparison = element('comparison');
  comparison.replaceChildren();
  selectors.forEach((_,index) => {
    const pool = chosen(index);
    if (!pool) return;
    const card = append(comparison,'article','','compare-card');
    append(card,'h3',pool.symbol);
    append(card,'p',typeLabels[pool.classification] || pool.strategy);
    const values = [
      ['TVL',show(pool.tvl,compact.format)], ['Wolumen 24 h',show(pool.volume,compact.format)],
      ['APY raportowany',pct(pool.total)], ['APY bazowy',pct(pool.base)], ['APY nagród',pct(pool.rewards)],
      ['Stawka swap',pct(pool.fee)+(pool.feeSource ? ' · '+pool.feeSource : '')], ['Opłaty 24 h · szacunek brutto',show(pool.fees24h,usd.format)],
      ['APR opłat · wskaźnik brutto',pct(pool.feeApr)],
      ['APY nagród po zmianie',pct(liquidityScenario(pool,reward))],
      ['IL względem HODL',show(impermanentLoss(pool.classification,1+ratio/100),n => pct(n))],
    ];
    for (const [label,value] of values) {
      const line = append(card,'p',label+' ');
      append(line,'span',value,'value');
    }
    if (pool.sourceLink) {
      const anchor = append(card,'a','Sprawdź w GeckoTerminal');
      anchor.href = pool.sourceLink;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
  });
}

function drawPlot() {
  const points = state.chart;
  const canvas = element('plot');
  canvas.hidden = !points.length;
  const table = element('history-data');
  table.hidden = !points.length;
  const rows = element('history-rows');
  rows.replaceChildren();
  if (!points.length) return;
  const format = element('history-metric').value === 'apy' ? pct : value => show(value,usd.format);
  for (const point of points) {
    const row = append(rows,'tr','');
    append(row,'td',day.format(new Date(point.timestamp*1000)));
    append(row,'td',format(point.value));
  }
  const ratio = Math.min(2,window.devicePixelRatio || 1);
  const width = canvas.clientWidth, height = 235;
  if (width < 100) return;
  canvas.width = width*ratio;
  canvas.height = height*ratio;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(ratio,ratio);
  ctx.font = '12px system-ui';
  const values = points.map(point => point.value);
  const low = Math.min(...values), high = Math.max(...values);
  const left = 84, right = width-16, top = 16, bottom = height-30;
  const start = points[0].timestamp, end = points.at(-1).timestamp;
  const x = stamp => end === start ? (left+right)/2 : left+(right-left)*(stamp-start)/(end-start);
  const y = v => high === low ? (top+bottom)/2 : bottom-(bottom-top)*(v-low)/(high-low);
  ctx.fillStyle = '#c3b6a4';
  ctx.strokeStyle = '#3b3327';
  for (const factor of [0,.25,.5,.75,1]) {
    if (factor && high === low) break;
    const value = low+(high-low)*factor, position = y(value);
    ctx.beginPath();
    ctx.moveTo(left,position);
    ctx.lineTo(right,position);
    ctx.stroke();
    ctx.fillText(format(value),2,position+4,left-7);
  }
  if (points.length > 1) {
    const wash = ctx.createLinearGradient(0,top,0,bottom);
    wash.addColorStop(0,'#d6b46a4d');
    wash.addColorStop(1,'#d6b46a00');
    ctx.beginPath();
    ctx.moveTo(x(start),bottom);
    for (const point of points) ctx.lineTo(x(point.timestamp),y(point.value));
    ctx.lineTo(x(end),bottom);
    ctx.closePath();
    ctx.fillStyle = wash;
    ctx.fill();
  }
  ctx.strokeStyle = '#f3dca4';
  ctx.fillStyle = '#b6b6c4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  points.forEach(({timestamp,value},index) => {
    if (index) ctx.lineTo(x(timestamp),y(value));
    else ctx.moveTo(x(timestamp),y(value));
  });
  if (points.length === 1) ctx.arc(x(start),y(low),2,0,2*Math.PI);
  ctx.stroke();
  ctx.fillText(day.format(new Date(start*1000)),left,height-6);
  if (end !== start && width >= 360) {
    ctx.textAlign = 'right';
    ctx.fillText(day.format(new Date(end*1000)),right,height-6);
  }
}

async function history() {
  const request = ++state.history;
  const pool = chosen(0), source = element('history-source');
  state.chart = [];
  drawPlot();
  if (!pool) { source.textContent = 'Wybierz pulę w porównywarce.'; return; }
  if (state.mode === 'demo') { source.textContent = 'Próbka demonstracyjna zawiera bieżące wartości symulowane. Historia jest dostępna w trybie Rynek.'; return; }
  source.textContent = 'Ładowanie historii dla '+pool.symbol+'…';
  try {
    const result = await api(dataUrl('history',{id:pool.id,metric:element('history-metric').value}));
    if (request !== state.history) return;
    state.chart = result.points;
    source.textContent = result.points.length ? result.source + (result.stale ? ' · zapis z pamięci podręcznej' : '') : 'Brak wiarygodnej serii dla wybranej puli i metryki.';
    drawPlot();
  } catch {
    if (request === state.history) source.textContent = 'Źródło historii jest chwilowo niedostępne.';
  }
}

function selectPool() {
  state.analysis++;
  element('analysis').replaceChildren();
  element('ask').disabled = !chosen(0);
  const pool = chosen(0);
  analystSelect.value = selectors[0].value;
  element('analyst-pool').textContent = 'Analiza, porównanie i historia korzystają z puli A.';
  element('analyst-risk').textContent = pool ? riskDetail[pool.classification] || riskDetail.unknown : 'Wybierz pulę, żeby sprawdzić profil ryzyka.';
  const sources = element('analyst-sources');
  sources.replaceChildren();
  if (pool) {
    const sourceLines = [
      ['TVL i wolumen',pool.marketSource],
      ['Opłata swap',pool.feeSource],
      ['APY',Number.isFinite(pool.total) || Number.isFinite(pool.base) || Number.isFinite(pool.rewards) ? pool.yieldSource : null],
    ];
    for (const [label,source] of sourceLines) append(sources,'li',label+' · '+(source || 'Brak danych'));
  }
  drawComparison();
  history();
}

async function load(mode) {
  const previous = mode === state.mode ? selectors.map(item => item.value) : [];
  const request = ++state.market;
  state.mode = mode;
  state.snapshot = null;
  state.loading = true;
  element('status').setAttribute('data-tone','loading');
  for (const id of ['live','demo']) element(id).setAttribute('aria-pressed',String(id === mode));
  for (const select of [...selectors,analystSelect]) {
    select.replaceChildren();
    select.disabled = true;
  }
  element('status').textContent = mode === 'live' ? 'Ładowanie danych rynku…' : 'Ładowanie symulacji…';
  element('coverage').textContent = mode === 'live' ? 'Katalog obserwowanych pul Aerodrome' : 'Fikcyjne pule demonstracyjne';
  drawMetrics([]);
  drawMarket();
  selectPool();
  try {
    const snapshot = await api(dataUrl('pools',{mode}));
    if (request !== state.market) return;
    state.snapshot = snapshot;
    state.loading = false;
    const label = snapshot.mode === 'demo' ? 'SYMULACJA · fikcyjne dane'
      : (snapshot.stale ? 'RYNEK · ostatni dostępny odczyt' : 'RYNEK · ostatnie pobranie')+' · '+date.format(new Date(snapshot.fetchedAt));
    element('status').textContent = [label,...snapshot.warnings].join(' · ');
    element('status').setAttribute('data-tone',snapshot.mode === 'live' && !snapshot.stale ? 'live' : 'notice');
    [...selectors,analystSelect].forEach((select,index) => {
      snapshot.pools.forEach(pool => {
        append(select,'option',pool.symbol+' · '+(typeLabels[pool.classification] || pool.strategy)).value = pool.id;
      });
      select.disabled = !snapshot.pools.length;
      select.selectedIndex = Math.min(index,snapshot.pools.length-1);
      if (snapshot.pools.some(pool => pool.id === previous[index])) select.value = previous[index];
    });
    drawMetrics(snapshot.pools);
    drawMarket();
    selectPool();
  } catch (error) {
    if (request !== state.market) return;
    state.loading = false;
    element('status').setAttribute('data-tone','error');
    element('status').textContent = (mode === 'live' ? 'RYNEK · ' : 'SYMULACJA · ') + error.message;
    drawMetrics([]);
    drawMarket();
  }
}

let walletRequest = 0;
let walletConnected = false;
const walletActions = [element('wallet'),element('wallet-portfolio')];
function walletText(connected) {
  const text = connected ? 'Odłącz widok' : 'Connect Wallet';
  element('wallet-button-text').textContent = text;
  element('wallet-portfolio').textContent = text;
}
async function wallet(authorize) {
  if (!authorize && !walletConnected) return;
  const request = ++walletRequest;
  const status = element('wallet-status');
  status.hidden = false;
  status.textContent = 'Odczyt portfela…';
  walletActions.forEach(button => { button.disabled = true; });
  try {
    const info = await readWallet(window.ethereum,authorize);
    if (walletRequest !== request) return;
    walletConnected = Boolean(info);
    status.textContent = !info ? 'Nie udostępniono adresu.' : info.address + (info.isBase
      ? ' · Base · ' + (info.eth === null ? 'saldo niedostępne' : info.eth+' ETH')
      : ' · Wybierz Base w swoim portfelu, aby odczytać saldo.');
    walletText(walletConnected);
  } catch (error) {
    if (request === walletRequest) status.textContent = error.code === 4001 ? 'Dostęp do adresu nie został udzielony.' : (window.ethereum ? 'Odczyt portfela jest niedostępny.' : 'Brak obsługiwanego portfela przeglądarkowego.');
  } finally {
    if (walletRequest === request) walletActions.forEach(button => { button.disabled = false; });
  }
}

walletActions.forEach(button => button.addEventListener('click',() => {
  if (walletConnected) {
    walletConnected = false;
    walletRequest++;
    element('wallet-status').hidden = true;
    element('wallet-status').textContent = '';
    walletText(false);
    return;
  }
  element('portfolio').scrollIntoView({block:'start'});
  wallet(true);
}));
for (const event of ['accountsChanged','chainChanged']) window.ethereum?.on?.(event,() => wallet(false));
element('ask').addEventListener('click',async () => {
  const pool = chosen(0);
  if (!pool) return;
  const request = ++state.analysis;
  const box = element('analysis');
  box.textContent = 'Przygotowuję analizę…';
  element('ask').disabled = true;
  try {
    const result = await api('/api/analyst',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:pool.id,mode:state.mode})});
    if (request !== state.analysis) return;
    box.replaceChildren();
    append(box,'div',result.kind === 'openai' ? 'Analiza AI' : 'Analiza regułowa','badge');
    append(box,'div',result.text);
    if (result.note) append(box,'p',result.note,'foot');
    append(box,'p','Źródła danych · '+result.context.sources.join(', '),'foot');
  } catch (error) {
    if (request === state.analysis) box.textContent = error.message;
  } finally {
    if (request === state.analysis) element('ask').disabled = false;
  }
});
element('filter').addEventListener('input',drawMarket);
element('sort').addEventListener('change',drawMarket);
element('pool-type').addEventListener('change',drawMarket);
analystSelect.addEventListener('change',() => {
  selectors[0].value = analystSelect.value;
  selectPool();
});
selectors[0].addEventListener('change',selectPool);
selectors[1].addEventListener('change',drawComparison);
element('history-metric').addEventListener('change',history);
for (const id of ['reward','ratio']) element(id).addEventListener('input',drawComparison);
for (const id of ['live','demo']) element(id).addEventListener('click',() => load(id));
element('reload').addEventListener('click',() => load(state.mode));
function updateNavigation() {
  const links = element('nav').querySelectorAll('a');
  const target = Array.from(links).find(a => a.getAttribute('href') === window.location.hash) || links[0];
  if (!target) return;
  for (const a of links) {
    if (a === target) a.setAttribute('aria-current','location');
    else a.removeAttribute('aria-current');
  }
  element('breadcrumb').textContent = target.lastChild.textContent.trim();
}
window.addEventListener('hashchange',updateNavigation);
updateNavigation();
window.addEventListener('resize',drawPlot);
load('live');
