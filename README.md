# Nexus

Open source experiment: an autonomous, AI-built engine for managing liquidity positions in DeFi. It starts with a liquidity intelligence terminal and a BTC/USDC rotation bot for Aerodrome on Base.

The code is written and tested by a team of AI agents (see `agents/` and `AGENTS.md`). All numbers in simulation mode are sample data, and market mode reads public sources. Nothing here is financial advice or a promise of returns. MIT license.

Quick start: Node.js 22.18+, then `npm test` and `npm start`, and open http://localhost:4174.

---

# Nexus · MVP terminala płynności (PL)

Nexus porównuje wybrane pule Aerodrome na Base w interfejsie Liquidity Intelligence. Dashboard pokazuje odczyt rynku i symulację jako osobne tryby. Z prototypu zachowano samodzielny raport offline, import pliku i scenariusz zmiany składowej nagród.

## Uruchomienie

Wymagany Node.js 22.18 lub nowszy (backend HLB-01 używa natywnego usuwania typów TypeScript). Projekt korzysta z wbudowanych modułów Node.js.

```bash
npm test
npm start
```

Otwórz [http://localhost:4174](http://localhost:4174). W trybie **Rynek** serwer potrzebuje dostępu HTTPS do dostawców. Tryb **Symulacja** działa z danymi zawartymi w projekcie. Plik `preview-mvp.html` uruchamia nowy dashboard z symulacjami bez serwera. Pierwotny `demo.html` oraz komenda `npm run build -- /ścieżka/do/snapshotu.json report.html` nadal pozwalają wygenerować raport offline.

## Interfejs Liquid Glass

Tokeny kolorów, typografii, narożników, obramowań i tempa ruchu są w sekcji `:root` pliku `web/style.css`. Współdzielone klasy `.glass`, `.panel`, `.button`, `.metric` i `.risk-tag` obejmują dashboard, porównywarkę i analityka. Nawigacja boczna przechodzi w przewijany pasek na węższych ekranach. Tabela zachowuje wszystkie kolumny w przewijanym regionie z dostępem z klawiatury. Animacje i płynne przewijanie uwzględniają `prefers-reduced-motion`.

Karty pokazują metryki wyświetlanego katalogu. Karta APR/APY pokazuje najwyższy dostępny raportowany APY, a przy jego braku najwyższy dostępny szacunek APR opłat. Risk Overview pokazuje liczbę pul z opisanym profilem IL. Zmienność całego katalogu pozostaje jawnie niedostępna. Podgląd offline uruchamia symulację i ma wyłączone przyciski rynku oraz portfela. W aplikacji serwerowej portfel jest oznaczony jako „Tylko odczyt”.

Regeneracja podglądu po zmianach: `npm run build:preview`. Test obsługi dashboardu w symulowanym DOM obejmuje tabelę, filtry, ustawienie puli B i synchronizację wyboru analityka z pulą A.

## Dane i sposób obliczeń

| Pole | Źródło i interpretacja |
| --- | --- |
| Katalog | Pięć adresów pul Aerodrome V1 i Slipstream. Ranking dotyczy tego katalogu i sortuje według TVL, wolumenu 24 h albo raportowanego APY. |
| TVL i obrót 24 h | GeckoTerminal `reserve_in_usd` i `volume_usd.h24` dla adresów pul Base. Czas pobrania opisuje odczyt serwera. Dostawca może buforować pomiary. |
| Stawka swap i wariant Classic | Base JSON-RPC na jednym numerze bloku. Classic: fabryka potwierdza pulę, a `stable()` rozróżnia wariant. Slipstream: odczyt `fee()` z adresu puli. Przy niedostępnym RPC można pokazać stawkę raportowaną przez GeckoTerminal z odrębną etykietą. |
| Opłaty 24 h i APR opłat | Szacunek brutto wykorzystujący 24 h wolumenu i bieżącą stawkę swap. APR to iloczyn opłat dziennych i 365, podzielony przez bieżące TVL. Stawka i TVL mogą zmieniać się w ciągu dnia. Zasady dystrybucji, staking i wynik pozycji są odrębnymi wielkościami. |
| APY bazowy, nagród i łączny | Osobne pola DefiLlama. Zestawienie wymaga dokładnego adresu puli i zgodności projektu. Identyczne symbole pary nie stanowią podstawy dopasowania. Sprawdzony feed publiczny nie zawiera adresów dla pul Aerodrome. Ustaw `DEFILLAMA_API_KEY` albo `DEFILLAMA_POOLS_URL` na źródło umożliwiające dokładne mapowanie. |
| Historia | Do 90 punktów dziennych ceny tokena bazowego z GeckoTerminal. Osobna seria APY z DefiLlama jest dostępna po znalezieniu jednoznacznego powiązania adresu i ID dostawcy. Serie nie przedstawiają wyniku indywidualnej pozycji. |
| Impermanent loss | Jawny scenariusz 50/50 dla potwierdzonego wariantu Classic volatile. Dla stable i Slipstream interfejs wskazuje rodzaj ekspozycji. Ilościowa symulacja skoncentrowanej płynności wymaga dodatkowo konkretnych granic zakresu i warunków wejścia. |

Braki są widoczne w tabeli. Jeśli odświeżenie rynku zawiedzie, ostatni poprawny odczyt w pamięci procesu może być dostępny do godziny z oznaczeniem „ostatni dostępny odczyt”. Przy zimnym starcie z niedostępnym dostawcą Rynek pokazuje błąd. Symulację wybiera się samodzielnie.

## AI Pool Analyst i portfel

- Skopiuj `.env.example` do `.env` i ustaw `OPENAI_API_KEY`, żeby włączyć analizę generowaną przez model. Model otrzymuje publiczny kontekst wybranej puli. Wynik ma osobną etykietę „Analiza AI”. Przy braku klucza, przekroczonym limicie lub awarii widoczna jest „Analiza regułowa”. Na proces przypada maksymalnie osiem zapytań do modelu w minucie, dwa jednoczesne, z cache odpowiedzi dla danej puli i odczytu.
- Przycisk portfela w przeglądarce EIP-1193 prosi o dostęp do publicznego adresu. Na sieci Base odczytuje saldo natywnego ETH. Dane portfela pozostają w przeglądarce i dostawcy portfela. Po zmianie konta lub sieci widok aktualizuje się. Uprawnienia do portfela administruje się w samym portfelu.
- Moduł portfela ogranicza się do `eth_requestAccounts`, `eth_accounts`, `eth_chainId` i `eth_getBalance`. Serwerowe wywołania Base to `eth_chainId`, `eth_blockNumber` i `eth_call`.

## Architektura

| Ścieżka | Rola |
| --- | --- |
| `web/` | Dashboard, interakcje, historia, portfel przeglądarkowy. |
| `api/providers.mjs` | Katalog, adaptery źródeł, walidacja, cache, dopasowanie adresów. |
| `api/app.mjs` | Endpointy HTTP i opcjonalne wywołanie OpenAI. |
| `server.mjs` | Uruchomienie serwera HTTP. |
| `src/`, `data/` | Wspólne obliczenia, symulacja i zachowany raport offline. |
| `scripts/live.mjs`, `test/` | Osobny test prawdziwych odczytów i powtarzalne testy z odpowiedziami dostawców zastąpionymi próbkami. |

## Wdrożenie i weryfikacja

W katalogu Nexus można zbudować obraz `docker build -t nexus .` i uruchomić go z `docker run --rm -p 4174:4174 --env-file .env nexus` po utworzeniu `.env`. Hosting bez Dockera uruchamia `npm start` na Node 22, z `HOST=0.0.0.0` i portem platformy. Przy HTTPS ustaw `APP_ORIGIN` na rzeczywisty origin. `/health` sprawdza gotowość procesu. Zmienne z kluczami podawaj przez konfigurację hosta. Przy wielu replikach limity procesu sumują się. Limit ruchu na publicznym proxy daje dodatkową kontrolę kosztów.

Przed udostępnieniem pierwszym użytkownikom uruchom `npm run smoke:live` na tym samym hoście, który ma obsługiwać dane. Skrypt sprawdza aktualny rynek, odczyty opłat i historię ceny. Po skonfigurowaniu klucza DefiLlama wymaga też poprawnej serii APY. Test przeglądarkowy powinien obejmować zatwierdzenie i odrzucenie dostępu w portfelu, zmianę konta oraz ręczną zmianę sieci na Base. Uruchom analizę AI z kluczem i sprawdź, czy każde stwierdzenie liczbowe ma źródło w karcie puli. Porównaj dwie pule z danymi źródłowymi przy zbliżonym czasie odczytu.

Podczas przygotowania paczki GeckoTerminal potwierdził w przeglądarce odpowiedzi rynku dla pięciu adresów i 90 punktów OHLCV dla WETH/USDC Slipstream. Publiczna odpowiedź DefiLlama zawierała rekordy Aerodrome, lecz bez adresów potrzebnych do dopasowania. Testy aplikacji z danymi przykładowymi przechodzą. Zewnętrzne DNS i nasłuchiwanie na porcie są zablokowane w terminalu użytym do budowy, więc pełny test live aplikacji kończy się HTTP 503. Base RPC, rzeczywisty portfel, kontener i OpenAI wymagają testu na hoście z odpowiednim dostępem.

## Źródła

- [GeckoTerminal API](https://api.geckoterminal.com/docs/index.html)
- [DefiLlama API](https://api-docs.defillama.com/)
- [Aerodrome Finance · wdrożenia i kontrakty](https://github.com/aerodrome-finance/contracts)
- [Aerodrome Finance · adresy wdrożeń](https://aerodrome.finance/security)
- [Base · identyfikator sieci](https://docs.base.org/base-chain/api-reference/ethereum-json-rpc-api/eth_chainId)
- [EIP-1193 · interfejs dostawcy portfela](https://eips.ethereum.org/EIPS/eip-1193)
- [OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create)

## HLB-01 — Hybrid Liquidity Bot

Nowy panel `/#hlb` i moduły `backend/src/` dodają skan wspieranych par Base, walidację kontraktów, ranking wielokryterialny, założenia netto, alokację, Risk Guardian oraz osobne papierowe portfolio Treasury i user. Approval wymaga zatwierdzenia planu; Auto księguje papierowo po ręcznej ocenie. Szczegóły, ograniczenia i API: [backend/README.md](backend/README.md).

Polecenie `npm run hlb:scan` jest oddzielnym testem nowego odczytu live. W tej sesji nie przeszedł z powodu DNS `ENOTFOUND`. Fixture testy przechodzą; to nie potwierdza mainnet end-to-end. Symulowane wyniki są projekcjami względem trzymania tokenów; rewards, rzeczywisty P&L i dokładne CL pozostają niedostępne. Sesje są w pamięci, a obecna wersja przeznaczona jest do lokalnej bety. W podglądzie HTML dostępne są dwa scenariusze rotacji. Pozostałe operacje panelu HLB wymagają serwera.

## Demo rotacji Base–Solana

Otwórz `preview-mvp.html` albo uruchom `npm start` w katalogu projektu i przejdź do http://localhost:4174. W panelu HLB‑01 uruchom kolejno oba scenariusze z kapitałem 10 000 USD. Każdy zaczyna od tej samej pozycji na Base. Opłacalność zależy od założeń scenariusza. Wynik na koniec horyzontu jest projekcją. Obie symulacje działają bez portfela i podpisywania transakcji.
