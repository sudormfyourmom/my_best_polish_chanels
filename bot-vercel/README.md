# Bot kanałów PL-IPTV

Aplikacja GitHub sprawdza zgłoszenia i zapisuje nowy kanał bezpośrednio w pliku `index.m3u` dopiero po zatwierdzeniu przez właściciela repozytorium. Nie tworzy Pull Requestów. Zduplikowane zgłoszenia automatycznie oznacza i zamyka; nie usuwa kanałów ani historii zgłoszeń.

## Zatwierdzanie kanału

1. Otwórz zgłoszenie w Issues.
2. Sprawdź poprawność adresu, prawa do publicznego użycia oraz opcjonalne logo.
3. Na koncie właściciela `sudormfyourmom` dodaj etykietę `zatwierdzone`.
4. Bot ponownie sprawdzi treść, duplikaty oraz stan zatwierdzenia i zapisze wyłącznie playlistę na gałęzi main. Po zapisie etykieta zmieni się na `dodane`.
5. Po zmianie zgłoszenia należy zatwierdzić jego aktualną wersję.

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
