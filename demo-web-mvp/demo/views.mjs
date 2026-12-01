const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const money = new Intl.NumberFormat('pl-PL', {style:'currency',currency:'USD',currencyDisplay:'code'});
const time = new Intl.DateTimeFormat('pl-PL',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Warsaw'});
function layout(title, body, authenticated=false) {
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${title} · AlvaroFi</title><link rel="stylesheet" href="/style.css"></head><body><header><div class="bar"><span class="brand"><i aria-hidden="true">◈</i> Alvaro<span>Fi</span></span><span class="badge">SYMULACJA · rynek Base</span>${authenticated ? '<form method="post" action="/logout"><button class="quiet">Wyloguj</button></form>' : ''}</div></header><main>${body}</main></body></html>`;
}
export function loginPage(error='') {
  return layout('Logowanie', `<section class="glass login"><p class="kicker">HLB-01 / Aerodrome Base</p><h1>Zaloguj się</h1><p class="muted">Uzyskaj dostęp do panelu symulacji rotacji płynności.</p><form class="fields" action="/login" method="post"><label>E-mail<input name="email" type="email" autocomplete="username" required></label><label>Hasło<input name="password" type="password" autocomplete="current-password" required></label>${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}<button class="primary">Zaloguj się <span aria-hidden="true">→</span></button></form></section>`);
}
const labels={OPEN:'Otwarcie papierowe', KEEP:'Utrzymanie pozycji', ENTER:'Wejście do LP', EXIT:'Wyjście do koszyka'};
function metric(label,value) {
  return `<div class="rule"><span>${label}</span><strong>${money.format(value)}</strong></div>`;
}
export function dashboardPage(history, error='') {
  const last=history[0];
  const cards=last ? [
    ['Portfel papierowy',last.equity],['Pasywne trzymanie początkowych tokenów',last.hold],
    ['Wynik vs trzymanie',last.versus],['Wynik od startu',last.pnl],['Opłaty LP (model)',last.fees],
    ['Koszty ruchów (model)',last.costs],['IL względem koszyka przy wejściu, z zamkniętymi okresami',last.il]
  ].map(([label,value])=>metric(label,value)).join('') : '<p>Pierwszy odczyt otwiera papierową pozycję za 10 000 USD.</p>';
  const entries=history.map(r=>`<li><div><time>${time.format(new Date(r.at))}</time><br>Blok ${r.block}</div><div><strong>${labels[r.decision]}</strong><br>${r.mode} · opłaty +${money.format(r.earned)} · koszt ${money.format(r.cost)}</div><span>Vs HODL ${money.format(r.versus)}</span></li>`).join('');
  return layout('Panel HLB-01',`<h1>Panel HLB-01</h1>${error?`<p class="error" role="alert">${escapeHtml(error)}</p>`:''}
    <div class="grid"><section class="glass"><h2>cbBTC / USDC</h2><p>Aerodrome Slipstream · Base</p>
    <a href="https://basescan.org/address/0x4e962bb3889bf030368f56810a9c96b83cb3e778">Kontrakt puli</a>
    <p>${last?`Ostatni odczyt: blok ${last.block}, ${new Date(last.at).toISOString()}. Cena: ${money.format(last.price)}. Pozycja: ${last.mode}.`:'Oczekiwanie na odczyt.'}</p>
    <form method="post" action="/simulate"><button class="primary">Pobierz rynek i przelicz pozycję</button></form>
    <p>Nowa decyzja po co najmniej 5 min czasu łańcucha. Każde kliknięcie pobiera potwierdzony blok.</p></section>
    <section class="glass"><h2>Wynik papierowy</h2>${cards}</section></div>
    <section class="glass"><h2>Decyzja HLB-01</h2><p>${last?labels[last.decision]:'Brak obserwacji'}.
    ${last?.forecast!=null?`Szacowana przewaga LP przed kosztem ruchu: ${money.format(last.forecast)} na 30 dni.`:''}
    Ruch wymaga przewagi ponad 5 USD po koszcie. Model pełnego zakresu, 1 USDC = 1 USD.</p></section>
    <section class="glass history"><h2>Ostatnie decyzje</h2><ol>${entries}</ol></section>`,true);
}
