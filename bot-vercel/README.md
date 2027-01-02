# Bot kanałów PL-IPTV

Aplikacja GitHub sprawdza zgłoszenia i zapisuje nowy kanał bezpośrednio w pliku `index.m3u` po automatycznej walidacji zgłoszenia właściciela, poprawnej propozycji z zaufanego źródła albo jednorazowym zatwierdzeniu innego źródła. Nie tworzy Pull Requestów. Zduplikowane zgłoszenia oznacza i zamyka, zachowując historię. Niedziałające kanały może usuwać na podstawie reguły poniżej.

## Zatwierdzanie kanału

1. Właściciel może dodać kanał przez wypełnienie formularza i potwierdzenie praw do transmisji. Bot sprawdza pola, duplikaty i sam zapisuje poprawne zgłoszenie bez dodatkowej etykiety.

Dla zgłoszeń innych osób z nieznanych źródeł:

1. Otwórz zgłoszenie w Issues.
2. Sprawdź poprawność adresu, prawa do publicznego użycia oraz opcjonalne logo.
3. Na koncie właściciela `sudormfyourmom` dodaj etykietę `zatwierdzone`.
4. Bot ponownie sprawdzi treść, duplikaty oraz stan zatwierdzenia i zapisze wyłącznie playlistę na gałęzi main. Po zapisie etykieta zmieni się na `dodane`.
5. Po zmianie zgłoszenia należy zatwierdzić jego aktualną wersję.

## Zaufane źródła społeczności

Plik `trusted_sources.json` zawiera zatwierdzone przez właściciela źródła transmisji, do których projekt ma prawa, oraz dozwolone źródła logo. Każde źródło ma dokładny origin HTTPS i zakres ścieżek (`path_prefix`, kończący się ukośnikiem) albo jeden dokładny adres (`exact_path`). Opcjonalne `channel_names` ogranicza dopuszczalne nazwy. Lista zawiera tylko źródła odpowiednio sprawdzone na oficjalnych stronach (zob. [lista źródeł](TRUSTED_SOURCES.md)). Przykład struktury (adres fikcyjny, nie dodawać jako prawdziwego źródła):

```json
{"streams":[{"origin":"https://example.com","path_prefix":"/public/"}],"logo_origins":["https://example.com"]}
```

Po zatwierdzeniu źródła wszystkie poprawne zgłoszenia członków społeczności z tego zakresu mogą być dodane automatycznie, bez etykiety. Nieznane domeny i logo spoza zatwierdzonej listy trafiają do ręcznej weryfikacji. Bot nie pobiera zgłoszonych strumieni ani nie może sam potwierdzić licencji lub zawartości serwera.

## Zgłoszenie niedziałającego kanału

W formularzu „Zgłoś niedziałający strumień” wpisz dokładną nazwę, TVG lub pełny adres strumienia i wybierz „Strumień nie uruchamia się”. Zgłoszenie właściciela usuwa kanał natychmiast. Zgłoszenia pozostałych osób są zliczane według różnych kont GitHub: trzecie otwarte zgłoszenie usuwa wyłącznie pasujący kanał. Powtórne zgłoszenie z tego samego konta nie zwiększa wyniku. Błędy z logo, jakością i innymi problemami są sprawdzane ręcznie. Bot nie pobiera strumieni; opiera się na zgłoszeniach. Zmiana jest odwracalna przez historię Git.

## Konfiguracja

1. Projekt Vercel: `pl-iptv-bot`, katalog główny `bot-vercel`. Webhook: `https://pl-iptv-bot.vercel.app/api/webhook`.
2. GitHub App z uprawnieniami repozytorium **Contents: Read and write**, **Issues: Read and write**, zdarzenie **Issues**, zainstalowana wyłącznie w repozytorium `sudormfyourmom/pl-iptv`.
3. Zmienne środowiskowe Production w Vercel: `GITHUB_APP_ID`, `GITHUB_PRIVATE_KEY` (PEM), `GITHUB_WEBHOOK_SECRET`. Nie udostępniaj ich i nie zapisuj w repozytorium.
4. Adres webhooka powinien zwrócić `configured: true`.

Bot sprawdza duplikaty nazwy, identyfikatora TVG i adresu strumienia. Nie dopuszcza kanałów TVP, nieprawidłowych URL, sekretów ani tokenów. Nie pobiera zgłoszonych adresów. Logo oraz TVG są opcjonalne. Bez TVG bot tworzy ID z nazwy kanału.

Lokalne testy: `npm test`. Testy korzystają z atrap usług, bez sekretów i pobierania strumieni.

## Etykiety

- `duplikat`: kanał lub propozycja już istnieje; zgłoszenie zamknięte.
- `do sprawdzenia`: wymaga ręcznego sprawdzenia.
- `zatwierdzone`: polecenie zatwierdzenia wyłącznie przez właściciela.
- `dodane`: zatwierdzony kanał został zapisany.

- `oczekuje na potwierdzenie`: zgłoszono awarię, potrzeba łącznie 3 różnych kont.
- `usunięte`: kanał usunięty z playlisty po spełnieniu reguły.
