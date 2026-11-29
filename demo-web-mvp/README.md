# Nexus · HLB-01
SYMULACJA, dane przykładowe

Po rozpakowaniu otwórz terminal w katalogu z package.json. Wymagany Node.js 22.18 lub nowszy. Aplikacja korzysta wyłącznie z wbudowanych modułów Node.

    npm start

Wejdź na http://localhost:4174. Konto testowe to **demo@nexus.test**. Przy pierwszym lokalnym starcie terminal wyświetli losowe hasło do tego konta. Zapisz je w menedżerze haseł. Następne uruchomienia korzystają z zapisanego hasha. Ctrl+C zatrzymuje serwer.

Po zalogowaniu kliknij „Uruchom symulację rotacji”. Każde kliknięcie to osobna ocena przykładowej pozycji o wartości 10 000 USD, przy stałej cenie BTC. Przewaga to różnica prognozowanych wyników netto rotacji i utrzymania przez 30 dni. Równo 5 USD oznacza utrzymanie. Historia rejestruje decyzje symulacji.

Instrukcja publikacji i zmienne środowiskowe są w [DEPLOY.md](DEPLOY.md). Testy wydania uruchamia polecenie `npm test`.

### Wynik kontrolny
Na dołączonych danych silnik wylicza 156,16 USD za utrzymanie oraz 151,04 USD za rotację po uwzględnieniu 5,00 USD kosztów. Przewaga wynosi −5,12 USD, więc HLB-01 utrzymuje pozycję. Kolejne kliknięcia odtwarzają tę samą próbę i zapisują czas decyzji. Panel przechowuje ostatnich 30 decyzji.
