# HLB-01 — pierwszy działający fundament

HLB-01 jest regułowym silnikiem badania płynności. Publiczne dane rynku są odczytywane przez adaptery; zmiany pozycji odbywają się wyłącznie w papierowym rejestrze. Nie ma signera, custody, transakcji, automatycznego zarządzania realnymi aktywami ani wdrożeń kontraktów. AI Pool Analyst w dotychczasowym dashboardzie pozostaje osobną, opcjonalną integracją.

## Uruchomienie

Node >=22.18 (natywne usuwanie typów TS), bez instalowania zależności runtime:

```bash
npm test
npm start
```

Otwórz `http://localhost:4174/#hlb`. Utwórz portfel papierowy, rozwiń limity i założenia, wybierz „Oceń i przydziel”. W Approval Mode zatwierdź pokazany plan. W Auto Mode każde ręczne wywołanie oceny zapisuje dopuszczone alokacje papierowe od razu. Nie działa żaden harmonogram w tle. Formularz konfiguruje **nowy** portfel; nie zmienia limitów już utworzonego.

`npm run hlb:scan` sprawdza nowy skaner. Komenda kończy się kodem 1, gdy nie ma świeżego odczytu i potwierdzonej co najmniej jednej puli standard oraz jednej Slipstream. `npm run smoke:live` nadal sprawdza poprzednie źródła dashboardu.

## Moduły i status

| Moduł | Działanie | Ograniczenie |
| --- | --- | --- |
| Pool Scanner | Pobiera pierwszą stronę pul GeckoTerminal dla dwóch DEX; wybiera maks. 8 pasujących pul | Ograniczony discovery, nie pełny indeks fabryk |
| Validator / Base RPC | Sprawdza Base 8453, token0/1, factory, członkostwo w fabryce i opłatę na jednym bloku | Wspierana jedna fabryka standard i legacy Slipstream; inne wdrożenia odrzucane |
| Market Data Engine | Cache 120 s, współdzielenie równoległego odczytu, kopie danych, stale fallback do godziny | Stare dane nie pozwalają wykonać alokacji |
| Net Yield Analyzer | Szacunek opłat, koszty i scenariusze IL; unknown rewards pozostają null | Brak feedu AERO/gauge APR i rzeczywistych quotes gas/slippage |
| Hybrid Selector | Kandydaci passive/CL; ranking uwzględnia ryzyko, TVL, wolumen i ograniczony składnik wyniku netto | Jawna heurystyka, bez modelu AI i optymalizacji numerycznej |
| Allocation Engine | Podział wolnych środków według rankingu; limit per pool/CL/deployed/count | Dopisuje nowe pozycje; nie zamyka, nie rebalansuje istniejących |
| Risk Guardian | Walidacja konfiguracji, świeżości, pozycji i limitów; ponowny check na approval | Nie jest audytem smart kontraktów ani gwarancją bezpieczeństwa |
| Paper Execution | Atomowy zapis planu, cash w cents, single-use proposal, blokada równoległych modyfikacji | Wyłącznie księgowanie symulowanej alokacji |
| Position Monitor | Aktualny scenariusz dla pozycji i alerty o utracie kwalifikacji/starym źródle | P&L realized i mark-to-market są null; brak naliczania opłat i tick-level backtestu |

Obsługiwane adresowo pary: WETH/USDC, cbBTC/WETH oraz USDC/USDbC. USDbC jest aktywem mostkowanym i nie jest utożsamiane z natywnym USDC. Inne stablecoiny wymagają osobnego dodania do allowlist i testów. Nazwy pary pochodzą z mapy zaufanych adresów, nie z nazwy podanej przez dostawcę. Niewspierana fabryka, błędne RPC lub brak danych powodują blokadę alokacji, a nie automatyczny fallback do danych demo.

## Metodologia i jednostki

1. TVL oraz volume24h w USD: obserwacje dostawcy GeckoTerminal; czas `fetchedAt` jest początkiem skanu, nie czasem oryginalnej wyceny dostawcy. Możliwe są opóźnienia upstream.
2. `feePct`: procent opłaty odczytany z RPC. `feeApr = volume24h × feePct × 365 / TVL` to roczny szacunek brutto z jednej doby. Nie jest raportowanym APY ani indywidualnym wynikiem LP.
3. Volatility: odchylenie logarytmicznych dziennych zmian USD ceny tokena bazowego × sqrt(365). Potrzeba minimum 8 kolejnych punktów, końcowy nie starszy niż 48 h. **Nie jest to zmienność relacji tokenów**; zwłaszcza przy stable bazowym nie opisuje pełnego ryzyka pary.
4. `modeledReturnPct = feeApr × feeCapture × uptime × days / 365 − assumedIL − 2 × slippageBps / 100`. Uptime dla passive = 1. Dla CL to założony czas w zakresie; brak przewidywania ticków lub koncentracji opłat. Przyszłe wolumeny i feeCapture są założeniami modelu.
5. `scenarioPnlCents = round(allocationCents × modeledReturnPct / 100 − gasUsd × 100)`. `gasUsd` obejmuje założony round-trip na pozycję. Koszty wpływają na wynik scenariusza; cash ledger odzwierciedla przypisany notional, nie zrealizowane koszty.
6. IL dla volatile: 1 − 2sqrt(r)/(1+r), względem trzymania tokenów, dla AMM 50/50 constant product. Stable i CL używają **ręcznie zadanej straty**, nie dokładnego modelu krzywej/zakresu. Wartości startowe to przykładowe założenia, nie rekomendacja.
7. Nagrody mają `null` i są wyłączone z arytmetyki: to nie twierdzenie, że nagrody wynoszą zero. Nie stosujemy APY starego dashboardu jako APR bota. Wynik to scenariusz względem trzymania aktywów, nie całkowity zysk w USD z uwzględnieniem zmian cen obu tokenów.
8. Risk score 0–100: bazowe 10, +5 passive lub +20 CL; dodatkowe punkty za niskie/brak TVL, niski obrót, zmienność/brak historii, brak nagród i brak walidacji. Dokładne składniki w `analyzer.ts`. To wskaźnik heurystyczny, nie skalibrowane prawdopodobieństwo.
9. Rank score: 50% składnika (100 − risk), do 20 pkt za log(TVL), do 20 za log(volume) i do 10 za dodatni scenariusz netto. Niedopuszczeni kandydaci zawsze trafiają niżej. Alokacja dodatkowo odrzuca niepozytywny wynik po gazie.

## API

Endpointy `/api/hlb/*` są niezależne od dotychczasowego `/api/pools` i `/api/analyst`.

| Metoda | Ścieżka | Wejście / wynik |
| --- | --- | --- |
| GET | `/api/hlb/config` | Domyślne limity i założenia |
| GET | `/api/hlb/scan` | Real-source snapshot, provenance, coverage, warnings |
| POST | `/api/hlb/portfolio` | `{scope:"treasury"|"user",mode:"approval"|"auto",budgetCents,limits?,assumptions?}` → capability token i portfolio |
| POST | `/api/hlb/evaluate` | Bearer token, `{}` → ranking, plan i stan portfolio; Auto wykonuje paper commit |
| POST | `/api/hlb/approve` | Bearer token, `{proposalId}` → jednorazowe wykonanie pending plan |
| GET | `/api/hlb/portfolio` | Bearer token → bieżący stan i monitor |

Token uprawnia do **jednej papierowej sesji**, nie jest adresem portfela ani kluczem blockchain. Tokeny mają 256 losowych bitów. Dane w pamięci procesu wygasają po 24 h lub restarcie; maksimum 100 sesji. Po odświeżeniu strony UI traci tokeny przechowywane wyłącznie w pamięci strony. Treasury i user mają oddzielne sesje. API pozwala utworzyć wiele niezależnych sesji user. To fundament do lokalnego testowania, **nie gotowy wieloużytkownikowy system tożsamości/księgowości Treasury**. Przed publicznym hostingiem potrzebne są auth, trwały magazyn, rate limits i audyt autoryzacji.

Propozycja wygasa po 120 s. Execution ponownie sprawdza rynek (cache maksymalnie 120 s), limity i eligibility. Po zmianie danych może odrzucić plan. Auto wykonuje się tylko w reakcji na wywołanie evaluate; monitor nigdy nie handluje. Kolejne evaluate pomijają już otwarte pule. Środki niespełniające ograniczeń pozostają wolne.

## Testy i uczciwy stan integracji

Nowe testy obejmują factory spoofing, wrong-chain, token allowlist, brak źródła, częściowe dane, stale cache, units, IL, konfigurację, aggregate limits, Approval/Auto, replay, concurrent approval, expiry, izolację sesji i UI/API workflow w symulowanym DOM.

Adaptery korzystają z prawdziwych endpointów, ale test end-to-end `npm run hlb:scan` w środowisku budowy zakończył się błędem discovery. Odrębna diagnostyka DNS zwróciła `ENOTFOUND`. **Nowa integracja live nie została potwierdzona end-to-end.** Powtarzalne testy używają jawnych fixture; nie są dowodem aktualnej dostępności Base/GeckoTerminal.

Nie wykonano jeszcze renderowanego testu nowego panelu w przeglądarce, build/run Dockera ani nowego testu OpenAI. Native Node TS stripping uruchamia moduły, ale nie sprawdza semantyki typów.

Do kolejnego etapu: pełny event index fabryk i nowe wdrożenia Slipstream, gauge/rewards i dystrybucja opłat, względne ceny par, dokładne CL tick/range/position math, rzeczywiste read-only quotes gas/slippage, księgowanie wyjść i rebalancing, historyczny backtest oraz trwałość i auth. Kontrakty i transakcje pozostają poza zakresem.

## Źródła

- [GeckoTerminal API](https://api.geckoterminal.com/docs/index.html)
- [Aerodrome standard contracts](https://github.com/aerodrome-finance/contracts)
- [Aerodrome deployment directory](https://aerodrome.finance/security)
- [Slipstream factory interface — upstream](https://github.com/velodrome-finance/slipstream/blob/main/contracts/core/CLFactory.sol)
- [Base WETH](https://docs.base.org/specifications/reference/base-contracts)
- [Circle: native USDC i bridged USDbC](https://www.circle.com/blog/usdc-now-available-natively-on-base)
- [Coinbase: cbBTC](https://www.coinbase.com/cbbtc)

Aktualizacja infrastruktury: TypeScript 5.7.3 i @types/node 22.10.5 przypięte w lockfile; dodano typecheck noEmit.
