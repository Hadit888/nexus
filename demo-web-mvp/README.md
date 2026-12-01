# Nexus · HLB-01
SYMULACJA · dane on-chain

Po rozpakowaniu otwórz terminal w katalogu z package.json. Wymagany Node.js 22.18 lub nowszy. Aplikacja korzysta wyłącznie z wbudowanych modułów Node.

    npm start

Wejdź na http://localhost:4174. Konto testowe to **demo@nexus.test**. Przy pierwszym lokalnym starcie terminal wyświetli losowe hasło do tego konta. Zapisz je w menedżerze haseł. Następne uruchomienia korzystają z zapisanego hasha. Ctrl+C zatrzymuje serwer.

Po zalogowaniu wybierz **Pobierz rynek i przelicz pozycję**. Pierwszy odczyt otwiera modelową pozycję o wartości 10 000 USD. Kolejne decyzje wymagają co najmniej 5 minut między znacznikami czasu zaakceptowanych bloków. Serwer próbuje odczytu przy starcie i co 5 minut. Przycisk pozwala ponowić próbę. Błąd źródła lub zapisu pozostawia poprzedni stan. Starsza historia scenariuszy jest oddzielona od nowej księgi.

### Rynek i zasady modelu
Źródło: publiczny RPC mainnet.base.org, chain ID 8453. Kontrakt Aerodrome Slipstream 0x4e962bb3889bf030368f56810a9c96b83cb3e778. Aplikacja sprawdza adresy USDC i cbBTC, płynność, czas i hash bloku safe. Cena pochodzi z slot0. Przyrosty feeGrowthGlobal0/1X128 z tego samego bloku pozwalają oszacować opłaty pełnozakresowego, niestakowanego LP. Model pomija wpływ własnego kapitału na pulę oraz nagrody za staking. Nie wymaga nowych zmiennych ani kluczy.

Model przyjmuje 1 USDC = 1 USD. Początkowy benchmark to dokładnie te same ilości cbBTC i USDC trzymane bez zmian. LP pełnego zakresu stosuje przybliżenie stałego iloczynu. Prowizje gromadzą się osobno w obu tokenach. IL to różnica wartości samego LP względem tokenów przy wejściu, z doliczeniem IL zamkniętych okresów według ceny wyjścia. Wynik vs HODL wycenia cały portfel po kosztach względem początkowego koszyka.

Strategia przełącza między LP i biernym koszykiem. Na podstawie ostatniego przedziału ekstrapoluje na 30 dni opłaty pomniejszone o szacowaną stratę dywergencji. Jest to scenariusz, nie gwarantowana stopa zwrotu. Przewaga zmiany musi przekroczyć 5 USD po modelowym koszcie 0,25 USD + 5 pb wartości przenoszonej pozycji. Pierwsze otwarcie ustala wspólną bazę porównania bez kosztu. Wszystkie zaakceptowane obserwacje i stan narastający zapisują się atomowo w DATA_DIR/base-paper-v1.json. Uruchom jedną instancję. Render Free z DATA_DIR=/tmp/nexus może stracić księgę przy restarcie lub wdrożeniu. Aby księga przetrwała, ustaw DATABASE_URL (Postgres, np. darmowy Neon): księga trafia wtedy do tabeli nexus_ledger zamiast do pliku. Bez DATABASE_URL działa plik jak dotąd.

### Sprawdzenie
Uruchom npm test w demo-web-mvp. Na Render wybierz Manual Deploy → Deploy latest commit. Po statusie Live zaloguj się i pobierz pierwszy blok. Po co najmniej 5 minutach czasu łańcucha powtórz odczyt. Porównaj blok i cenę, historię pozycji, opłaty, IL, koszt i różnicę vs HODL.


Panel pokazuje 100 ostatnich obserwacji i wykres ostatnich 30 obserwowanych dni UTC. Uśpiona instancja nie zbiera próbek.

Panel ma przycisk **Połącz portfel** (MetaMask lub inny portfel EIP-1193). Odczytuje wyłącznie adres, sieć i saldo ETH w przeglądarce. Nie podpisuje, nie wysyła transakcji i nie przesyła adresu na serwer. Polityka CSP dopuszcza tylko skrypty z własnej domeny.
