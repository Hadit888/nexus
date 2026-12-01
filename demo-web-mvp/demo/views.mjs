const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const money = new Intl.NumberFormat('pl-PL', {style:'currency',currency:'USD',currencyDisplay:'code'});
const time = new Intl.DateTimeFormat('pl-PL',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Warsaw'});
function layout(title, body, authenticated=false, script='') {
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${title} · Nexus</title><link rel="stylesheet" href="/style.css"></head><body><div class="ambient" aria-hidden="true"><i class="orb"></i><i class="ring"></i><i class="ring"></i></div><header><div class="bar"><span class="brand"><i aria-hidden="true">◈</i> Nex<span>us</span></span><span class="badge">SYMULACJA · rynek Base</span>${authenticated ? '<form method="post" action="/logout"><button class="quiet">Wyloguj</button></form>' : ''}</div></header><main>${body}</main>${script}</body></html>`;
}
export function loginPage(error='') {
  return layout('Logowanie', `<section class="glass login"><p class="kicker">HLB-01 / Aerodrome Base</p><h1>Zaloguj się</h1><p class="muted">Uzyskaj dostęp do panelu symulacji rotacji płynności.</p><form class="fields" action="/login" method="post"><label>E-mail<input name="email" type="email" autocomplete="username" required></label><label>Hasło<input name="password" type="password" autocomplete="current-password" required></label>${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}<button class="primary">Zaloguj się <span aria-hidden="true">→</span></button></form></section>`);
}
const labels={OPEN:'Otwarcie papierowe', KEEP:'Utrzymanie pozycji', ENTER:'Wejście do LP', EXIT:'Wyjście do koszyka'};
function metric(label,value,signed=false) {
  const tone = signed && value ? (value > 0 ? ' pos' : ' neg') : '';
  return `<div class="rule${tone}"><span>${label}</span><strong>${money.format(value)}</strong></div>`;
}
function dailyChart(history) {
  const closes = new Map();
  for (const row of history) {
    const date = new Date(row.at).toISOString().slice(0,10);
    if (!closes.has(date)) closes.set(date,row);
    if (closes.size === 30) break;
  }
  const days = [...closes.entries()].reverse();
  if (!days.length) return '<p>Wykres pojawi się po pierwszym odczycie.</p>';
  const values = days.flatMap(([,r]) => [r.pnl,r.hold-10000]);
  const low = Math.min(0,...values), high = Math.max(0,...values);
  const x = date => 8+584*(Date.parse(date)-Date.parse(days[0][0]))/Math.max(86400000,Date.parse(days.at(-1)[0])-Date.parse(days[0][0]));
  const y = value => 112-104*(value-low)/(high-low || 1);
  function series(color, get) {
    const points = days.map(([date,r]) => [x(date),y(get(r))]);
    return `<polyline fill="none" stroke="${color}" points="${points.map(p=>p.join(',')).join(' ')}"/>` +
      points.map(([cx,cy],i)=>`<circle cx="${cx}" cy="${cy}" r="2" fill="${color}"><title>${days[i][0]} · ${money.format(get(days[i][1]))}</title></circle>`).join('');
  }
  return `<p>Symulacja (złoty) i HODL (biały) · wynik od startu w USD na koniec obserwowanego dnia UTC.</p>
    <svg viewBox="0 0 600 120" width="100%" role="img" aria-label="Wynik dzienny symulacji i HODL">${series('#fff',r=>r.hold-10000)}${series('#efbd54',r=>r.pnl)}</svg>
    <p>${days[0][0]} — ${days.at(-1)[0]} · Skala ${money.format(low)} do ${money.format(high)}</p>`;
}
export function dashboardPage(history, error='') {
  const last=history[0];
  const cards=last ? [
    ['Portfel papierowy',last.equity],['Pasywne trzymanie początkowych tokenów',last.hold],
    ['Wynik vs trzymanie',last.versus,true],['Wynik od startu',last.pnl,true],['Opłaty LP (model)',last.fees],
    ['Koszty ruchów (model)',last.costs],['IL względem koszyka przy wejściu, z zamkniętymi okresami',last.il,true]
  ].map(([label,value,signed])=>metric(label,value,signed)).join('') : '<p>Pierwszy odczyt otwiera papierową pozycję za 10 000 USD.</p>';
  const entries=history.slice(0,100).map(r=>`<li><div><time>${time.format(new Date(r.at))}</time><br>Blok ${r.block}</div><div><strong>${labels[r.decision]}</strong><br>${r.mode} · opłaty +${money.format(r.earned)} · koszt ${money.format(r.cost)}</div><span>Vs HODL ${money.format(r.versus)}</span></li>`).join('');
  return layout('Panel HLB-01',`<h1>Panel HLB-01</h1>${error?`<p class="error" role="alert">${escapeHtml(error)}</p>`:''}
    <div class="grid"><section class="glass"><h2>cbBTC / USDC</h2><p>Aerodrome Slipstream · Base</p>
    <a href="https://basescan.org/address/0x4e962bb3889bf030368f56810a9c96b83cb3e778">Kontrakt puli</a>
    <p>${last?`Ostatni odczyt: blok ${last.block}, ${new Date(last.at).toISOString()}. Cena: ${money.format(last.price)}. Pozycja: ${last.mode}.`:'Oczekiwanie na odczyt.'}</p>
    <form method="post" action="/simulate"><button class="primary">Pobierz rynek i przelicz pozycję</button></form>
    <p>Nowa decyzja po co najmniej 5 min czasu łańcucha. Każde kliknięcie pobiera potwierdzony blok.</p></section>
    <section class="glass"><h2>Wynik papierowy</h2>${cards}</section></div>
    <section class="glass"><h2>Portfel (tylko odczyt)</h2><p class="muted">Pokazuje adres, sieć i saldo ETH z Twojego portfela. Niczego nie podpisuje i nie wysyła transakcji.</p>
    <button id="wallet" class="primary" type="button">Połącz portfel <span aria-hidden="true">→</span></button><p id="wallet-status" role="status" hidden></p><div id="wallet-choices" class="wallet-choices" hidden></div></section>
    <section class="glass"><h2>Decyzja HLB-01</h2><p>${last?labels[last.decision]:'Brak obserwacji'}.
    ${last?.forecast!=null?`Szacowana przewaga LP przed kosztem ruchu: ${money.format(last.forecast)} na 30 dni.`:''}
    Ruch wymaga przewagi ponad 5 USD po koszcie. Model pełnego zakresu, 1 USDC = 1 USD.</p></section>
    <section class="glass"><h2>Wykres dzienny</h2>${dailyChart(history)}</section>
    <section class="glass history"><h2>Ostatnie decyzje</h2><ol>${entries}</ol></section>`,true,'<script type="module" src="/panel.mjs"></script>');
}
