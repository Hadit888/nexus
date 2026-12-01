# Wdrożenie na Render
1. Uruchom lokalnie `npm start`. Zachowaj wygenerowane hasło testowe. Wartości do konfiguracji hostingu odczytasz z lokalnego pliku .env.
2. Umieść zawartość katalogu z package.json w prywatnym repozytorium Git. Dołącz .gitignore, pomiń .env i pliki historii.
3. W Render wybierz **New → Web Service**, połącz repozytorium i wybierz środowisko **Node**. Jeśli projekt leży w podkatalogu, ustaw ten podkatalog jako Root Directory.
4. Ustaw Build Command na `node --version`, a Start Command na `npm start`. Wybierz pojedynczą instancję. Dla historii zachowywanej między wdrożeniami wybierz plan obsługujący Persistent Disk i zamontuj dysk w /var/data.
5. Dodaj poniższe zmienne w Environment. Trzy wartości z .env wklej jako osobne zmienne. Render sam ustawi PORT.
6. Kliknij **Deploy Web Service**. Otwórz adres HTTPS przyznany usłudze, zaloguj się danymi z kroku 1, uruchom symulację i odśwież panel. Ostatnia decyzja powinna zostać w historii. Po wylogowaniu otwarcie panelu wymaga zalogowania.

| Zmienna | Wartość na Render |
|---|---|
| NODE_VERSION | 22.22.0 |
| NODE_ENV | production |
| HOST | 0.0.0.0 |
| PORT | Przydziela hosting |
| DEMO_EMAIL | Z lokalnego .env |
| DEMO_PASSWORD_HASH | Hash scrypt z lokalnego .env |
| SESSION_SECRET | Losowy sekret z lokalnego .env |
| DATA_DIR | /var/data/alvarofi na zamontowanym dysku |
| DATABASE_URL | Opcjonalnie: adres Postgres (np. Neon). Gdy ustawiony, księga jest w bazie i przeżywa restart na planie bez dysku |

Aby użyć DATABASE_URL, ustaw Build Command na `npm ci --omit=dev` (instaluje sterownik `pg`) zamiast `node --version`. Bez DATABASE_URL instalacja nie jest potrzebna.

Bez trwałego dysku i bez DATABASE_URL można przetestować demo, ustawiając DATA_DIR=/tmp/alvarofi. W takim wariancie restart lub kolejne wdrożenie może usunąć historię.

Dokumentacja: https://render.com/docs/deploy-node-express-app oraz https://render.com/docs/disks
