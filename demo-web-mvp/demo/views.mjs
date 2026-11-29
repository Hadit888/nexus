const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const money = new Intl.NumberFormat('pl-PL', {style:'currency',currency:'USD',currencyDisplay:'code'});
const time = new Intl.DateTimeFormat('pl-PL',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Warsaw'});
const action = entry => entry.decision === 'switch-pool' ? 'Zmień pulę' : 'Utrzymaj pozycję';
function layout(title, body, authenticated=false) {
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${title} · AlvaroFi</title><link rel="stylesheet" href="/style.css"></head><body><header><div class="bar"><span class="brand"><i aria-hidden="true">◈</i> Alvaro<span>Fi</span></span><span class="badge">SYMULACJA, dane przykładowe</span>${authenticated ? '<form method="post" action="/logout"><button class="quiet">Wyloguj</button></form>' : ''}</div></header><main>${body}</main></body></html>`;
}
export function loginPage(error='') {
  return layout('Logowanie', `<section class="glass login"><p class="kicker">HLB-01 / Aerodrome Base</p><h1>Zaloguj się</h1><p class="muted">Uzyskaj dostęp do panelu symulacji rotacji płynności.</p><form class="fields" action="/login" method="post"><label>E-mail<input name="email" type="email" autocomplete="username" required></label><label>Hasło<input name="password" type="password" autocomplete="current-password" required></label>${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}<button class="primary">Zaloguj się <span aria-hidden="true">→</span></button></form></section>`);
}
function resultCard(entry) {
  if (!entry) return '<p class="empty">Uruchom pierwszą symulację, aby porównać obie pozycje po kosztach.</p>';
  return `<h3>${action(entry)}</h3><p>Przewaga rotacji po kosztach wynosi <strong>${money.format(entry.advantage)}</strong> w ciągu 30 dni i ${entry.advantage > 5 ? 'przekracza próg' : 'nie przekracza progu'} 5,00 USD.</p><dl><div><dt>Wynik utrzymania</dt><dd>${money.format(entry.holdNet)}</dd></div><div><dt>Wynik rotacji netto</dt><dd>${money.format(entry.rotateNet)}</dd></div><div><dt>Koszt rotacji</dt><dd>${money.format(entry.cost)}</dd></div></dl>`;
}
export function dashboardPage(history) {
  const rows = history.map(entry => `<li><time>${time.format(new Date(entry.at))}</time><strong>${action(entry)}</strong><span>${money.format(entry.advantage)}</span></li>`).join('');
  return layout('Panel HLB-01', `<p class="kicker">Zarządzanie płynnością</p><div class="heading"><h1>Panel HLB-01</h1><span class="status">Bot gotowy</span></div><div class="grid"><section class="glass"><p class="kicker">Pozycja wyjściowa</p><h2 class="pair">BTC <small>/</small> USDC</h2><p class="muted">Aerodrome · sieć Base · cbBTC / USDC</p><div class="rule"><span>Horyzont decyzji</span><strong>30 dni</strong></div><div class="rule"><span>Próg rotacji</span><strong>&gt; 5,00 USD</strong></div><form method="post" action="/simulate"><button class="primary">Uruchom symulację rotacji <span aria-hidden="true">→</span></button></form></section><section class="glass"><h2>Ostatnia decyzja</h2>${resultCard(history[0])}</section></div><section class="glass history"><h2>Historia decyzji</h2>${rows ? `<div class="hist-label"><span>Czas (Warszawa)</span><span>Decyzja</span><span>Przewaga netto</span></div><ol>${rows}</ol>` : '<p class="muted">Historia jest pusta.</p>'}</section>`, true);
}
