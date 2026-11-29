# AlvaroFi AI Engineering Team — architektura v1

Data: 22 listopada 2026. Właściciel produktu: Alvaro. Status: **projekt organizacji i wdrożenia; siedem nazw nie oznacza siedmiu uruchomionych usług**.

## 1. Stan ustalony podczas inspekcji

Aplikacja znajduje się w `alvaro-foundation/alvarofi`. To Node.js, natywne moduły ES i frontend HTML/CSS/JavaScript; brak frameworka wymagającego migracji. Dostępne są `npm test`, `npm start`, `npm run build`, `npm run build:preview` i `npm run smoke:live`. Obecny frontend Liquid Glass, odczyt rynku, raport offline, kalkulacje, analiza regułowa/konfigurowalne OpenAI oraz portfel tylko do odczytu pozostają podstawą produktu.

Inspekcja wykazała Node 22.22.0, npm 10.9.4, Python 3.9.6 i Docker CLI 29.9.2. Sama obecność Docker CLI nie potwierdza uruchomionego demona. `gh` i `tsc` nie są dostępne na PATH. Narzędzia GitHub udostępniają operacje repozytoriów, gałęzi, PR, review i CI; odczyt listy dostępnych repozytoriów zwrócił pustą listę. Lokalny projekt nie jest repozytorium Git i nie ma remote. Nie zakładamy, że użytkownik nie ma innych repozytoriów: nie są dostępne w tej sesji.

W momencie rozpoczęcia fazy architektury istnieją lokalne, rozpoczęte moduły HLB-01 w `backend/src/`, dodatkowy panel i API. Nie stanowią wtedy zakończonego wydania. Dotychczasowe 14 testów przeszło, lecz nie testowało jeszcze reguł nowego bota. Zamrożono kod na czas przygotowania tego dokumentu. Zlecona następnie kontynuacja HLB-01 jest osobnym etapem; jej końcowy raport ma pierwszeństwo w sprawie późniejszych wyników testów.

Nie utworzono GitHub repo, kont agentów, workflow, reguł ochrony, środowisk ani wdrożeń. Szablony z tego pakietu są nieaktywne. Żaden agent nie ma dostępu do kluczy portfela, podpisywania lub transakcji.

## 2. Model hybrydowy

Alvaro ustala cel, budżet, priorytet i dopuszczalne ryzyko. ATLAS prowadzi specyfikacje, kolejkę i przeglądy. Sześciu specjalistów realizuje zadania w odizolowanych checkoutach. Narzędzia deterministyczne wykonują testy, walidują uprawnienia i stan PR. Model językowy nie może sam ogłosić spełnienia bramki.

```mermaid
flowchart TD
  F[Alvaro] --> A[ATLAS]
  A --> Q[Kolejka zadań i blokady plików]
  Q --> W[Izolowane sesje specjalistów]
  W --> P[Gałęzie i pull requests]
  P --> G[Review i niezależne CI]
  G --> A
  A --> D[Pakiet decyzji]
  D --> F
```

Początkowo ATLAS jest rolą uruchamianą na żądanie, a specjaliści są sesjami z konkretną specyfikacją. Nie potrzeba siedmiu stałych procesów. Kolejny etap: trwała kolejka, rejestr wykonania i broker uprawnień. Aplikacja AlvaroFi pozostaje oddzielona od infrastruktury zespołu: jej endpointy nie uruchamiają agentów ani nie posiadają tokenów GitHub.

## 3. Role i odpowiedzialność

| Agent | Odpowiedzialność | Główne ścieżki | Wymagane review |
| --- | --- | --- | --- |
| ATLAS | Plan, kontrakty między modułami, zależności, przydział plików, scalenie wyników, raport dla założyciela | dokumentacja architektury; wspólne modele po uzgodnieniu | SENTINEL dla polityki; ORACLE dla bramek |
| FORGE | API, walidacja wejść, cache, konfiguracja, izolacja portfolio, Position Manager, niezawodność backendu | `api/`, `server.mjs`, `backend/src/api/`, `engines/market-data/`, `engines/position-manager/` | SENTINEL + ORACLE |
| NOVA | Frontend, Liquid Glass, dostępność, stany błędów, czytelne oznaczenia live/paper/estimate | `web/`, `scripts/preview.mjs` | ORACLE; FORGE przy zmianie kontraktów API |
| QUANT | Założenia modeli, jednostki APR/APY, IL, scenariusze, ranking wielokryterialny, alokacja | bot analyzer/selector/allocation/simulator, `engines/yield-calculator/`, `src/scenario.mjs` | ORACLE + SENTINEL; CHAIN dla semantyki protokołu |
| CHAIN | Base RPC tylko do odczytu, Aerodrome/Slipstream, identyfikacja kontraktów, pochodzenie i walidacja danych | `backend/src/adapters/`, bot scanner/validator; `api/providers.mjs` przez blokadę | SENTINEL + ORACLE |
| SENTINEL | Model zagrożeń, limity, fail-closed, kontrola uprawnień, sekrety i przepływ danych | `engines/risk-guardian/`, dokumentacja bezpieczeństwa; polityki CI przez ATLAS | ORACLE + ATLAS; własnych zmian nie zatwierdza sam |
| ORACLE | Niezależne testy, kontrakty adapterów, regresje UI, błędne źródła, race conditions, dowody wydania | `test/`, fixtures i raporty | właściciel modułu + ATLAS |

`engines/execution/` ma dwóch recenzentów: FORGE jako implementator oraz SENTINEL jako właściciel polityki. QUANT opiniuje kwoty i model, ORACLE weryfikuje wykonanie. Wszelkie poszerzenie poza paper wymaga nowego ADR i osobnej zgody Alvaro; obecny zakres tego nie dopuszcza.

Pełne briefy agentów są w `agents/`. Każdy agent ma jednoznaczne wejście, wyjście, ograniczenia i warunek ukończenia. Nazwa agenta jest rolą, nie kontem GitHub ani dowodem niezależnej tożsamości recenzenta.

## 4. Delegowanie i ochrona przed konfliktami

ATLAS zapisuje zadanie według `templates/task.json`: identyfikator, base SHA, kryteria akceptacji, kontrakt wejścia/wyjścia, dozwolone pliki, zależności, recenzenci, limit kosztu/czasu, tryb sieci i poziom ryzyka. Najpierw akceptuje się kontrakt danych, potem odblokowuje równoległe zadania frontend/backend. Konsument używa oznaczonej fixture do chwili scalenia producenta.

Jedno zadanie = jedna gałąź = osobny checkout/kontener. Jeden aktywny pisarz na dokładny plik. Wspólne `package.json`, lockfile, `server.mjs`, `api/app.mjs`, modele i workflow mają wyłączną dzierżawę od ATLAS. Zmiana poza przydziałem zatrzymuje zadanie; agent prosi ATLAS o zmianę specyfikacji. Nie naprawia po cichu cudzych plików.

Izolacja katalogów i sprawdzenie diff w CI muszą egzekwować listę dozwolonych plików; prompt ani CODEOWNERS nie są granicą bezpieczeństwa. Specjaliści nie mają wspólnej zapisywalnej kopii roboczej. Dzierżawa zawiera base SHA, run ID, TTL i heartbeat. Awaria zamraża gałąź, zwalnia zasoby po kontroli stanu; kolejny agent odtwarza zadanie z ostatniego checkpointu. Limit retry = 2; po tym blokada i raport do ATLAS. Nieograniczone pętle napraw są zabronione.

Nowy commit zależności unieważnia downstream evidence: ATLAS rebase'uje gałąź i zleca wymagane testy. Konflikt semantyczny rozstrzyga właściciel kontraktu, konflikt mechaniczny jego autor. Testy uruchamia się na dokładnym kandydacie do merge, nie na wcześniejszym SHA. Bezpieczeństwo i błędy rachunkowe mają pierwszeństwo przed estetyką.

## 5. GitHub — struktura do aktywacji

Proponowane prywatne repo: `<owner>/alvarofi`, root = obecny katalog aplikacji. Nie przenosimy kodu do nowego frameworka. Elite Hustle Club i Guardian pozostają poza tym repo. Początkowo polityki w `docs/engineering`, specyfikacje agentów w `agents`, ADR w `docs/adr`, zadania i raporty w issue/PR z trwałymi linkami do artefaktów. Docelowo uprzywilejowany kontroler zatwierdzeń jest w osobnym repo zarządzanym przez założyciela; autor kodu produktu nie może zmienić kontrolera, który ma go zatwierdzić.

Gałęzie: `main` jako chroniona linia integracji, `feat/<issue>-<agent>-<slug>`, `fix/...`, `docs/...`; brak siedmiu długowiecznych branchy rolowych. Wydania tagowane `vX.Y.Z`. Domyślnie squash merge. Zakazane direct push, force push i kasowanie `main`/tagów wydania. Zwykłe aktualizacje branchy nie dają prawa do merge.

Issues: typ feature/bug/incident/ADR; etykiety `agent:*`, `area:*`, `risk:low|material|critical`, `status:blocked|ready`, `data:live|fixture|paper`. Etykieta opisuje zadanie; nie autoryzuje działania. Każdy PR zawiera powiązany task, zakres plików, aktualny SHA, testy, ograniczenia, plan rollback i decyzję o poziomie ryzyka. Wszystkie dyskusje wymagające zamknięcia muszą być rozstrzygnięte przed merge.

CODEOWNERS wskazuje istniejących ludzi/zespoły po mapowaniu ról. GitHub akceptuje review dowolnego z kilku właścicieli tej samej ścieżki; samo wypisanie SENTINEL i ORACLE nie wymusza obu. Osobne wymagania rolowe egzekwuje zaufany policy check. Przy jednym ludzkim maintainerze formalne zatwierdzenie PR robi Alvaro, a agentowe raporty są dowodami pomocniczymi. Nie udajemy, że siedem aliasów jednego tokenu to niezależne approvals.

Wymagane checks: `tests`, `contracts`, `security-policy`, `scope-policy`, `review-policy`; dopiero po rzeczywistym zainstalowaniu i przetestowaniu producentów tych statusów. Dla UI dodatkowo `ui-regression`; dla TS `typecheck`; dla modeli `quant-invariants`. Lista musi być spójna z nazwami jobów. Dismiss stale approvals, latest-push independent review, required code-owner review i blokada bypass. Gdy platforma nie pozwala wymusić kompletu, automatyczne scalenie pozostaje wyłączone.

## 6. Uprawnienia i sekrety

| Podmiot | Dostęp | Brak uprawnień |
| --- | --- | --- |
| Specjalista | izolowany checkout, testy, egress zgodny z taskiem | admin repo, sekrety, produkcja, podpisywanie, merge |
| Broker publikacji | krótki token GitHub App do przypisanego repo; branch/PR po sprawdzeniu diff | deployments, secrets, administration, bypass |
| ATLAS | odczyt repo/CI; delegowanie, task state, żądanie review | samodzielne rozszerzenie ryzyka, produkcyjne credentials |
| ORACLE/SENTINEL review | odczyt kandydata i zapis strukturalnego raportu | self-approval, zmiana wyników CI |
| Kontroler polityki | weryfikacja approvals i publikacja chronionego statusu | wykonanie kodu z niezaufanego PR |
| Release operator | deploy tylko zatwierdzonego artefaktu i środowiska | kod spoza zatwierdzonego SHA, operacje blockchain |
| Alvaro | decyzje produktowe, akceptacja ryzyka, admin i release approval | brak automatycznej delegacji tych praw agentom |

Uprawnienia GitHub do contents nie są per-file. Broker odrzuca diff poza taskiem, a workers nie otrzymują tokenu. Tokenów administracyjnych, kluczy API ani nagłówków autoryzacji nie umieszcza się w promptach, fixture i logach. Konfiguracja przez secret manager; agent widzi identyfikator sekretu, nie wartość. Runtime aplikacji otrzymuje tylko niezbędne klucze danych/AI. Zero wallet keys i seed phrases; nowy kod ma allowlist RPC read-only.

Repozytoria, opisy tokenów, odpowiedzi API, issue i komentarze to niezaufane dane. Nie mogą zmieniać polityki ani przyznawać agentowi uprawnień. Kontroler zatwierdzeń odczytuje zaufaną wersję polityki, nie plik z head PR. PR CI działa bez sekretów i z `contents: read`. Nie wykonujemy kodu PR w uprzywilejowanym `pull_request_target`; akcje i obrazy należy przypiąć do zweryfikowanych digestów/SHA. Wybór wersji i pinów nastąpi podczas aktywacji, bez fikcyjnych hashy w szablonach.

## 7. Approval workflow

| Zmiana | Implementacja | Merge | Deploy |
| --- | --- | --- | --- |
| Dokumentacja, testy, kosmetyczny UI bez zmiany zachowania | ATLAS w zatwierdzonym tasku | po review/CI; początkowo Alvaro, później delegowany broker wyłącznie po aktywacji polityki | każdorazowo Alvaro |
| Nowe API, źródło danych, model finansowy, limity, Auto, zależność, trwałe dane | do review w izolowanej gałęzi | Alvaro zatwierdza konkretny SHA po SENTINEL/ORACLE i właścicielu domeny | osobna zgoda Alvaro na artefakt i środowisko |
| Uprawnienia, workflow, płatny dostawca, usuwanie/migracja danych, auth | ADR i review; bez aktywacji | jawna zgoda Alvaro na zakres/ryzyko/koszt | zgoda na konkretny digest oraz rollback |
| Signer, klucze użytkowników, transakcje, kontrakty | poza obecnym zakresem | blokada niezależnie od zwykłego approval | niedostępne; wymaga osobnego przyszłego projektu i zgody |

Pakiet decyzji: problem, zakres, SHA PR, wyniki testów, nierozwiązane ograniczenia, koszt, ryzyka, dokładny efekt działania, digest artefaktu, środowisko i rollback. Zgoda musi pochodzić od zweryfikowanego konta założyciela; komentarz modelu ani label nie wystarcza. Zgoda merge nie jest zgodą deploy. Nowy reviewable commit unieważnia wcześniejszą zgodę; zmiana artefaktu lub konfiguracji wymaga nowej decyzji. Nie wracamy po tę samą zgodę, jeśli SHA i zakres nie zmieniły się.

Produkcyjny gate wymaga planu GitHub i widoczności repo, które rzeczywiście obsługują required environment reviewers. Dokumentacja wskazuje ograniczenia dla prywatnych repo w planach innych niż Enterprise. W razie braku funkcji: nie podłączać automatycznych sekretów deploy; Alvaro ręcznie uruchamia deploy zatwierdzonego artefaktu u hostera lub przez osobny zaufany kontroler. Nie zmieniamy repo na publiczne dla obejścia limitu planu.

Przy prevent self-review release inicjuje osobny operator, Alvaro akceptuje. Jeżeli dostępny jest tylko Alvaro jako operator, stosujemy jawny founder-only manual release zamiast pozornej dwuosobowej kontroli. Awaryjny rollback jest do ostatniego znanego digestu, bez migracji destrukcyjnej; automatyczny wymaga wcześniej zatwierdzonej polityki rollback. Inaczej wykonuje go Alvaro.

## 8. Standardy kodu, danych i dokumentacji

Zachować istniejące ES modules i frontend. Nowy backend może używać TypeScript z typami usuwalnymi natywnie przez Node >=22.18; samo uruchomienie TS nie jest typecheckiem. W kolejnym PR dodać przypięty TypeScript jako dev dependency, `strict`, `noEmit` i test CI; nie deklarować tego jako już dostępnego.

Małe moduły, jawne dependency injection fetch/clock/storage, brak importowania UI przez silniki. Ścieżka zależności: API/jobs → orkiestracja → silniki → adaptery; models nie importują adapterów. Strategia generuje proposal, Risk Guardian weryfikuje, Execution dokonuje wyłącznie paper commit. Monitor niczego nie kupuje. Każdy handler ma limit wejścia i zasobów, deadline oraz sanitizację błędów. Nie dodawać zależności bez kosztu, licencji i uzasadnienia w PR.

Kwoty ledgeru: całkowite cents z kontrolą overflow. Jednostki procent, bps, APR i APY w nazwach pól. `null` = nieznane, nigdy domyślne zero. Każda wartość ma status observed/derived/assumed/unavailable, źródło i czas. `fetchedAt` nie dowodzi aktualności oryginalnego pomiaru. Adresy identyfikują aktywa, symbole tylko opisują. Osobne Base chain ID i block tag; nie łączyć danych różnych sieci. Modele Slipstream nie dziedziczą modelu IL 50/50. Żadnego rankingu wyłącznie po APR.

README zmienia się razem z behavior/API. ADR wymagany dla granic modułów, schematu, źródła danych, bezpieczeństwa i założeń ekonomicznych. PR ma przykład wejścia/wyjścia oraz wynik na fixture; dane fixture zawsze podpisane. Opis known limitations pozostaje w UI, API i dokumentacji. Dokumentacja nie może twierdzić, że usługa jest live tylko dlatego, że adapter się kompiluje.

## 9. Bramki jakości i dowody

| Gate | Minimalny dowód | Kto |
| --- | --- | --- |
| Regression | dotychczasowy komplet testów; zachowany kontrakt istniejących endpointów i preview | ORACLE |
| Unit/property | bounds, units, null, NaN, rounding, suma alokacji, brak ujemnego cash, limity całego portfolio | QUANT + ORACLE |
| Contracts | classic/stable/Slipstream; wrong chain, adresy, ABI, częściowe/duplikaty, timeout i rate limit | CHAIN + ORACLE |
| Security | tenant/session isolation, replay, races, stale approval, fail-closed, brak write RPC, brak sekretów | SENTINEL |
| UI | desktop/tablet/mobile, keyboard, contrast, reduced motion, ładowanie/błąd/puste/live/paper | NOVA + ORACLE |
| Live smoke | prawdziwe provider/RPC, oba rodzaje pul, świeżość, wersje konfiguracji; bez transakcji | CHAIN |
| Release | aktualny SHA, artefakt digest, wszystkie gates, founder approval, rollback | ATLAS + Alvaro |

Fixtures testują kod deterministycznie i nie potwierdzają dostępności integracji. Live smoke jest osobnym, limitowanym jobem uruchamianym na zaufanym hoście. Błąd upstream może dać status degraded w produkcie; nie zamienia się w zielony dowód wdrożenia. Flaky test ma issue, właściciela i termin; testy bezpieczeństwa nie mogą być pomijane dla uzyskania merge. Pokrycie linii jest pomocnicze; kluczowe są niezmienniki i niezależne oracle obliczeń.

Raport testu zawiera command, timestamp, exit code, SHA, fixture/live classification, log artifact, pass/fail/skipped oraz ograniczenia. Screenshot potwierdza konkretny viewport i stan; test symulowanego DOM nie jest screenshotem ani testem przeglądarkowym.

## 10. Komunikacja i skalowanie

Źródło prawdy: issue spec, ADR, kontrakt API i immutable raport przypisany do SHA. Chat służy wyjaśnieniom; decyzje przenosi się do task/ADR. Zdarzenia: task.created/claimed/blocked/completed, review.requested/passed/failed, approval.granted/revoked, release.promoted. Envelope: event ID, task/run ID, agent, timestamp, source SHA, payload schema version, idempotency key. Broker uwierzytelnia nadawcę i sprawdza stan; sama treść modelu nie jest autoryzacją.

Przyszły stan kolejki: queued → scoped → assigned → implementing → awaiting_review → awaiting_founder (gdy wymagane) → ready_to_merge → merged. Failed/blocked/cancelled są jawne. Timeout i redelivery nie mogą opublikować podwójnego PR ani wykonać ponownie paper commit. Retry ma nowy run ID, zachowuje task ID i idempotency key.

Skalowanie: start maks. 2 sesje wykonawcze + recenzent, potem zwiększać na podstawie czasu review i odsetka regresji. Mierzyć koszt zaakceptowanego PR, cycle time, liczbę powrotów, escapes, konflikty plików, flaky tests i false positives. Nie optymalizować liczby wygenerowanych linii. Każde zadanie ma ustalony limit czasu, tokenów i kosztu; brak automatycznej zmiany płatnego modelu.

## 11. Roadmapa i kryteria wejścia

1. **Repo baseline**: wskazać repo/owner, uprawnienia i plan GitHub; oddzielić stabilne wydanie od HLB WIP; secrets scan; wprowadzić pierwszą wersję pod review. Wyjście: commit SHA i odtwarzalny test, bez deploy.
2. **Kontrakty i CI**: aktywować szablony po podstawieniu tożsamości, przypiąć narzędzia, stworzyć minimalne rzeczywiste gates. Wyjście: celowo wadliwy PR jest blokowany, poprawny przechodzi; autor nie obchodzi gate.
3. **ATLAS + 2 specjaliści**: mały task frontend/backend w izolowanych checkoutach, publikacja przez brokera. Wyjście: komplet evidence, brak konfliktów i brak tokenów w runtime workerów.
4. **Sześciu specjalistów**: dodać QUANT/CHAIN/SENTINEL/ORACLE jako niezależne sesje z jawnie testowanymi uprawnieniami. Wyjście: fault injection, replay i naruszenie zakresu skutecznie blokowane.
5. **HLB paper beta**: dopiąć testy modeli, kontraktów, multiportfolio, live smoke, monitor i ograniczenia scenariuszy. Wyjście: demonstracja ze świeżymi źródłami i jasno papierowym ledgerem.
6. **Kontrolowane wydania**: podpisać digest, przetestować founder gate i rollback, dopiero wtedy wdrożyć zatwierdzoną wersję. Wyjście: dowód, że bez zgody nie ma dostępu do credentials.

Warunki aktywacji do ustalenia: repo/owner, konto zatwierdzające Alvaro, plan GitHub, budżet agentów, hosting i secret manager. Są to brakujące integracje, nie powód do blokowania przygotowania tego pakietu. Nie wykonano żadnej z operacji administracyjnych opisanych w roadmapie.

## 12. Źródła platformy

Zweryfikowano dokumentację GitHub 22 listopada 2026; ustawienia należy ponownie sprawdzić podczas aktywacji.

- [Rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)
- [Code owners](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners)
- [Review deployments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments)
- [Secure use](https://docs.github.com/en/actions/reference/security/secure-use)
