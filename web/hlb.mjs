const el=id=>document.getElementById('hlb-'+id);
const sessions=new Map();
let busy=false;
const current=()=>sessions.get(el('scope').value);
const money=cents=>new Intl.NumberFormat('pl-PL',{style:'currency',currency:'USD'}).format(cents/100);
const num=value=>value==null?'Brak danych':new Intl.NumberFormat('pl-PL',{maximumFractionDigits:2}).format(value);
function text(parent,tag,value) { const node=document.createElement(tag);node.textContent=value;parent.appendChild(node);return node; }
function controls() {
  const s=current();
  for(const id of ['create','scan','scope']) el(id).disabled=busy;
  for(const id of ['evaluate','monitor']) el(id).disabled=busy||!s;
  el('approve').disabled=busy||!s?.proposal||s.proposal.status!=='pending'||!s.proposal.allocations.length;
}
function balance(p) {
  el('balance').textContent=`${p.scope} · ${p.mode} · papierowy budżet ${money(p.initialCents)} · wolne ${money(p.cashCents)} · ${p.positions.length} pozycji. Parametry z chwili utworzenia portfela.`;
}
async function request(path,method='GET',body) {
  const headers={'Content-Type':'application/json'};
  if(current()) headers.Authorization='Bearer '+current().token;
  const r=await fetch('/api/hlb/'+path,{method,headers,...(body!==undefined?{body:JSON.stringify(body)}:{})});
  const data=await r.json();if(!r.ok) throw new Error(data.error||'Nie udało się pobrać danych');return data;
}
async function action(fn) {
  if(busy)return;busy=true;controls();el('status').textContent='Odczyt i weryfikacja…';
  try {await fn();} catch(error) {el('status').textContent=error.message;} finally{busy=false;controls();}
}
function draw(snapshot,decisions=[]) {
  el('rankings').replaceChildren();
  for(const pool of decisions.length?decisions.map(d=>d.pool):snapshot.pools) {
    const d=decisions.find(d=>d.pool.id===pool.id),row=document.createElement('tr');
    const cell=text(row,'td','');const a=text(cell,'a',pool.pair+' · '+(d?.strategy??pool.venue));
    a.href=pool.sourceUrl; a.target='_blank';a.rel='noopener noreferrer';
    text(cell,'small',pool.verified?'Base RPC · '+pool.block:'Walidacja niedostępna');
    text(row,'td',num(pool.tvl)+' / '+num(pool.volume24h)+' USD');
    text(row,'td',num(pool.feePct)+'% / '+num(d?.net.feeApr)+(d?'%':'') );
    text(row,'td',num(pool.volatilityPct)+'% / '+num(pool.rewardsApr));
    text(row,'td',d?`${d.riskScore}/100 · ${d.rankScore} pkt`:'Oceń strategie');
    text(row,'td',d?num(d.net.modeledReturnPct)+'%':'—');
    text(row,'td',d?(d.eligible?'Kandydat papierowy':d.reasons.join('; ')):(pool.issues.join('; ')||'Odczyt poprawny'));
    el('rankings').appendChild(row);
  }
  el('status').textContent=`${snapshot.stale?'DANE NIEAKTUALNE':'Odczyt rynku'} · ${snapshot.fetchedAt} · ${snapshot.coverage} ${snapshot.warnings.join('; ')}`;
  if(!snapshot.pools.length) text(el('rankings'),'tr','Brak wspieranych par w ograniczonym skanie.');
}
function showPlan(proposal) {
  el('plan').replaceChildren();
  text(el('plan'),'h3','Plan · '+proposal.status);
  for(const a of proposal.allocations) text(el('plan'),'p',`${a.pair} · ${a.strategy} · ${money(a.cents)}`);
  if(!proposal.allocations.length)text(el('plan'),'p','Brak nowych alokacji spełniających limity i założenia netto. Środki pozostają wolne.');
}
function showPositions(positions) {
  el('positions').replaceChildren();text(el('positions'),'h3','Papierowe pozycje · wynik scenariusza');
  text(el('positions'),'p','Wynik vs trzymanie tokenów, po założonych kosztach. Rzeczywisty P&L i wycena LP: niedostępne.');
  for(const p of positions) text(el('positions'),'p',`${p.pair} · ${money(p.cents)} · ${p.assumptions.days} dni: ${p.currentScenarioPnlCents===null?'brak świeżej wyceny':money(p.currentScenarioPnlCents??p.scenarioPnlCents)} · ${(p.alerts??[]).join('; ')}`);
}
el('form').addEventListener('submit',event=>{
  event.preventDefault();action(async()=>{
    const input={scope:el('scope').value,mode:el('mode').value,budgetCents:Math.round(Number(el('budget').value)*100),limits:{},assumptions:{}};
    for(const node of el('form').querySelectorAll('[data-group]')) input[node.dataset.group][node.name]=Number(node.value);
    const data=await request('portfolio','POST',input);sessions.set(input.scope,{...data});balance(data.portfolio);
    el('plan').replaceChildren();el('positions').replaceChildren();el('rankings').replaceChildren();
    el('status').textContent='Utworzono osobny portfel papierowy. '+data.storage;
  });
});
el('scope').addEventListener('change',()=>{
  const s=current();el('plan').replaceChildren();el('positions').replaceChildren();el('rankings').replaceChildren();
  if(s){balance(s.portfolio);if(s.proposal)showPlan(s.proposal);showPositions(s.portfolio.positions);}
  else el('balance').textContent='Utwórz portfel dla wybranego zakresu.';
  el('status').textContent='Wybrano '+el('scope').value+'. Formularz tworzy nowy portfel; nie zmienia istniejących limitów.';controls();
});
el('scan').addEventListener('click',()=>action(async()=>draw(await request('scan'))));
el('evaluate').addEventListener('click',()=>action(async()=>{
  const result=await request('evaluate','POST',{});Object.assign(current(),{portfolio:result.portfolio,proposal:result.proposal});
  draw(result.snapshot,result.decisions);balance(result.portfolio);showPlan(result.proposal);showPositions(result.portfolio.positions);
  if(result.errors.length)el('status').textContent+=' · '+result.errors.join('; ');
}));
el('approve').addEventListener('click',()=>action(async()=>{
  const result=await request('approve','POST',{proposalId:current().proposal.id});
  current().portfolio=result.portfolio;current().proposal.status='executed';balance(result.portfolio);showPlan(current().proposal);showPositions(result.portfolio.positions);
  el('status').textContent='Plan zapisany w papierowym rejestrze. Brak transakcji on-chain.';
}));
el('monitor').addEventListener('click',()=>action(async()=>{
  const result=await request('portfolio');current().portfolio=result.portfolio;balance(result.portfolio);showPositions(result.monitor.positions);
  el('status').textContent='Monitor · '+result.snapshotAt+' · '+result.monitor.label;
}));

controls();
